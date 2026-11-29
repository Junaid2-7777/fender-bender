import { Controls } from './controls'
import type { DrivingInput } from './controls'
import { GameAudio } from './audio'
import { displayKey } from './settings'
import type { Action, Settings } from './settings'
import type { Cue, Point, Rectangle, Scenario } from './scenario-types'
import { DrivingSimulation, SIMULATION_DT } from './simulation'
import type { ReplayFrame, SweepSample } from './simulation'
import { GameWorld } from './world/game-world'

type SessionState = 'brief' | 'driving' | 'paused' | 'phase' | 'results' | 'replay' | 'restoring'
type Quality = 'low' | 'medium' | 'high'

function distanceToZone(point: Point, zone: Rectangle): number {
  const x = point.x - zone.x
  const z = point.z - zone.z
  const angle = zone.yaw ?? 0
  const across = Math.cos(angle) * x - Math.sin(angle) * z
  const along = Math.sin(angle) * x + Math.cos(angle) * z
  return Math.hypot(Math.max(Math.abs(across) - zone.width / 2, 0), Math.max(Math.abs(along) - zone.length / 2, 0))
}

const touchMedia = window.matchMedia('(any-pointer: coarse)')

export class GameSession {
  readonly simulation: DrivingSimulation
  readonly controls = new Controls()
  state: SessionState = 'brief'
  viewport: 'portrait' | 'small' | '' = ''
  touched = false
  quality: Quality
  private readonly world: GameWorld
  private readonly lifetime = new AbortController()
  private frameId = 0
  private needsRepaint = true
  private time = 0
  private accumulator = 0
  private lastDriveInput: DrivingInput = {}
  private overview = false
  private guideCue?: Cue
  private hiddenCue?: Cue
  private hint?: { cue: Cue; count: number; pose: Point }
  private cachedPath?: SweepSample[]
  private lastPathAt = 0
  private shownGoal = ''
  private shownFeedback = ''
  private contactCount = 0
  private contactUntil = 0
  private contactPhase = -1
  private replay?: { frames: ReplayFrame[]; start: number }
  private perfElapsed = 0
  private perfFrames = 0
  private perfWindows = 0
  private settings: Settings
  private readonly nodes: {
    goal: HTMLElement
    status: HTMLElement
    guide: HTMLElement
    guideTitle: HTMLElement
    guideCopy: HTMLElement
    contact: HTMLElement
    contactText: HTMLElement
    speed: HTMLElement
    precision: HTMLElement
    brake: HTMLElement
  }

  constructor(
    readonly scenario: Scenario,
    readonly host: HTMLElement,
    settings: Settings,
    private readonly audio: GameAudio,
    private readonly events: { change: () => void; finish: (session: GameSession) => void },
  ) {
    this.settings = settings
    this.quality = this.initialQuality()
    this.simulation = new DrivingSimulation(scenario)
    const get = (selector: string) => host.querySelector<HTMLElement>(selector)!
    this.nodes = {
      goal: get('#hud-goal'), status: get('#hud-status'), guide: get('#guide'),
      guideTitle: get('#guide-title'), guideCopy: get('#guide-copy'), contact: get('#contact'),
      contactText: get('#contact-text'), speed: get('#speed'), precision: get('#precision-status'), brake: get('#brake-status'),
    }
    this.world = new GameWorld(get('#world'))
    this.world.setQuality(this.quality)
    this.refreshSettings(settings)
    this.measureViewport()
  }

  async load(signal: AbortSignal, onProgress: (fraction: number) => void): Promise<void> {
    await this.world.load(this.scenario, { signal, onProgress })
    signal.throwIfAborted()
    this.bindInputs()
    this.measureViewport()
    this.frameId = requestAnimationFrame(this.frame)
  }

  get goalLabel(): string {
    return this.simulation.goal?.label || this.scenario.objective
  }

  get canReplay(): boolean {
    return this.contactPhase === this.simulation.phaseIndex && (this.simulation.lastContact?.frames.length ?? 0) > 0
  }

