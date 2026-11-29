import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canStoreSave, defaultKeys, isSaveStorageKey, readSave, recordCompletion, refreshSave, resetProgress, saveSelection, saveSettings,
} from '../src/settings'

const v1 = 'fender-bender-v1'
const clean = { clean: true, contacts: 0, hints: 0 }

class MemoryStorage implements Storage {
  readonly values = new Map<string, string>()
  blockWrites = false
  beforeSet?: (key: string) => void

  get length(): number { return this.values.size }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null }
  getItem(key: string): string | null { return this.values.get(key) ?? null }
  clear(): void { this.values.clear() }
  removeItem(key: string): void { this.values.delete(key) }

  setItem(key: string, value: string): void {
    if (this.blockWrites) throw new Error('Storage is read-only')
    this.beforeSet?.(key)
    this.values.set(key, value)
  }
}

test('reads existing v1 saves and remembers a family from the older last-level field', () => {
  const storage = new MemoryStorage()
  const original = JSON.stringify({
    settings: { graphics: 'low', highContrast: true, music: 1.4, effects: -1, keys: { forward: 'ArrowUp' } },
    done: { 'T03-B': { clean: false, contacts: 2.8, hints: 1 }, broken: clean },
    lastClass: 'truck', lastLevel: 'T03-B', lastFamily: { suv: 'S07' },
  })
  storage.setItem(v1, original)
  const save = readSave(storage)
  assert.equal(save.settings.graphics, 'low')
  assert.equal(save.settings.highContrast, true)
  assert.equal(save.settings.music, 1)
  assert.equal(save.settings.effects, 0)
  assert.equal(save.settings.keys.forward, 'ArrowUp')
  assert.equal(save.settings.keys.reverse, defaultKeys.reverse)
  assert.deepEqual(save.done, { 'T03-B': { clean: false, contacts: 2, hints: 1 } })
  assert.deepEqual(save.lastFamily, { suv: 'S07', truck: 'T03' })
  assert.equal(save.lastClass, 'truck')
  assert.equal(saveSelection(save, { lastFamily: { car: 'C02' } }, storage), true)
  assert.deepEqual(readSave(storage).lastFamily, { car: 'C02', suv: 'S07', truck: 'T03' })
  assert.equal(storage.getItem(v1), original)
})

test('preference and selection edits in stale tabs preserve both tabs’ progress and choices', () => {
  const storage = new MemoryStorage()
  assert.equal(canStoreSave(storage), true)
  assert.equal(storage.length, 0)
  const first = readSave(storage)
  const stale = readSave(storage)

  assert.equal(recordCompletion(first, 'C01-A', clean, first.progressGeneration, storage), true)
  assert.equal(saveSettings(first, { graphics: 'medium', keys: { forward: 'ArrowUp' } }, storage), true)
  assert.equal(saveSelection(first, { lastClass: 'car', lastFamily: { car: 'C04' }, lastLevel: 'C01-A' }, storage), true)
  assert.equal(saveSettings(stale, { mute: true, keys: { brake: 'KeyQ' } }, storage), true)
  assert.equal(saveSelection(stale, { lastFamily: { suv: 'S02' } }, storage), true)
  assert.equal(recordCompletion(stale, 'S01-A', clean, stale.progressGeneration, storage), true)

  const latest = readSave(storage)
  assert.deepEqual(latest.done, { 'C01-A': clean, 'S01-A': clean })
  assert.equal(latest.settings.graphics, 'medium')
  assert.equal(latest.settings.mute, true)
  assert.equal(latest.settings.keys.forward, 'ArrowUp')
  assert.equal(latest.settings.keys.brake, 'KeyQ')
  assert.equal(latest.lastClass, 'car')
  assert.equal(latest.lastLevel, 'C01-A')
  assert.deepEqual(latest.lastFamily, { car: 'C04', suv: 'S02' })
  assert.equal(refreshSave(first, storage), true)
  assert.deepEqual(first, latest)
})

test('simultaneous same-job writes preserve the clean result and later improvements prune the old result', () => {
  const storage = new MemoryStorage()
  const first = readSave(storage)
  const second = readSave(storage)
  const cleaner = { ...clean, hints: 3 }
  storage.beforeSet = key => {
    if (!key.includes(':completion:')) return
    storage.beforeSet = undefined
    assert.equal(recordCompletion(second, 'C01-A', cleaner, second.progressGeneration, storage), true)
  }
  assert.equal(recordCompletion(first, 'C01-A', { clean: false, contacts: 1, hints: 0 }, first.progressGeneration, storage), true)
  assert.deepEqual(readSave(storage).done['C01-A'], cleaner)
  assert.equal(recordCompletion(first, 'C01-A', clean, first.progressGeneration, storage), true)
  assert.deepEqual(readSave(storage).done['C01-A'], clean)
  assert.equal([...storage.values.keys()].filter(key => key.includes(':completion:')).length, 1)
})

