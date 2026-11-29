import { pickCue, sameHintPose } from './coaching'
import { Controls } from './controls'
import type { DrivingInput } from './controls'
import { GameAudio } from './audio'
import { GuidedNavigation, type GuidedMove } from './guided-navigation'
import { displayKey } from './settings'
import type { Action, Settings } from './settings'
import type { Cue, Point, Pose, Rectangle, Scenario, VehicleSpec } from './scenario-types'
import { DrivingSimulation, rectangleCorners, SIMULATION_DT, vehicleFootprints } from './simulation'
import type { ContactEvent, ReplayFrame, SweepSample } from './simulation'
import { viewportIssue, type ViewportIssue } from './viewport'
import { GameWorld } from './world/game-world'

type SessionState = 'brief' | 'driving' | 'paused' | 'phase' | 'results' | 'failed' | 'replay' | 'restoring'
type ReplayReturn = 'paused' | 'results' | 'failed'
type Quality = 'low' | 'medium' | 'high'
type HoldAction = Exclude<keyof DrivingInput, 'precision'>

export interface ReplayPlayback {
  elapsed: number
  duration: number
  playing: boolean
}

const touchMedia = window.matchMedia('(any-pointer: coarse)')
const idleDelay = 48
const steeringText = { left: 'Steer left', right: 'Steer right', center: 'Center wheel' } as const

function sameInput(a: DrivingInput, b: DrivingInput): boolean {
  return a.forward === b.forward && a.reverse === b.reverse && a.left === b.left &&
    a.right === b.right && a.brake === b.brake && a.precision === b.precision
}

function blendAngle(from: number, to: number, amount: number): number {
  const delta = to - from
  return from + Math.atan2(Math.sin(delta), Math.cos(delta)) * amount
}

function blendPose(from: Pose, to: Pose, amount: number): Pose {
  return {
    x: from.x + (to.x - from.x) * amount,
    z: from.z + (to.z - from.z) * amount,
    yaw: blendAngle(from.yaw, to.yaw, amount),
    trailerYaw: to.trailerYaw === undefined ? undefined : blendAngle(from.trailerYaw ?? from.yaw, to.trailerYaw, amount),
  }
}

function frameAround(points: readonly Point[], padding: number): Rectangle {
  const minX = Math.min(...points.map(point => point.x))
  const maxX = Math.max(...points.map(point => point.x))
  const minZ = Math.min(...points.map(point => point.z))
  const maxZ = Math.max(...points.map(point => point.z))
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, width: maxX - minX + padding, length: maxZ - minZ + padding }
}

function replayArea(vehicle: VehicleSpec, contact: ContactEvent): Rectangle {
  const points = contact.frames.flatMap(frame => vehicleFootprints(vehicle, frame.pose).flatMap(rectangleCorners))
  points.push(contact.point)
  return frameAround(points, 4.2)
}

function outcomeArea(simulation: DrivingSimulation): Rectangle {
  const points = vehicleFootprints(simulation.scenario.vehicle, simulation.pose).flatMap(rectangleCorners)
  const goal = simulation.phase.goals.at(-1)
  if (simulation.failed && simulation.lastContact) {
    points.push(simulation.lastContact.point)
  } else if (goal?.kind === 'park') {
    points.push(...rectangleCorners(goal.zone))
    if (goal.trailerZone) points.push(...rectangleCorners(goal.trailerZone))
  }
  return frameAround(points, 3)
}