  refreshSettings(settings: Settings): void {
    const graphicsChanged = settings.graphics !== this.settings.graphics
    this.settings = settings
    this.needsRepaint = true
    if (graphicsChanged) {
      this.quality = this.initialQuality()
      this.world.setQuality(this.quality)
      this.perfElapsed = 0
      this.perfFrames = 0
      this.perfWindows = 0
    }
    const keyOrder: Action[] = ['left', 'right', 'forward', 'reverse', 'brake']
    this.host.querySelectorAll<HTMLElement>('.key-help kbd').forEach((node, index) => {
      node.textContent = displayKey(settings.keys[keyOrder[index]])
    })
  }

  start(): void {
    if (this.viewport || this.state === 'restoring') return
    this.simulation.resumePhase()
    this.replay = undefined
    this.setState('driving')
  }

  pause(): void {
    if (this.state === 'driving' || this.state === 'replay') {
      this.replay = undefined
      this.setState('paused')
    }
  }

  restart(checkpoint = false): void {
    if (checkpoint) {
      if (!this.simulation.restartCheckpoint()) return
    } else {
      this.simulation.restart()
      this.touched = false
      this.contactPhase = -1
      this.controls.precisionToggle = false
    }
    this.contactCount = this.simulation.contactCount
    this.contactUntil = 0
    this.guideCue = undefined
    this.hiddenCue = undefined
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
    const cue = this.pickCue(this.simulation.phase.hints, false)
    if (!cue) return
    const repeat = this.hint?.cue === cue && Math.hypot(pose.x - this.hint.pose.x, pose.z - this.hint.pose.z) < 1.1
    this.hint = { cue, count: repeat ? this.hint!.count + 1 : 1, pose: { x: pose.x, z: pose.z } }
    this.simulation.recordHint()
  }

  dismissGuide(): void {
    if (this.scenario.assistance === 'guided') this.hiddenCue = this.guideCue
    this.hint = undefined
    this.neutral()
    const control = this.host.querySelector<HTMLButtonElement>(this.scenario.assistance === 'hint' ? '#hint-button' : '#coach-button')
    if (control) {
      control.hidden = false
      control.focus()
    }
  }

  openCoach(): void {
    this.hiddenCue = undefined
    this.neutral()
  }

  toggleOverview(): void {
    if (this.state !== 'driving' || Math.abs(this.simulation.speed) > .03) return
    this.neutral()
    this.overview = !this.overview
  }

  togglePrecision(): void {
    if (this.state === 'driving') this.controls.precisionToggle = !this.controls.precisionToggle
  }

  playReplay(): void {
    if ((this.state !== 'driving' && this.state !== 'paused') || !this.canReplay) return
    this.replay = { frames: this.simulation.lastContact!.frames, start: performance.now() }
    this.setState('replay')
  }

  finishReplay(): void {
    this.replay = undefined
    this.setState('paused')
  }

  dispose(): void {
    this.lifetime.abort()
    cancelAnimationFrame(this.frameId)
    this.neutral()
    this.world.dispose()
  }

  private initialQuality(): Quality {
    return this.settings.graphics === 'auto' ? (touchMedia.matches ? 'low' : 'medium') : this.settings.graphics
  }