test('confirmed reset keeps preferences and class, clears progress and job selection, and rejects old in-flight runs', () => {
  const storage = new MemoryStorage()
  storage.setItem(v1, JSON.stringify({ settings: { music: 0.4 }, done: { 'C01-A': clean }, lastLevel: 'C01-A' }))
  const resettingTab = readSave(storage)
  const staleRun = readSave(storage)
  const oldGeneration = staleRun.progressGeneration
  saveSettings(resettingTab, { mute: true }, storage)
  saveSelection(resettingTab, { lastClass: 'truck', lastFamily: { truck: 'T04' }, lastLevel: 'T04-A' }, storage)
  recordCompletion(resettingTab, 'S01-A', clean, oldGeneration, storage)

  assert.equal(resetProgress(resettingTab, storage), true)
  assert.notEqual(resettingTab.progressGeneration, oldGeneration)
  assert.equal(resettingTab.settings.mute, true)
  assert.equal(resettingTab.settings.music, 0.4)
  assert.equal(resettingTab.lastClass, 'truck')
  assert.equal(resettingTab.lastLevel, undefined)
  assert.deepEqual(resettingTab.lastFamily, {})
  assert.deepEqual(resettingTab.done, {})
  assert.equal([...storage.values.keys()].some(key => key.includes(':completion:')), false)

  assert.equal(saveSettings(staleRun, { highContrast: true }, storage), true)
  assert.equal(recordCompletion(staleRun, 'T01-A', clean, oldGeneration, storage), true)
  assert.deepEqual(staleRun.done, {})
  assert.equal(recordCompletion(staleRun, 'T01-A', clean, staleRun.progressGeneration, storage), true)
  assert.deepEqual(readSave(storage).done, { 'T01-A': clean })
})

test('a reset between the record read and its durable write cannot restore the old generation', () => {
  const storage = new MemoryStorage()
  const stale = readSave(storage)
  const resettingTab = readSave(storage)
  storage.beforeSet = key => {
    if (!key.includes(':completion:')) return
    storage.beforeSet = undefined
    assert.equal(resetProgress(resettingTab, storage), true)
  }
  assert.equal(recordCompletion(stale, 'T01-A', clean, stale.progressGeneration, storage), true)
  assert.deepEqual(stale.done, {})
  assert.deepEqual(readSave(storage).done, {})
  assert.equal([...storage.values.keys()].some(key => key.includes(':completion:')), false)
})

test('read-only storage keeps current-tab settings, attempts and resets usable', () => {
  const storage = new MemoryStorage()
  storage.setItem(v1, JSON.stringify({ done: { 'C01-A': clean }, lastLevel: 'C01-A' }))
  const save = readSave(storage)
  const beforeReset = save.progressGeneration
  storage.blockWrites = true
  assert.equal(canStoreSave(storage), false)
  assert.equal(saveSettings(save, { music: 0.7 }, storage), false)
  assert.equal(save.settings.music, 0.7)
  assert.equal(recordCompletion(save, 'S01-A', clean, beforeReset, storage), false)
  assert.ok(save.done['S01-A'])
  assert.equal(refreshSave(save, storage), false)
  assert.equal(save.settings.music, 0.7)
  assert.equal(resetProgress(save, storage), false)
  assert.equal(recordCompletion(save, 'S02-A', clean, beforeReset, storage), false)
  assert.deepEqual(save.done, {})
  assert.equal(recordCompletion(save, 'T01-A', clean, save.progressGeneration, storage), false)
  assert.deepEqual(save.done, { 'T01-A': clean })
  assert.equal(saveSelection(save, { lastClass: 'truck', lastLevel: 'T01-A' }, storage), false)
  assert.equal(save.lastLevel, 'T01-A')
  assert.deepEqual(readSave(storage).done, { 'C01-A': clean })
})

test('filters unrelated storage events and malformed JSON safely', () => {
  const storage = new MemoryStorage()
  storage.setItem(v1, '<invalid>')
  storage.setItem(`${v1}:option:graphics`, '"high"')
  assert.equal(readSave(storage).settings.graphics, 'high')
  assert.equal(isSaveStorageKey(v1), true)
  assert.equal(isSaveStorageKey(`${v1}:generation`), true)
  assert.equal(isSaveStorageKey(`${v1}:probe:other-tab`), false)
  assert.equal(isSaveStorageKey('another-game'), false)
  assert.equal(isSaveStorageKey(null), true)
})