export class GameSession {
  readonly simulation: DrivingSimulation
  readonly controls = new Controls()
  private touchPads = new Map<number, { pad: HTMLElement; origin: HTMLElement }>()
  private auxiliaryTouches = new Map<number, HTMLButtonElement>()
  state: SessionState = 'brief'
  viewport: ViewportIssue = ''
  touched = false
  quality: Quality
  private readonly world: GameWorld
  private readonly lifetime = new AbortController()
  private ready = false
  private stateAfterGraphicsRestore: Exclude<SessionState, 'restoring'> = 'brief'
  private frameId = 0
  private idleTimer = 0
  private waitingAtRest = false
  private needsRepaint = true
  private viewportWidth = 0
  private viewportHeight = 0
  private compactFramingDirty = false
  private replaySeek = false
  private time = 0
  private accumulator = 0
  private previousPose?: Pose
  private lastDriveInput: DrivingInput = {}
  private overview = false
  private guideCue?: Cue
  private hiddenCue?: Cue | null
  private readonly navigation?: GuidedNavigation
  private hint?: { cue: Cue; count: number; pose: Pose; step: number }
  private cachedPath?: SweepSample[]
  private lastPathAt = 0
  private pathNeedsUpdate = false
  private shownGoal = ''
  private shownFeedback = ''
  private contactCount = 0
  private contactUntil = 0
  private showingContact = false
  private replay?: ReplayPlayback & { frames: ReplayFrame[]; area: Rectangle; inset: number; returnTo: ReplayReturn; lastFrameAt?: number }
  private resultArea?: Rectangle
  private perfElapsed = 0
  private perfFrames = 0
  private perfWindows = 0
  private settings: Settings
  private readonly nodes: {
    goal: HTMLElement
    status: HTMLElement
    objectiveStep: HTMLElement
    guide: HTMLElement
    guideTitle: HTMLElement
    guideGear: HTMLElement
    guideCopy: HTMLElement
    contact: HTMLElement
    contactText: HTMLElement
    vehicleMarker: HTMLElement
    speed: HTMLElement
    precision: HTMLElement
    brake: HTMLElement
    coachButton: HTMLButtonElement | null
    hintButton: HTMLButtonElement | null
    overviewButton: HTMLButtonElement | null
    slowButton: HTMLButtonElement | null
    transmission: HTMLElement | null
    gears: NodeListOf<HTMLElement>
    holds: { button: HTMLButtonElement; action: HoldAction }[]
    hudObstacles: NodeListOf<HTMLElement>
  }

  constructor(
    readonly scenario: Scenario,
    readonly host: HTMLElement,
    settings: Settings,
    private readonly audio: GameAudio,
    private readonly events: {
      change: () => void
      finish: (session: GameSession) => void
      playback: (state: ReplayPlayback) => void
      dockInset?: () => number
    },
  ) {
    this.settings = settings
    this.quality = this.initialQuality()
    this.simulation = new DrivingSimulation(scenario)
    if (scenario.guidedRoute) this.navigation = new GuidedNavigation(scenario.guidedRoute)
    const get = (selector: string) => host.querySelector<HTMLElement>(selector)!
    this.nodes = {
      goal: get('#hud-goal'), status: get('#hud-status'), objectiveStep: get('#hud-step'), guide: get('#guide'),
      guideTitle: get('#guide-title'), guideGear: get('#guide-gear'), guideCopy: get('#guide-copy'), contact: get('#contact'),
      contactText: get('#contact-text'), speed: get('#speed'), precision: get('#precision-status'), brake: get('#brake-status'),
      vehicleMarker: get('#vehicle-marker'),
      coachButton: host.querySelector<HTMLButtonElement>('#coach-button'),
      hintButton: host.querySelector<HTMLButtonElement>('#hint-button'),
      overviewButton: host.querySelector<HTMLButtonElement>('#overview-button'),
      slowButton: host.querySelector<HTMLButtonElement>('[data-action="precision"]'),
      transmission: host.querySelector<HTMLElement>('.transmission'),
      gears: host.querySelectorAll<HTMLElement>('[data-gear]'),
      holds: Array.from(host.querySelectorAll<HTMLButtonElement>('[data-hold]'), button => ({
        button, action: button.dataset.hold as HoldAction,
      })),
      hudObstacles: host.querySelectorAll<HTMLElement>(
        '.game-info, .game-actions .button, .guide, #coach-button, .contact, .drive-hud, .touch-steering, .touch-motion',
      ),
    }
    this.world = new GameWorld(get('#world'))
    this.world.setQuality(this.quality, false)
    this.refreshSettings(settings)
    this.measureViewport()
  }

  async load(signal: AbortSignal, onProgress: (fraction: number) => void): Promise<void> {
    await this.world.load(this.scenario, { signal, onProgress })
    signal.throwIfAborted()
    this.bindInputs()
    this.measureViewport()
    this.ready = true
    if (this.world.contextLost) this.interruptGraphics()
    else this.requestFrame()
  }

  get goalLabel(): string {
    return this.simulation.goal?.label || this.scenario.objective
  }

  get canReplay(): boolean {
    return !this.viewport && !!this.simulation.lastContact?.frames.length
  }

