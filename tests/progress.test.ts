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

test('opens Guided in every maneuver and locks its other two jobs on a fresh save', () => {
  const fresh = saveWith({})
  for (const family of campaignFamilies) {
    const [guided, hint, solo] = family.variants
    assert.equal(lockReason(guided, campaignFamilies, fresh), '', guided.id)
    assert.equal(lockReason(hint, campaignFamilies, fresh), 'Finish Guided first', hint.id)
    assert.equal(lockReason(solo, campaignFamilies, fresh), 'Finish On Demand first', solo.id)
  }
})

test('unlocks later sub-levels only through completion in the same maneuver', () => {
  const [guided, hint, solo] = cars[9].variants
  const otherFamily = { 'C09-A': passed, 'C09-B': passed }
  const guidedComplete = { ...otherFamily, [guided.id]: { clean: false, contacts: 1, hints: 0 } }
  assert.equal(lockReason(hint, cars, saveWith(otherFamily)), 'Finish Guided first')
  assert.equal(lockReason(hint, cars, saveWith(guidedComplete)), '')
  assert.equal(lockReason(solo, cars, saveWith(guidedComplete)), 'Finish On Demand first')
  assert.equal(lockReason(solo, cars, saveWith({ ...guidedComplete, [hint.id]: passed })), '')
})

test('keeps a recorded job replayable when loading old progress', () => {
  assert.equal(lockReason(cars[9].variants[2], cars, saveWith({ 'C10-C': passed })), '')
})

test('resumes the last job or its own next sub-level before offering another maneuver', () => {
  assert.equal(nextUnfinished(cars, saveWith({}, { lastLevel: 'C06-A' }))?.id, 'C06-A')
  assert.equal(nextUnfinished(cars, saveWith({ 'C06-A': passed }, { lastLevel: 'C06-A' }))?.id, 'C06-B')
  assert.equal(nextUnfinished(cars, saveWith({ 'C06-A': passed, 'C06-B': passed }, { lastLevel: 'C06-B' }))?.id, 'C06-C')
})

test('offers another Guided or On Demand job when there is no recent family in this class', () => {
  const save = saveWith({ 'C01-A': passed, 'C01-B': passed })
  assert.equal(nextUnfinished(cars, save)?.id, 'C02-A')
  assert.equal(nextUnfinished(cars, { ...save, lastLevel: 'S01-A' })?.id, 'C02-A')
})

test('preserves the remembered family independently for each vehicle class', () => {
  const save = saveWith({}, { lastFamily: { car: 'C05', suv: 'S04' } })
  assert.equal(rememberedFamily(cars, 'car', save), 'C05')
  assert.equal(rememberedFamily(suv, 'suv', save), 'S04')
  assert.equal(rememberedFamily(suv, 'suv', saveWith({}, { lastFamily: { suv: 'S99' } })), 'S01')
})