  private bindInputs(): void {
    const signal = this.lifetime.signal
    window.addEventListener('keydown', this.onKeyDown, { signal })
    window.addEventListener('keyup', event => this.controls.release(event.code), { signal })
    window.addEventListener('blur', () => this.pause(), { signal })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause()
    }, { signal })
    window.addEventListener('resize', this.measureViewport, { signal })
    window.visualViewport?.addEventListener('resize', this.measureViewport, { signal })
    window.addEventListener('pointerup', event => this.controls.releasePointer(event.pointerId), { signal })
    window.addEventListener('pointercancel', event => this.controls.releasePointer(event.pointerId), { signal })
    this.host.addEventListener('lostpointercapture', event => this.controls.releasePointer(event.pointerId), { signal })
    this.host.addEventListener('pointerdown', event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-hold]')
      if (!button || this.state !== 'driving' || this.viewport) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      this.controls.pointer(event.pointerId, button.dataset.hold as Action)
    }, { signal })
    this.host.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.setState('restoring')
    }, { capture: true, signal })
    this.host.addEventListener('webglcontextrestored', () => {
      if (this.state === 'restoring') this.setState('paused')
    }, { capture: true, signal })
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
    else this.controls.press(event.code)
  }

  private measureViewport = (): void => {
    const width = this.host.clientWidth || innerWidth
    const height = this.host.clientHeight || innerHeight
    const problem = width <= height ? 'portrait' : width < 480 || height < 250 ? 'small' : ''
    if (problem === this.viewport) return
    this.viewport = problem
    this.host.classList.toggle('viewport-unusable', !!this.viewport)
    if (problem && (this.state === 'driving' || this.state === 'replay')) this.pause()
    else if (this.frameId) this.events.change()
  }

  private setState(state: SessionState): void {
    this.state = state
    this.needsRepaint = true
    this.neutral()
    this.events.change()
  }

  private neutral(): void {
    this.controls.clear()
    this.simulation.halt()
    this.lastDriveInput = {}
    this.accumulator = 0
    this.audio.drive(0, false)
  }

  private frame = (now: number): void => {
    this.frameId = requestAnimationFrame(this.frame)
    const dt = this.time ? Math.min(.08, (now - this.time) / 1000) : 0
    this.time = now
    if (this.state === 'driving' && !this.viewport) this.updateDriving(dt, now)
    if (this.state !== 'restoring' && (this.needsRepaint || this.state === 'driving' || this.state === 'replay')) {
      this.draw(now)
      this.updateHud(now)
      this.needsRepaint = false
    }
  }

  private updateDriving(dt: number, now: number): void {
    const input = this.controls.getInput(this.settings)
    this.lastDriveInput = input
    if (input.forward || input.reverse) {
      this.touched = true
      this.overview = false
    }
    this.accumulator += dt
    while (this.accumulator >= SIMULATION_DT) {
      this.accumulator -= SIMULATION_DT
      this.simulation.step(input)
    }
    if (this.simulation.contactCount > this.contactCount) {
      this.contactCount = this.simulation.contactCount
      this.contactPhase = this.simulation.phaseIndex
      this.contactUntil = now + 4200
      this.audio.play('contact')
    }
    if (this.simulation.complete) {
      this.audio.play('finish')
      this.events.finish(this)
      this.setState('results')
    } else if (this.simulation.needsPhaseResume) {
      this.hint = undefined
      this.hiddenCue = undefined
      this.overview = false
      this.setState('phase')
    } else {
      this.audio.drive(this.simulation.speed, true)
      this.samplePerformance(dt)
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
    this.world.setQuality('low')
  }

  private pickCue(cues: Cue[], guided: boolean): Cue | undefined {
    const available = cues.filter(cue => cue.step === undefined || cue.step === this.simulation.stepIndex)
    const pose = this.simulation.pose
    const zoned = available.filter(cue => cue.near || (!guided && cue.focus))
    const closest = zoned.map(cue => {
      const zone = (cue.near || cue.focus)!
      return { cue, distance: distanceToZone(pose, zone), size: zone.width * zone.length }
    }).sort((a, b) => a.distance - b.distance || a.size - b.size)
    return closest.find(item => item.distance < (guided ? .03 : 2))?.cue
      ?? available.find(cue => !cue.near) ?? closest[0]?.cue
  }

  private draw(now: number): void {
    const sim = this.simulation
    this.guideCue = this.scenario.assistance === 'guided' ? this.pickCue(sim.phase.cues, true) : undefined
    const guided = this.guideCue && this.guideCue !== this.hiddenCue ? this.guideCue : undefined
    const cue = this.state === 'driving' ? guided || this.hint?.cue : undefined
    const predicts = cue && (guided || (this.hint?.count ?? 0) >= 2)
    if (!predicts) this.cachedPath = undefined
    else if (now - this.lastPathAt > 83) {
      const moving = this.lastDriveInput.forward || this.lastDriveInput.reverse
      this.cachedPath = sim.predictSweep(moving ? { ...this.lastDriveInput, precision: true } : undefined)
      this.lastPathAt = now
    }
    const contact = sim.lastContact
    const replayFrame = this.replayFrame(now)
    this.world.render({
      pose: replayFrame?.pose ?? sim.pose, steering: replayFrame?.steering ?? sim.steering,
      phase: sim.phaseIndex, step: sim.stepIndex,
    }, {
      focus: cue?.focus, path: this.cachedPath,
      contact: contact && (now < this.contactUntil || this.state === 'replay') ? contact.point : undefined,
      overview: this.overview,
      highContrast: this.settings.highContrast,
      reducedMotion: this.settings.reducedMotion,
    })
    this.updateGuide(cue, !!guided)
  }

  private replayFrame(now: number): ReplayFrame | undefined {
    if (!this.replay || this.replay.frames.length === 0) return undefined
    const last = this.replay.frames.at(-1)!
    if (this.settings.reducedMotion) return last
    const first = this.replay.frames[0]
    const elapsed = Math.min(last.time - first.time, (now - this.replay.start) / 1900)
    return this.replay.frames.find(frame => frame.time >= first.time + elapsed) ?? last
  }

  private updateGuide(cue: Cue | undefined, guided: boolean): void {
    const { guide, guideTitle, guideCopy } = this.nodes
    guide.hidden = !cue
    if (cue) {
      this.setText(guideTitle, guided ? 'Coach' : 'Hint')
      this.setText(guideCopy, cue.text)
    }
    const coachButton = this.host.querySelector<HTMLElement>('#coach-button')
    if (coachButton) coachButton.hidden = this.state !== 'driving' || !this.hiddenCue || this.hiddenCue !== this.guideCue
    this.host.querySelector('#hint-button')?.setAttribute('aria-pressed', String(!!cue && !guided))
  }

  private updateHud(now: number): void {
    const sim = this.simulation
    if (this.goalLabel !== this.shownGoal) {
      this.shownGoal = this.goalLabel
      this.nodes.goal.textContent = this.shownGoal
    }
    const notice = sim.feedback?.kind === 'contact' ? '' : sim.feedback?.message ?? ''
    if (this.shownFeedback !== notice) {
      this.shownFeedback = notice
      this.nodes.status.textContent = notice
    }
    this.nodes.contact.hidden = !(this.canReplay && now <= this.contactUntil && this.state === 'driving')
    if (!this.nodes.contact.hidden) {
      this.setText(this.nodes.contactText, sim.lastContact?.part === 'trailer' ? 'Trailer made contact' : 'Vehicle made contact')
    }
    this.setText(this.nodes.speed, `${Math.round(Math.abs(sim.speed) * 3.6)} km/h`)
    this.nodes.precision.hidden = !this.lastDriveInput.precision || !!this.lastDriveInput.brake
    this.nodes.brake.hidden = !this.lastDriveInput.brake
    const gear = Math.abs(sim.speed) < .015 ? 'neutral' : sim.speed < 0 ? 'reverse' : 'forward'
    this.host.querySelectorAll<HTMLElement>('[data-gear]').forEach(node => {
      node.classList.toggle('is-active', node.dataset.gear === gear)
    })
    this.host.querySelectorAll<HTMLElement>('[data-hold]').forEach(node => {
      node.classList.toggle('is-held', this.controls.active(node.dataset.hold as Action, this.settings))
    })
    this.host.querySelector('[data-action="precision"]')?.setAttribute('aria-pressed', String(this.controls.precisionToggle))
    const overview = this.host.querySelector<HTMLButtonElement>('#overview-button')
    if (overview) {
      overview.disabled = Math.abs(sim.speed) > .03
      overview.setAttribute('aria-pressed', String(this.overview))
    }
  }

  private setText(node: HTMLElement, text: string): void {
    if (node.textContent !== text) node.textContent = text
  }
}