  refreshSettings(settings: Settings): void {
    const graphicsChanged = settings.graphics !== this.settings.graphics
    if (this.host.classList.contains('compact-drive') &&
        (settings.largeText !== this.settings.largeText || settings.swapThumbs !== this.settings.swapThumbs)) {
      this.compactFramingDirty = true
    }
    this.settings = settings
    this.invalidate()
    if (graphicsChanged) {
      this.quality = this.initialQuality()
      this.world.setQuality(this.quality, false)
      this.perfElapsed = 0
      this.perfFrames = 0
      this.perfWindows = 0
    }
    this.host.querySelectorAll<HTMLElement>('.key-help [data-driving-key]').forEach(node => {
      node.textContent = displayKey(settings.keys[node.dataset.drivingKey as Action])
    })
  }

  refreshDock(): void {
    this.measureReplayInset()
    if ((this.state === 'results' || this.state === 'failed') && this.viewportHeight <= 420) this.invalidate()
  }

  start(): void {
    if (!this.ready || this.viewport || (this.state !== 'brief' && this.state !== 'phase' && this.state !== 'paused')) return
    if (this.world.contextLost) {
      this.interruptGraphics()
      return
    }
    if ((this.state === 'brief' || this.state === 'phase') && this.host.classList.contains('compact-drive')) {
      this.compactFramingDirty = true
    }
    this.simulation.resumePhase()
    this.replay = undefined
    this.setState('driving')
  }

  pause(): void {
    if (this.state === 'replay') this.finishReplay()
    else if (this.state === 'driving') this.setState('paused')
  }

  restart(checkpoint = false): void {
    if (checkpoint) {
      if (!this.simulation.restartCheckpoint()) return
    } else {
      this.simulation.restart()
      this.touched = false
      this.controls.precisionToggle = false
    }
    this.contactCount = this.simulation.contactCount
    this.contactUntil = 0
    this.guideCue = undefined
    this.hiddenCue = undefined
    this.navigation?.reset()
    this.hint = undefined
    this.cachedPath = undefined
    this.overview = false
    this.replay = undefined
    this.setState(checkpoint ? 'phase' : 'brief')
  }

  hintAction(): void {
    if (this.state !== 'driving' || this.scenario.assistance !== 'hint') return
    this.neutral()
    const pose = this.simulation.pose
    const sim = this.simulation
    const cue = pickCue(sim.phase.hints, pose, sim.stepIndex, 'hint', sim.feedback?.kind)
    if (!cue) return
    const existing = this.hint
    const repeat = existing?.cue === cue && existing.step === sim.stepIndex && sameHintPose(existing.pose, pose)
    this.hint = { cue, count: repeat ? existing!.count + 1 : 1, pose: { ...pose }, step: sim.stepIndex }
    this.lastPathAt = 0
    this.simulation.recordHint()
    this.invalidate(true)
  }

  dismissGuide(): void {
    if (this.scenario.assistance === 'guided') this.hiddenCue = this.guideCue ?? null
    this.hint = undefined
    this.neutral()
    this.invalidate(true)
    const control = this.scenario.assistance === 'hint' ? this.nodes.hintButton : this.nodes.coachButton
    if (control) {
      control.hidden = false
      control.focus()
    }
  }

  openCoach(): void {
    this.hiddenCue = undefined
    this.neutral()
    this.invalidate(true)
  }

  toggleOverview(): void {
    if (this.state !== 'driving' || Math.abs(this.simulation.speed) > .03) return
    this.neutral()
    this.overview = !this.overview
    this.invalidate(true)
  }

  togglePrecision(): void {
    if (this.state !== 'driving') return
    this.controls.precisionToggle = !this.controls.precisionToggle
    this.requestFrame()
  }

  playReplay(): void {
    if ((this.state !== 'driving' && this.state !== 'paused' && this.state !== 'results' && this.state !== 'failed') || !this.canReplay) return
    const contact = this.simulation.lastContact!
    const { frames } = contact
    const duration = Math.max(0, frames.at(-1)!.time - frames[0].time)
    this.replaySeek = true
    this.replay = {
      frames, duration, area: replayArea(this.scenario.vehicle, contact), inset: 0,
      returnTo: this.state === 'driving' ? 'paused' : this.state,
      elapsed: this.settings.reducedMotion ? duration : 0, playing: !this.settings.reducedMotion && duration > 0,
    }
    this.setState('replay')
    this.measureReplayInset()
  }

