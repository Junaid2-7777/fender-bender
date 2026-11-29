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

export interface Completion {
  clean: boolean
  contacts: number
  hints: number
}

export interface SaveData {
  settings: Settings
  done: Record<string, Completion>
  lastLevel?: string
  lastClass?: VehicleClass
  lastFamily?: Partial<Record<VehicleClass, string>>
  progressGeneration?: string
}

export type SettingsPatch = Partial<Omit<Settings, 'keys'>> & { keys?: Partial<Settings['keys']> }
export type SelectionPatch = Pick<SaveData, 'lastLevel' | 'lastClass' | 'lastFamily'>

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
  reducedMotion: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  highContrast: false,
  swapThumbs: false,
  largeText: false,
  keys: defaultKeys,
}

const saveKey = 'fender-bender-v1'
const preferenceKey = `${saveKey}:option:`
const bindingKey = `${saveKey}:binding:`
const selectionKey = `${saveKey}:selection:`
const completionKey = `${saveKey}:completion:`
const generationKey = `${saveKey}:generation`
const probeKey = `${saveKey}:probe:`
const legacyGeneration = 'legacy'
const scenarioId = /^[CST]\d\d-[ABC]$/
const modes = [['car', 'C'], ['suv', 'S'], ['truck', 'T']] as const
const booleanOptions = ['mute', 'reducedMotion', 'highContrast', 'swapThumbs', 'largeText'] as const
const sliderOptions = ['music', 'effects', 'ui'] as const
const options = ['graphics', ...booleanOptions, ...sliderOptions] as const
const bindingActions = Object.keys(defaultKeys) as Action[]
const sessionOnly = new WeakSet<SaveData>()

function fresh(): SaveData {
  return { settings: { ...initialSettings, keys: { ...defaultKeys } }, done: {}, lastFamily: {}, progressGeneration: legacyGeneration }
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function browserStorage(): Storage | undefined {
  try { return globalThis.localStorage } catch { return undefined }
}

function readValue(storage: Storage, key: string): unknown {
  const raw = storage.getItem(key)
  if (raw === null) return undefined
  try { return JSON.parse(raw) } catch { return undefined }
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.trunc(value))) : 0
}

function completion(value: unknown): Completion {
  const fields = object(value)
  return { clean: fields.clean === true, contacts: count(fields.contacts), hints: count(fields.hints) }
}

function better(candidate: Completion, stored?: Completion): boolean {
  if (!stored) return true
  if (candidate.clean !== stored.clean) return candidate.clean
  return candidate.contacts < stored.contacts || (candidate.contacts === stored.contacts && candidate.hints < stored.hints)
}

function keepBest(done: SaveData['done'], id: string, candidate: Completion): void {
  if (better(candidate, done[id])) done[id] = candidate
}

function activeGeneration(storage: Storage): string {
  const saved = storage.getItem(generationKey)
  return saved && /^[\w-]{1,100}$/.test(saved) ? saved : legacyGeneration
}

function newToken(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function storedKeys(storage: Storage): string[] {
  const keys: string[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key !== null) keys.push(key)
  }
  return keys
}

function storedRecord(encoded: string): { id: string; attempt: Completion } | undefined {
  const [id, clean, contacts, hints] = encoded.split(':')
  if (!scenarioId.test(id) || !['0', '1'].includes(clean) || !/^\d+$/.test(contacts) || !/^\d+$/.test(hints)) return undefined
  return { id, attempt: { clean: clean === '1', contacts: count(Number(contacts)), hints: count(Number(hints)) } }
}

