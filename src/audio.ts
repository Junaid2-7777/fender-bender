import type { Settings } from './settings'

const progression = [48, 55, 62, 63, 58, 55, 53, 60, 65, 67, 62, 60, 55, 62, 67, 65]
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12)

export class GameAudio {
  private context?: AudioContext
  private output?: GainNode
  private music?: GainNode
  private effects?: GainNode
  private ui?: GainNode
  private engine?: OscillatorNode
  private engineLevel?: GainNode
  private pulse?: number
  private beat = 0

  constructor(private settings: Settings) {}

  unlock(): void {
    try {
      if (!this.context) this.createGraph()
      if (this.context?.state === 'suspended') void this.context.resume().catch(() => {})
    } catch {
      // The game remains usable when audio is unavailable.
    }
  }

  update(settings: Settings): void {
    this.settings = settings
    const at = this.context?.currentTime ?? 0
    this.output?.gain.setTargetAtTime(settings.mute ? 0 : .6, at, .035)
    this.music?.gain.setTargetAtTime(settings.music, at, .05)
    this.effects?.gain.setTargetAtTime(settings.effects, at, .03)
    this.ui?.gain.setTargetAtTime(settings.ui, at, .03)
  }

  drive(speed: number, enabled: boolean): void {
    if (!this.context || !this.engine || !this.engineLevel) return
    const at = this.context.currentTime
    this.engine.frequency.setTargetAtTime(39 + Math.abs(speed) * 13, at, .07)
    this.engineLevel.gain.setTargetAtTime(enabled ? .012 + Math.abs(speed) * .009 : 0, at, .06)
  }

  play(kind: 'click' | 'contact' | 'finish'): void {
    if (!this.context || !this.ui || !this.effects || this.context.state !== 'running' || this.settings.mute) return
    const start = this.context.currentTime
    if (kind === 'contact') {
      this.tone(this.effects, 92, start, .15, .13, 'triangle', 48)
    } else if (kind === 'finish') {
      for (const [index, note] of [60, 67, 72].entries()) {
        this.tone(this.ui, hertz(note), start + index * .075, .29, .085, 'sine')
      }
    } else {
      this.tone(this.ui, 520, start, .05, .075, 'sine', 365)
    }
  }

  private createGraph(): void {
    const context = new AudioContext()
    this.context = context
    this.output = context.createGain()
    this.music = context.createGain()
    this.effects = context.createGain()
    this.ui = context.createGain()
    for (const bus of [this.music, this.effects, this.ui]) bus.connect(this.output)
    this.output.connect(context.destination)
    this.engine = context.createOscillator()
    this.engine.type = 'triangle'
    this.engine.frequency.value = 42
    this.engineLevel = context.createGain()
    this.engineLevel.gain.value = 0
    this.engine.connect(this.engineLevel).connect(this.effects)
    this.engine.start()
    this.update(this.settings)
    window.clearInterval(this.pulse)
    this.pulse = window.setInterval(() => this.playBeat(), 510)
  }

  private playBeat(): void {
    if (!this.context || !this.music || this.context.state !== 'running'
      || this.settings.mute || this.settings.music === 0 || document.hidden) return
    const start = this.context.currentTime
    const note = progression[this.beat % progression.length]
    this.tone(this.music, hertz(note), start, .84, .13, 'sine')
    if (this.beat % 4 === 0) this.tone(this.music, hertz(note - 12), start, 1.5, .13, 'triangle')
    this.beat++
  }

  private tone(bus: GainNode, freq: number, start: number, duration: number, level: number, type: OscillatorType, end?: number): void {
    const voice = this.context!.createOscillator()
    const gain = this.context!.createGain()
    voice.type = type
    voice.frequency.setValueAtTime(freq, start)
    if (end) voice.frequency.exponentialRampToValueAtTime(end, start + duration)
    gain.gain.setValueAtTime(.0001, start)
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(.025, duration * .28))
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration)
    voice.connect(gain).connect(bus)
    voice.start(start)
    voice.stop(start + duration + .02)
  }
}