  get replayPlayback(): ReplayPlayback | undefined {
    return this.replay
  }

  toggleReplay(): void {
    const replay = this.replay
    if (!replay || replay.duration <= 0) return
    replay.playing = !replay.playing
    if (replay.playing && replay.elapsed >= replay.duration) {
      replay.elapsed = 0
      this.replaySeek = true
    }
    replay.lastFrameAt = undefined
    this.events.playback(replay)
    this.invalidate()
  }

  scrubReplay(position: number): void {
    const replay = this.replay
    if (!replay || !Number.isFinite(position)) return
    replay.playing = false
    replay.elapsed = Math.max(0, Math.min(position, 1)) * replay.duration
    this.replaySeek = true
    this.events.playback(replay)
    this.invalidate()
  }

  finishReplay(): void {
    if (this.replay) this.setState(this.replay.returnTo)
  }

  dispose(): void {
    this.ready = false
    this.lifetime.abort()
    cancelAnimationFrame(this.frameId)
    window.clearTimeout(this.idleTimer)
    this.neutral()
    this.world.dispose()
  }

  private initialQuality(): Quality {
    return this.settings.graphics === 'auto' ? (touchMedia.matches ? 'low' : 'medium') : this.settings.graphics
  }

  private bindInputs(): void {
    const signal = this.lifetime.signal
    window.addEventListener('keydown', this.onKeyDown, { signal })
    window.addEventListener('keyup', event => {
      this.controls.release(event.code)
      if (this.state === 'driving' && this.controls.lookup(event.code, this.settings)) this.requestFrame()
    }, { signal })
    window.addEventListener('blur', () => this.pause(), { signal })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause()
    }, { signal })
    window.addEventListener('resize', this.measureViewport, { signal })
    window.visualViewport?.addEventListener('resize', this.measureViewport, { signal })
    touchMedia.addEventListener('change', this.measureViewport, { signal })
    const endTouch = (event: PointerEvent) => {
      if (!this.touchPads.delete(event.pointerId)) return
      this.controls.releasePointer(event.pointerId)
      this.requestFrame()
    }
    window.addEventListener('pointerup', endTouch, { signal })
    window.addEventListener('pointercancel', endTouch, { signal })
    this.host.addEventListener('lostpointercapture', endTouch, { signal })
    // A second finger can tap Pause or the turtle while a pedal is held.
    // Browsers may omit the native click for that finger.
    this.host.addEventListener('touchstart', event => {
      if (!this.touchPads.size || this.state !== 'driving' || this.viewport) return
      for (const touch of event.changedTouches) {
        const button = (touch.target as Element).closest<HTMLButtonElement>('button[data-action]:enabled')
        if (button) {
          this.auxiliaryTouches.set(touch.identifier, button)
          event.preventDefault()
        }
      }
    }, { signal, passive: false })
    this.host.addEventListener('touchend', event => {
      for (const touch of event.changedTouches) {
        const button = this.auxiliaryTouches.get(touch.identifier)
        if (!button) continue
        this.auxiliaryTouches.delete(touch.identifier)
        event.preventDefault()
        const releasedOver = document.elementFromPoint(touch.clientX, touch.clientY)
        if (releasedOver && button.contains(releasedOver)) button.click()
      }
    }, { signal, passive: false })
    this.host.addEventListener('touchcancel', event => {
      for (const touch of event.changedTouches) this.auxiliaryTouches.delete(touch.identifier)
    }, { signal })
    this.host.addEventListener('pointerdown', event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-hold]')
      if (!button || this.state !== 'driving' || this.viewport) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      event.preventDefault()
      const pad = button.parentElement!
      this.touchPads.set(event.pointerId, { pad, origin: button })
      button.setPointerCapture(event.pointerId)
      this.controls.pointer(event.pointerId, button.dataset.hold as Action)
      this.requestFrame()
    }, { signal })
    this.host.addEventListener('pointermove', event => {
      const contact = this.touchPads.get(event.pointerId)
      if (!contact || this.state !== 'driving' || this.viewport) return
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('button[data-hold]')
      const steering = contact.pad.classList.contains('touch-steering')
      const samePad = target && target.parentElement === contact.pad
      if (samePad && (steering || target === contact.origin || target.dataset.hold === 'brake')) {
        this.controls.pointer(event.pointerId, target.dataset.hold as Action)
      } else {
        this.controls.releasePointer(event.pointerId)
      }
      this.requestFrame()
    }, { signal })
    this.host.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.interruptGraphics()
    }, { capture: true, signal })
    this.host.addEventListener('webglcontextrestored', () => {
      if (this.state === 'restoring' && !this.world.contextLost) this.setState(this.stateAfterGraphicsRestore)
    }, { capture: true, signal })
  }

  private interruptGraphics(): void {
    if (this.state === 'restoring') return
    if (this.state === 'replay') this.stateAfterGraphicsRestore = this.replay?.returnTo ?? 'paused'
    else this.stateAfterGraphicsRestore = this.state === 'driving' ? 'paused' : this.state
    this.setState('restoring')
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || this.state !== 'driving' || this.viewport
      || document.querySelector('dialog[open]')) return
    const action = this.controls.lookup(event.code, this.settings)
    if (!action || (event.code === 'Space' && (event.target as HTMLElement).closest?.('button, a'))) return
    event.preventDefault()
    if (event.repeat) return
    if (action === 'pause') this.pause()
    else if (action === 'hint') this.hintAction()
    else {
      this.controls.press(event.code)
      this.requestFrame()
    }
  }

  private measureViewport = (): void => {
    const width = this.host.clientWidth || innerWidth
    const height = this.host.clientHeight || innerHeight
    const problem = viewportIssue(width, height)
    const wasCompact = this.host.classList.contains('compact-drive')
    // Short touch viewports put the header and controls closest to the driving surface.
    const compact = !problem && width <= 580 && height <= 340 && (touchMedia.matches || navigator.maxTouchPoints > 0)
    this.host.classList.toggle('compact-drive', compact)
    if (width !== this.viewportWidth || height !== this.viewportHeight || compact !== wasCompact) {
      this.viewportWidth = width
      this.viewportHeight = height
      this.compactFramingDirty ||= compact || wasCompact
      this.invalidate()
    }
    this.measureReplayInset()
    if (problem === this.viewport) {
      if (!this.touched && this.state === 'driving') this.invalidate()
      return
    }
    this.viewport = problem
    this.host.classList.toggle('viewport-unusable', !!this.viewport)
    if (problem && (this.state === 'driving' || this.state === 'replay')) this.pause()
    else if (this.ready) this.events.change()
  }

  private measureReplayInset(): void {
    if (!this.replay || !this.events.dockInset) return
    const inset = this.events.dockInset()
    if (inset === this.replay.inset) return
    this.replay.inset = inset
    this.invalidate()
  }

  private setState(state: SessionState): void {
    if (this.state === 'replay' && state !== 'replay') {
      this.replaySeek = true
      this.replay = undefined
    }
    this.state = state
    if (state !== 'results' && state !== 'failed') this.resultArea = undefined
    this.neutral()
    this.events.change()
    this.invalidate(true)
  }

  private neutral(): void {
    this.controls.clear()
    this.touchPads.clear()
    this.auxiliaryTouches.clear()
    this.simulation.halt()
    this.lastDriveInput = {}
    this.accumulator = 0
    this.previousPose = undefined
    this.audio.drive(0, false)
  }

  private invalidate(path = false): void {
    this.needsRepaint = true
    this.pathNeedsUpdate ||= path
    this.requestFrame()
  }

  private requestFrame(atRest = false): void {
    if (!this.ready) return
    if (this.waitingAtRest && !atRest) {
      window.clearTimeout(this.idleTimer)
      this.idleTimer = 0
      this.waitingAtRest = false
      // Fresh input starts now, even if it interrupted a stationary wait.
      this.time = performance.now()
    }
    if (!this.frameId) this.frameId = requestAnimationFrame(this.frame)
  }

  private frame = (now: number): void => {
    this.frameId = 0
    this.waitingAtRest = false
    const dt = this.time ? Math.max(0, Math.min(.08, (now - this.time) / 1000)) : 0
    this.time = now
    if (this.state === 'driving' && !this.viewport) this.updateDriving(dt, now)
    const pathDue = this.pathNeedsUpdate && now - this.lastPathAt >= 83
    const pose = this.simulation.pose
    const previous = this.state === 'driving' && !this.viewport && this.simulation.speed && this.previousPose
    const betweenSteps = previous && previous !== pose ? blendPose(previous, pose, this.accumulator / SIMULATION_DT) : undefined
    if (this.state !== 'restoring' && (this.needsRepaint || pathDue || this.replay?.playing || betweenSteps)) {
      this.draw(now, betweenSteps ?? pose)
      this.updateVehicleMarker()
      this.needsRepaint = false
    }
    if (this.state === 'driving') {
      const { forward, reverse, left, right } = this.lastDriveInput
      if (this.simulation.speed || this.simulation.steering || forward || reverse || left || right) {
        this.requestFrame()
      } else if (!this.frameId) {
        this.waitingAtRest = true
        this.idleTimer = window.setTimeout(() => {
          this.idleTimer = 0
          this.requestFrame(true)
        }, idleDelay)
      }
    } else if (this.replay?.playing) {
      this.requestFrame()
    } else {
      this.time = 0
    }
  }

  private updateDriving(dt: number, now: number): void {
    const sim = this.simulation
    const { pose, steering, stepIndex, speed } = sim
    const feedback = sim.feedback?.message
    const input = this.controls.getInput(this.settings)
    const inputChanged = !sameInput(input, this.lastDriveInput)
    this.lastDriveInput = input
    if (input.forward || input.reverse) {
      this.touched = true
      this.overview = false
    }
    this.accumulator += dt
    while (this.accumulator >= SIMULATION_DT && !sim.failed) {
      this.accumulator -= SIMULATION_DT
      this.previousPose = sim.pose
      sim.step(input)
    }
    if (inputChanged || sim.pose !== pose || sim.steering !== steering || sim.stepIndex !== stepIndex || sim.speed !== speed ||
      sim.feedback?.message !== feedback) this.invalidate(true)
    if (sim.contactCount > this.contactCount) {
      this.previousPose = undefined
      this.contactCount = sim.contactCount
      this.contactUntil = now + 4200
      this.audio.play('contact', sim.lastContact)
      this.invalidate()
    }
    const showingContact = now < this.contactUntil
    if (this.showingContact !== showingContact) {
      this.showingContact = showingContact
      this.invalidate()
    }
    if (sim.failed) {
      this.audio.play('failure')
      this.setState('failed')
    } else if (sim.complete) {
      this.audio.play('finish')
      this.events.finish(this)
      this.setState('results')
    } else if (sim.needsPhaseResume) {
      this.hint = undefined
      this.hiddenCue = undefined
      this.overview = false
      this.contactUntil = 0
      this.setState('phase')
    } else {
      this.audio.drive(sim.speed, true, this.scenario.mode, !!input.brake)
      if (sim.speed !== 0) this.samplePerformance(dt)
    }
  }

  private samplePerformance(dt: number): void {
    if (this.settings.graphics !== 'auto' || this.quality === 'low' || dt === 0) return
    this.perfElapsed += dt
    this.perfFrames++
    if (this.perfElapsed < 3) return
    this.perfWindows = this.perfElapsed / this.perfFrames > .033 ? this.perfWindows + 1 : 0
    this.perfElapsed = 0
    this.perfFrames = 0
    if (this.perfWindows < 2) return
    this.quality = 'low'
    this.world.setQuality('low', false)
    this.invalidate()
  }

  private draw(now: number, visiblePose: Pose): void {
    const sim = this.simulation
    if (this.hint && this.hint.step !== sim.stepIndex) this.hint = undefined
    this.guideCue = this.scenario.assistance === 'guided'
      ? pickCue(sim.phase.cues, sim.pose, sim.stepIndex, 'guided', sim.feedback?.kind)
      : undefined
    if (this.hiddenCue !== undefined && this.hiddenCue !== (this.guideCue ?? null)) this.hiddenCue = undefined
    const driving = this.state === 'driving' && !this.viewport
    const activeMove = driving ? this.navigation?.move(sim.phaseIndex, sim.stepIndex, sim.pose, sim.speed) : undefined
    const route = this.hiddenCue === undefined ? activeMove : undefined
    const guided = this.hiddenCue === undefined ? this.guideCue : undefined
    const cue = driving ? guided ?? this.hint?.cue : undefined
    const followUp = !guided && (this.hint?.count ?? 0) >= 2
    const predicts = cue && cue.preview !== 'off' && ((guided && !this.navigation) || followUp)
    if (!predicts) {
      this.cachedPath = undefined
      this.pathNeedsUpdate = false
    } else if (!this.cachedPath || (this.pathNeedsUpdate && now - this.lastPathAt >= 83)) {
      const moving = this.lastDriveInput.forward || this.lastDriveInput.reverse
      const direction = cue.preview
      const stationaryInput = direction ? {
        forward: direction === 'forward', reverse: direction === 'reverse',
        steer: sim.steering / this.scenario.vehicle.maxSteer, precision: true,
      } : undefined
      this.cachedPath = sim.predictSweep(moving ? { ...this.lastDriveInput, precision: true } : stationaryInput)
      this.lastPathAt = now
      this.pathNeedsUpdate = false
    }
    const contact = sim.lastContact
    const feedback = sim.feedback
    const replayFrame = this.replayFrame(now)
    const recentContact = this.state !== 'results' && contact?.phase === sim.phaseIndex && (now < this.contactUntil || this.state === 'failed')
    const contactPoint = contact && (replayFrame || recentContact) ? contact.point : undefined
    const step = this.state === 'results' ? Math.min(sim.stepIndex, sim.phase.goals.length - 1) : sim.stepIndex
    const bayIssue = this.touched && !contactPoint && this.state === 'driving' && Math.abs(sim.speed) < .03 &&
      (feedback?.kind === 'outside-goal' || feedback?.kind === 'turn-boundary') ? feedback.point : undefined
    this.updateGuide(cue, !!guided, followUp, route)
    this.updateHud(now)
    const compactHud = this.compactFramingDirty && this.state === 'driving' && !this.viewport && !this.overview
      ? this.host.classList.contains('compact-drive') ? this.hudObstacles() : []
      : undefined
    if (compactHud) this.compactFramingDirty = false
    const frameResult = (this.state === 'results' || this.state === 'failed') && !this.viewport && this.viewportHeight <= 420
    const framingArea = frameResult ? (this.resultArea ??= outcomeArea(sim)) : this.replay?.area
    this.world.render({
      pose: replayFrame?.pose ?? visiblePose, steering: replayFrame?.steering ?? sim.steering,
      phase: replayFrame ? contact?.phase : sim.phaseIndex,
      step: replayFrame ? contact?.step : step,
      braking: replayFrame?.braking ?? !!this.lastDriveInput.brake,
      discontinuous: this.replaySeek,
    }, {
      focus: cue?.focus, path: this.cachedPath, route,
      contact: contactPoint, bayIssue, framingArea,
      dockInset: frameResult ? this.events.dockInset?.() : this.replay?.inset,
      overview: this.overview, compactHud,
      highContrast: this.settings.highContrast,
      reducedMotion: this.settings.reducedMotion,
    })
    this.replaySeek = false
  }

  private replayFrame(now: number): ReplayFrame | undefined {
    const replay = this.replay
    if (!replay) return undefined
    if (replay.playing) {
      const dt = now - (replay.lastFrameAt ?? now)
      replay.elapsed = Math.min(replay.duration, replay.elapsed + dt / 2000)
      replay.lastFrameAt = now
      if (replay.elapsed >= replay.duration) replay.playing = false
      this.events.playback(replay)
    }
    const target = replay.frames[0].time + replay.elapsed
    return replay.frames.find(frame => frame.time >= target) ?? replay.frames.at(-1)
  }

  private updateGuide(cue: Cue | undefined, guided: boolean, followUp: boolean, route?: GuidedMove): void {
    const { guide, guideTitle, guideGear, guideCopy, coachButton, hintButton } = this.nodes
    guide.hidden = !cue && !route
    if (route || cue) {
      guideGear.hidden = !route
      if (route) this.setText(guideGear, route.segment.direction === 'forward' ? 'Forward' : 'Reverse')
      this.setText(guideTitle, route ? steeringText[route.steering.action] : guided ? 'Coach' : followUp ? 'Next move' : 'Hint')
      this.setText(guideCopy, cue ? (followUp ? cue.followUp ?? cue.text : cue.text) : 'Follow the arrows on the dashed line.')
    }
    if (coachButton) coachButton.hidden = this.state !== 'driving' || this.hiddenCue === undefined
    this.setPressed(hintButton, !!cue && !guided)
  }

  private updateVehicleMarker(): void {
    const marker = this.nodes.vehicleMarker
    if (this.state !== 'driving' || this.viewport || this.touched || this.scenario.assistance === 'guided') {
      marker.hidden = true
      return
    }
    const { x, y } = this.world.projectPoint(this.simulation.pose, this.scenario.vehicle.height)
    const occupied = this.hudObstacles()
    const covered = (left: number, top: number, right: number, bottom: number) => occupied.some(rect =>
      left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top)
    if (covered(x - 1, y - 1, x + 1, y + 1)) {
      marker.hidden = true
      return
    }
    marker.hidden = false
    const w = marker.offsetWidth
    const h = marker.offsetHeight
    const candidates = [
      { side: 'above', left: x - w / 2, top: y - h - 5 },
      { side: 'below', left: x - w / 2, top: y + 5 },
      { side: 'right', left: x + 5, top: y - h / 2 },
      { side: 'left', left: x - w - 5, top: y - h / 2 },
    ]
    const placement = candidates.find(({ left, top }) => left >= 4 && top >= 4 &&
      left + w <= this.host.clientWidth - 4 && top + h <= this.host.clientHeight - 4 &&
      !covered(left - 2, top - 2, left + w + 2, top + h + 2))
    marker.hidden = !placement
    if (placement) {
      marker.dataset.side = placement.side
      marker.style.left = `${Math.round(placement.left)}px`
      marker.style.top = `${Math.round(placement.top)}px`
    }
  }

  private hudObstacles(): DOMRect[] {
    return Array.from(this.nodes.hudObstacles, element => element.getBoundingClientRect()).filter(rect => rect.width && rect.height)
  }

  private updateHud(now: number): void {
    const sim = this.simulation
    if (this.goalLabel !== this.shownGoal) {
      this.shownGoal = this.goalLabel
      this.nodes.goal.textContent = this.shownGoal
    }
    const showContact = this.canReplay && sim.lastContact?.phase === sim.phaseIndex && now < this.contactUntil && this.state === 'driving'
    const goals = sim.phase.goals.length
    const phases = this.scenario.phases.length
    let step = ''
    if (phases > 1) step = 'Part ' + (sim.phaseIndex + 1) + '/' + phases
    if (goals > 1) step += (step ? ' · ' : '') + (Math.min(sim.stepIndex + 1, goals) + '/' + goals)
    this.setText(this.nodes.objectiveStep, step)
    const notice = !this.touched || (sim.feedback?.kind === 'contact' && showContact) ? '' : sim.feedback?.message ?? ''
    this.nodes.status.classList.toggle('hud-status--contact', sim.feedback?.kind === 'contact')
    if (this.shownFeedback !== notice) {
      this.shownFeedback = notice
      this.nodes.status.textContent = notice
    }
    this.nodes.contact.hidden = !showContact
    if (showContact) this.setText(this.nodes.contactText, sim.lastContact?.message ?? 'Vehicle made contact')
    this.setText(this.nodes.speed, `${Math.round(Math.abs(sim.speed) * 3.6)} km/h`)
    this.nodes.precision.hidden = !this.lastDriveInput.precision || !!this.lastDriveInput.brake
    this.nodes.brake.hidden = !this.lastDriveInput.brake
    const gear = Math.abs(sim.speed) < .015 ? 'neutral' : sim.speed < 0 ? 'reverse' : 'forward'
    const { transmission, gears, holds, slowButton, overviewButton } = this.nodes
    const motion = gear === 'neutral' ? 'Stopped' : gear === 'reverse' ? 'Reversing' : 'Moving forward'
    if (transmission?.getAttribute('aria-label') !== motion) transmission?.setAttribute('aria-label', motion)
    for (const node of gears) node.classList.toggle('is-active', node.dataset.gear === gear)
    for (const { button, action } of holds) button.classList.toggle('is-held', !!this.lastDriveInput[action])
    this.setPressed(slowButton, this.controls.precisionToggle)
    const overviewDisabled = Math.abs(sim.speed) > .03
    if (overviewButton && overviewButton.disabled !== overviewDisabled) overviewButton.disabled = overviewDisabled
    this.setPressed(overviewButton, this.overview)
  }

  private setPressed(node: HTMLButtonElement | null, value: boolean): void {
    const pressed = String(value)
    if (node && node.getAttribute('aria-pressed') !== pressed) node.setAttribute('aria-pressed', pressed)
  }

  private setText(node: HTMLElement, text: string): void {
    if (node.textContent !== text) node.textContent = text
  }
}
