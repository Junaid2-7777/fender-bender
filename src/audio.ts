import type { Obstacle, VehicleClass } from './scenario-types'
import type { Settings } from './settings'

const beatSeconds = .73
const phrase = [
  { bass: 45, chord: [57, 60, 64, 67], answer: [72, 69] },
  { bass: 41, chord: [57, 60, 64, 65], answer: [67, 64] },
  { bass: 48, chord: [55, 59, 62, 64], answer: [67, 71] },
  { bass: 43, chord: [55, 57, 62, 67], answer: [69, 62] },
  { bass: 45, chord: [57, 60, 64, 67], answer: [76, 72] },
  { bass: 50, chord: [57, 60, 64, 65], answer: [69, 65] },
  { bass: 41, chord: [57, 60, 64, 65], answer: [64, 60] },
  { bass: 43, chord: [55, 59, 62, 65], answer: [62, 59] },
]
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12)
const enginePitch: Record<VehicleClass, number> = { car: 47, suv: 40, truck: 32 }

interface Impact {
  obstacleStyle: Obstacle['style'] | 'boundary'
  impactSpeed: number
}

export class GameAudio {
  private context?: AudioContext
  private output?: GainNode
  private music?: GainNode
  private effects?: GainNode
  private ui?: GainNode
  private engine?: OscillatorNode
  private engineTone?: BiquadFilterNode
  private engineLevel?: GainNode
  private grit?: AudioBuffer
  private pulse?: number
  private beat = 0
  private nextBeat?: number
  private speed = 0
  private mode?: VehicleClass
  private driving = false

  constructor(private settings: Settings) {}

  unlock(): void {
    try {
      if (!this.context) this.createGraph()
      if (this.context?.state === 'suspended') void this.context.resume().catch(() => {})
    } catch {
      // Audio availability is independent of driving.
    }
  }

  update(settings: Settings): void {
    this.settings = settings
    const at = this.context?.currentTime ?? 0
    this.output?.gain.setTargetAtTime(settings.mute ? 0 : .6, at, .035)
    this.music?.gain.setTargetAtTime(settings.music * (this.driving ? .72 : 1), at, .12)
    this.effects?.gain.setTargetAtTime(settings.effects, at, .03)
    this.ui?.gain.setTargetAtTime(settings.ui, at, .03)
  }

  drive(speed: number, enabled: boolean, mode?: VehicleClass): void {
    if (!this.context || !this.engine || !this.engineLevel || !this.engineTone) return
    const stateChanged = enabled !== this.driving || mode !== this.mode
    if (!stateChanged && Math.abs(this.speed - speed) < .045) return
    this.driving = enabled
    this.speed = speed
    this.mode = mode
    const at = this.context.currentTime
    const pace = Math.abs(speed)
    const idle = enginePitch[mode ?? 'car']
    this.engine.frequency.setTargetAtTime(idle + pace * (speed < 0 ? 7 : 11), at, .08)
    this.engineTone.frequency.setTargetAtTime(122 + pace * 25, at, .09)
    this.engineLevel.gain.setTargetAtTime(enabled ? .005 + Math.min(pace, 4) * .007 : 0, at, .07)
    if (stateChanged) this.music?.gain.setTargetAtTime(this.settings.music * (enabled ? .72 : 1), at, .17)
  }

  play(kind: 'click' | 'contact' | 'finish', impact?: Impact): void {
    const { context, effects, ui } = this
    if (!context || !ui || !effects || context.state !== 'running' || this.settings.mute) return
    const start = context.currentTime + .006
    if (kind === 'contact') {
      const hard = impact?.obstacleStyle === 'wall' || impact?.obstacleStyle === 'building' || impact?.obstacleStyle === 'roof'
      const tire = impact?.obstacleStyle === 'curb' || impact?.obstacleStyle === 'island'
      const strength = .45 + Math.min(impact?.impactSpeed ?? 1, 4) * .18
      this.tone(effects, hard ? 118 : 80, start, tire ? .12 : .17, .14 * strength, 'triangle', 45)
      this.brush(effects, start, tire ? .135 : .084, hard ? 980 : tire ? 420 : 675, strength * .11)
    } else if (kind === 'finish') {
      this.tone(ui, hertz(57), start, .31, .075, 'triangle')
      this.tone(ui, hertz(64), start + .082, .42, .075, 'sine')
      this.tone(ui, hertz(69), start + .14, .54, .065, 'sine')
      this.tone(ui, hertz(71), start + .19, .54, .025, 'sine')
    } else {
      this.tone(ui, 438, start, .042, .066, 'triangle', 290)
    }
  }

