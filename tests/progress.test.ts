import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignFamilies } from '../src/campaign'
import { lockReason, nextUnfinished, rememberedFamily } from '../src/progress'
import type { SaveData, Settings } from '../src/settings'

const cars = campaignFamilies.filter(family => family.mode === 'car')
const suv = campaignFamilies.filter(family => family.mode === 'suv')
const passed = { clean: true, contacts: 0, hints: 0 }
const saveWith = (done: SaveData['done'], options?: Partial<SaveData>): SaveData => ({
  settings: {} as Settings, done, ...options,
})

test('shows the job that unlocks the selected scenario', () => {
  assert.equal(lockReason(cars[0].variants[1], cars, saveWith({})), 'Finish Guided first')
  assert.equal(lockReason(cars[1].variants[1], cars, saveWith({})), 'Finish the previous maneuver’s On Demand job')
  const save = saveWith({ 'C01-A': passed, 'C01-B': passed })
  assert.equal(lockReason(cars[0].variants[2], cars, save), '')
  assert.equal(lockReason(cars[1].variants[0], cars, save), '')
})

test('continues required jobs before leaving incomplete solo challenges in the way', () => {
  const save = saveWith({ 'C01-A': passed, 'C01-B': passed })
  assert.equal(nextUnfinished(cars, save)?.id, 'C02-A')
  assert.equal(nextUnfinished(cars, { ...save, lastLevel: 'C01-C' })?.id, 'C01-C')
  assert.equal(nextUnfinished(cars, { ...save, lastLevel: 'C06-A' })?.id, 'C02-A')
})

test('preserves the remembered family independently for each vehicle class', () => {
  const save = saveWith({}, { lastFamily: { car: 'C05', suv: 'S04' } })
  assert.equal(rememberedFamily(cars, 'car', save), 'C05')
  assert.equal(rememberedFamily(suv, 'suv', save), 'S04')
  assert.equal(rememberedFamily(suv, 'suv', saveWith({}, { lastFamily: { suv: 'S99' } })), 'S01')
})
