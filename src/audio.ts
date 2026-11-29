import type { Obstacle, VehicleClass } from './scenario-types'
import type { Settings } from './settings'

type Channel = 'music' | 'effects' | 'ui'
type Cue = 'click' | 'contact' | 'finish' | 'failure'
type Effect = 'brake' | 'shift' | 'curb' | 'wall' | 'metal' | 'body'
type Clip = Exclude<Cue, 'contact'> | Effect | VehicleClass | 'road' | 'music'
type LoopSlot = 'music' | 'engine' | 'road'

interface Impact {
  obstacleStyle: Obstacle['style'] | 'boundary'
  impactSpeed: number
}

interface Loop {
  clip: Clip
  source?: AudioBufferSourceNode
  gain?: GainNode
}

const impactClips: Partial<Record<Impact['obstacleStyle'], Effect>> = {
  roof: 'metal',
  bollard: 'metal',
  gate: 'metal',
  curb: 'curb',
  island: 'curb',
  planter: 'curb',
  wall: 'wall',
  building: 'wall',
  barrier: 'wall',
  boundary: 'wall',
}

const drivingClips = ['brake', 'shift', 'curb', 'wall', 'metal', 'body'] as const
const throttleRate: Record<VehicleClass, number> = { car: .145, suv: .128, truck: .098 }
// The recordings wrap across both padding regions so the MP3 codec sees the loop seam.
const loopPadding = .05

export class GameAudio {
  private context?: AudioContext
  private output?: GainNode
  private buses?: Record<Channel, GainNode>
  private clips = new Map<Clip, Promise<AudioBuffer | undefined>>()
  private loops = new Map<LoopSlot, Loop>()
  private speed = 0
  private mode?: VehicleClass
  private braking = false
  private direction = 0
  private lastContact = -Infinity

  constructor(private settings: Settings) {}

  unlock(): void {
    const { mute, music, effects, ui } = this.settings
    if (document.hidden || mute || !(music || effects || ui) || typeof AudioContext !== 'function') return
    try {
      if (!this.context) this.createGraph()
      if (!this.context) return
      if (this.context.state === 'suspended' || this.context.state === 'interrupted') {
        void this.context.resume().catch(() => {})
      }
      this.syncLoops()
    } catch {
      // The game remains playable on browsers without audio.
    }
  }

  update(settings: Settings): void {
    this.settings = settings
    this.syncLevels()
    this.syncLoops()
  }

  drive(speed: number, enabled: boolean, mode?: VehicleClass, braking = false): void {
    const nextMode = enabled ? mode ?? this.mode ?? 'car' : undefined
    const moving = Math.abs(speed) > .27
    if (nextMode && this.mode === nextMode) {
      if (braking && !this.braking && (moving || Math.abs(this.speed) > .27)) {
        this.oneShot('brake', 'effects', .44)
      }
      if (moving && Math.sign(speed) !== this.direction) {
        if (speed < 0 || this.direction < 0) this.oneShot('shift', 'effects', .28)
        this.direction = Math.sign(speed)
      }
    } else {
      this.direction = moving && nextMode ? Math.sign(speed) : 0
    }
    this.braking = braking && !!nextMode
    const modeChanged = nextMode !== this.mode
    if (!modeChanged && Math.abs(this.speed - speed) < .045 && moving === (Math.abs(this.speed) > .27)) return
    this.speed = speed
    this.mode = nextMode
    if (modeChanged) {
      this.lastContact = -Infinity
      this.syncLevels()
      this.syncLoops()
    }
    this.tuneDriving()
  }

  play(kind: Cue, impact?: Impact): void {
    if (kind === 'contact') {
      const at = performance.now()
      if (at - this.lastContact < 105) return
      this.lastContact = at
      const clip = impact ? impactClips[impact.obstacleStyle] ?? 'body' : 'body'
      const strength = .48 + .125 * Math.min(impact?.impactSpeed ?? 1, 4)
      this.oneShot(clip, 'effects', strength)
    } else {
      const volume = kind === 'finish' ? .85 : .47
      this.oneShot(kind, 'ui', volume)
    }
  }

  private createGraph(): void {
    const context = new AudioContext()
    const output = context.createGain()
    const buses = { music: context.createGain(), effects: context.createGain(), ui: context.createGain() }

    for (const bus of Object.values(buses)) bus.connect(output)
    output.connect(context.destination)
    this.context = context
    this.output = output
    this.buses = buses
    this.syncLevels(true)
    context.addEventListener('statechange', () => this.syncLoops())
    document.addEventListener('visibilitychange', () => {
      this.syncLevels()
      this.syncLoops()
    })
  }