  private createGraph(): void {
    const context = new AudioContext()
    this.context = context
    this.output = context.createGain()
    this.music = context.createGain()
    this.effects = context.createGain()
    this.ui = context.createGain()
    this.output.gain.value = this.settings.mute ? 0 : .6
    this.music.gain.value = this.settings.music
    this.effects.gain.value = this.settings.effects
    this.ui.gain.value = this.settings.ui
    for (const bus of [this.music, this.effects, this.ui]) bus.connect(this.output)
    this.output.connect(context.destination)

    this.engine = context.createOscillator()
    this.engine.type = 'sawtooth'
    this.engine.frequency.value = 42
    this.engineTone = context.createBiquadFilter()
    this.engineTone.type = 'lowpass'
    this.engineTone.frequency.value = 140
    this.engineTone.Q.value = .7
    this.engineLevel = context.createGain()
    this.engineLevel.gain.value = 0
    this.engine.connect(this.engineTone).connect(this.engineLevel).connect(this.effects)
    this.engine.start()

    this.grit = context.createBuffer(1, Math.ceil(context.sampleRate * .19), context.sampleRate)
    const samples = this.grit.getChannelData(0)
    let seed = 1087
    for (let index = 0; index < samples.length; index++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      samples[index] = (seed / 4294967296) * 2 - 1
    }
    window.clearInterval(this.pulse)
    this.pulse = window.setInterval(() => this.scheduleScore(), 95)
  }

  private scheduleScore(): void {
    const { context, music } = this
    if (!context || !music || context.state !== 'running' || this.settings.mute || !this.settings.music || document.hidden) {
      this.nextBeat = undefined
      return
    }
    const now = context.currentTime
    if (this.nextBeat === undefined || this.nextBeat < now - .15) this.nextBeat = now + .06
    while (this.nextBeat < now + .19) {
      const start = Math.max(now + .004, this.nextBeat)
      const piece = phrase[Math.floor(this.beat / 4) % phrase.length]
      const count = this.beat % 4
      if (count === 0) {
        this.tone(music, hertz(piece.bass - 12), start, 1.47, .14, 'sine')
        piece.chord.forEach((note, index) => {
          this.tone(music, hertz(note), start + index * .018, 1.52 - index * .07, .064 - index * .008, 'sine')
        })
      }
      if (count === 2) this.tone(music, hertz(piece.answer[0]), start + .32, .55, .047, 'triangle')
      if (count === 3 && this.beat % 8 === 7) this.tone(music, hertz(piece.answer[1]), start + .09, .62, .043, 'sine')
      this.nextBeat += beatSeconds
      this.beat++
    }
  }

  private brush(bus: GainNode, start: number, duration: number, frequency: number, level: number): void {
    if (!this.context || !this.grit) return
    const source = this.context.createBufferSource()
    source.buffer = this.grit
    const filter = this.context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = .78
    const gain = this.context.createGain()
    gain.gain.setValueAtTime(level, start)
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration)
    source.connect(filter).connect(gain).connect(bus)
    source.onended = () => {
      source.disconnect()
      filter.disconnect()
      gain.disconnect()
    }
    source.start(start)
    source.stop(start + duration)
  }

  private tone(bus: GainNode, freq: number, start: number, duration: number, level: number, type: OscillatorType, end?: number): void {
    const voice = this.context!.createOscillator()
    const gain = this.context!.createGain()
    voice.type = type
    voice.frequency.setValueAtTime(freq, start)
    if (end) voice.frequency.exponentialRampToValueAtTime(end, start + duration)
    gain.gain.setValueAtTime(.0001, start)
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(.032, duration * .25))
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration)
    voice.connect(gain).connect(bus)
    voice.onended = () => {
      voice.disconnect()
      gain.disconnect()
    }
    voice.start(start)
    voice.stop(start + duration + .02)
  }
}