function readStored(storage: Storage): SaveData {
  const data = fresh()
  const legacy = object(readValue(storage, saveKey))
  const generation = activeGeneration(storage)
  data.progressGeneration = generation

  const settings = object(legacy.settings)
  for (const key of options) settings[key] = readValue(storage, `${preferenceKey}${key}`) ?? settings[key]
  for (const key of booleanOptions) {
    if (typeof settings[key] === 'boolean') data.settings[key] = settings[key]
  }
  for (const key of sliderOptions) {
    const value = settings[key]
    if (typeof value === 'number' && Number.isFinite(value)) data.settings[key] = Math.max(0, Math.min(1, value))
  }
  const graphics = settings.graphics
  if (graphics === 'auto' || graphics === 'low' || graphics === 'medium' || graphics === 'high') data.settings.graphics = graphics
  const legacyBindings = object(settings.keys)
  for (const action of bindingActions) {
    const value = readValue(storage, `${bindingKey}${action}`) ?? legacyBindings[action]
    if (typeof value === 'string' && /^\w+$/.test(value)) data.settings.keys[action] = value
  }

  const classValue = readValue(storage, `${selectionKey}class`) ?? legacy.lastClass
  if (classValue === 'car' || classValue === 'suv' || classValue === 'truck') data.lastClass = classValue
  const selections = `${selectionKey}${generation}:`
  const savedLevel = readValue(storage, `${selections}level`)
  const level = savedLevel === undefined && generation === legacyGeneration ? legacy.lastLevel : savedLevel
  if (typeof level === 'string' && scenarioId.test(level)) data.lastLevel = level
  const inheritedFamilies = generation === legacyGeneration ? object(legacy.lastFamily) : {}
  const remembered: Partial<Record<VehicleClass, string>> = {}
  for (const [mode, prefix] of modes) {
    const savedFamily = readValue(storage, `${selections}${mode}`)
    const family = savedFamily === undefined ? inheritedFamilies[mode] : savedFamily
    if (typeof family === 'string' && family[0] === prefix && /^(0[1-9]|10)$/.test(family.slice(1))) remembered[mode] = family
  }
  if (data.lastLevel) {
    const mode = modes.find(([, prefix]) => prefix === data.lastLevel?.[0])?.[0]
    if (mode) remembered[mode] ??= data.lastLevel.slice(0, 3)
  }
  data.lastFamily = remembered

  if (generation === legacyGeneration) {
    for (const [id, value] of Object.entries(object(legacy.done))) {
      if (scenarioId.test(id) && value && typeof value === 'object' && !Array.isArray(value)) keepBest(data.done, id, completion(value))
    }
  }
  const ledger = `${completionKey}${generation}:`
  for (const key of storedKeys(storage)) {
    if (!key.startsWith(ledger)) continue
    const record = storedRecord(key.slice(ledger.length))
    if (record) keepBest(data.done, record.id, record.attempt)
  }
  return data
}

export function readSave(storage = browserStorage()): SaveData {
  try { return storage ? readStored(storage) : fresh() } catch { return fresh() }
}

function refreshWith(data: SaveData, latest: SaveData): void {
  data.settings = latest.settings
  data.lastClass = latest.lastClass
  data.progressGeneration = latest.progressGeneration
  data.done = latest.done
  data.lastFamily = latest.lastFamily
  data.lastLevel = latest.lastLevel
}

function keepSessionOnly(data: SaveData): false {
  // A tab with unavailable storage keeps its edits until reload.
  sessionOnly.add(data)
  return false
}

export function refreshSave(data: SaveData, storage = browserStorage()): boolean {
  if (!storage || sessionOnly.has(data)) return false
  try {
    refreshWith(data, readStored(storage))
    return true
  } catch {
    return keepSessionOnly(data)
  }
}

export function isSaveStorageKey(key: string | null): boolean {
  return key === null || key === saveKey || (key.startsWith(`${saveKey}:`) && !key.startsWith(probeKey))
}

