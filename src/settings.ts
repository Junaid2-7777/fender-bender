import type { Graphics, VehicleClass } from './scenario-types'

export type Action = 'forward' | 'reverse' | 'left' | 'right' | 'brake' | 'precision' | 'hint' | 'pause'

export interface Settings {
  graphics: Graphics
  mute: boolean
  music: number
  effects: number
  ui: number
  reducedMotion: boolean
  highContrast: boolean
  swapThumbs: boolean
  largeText: boolean
  keys: Record<Action, string>
}

interface Completion {
  clean: boolean
  contacts: number
  hints: number
}

export interface SaveData {
  settings: Settings
  done: Record<string, Completion>
  lastLevel?: string
  lastClass?: VehicleClass
}

export const defaultKeys: Record<Action, string> = {
  forward: 'KeyW', reverse: 'KeyS', left: 'KeyA', right: 'KeyD',
  brake: 'Space', precision: 'ShiftLeft', hint: 'KeyH', pause: 'Escape',
}

export const actionLabels: Record<Action, string> = {
  forward: 'Forward', reverse: 'Reverse', left: 'Steer left', right: 'Steer right',
  brake: 'Brake', precision: 'Precision speed', hint: 'Hint', pause: 'Pause',
}

const initialSettings: Settings = {
  graphics: 'auto',
  mute: false,
  music: .27,
  effects: .63,
  ui: .44,
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  highContrast: false,
  swapThumbs: false,
  largeText: false,
  keys: defaultKeys,
}

const saveKey = 'fender-bender-v1'

function fresh(): SaveData {
  return { settings: { ...initialSettings, keys: { ...defaultKeys } }, done: {} }
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

export function readSave(): SaveData {
  const data = fresh()
  try {
    const loaded = object(JSON.parse(localStorage.getItem(saveKey) || '{}'))
    const settings = object(loaded.settings)
    const keys = object(settings.keys)
    const booleanKeys = ['mute', 'reducedMotion', 'highContrast', 'swapThumbs', 'largeText'] as const
    for (const key of booleanKeys) {
      if (typeof settings[key] === 'boolean') data.settings[key] = settings[key]
    }
    const sliderKeys = ['music', 'effects', 'ui'] as const
    for (const key of sliderKeys) {
      const level = settings[key]
      if (typeof level === 'number' && Number.isFinite(level)) data.settings[key] = Math.max(0, Math.min(1, level))
    }
    if (['auto', 'low', 'medium', 'high'].includes(String(settings.graphics))) {
      data.settings.graphics = settings.graphics as Graphics
    }
    for (const action of Object.keys(defaultKeys) as Action[]) {
      if (typeof keys[action] === 'string' && /^[\w]+$/.test(keys[action])) data.settings.keys[action] = keys[action]
    }
    for (const [id, value] of Object.entries(object(loaded.done))) {
      if (!/^[CST]\d\d-[ABC]$/.test(id)) continue
      const result = object(value)
      const count = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0
      data.done[id] = { clean: result.clean === true, contacts: count(result.contacts), hints: count(result.hints) }
    }
    if (typeof loaded.lastLevel === 'string' && /^[CST]\d\d-[ABC]$/.test(loaded.lastLevel)) data.lastLevel = loaded.lastLevel
    if (loaded.lastClass === 'car' || loaded.lastClass === 'suv' || loaded.lastClass === 'truck') data.lastClass = loaded.lastClass
  } catch {
    // A blocked or invalid save leaves the current session usable.
  }
  return data
}

export function writeSave(data: SaveData): boolean {
  try {
    localStorage.setItem(saveKey, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function displayKey(code: string): string {
  if (code === 'Escape') return 'Esc'
  if (code === 'Space') return 'Space'
  if (/^Shift/.test(code)) return 'Shift'
  return code.replace(/^(Key|Digit)/, '').replace(/^Arrow/, '')
}