  private syncLevels(immediate = false): void {
    const { settings, context, buses, output } = this
    if (!context || !buses || !output) return
    const at = context.currentTime
    const setLevel = (param: AudioParam, volume: number, time: number) => {
      param.cancelScheduledValues(at)
      if (immediate) param.value = volume
      else param.setTargetAtTime(volume, at, time)
    }
    setLevel(output.gain, settings.mute || document.hidden ? 0 : .8, .02)
    setLevel(buses.music.gain, settings.music * (this.mode ? .3 : .55), .12)
    setLevel(buses.effects.gain, settings.effects, .025)
    setLevel(buses.ui.gain, settings.ui, .025)
  }

  private canPlay(channel: Channel): boolean {
    return !!this.settings[channel] && !this.settings.mute && !document.hidden
  }

  private sample(clip: Clip): Promise<AudioBuffer | undefined> {
    const context = this.context
    if (!context) return Promise.resolve(undefined)
    let pending = this.clips.get(clip)
    if (!pending) {
      pending = fetch(`${import.meta.env.BASE_URL}audio/${clip}.mp3`)
        .then((response) => {
          if (!response.ok) throw new Error('Sound is unavailable')
          return response.arrayBuffer()
        })
        .then((bytes) => context.decodeAudioData(bytes))
        .catch(() => {
          this.clips.delete(clip)
          return undefined
        })
      this.clips.set(clip, pending)
    }
    return pending
  }

  private oneShot(clip: Clip, channel: Channel, volume: number): void {
    const { context, buses } = this
    if (!context || !buses || !this.canPlay(channel)) return
    const triggered = performance.now()
    void this.sample(clip).then((buffer) => {
      if (!buffer || context.state !== 'running' || !this.canPlay(channel) || performance.now() - triggered > 440) return
      const source = context.createBufferSource()
      const gain = context.createGain()
      source.buffer = buffer
      gain.gain.value = volume
      source.connect(gain).connect(buses[channel])
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
      }
      source.start()
    })
  }

  private syncLoops(): void {
    const running = this.context?.state === 'running'
    const engine = running && this.canPlay('effects') ? this.mode : undefined
    this.setLoop('music', running && this.canPlay('music') ? 'music' : undefined)
    this.setLoop('engine', engine)
    this.setLoop('road', engine ? 'road' : undefined)
    if (!running || !this.mode) return
    if (this.canPlay('ui')) {
      void this.sample('finish')
      void this.sample('failure')
    }
    if (engine) for (const clip of drivingClips) void this.sample(clip)
  }

  private setLoop(slot: LoopSlot, clip?: Clip): void {
    const { context, buses } = this
    if (!context || !buses) return
    const previous = this.loops.get(slot)
    if (previous?.clip === clip) return
    this.loops.delete(slot)
    if (previous?.source && previous.gain) {
      const at = context.currentTime
      previous.gain.gain.cancelScheduledValues(at)
      previous.gain.gain.setTargetAtTime(0, at, .028)
      previous.source.stop(at + .12)
    }
    if (!clip) return

    const next: Loop = { clip }
    this.loops.set(slot, next)
    void this.sample(clip).then((buffer) => {
      if (this.loops.get(slot) !== next || context.state !== 'running') return
      if (!buffer) {
        this.loops.delete(slot)
        return
      }
      const source = context.createBufferSource()
      const gain = context.createGain()
      source.buffer = buffer
      source.loop = true
      source.loopStart = loopPadding
      source.loopEnd = buffer.duration - loopPadding
      gain.gain.value = 0
      source.connect(gain).connect(slot === 'music' ? buses.music : buses.effects)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
      }
      next.source = source
      next.gain = gain
      if (slot === 'music') gain.gain.setTargetAtTime(.76, context.currentTime, .23)
      else this.tuneDriving()
      source.start(0, loopPadding)
    })
  }

  private tuneDriving(): void {
    const at = this.context?.currentTime
    if (at === undefined || !this.mode) return

    const pace = Math.min(5, Math.abs(this.speed))
    const reversing = this.speed < -.27
    const engine = this.loops.get('engine')
    const road = this.loops.get('road')
    engine?.source?.playbackRate.setTargetAtTime(1 + pace * throttleRate[this.mode] * (reversing ? .72 : 1), at, .1)
    engine?.gain?.gain.setTargetAtTime(.28 + pace * .063, at, .09)
    road?.source?.playbackRate.setTargetAtTime(.8 + pace * .09, at, .11)
    road?.gain?.gain.setTargetAtTime(pace * (reversing ? .083 : .072), at, .095)
  }
}
