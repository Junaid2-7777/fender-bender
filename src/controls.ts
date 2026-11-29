import { defaultKeys } from './settings'
import type { Action, Settings } from './settings'

const alternateKeys: Partial<Record<Action, string>> = {
  forward: 'ArrowUp', reverse: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
  precision: 'ShiftRight',
}

export type DrivingInput = Partial<Record<'forward' | 'reverse' | 'left' | 'right' | 'brake' | 'precision', boolean>>

export class Controls {
  private keys = new Set<string>()
  private touches = new Map<number, Action>()
  precisionToggle = false

  lookup(code: string, settings: Settings): Action | undefined {
    const actions = Object.keys(settings.keys) as Action[]
    return actions.find(action => settings.keys[action] === code)
      ?? actions.find(action => settings.keys[action] === defaultKeys[action] && alternateKeys[action] === code)
  }

  press(code: string): void {
    this.keys.add(code)
  }

  release(code: string): void {
    this.keys.delete(code)
  }

  pointer(id: number, action: Action): void {
    this.touches.set(id, action)
  }

  releasePointer(id: number): void {
    this.touches.delete(id)
  }

  active(action: Action, settings: Settings): boolean {
    const key = settings.keys[action]
    if (this.keys.has(key)) return true
    const alternate = alternateKeys[action]
    if (alternate && this.keys.has(alternate) && key === defaultKeys[action]
        && this.lookup(alternate, settings) === action) return true
    for (const held of this.touches.values()) {
      if (held === action) return true
    }
    return false
  }

  getInput(settings: Settings): DrivingInput {
    return {
      forward: this.active('forward', settings),
      reverse: this.active('reverse', settings),
      left: this.active('left', settings),
      right: this.active('right', settings),
      brake: this.active('brake', settings),
      precision: this.precisionToggle || this.active('precision', settings),
    }
  }

  clear(): void {
    this.keys.clear()
    this.touches.clear()
  }
}