export function canStoreSave(storage = browserStorage()): boolean {
  if (!storage) return false
  const probe = `${probeKey}${newToken()}`
  try {
    storage.setItem(probe, '1')
    storage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

export function saveSettings(data: SaveData, patch: SettingsPatch, storage = browserStorage()): boolean {
  const { keys, ...preferences } = patch
  data.settings = { ...data.settings, ...preferences, keys: { ...data.settings.keys, ...keys } }
  if (!storage || sessionOnly.has(data)) return keepSessionOnly(data)
  try {
    for (const key of options) {
      if (preferences[key] !== undefined) storage.setItem(`${preferenceKey}${key}`, JSON.stringify(preferences[key]))
    }
    for (const action of bindingActions) {
      if (keys?.[action] !== undefined) storage.setItem(`${bindingKey}${action}`, JSON.stringify(keys[action]))
    }
  } catch { return keepSessionOnly(data) }
  return refreshSave(data, storage)
}

export function saveSelection(data: SaveData, patch: SelectionPatch, storage = browserStorage()): boolean {
  if (patch.lastClass !== undefined) data.lastClass = patch.lastClass
  if ('lastLevel' in patch) data.lastLevel = patch.lastLevel
  if (patch.lastFamily) data.lastFamily = { ...data.lastFamily, ...patch.lastFamily }
  if (!storage || sessionOnly.has(data)) return keepSessionOnly(data)
  try {
    if (patch.lastClass !== undefined) storage.setItem(`${selectionKey}class`, JSON.stringify(patch.lastClass))
    const selections = `${selectionKey}${activeGeneration(storage)}:`
    if ('lastLevel' in patch) storage.setItem(`${selections}level`, JSON.stringify(patch.lastLevel ?? null))
    for (const [mode] of modes) {
      if (patch.lastFamily && mode in patch.lastFamily) storage.setItem(`${selections}${mode}`, JSON.stringify(patch.lastFamily[mode] ?? null))
    }
  } catch { return keepSessionOnly(data) }
  return refreshSave(data, storage)
}

// Each distinct result has its own key. Concurrent tabs cannot replace a stronger result.
export function recordCompletion(data: SaveData, id: string, result: Completion, attemptGeneration = data.progressGeneration ?? legacyGeneration, storage = browserStorage()): boolean {
  if (!scenarioId.test(id)) return false
  const attempt = completion(result)
  if (!storage || sessionOnly.has(data)) {
    if (attemptGeneration === (data.progressGeneration ?? legacyGeneration)) keepBest(data.done, id, attempt)
    return keepSessionOnly(data)
  }
  let latest: SaveData
  try { latest = readStored(storage) } catch {
    if (attemptGeneration === (data.progressGeneration ?? legacyGeneration)) keepBest(data.done, id, attempt)
    return keepSessionOnly(data)
  }
  const stored = latest.done[id]
  refreshWith(data, latest)
  if (attemptGeneration !== latest.progressGeneration) return true
  keepBest(data.done, id, attempt)
  const best = data.done[id]
  if (!better(best, stored)) return true

  const ledger = `${completionKey}${attemptGeneration}:`
  const key = `${ledger}${id}:${Number(best.clean)}:${best.contacts}:${best.hints}`
  try { storage.setItem(key, '1') } catch { return keepSessionOnly(data) }
  try {
    if (activeGeneration(storage) !== attemptGeneration) {
      storage.removeItem(key)
    } else {
      for (const oldKey of storedKeys(storage)) {
        if (!oldKey.startsWith(`${ledger}${id}:`) || oldKey === key) continue
        const old = storedRecord(oldKey.slice(ledger.length))
        if (old && better(best, old.attempt)) storage.removeItem(oldKey)
      }
    }
  } catch { /* The new best record was already stored. */ }
  return refreshSave(data, storage)
}

export function resetProgress(data: SaveData, storage = browserStorage()): boolean {
  const generation = newToken()
  data.progressGeneration = generation
  data.done = {}
  data.lastLevel = undefined
  data.lastFamily = {}
  if (!storage || sessionOnly.has(data)) return keepSessionOnly(data)
  let previous: string
  try {
    previous = activeGeneration(storage)
    storage.setItem(generationKey, generation)
  } catch {
    return keepSessionOnly(data)
  }
  try {
    for (const key of storedKeys(storage)) {
      if (key.startsWith(`${completionKey}${previous}:`) || key.startsWith(`${selectionKey}${previous}:`)) storage.removeItem(key)
    }
  } catch { /* The generation marker already invalidates the old results. */ }
  return refreshSave(data, storage)
}

export function displayKey(code: string): string {
  if (code === 'Escape') return 'Esc'
  if (code === 'Space') return 'Space'
  if (code === 'ShiftLeft') return 'Left Shift'
  if (code === 'ShiftRight') return 'Right Shift'
  return code.replace(/^(Key|Digit)/, '').replace(/^Arrow/, '')
}
