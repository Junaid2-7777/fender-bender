import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignFamilies, campaignScenarios, loadScenario } from '../src/campaign'
import type { Obstacle, Rectangle, Scenario } from '../src/scenario-types'
import { rectanglesOverlap, vehicleFootprints } from '../src/simulation'

type PlacedAsset = Rectangle & { id: string; base?: number; height?: number }

function assertApart(a: PlacedAsset, b: PlacedAsset, context: string): void {
  const aBase = a.base ?? 0
  const bBase = b.base ?? 0
  const sharedHeight = Math.min(aBase + (a.height ?? 2), bBase + (b.height ?? 2)) - Math.max(aBase, bBase)
  // Surface seams and painted thresholds can touch. Overhead props can share a ground footprint.
  assert.ok(sharedHeight <= .001 || !rectanglesOverlap(a, b, -.001), `${context}: ${a.id} intersects ${b.id}`)
}

test('keeps authored assets and the spawn separated in every scenario and phase', async () => {
  for (const { id } of campaignScenarios) {
    const scenario = await loadScenario(id)
    const obstacles = new Map(scenario.obstacles.map(obstacle => [obstacle.id, obstacle]))
    for (const [index, phase] of scenario.phases.entries()) {
      phase.remove?.forEach(id => obstacles.delete(id))
      phase.add?.forEach(obstacle => obstacles.set(obstacle.id, obstacle))
      const assets = [...obstacles.values(), ...scenario.scenery ?? []]
      const context = `${id} phase ${index + 1}`
      for (const [index, asset] of assets.entries()) {
        for (const other of assets.slice(index + 1)) assertApart(asset, other, context)
      }
      if (index === 0) {
        for (const part of vehicleFootprints(scenario.vehicle, scenario.spawn)) {
          for (const asset of assets) assertApart({ ...part, id: `spawn ${part.part}` }, asset, context)
        }
      }
    }
  }
})

function obstacle(scenario: Scenario, id: string): Obstacle {
  const asset = scenario.obstacles.find(obstacle => obstacle.id === id)
  assert.ok(asset, `${scenario.id}: missing ${id}`)
  return asset
}

function clearanceBetween(a: Rectangle, b: Rectangle, axis: 'width' | 'length'): number {
  const angle = (a.yaw ?? 0) + (axis === 'length' ? Math.PI / 2 : 0)
  const distance = Math.abs((a.x - b.x) * Math.cos(angle) - (a.z - b.z) * Math.sin(angle))
  return distance - (a[axis] + b[axis]) / 2
}

const firstWidth = ({ phases }: Scenario) => phases[0].goals[0].zone.width
const secondWidth = ({ phases }: Scenario) => phases[0].goals[1].zone.width
const finalWidth = ({ phases }: Scenario) => phases.at(-1)!.goals.at(-1)!.zone.width
const parkLength = ({ phases }: Scenario) => phases[0].goals.find(goal => goal.kind === 'park')!.zone.length

const primaryClearance: Record<string, (scenario: Scenario) => number> = {
  C01: firstWidth, C02: firstWidth, C03: parkLength, C04: parkLength, C05: firstWidth,
  C06: firstWidth, C07: firstWidth, C08: firstWidth, C09: secondWidth, C10: finalWidth,
  S01: firstWidth, S02: secondWidth, S03: firstWidth, S04: secondWidth,
  S05: scenario => clearanceBetween(obstacle(scenario, 'Split island'), obstacle(scenario, 'Bypass shoulder'), 'width'),
  S06: scenario => clearanceBetween(obstacle(scenario, 'Inner apex'), obstacle(scenario, 'Outer retaining wall'), 'length'),
  S07: secondWidth, S08: firstWidth, S09: secondWidth, S10: finalWidth,
  T01: firstWidth, T02: firstWidth, T03: secondWidth, T04: firstWidth, T05: firstWidth,
  T06: firstWidth, T07: firstWidth, T08: secondWidth, T09: firstWidth, T10: finalWidth,
}

test('tightens a bay, opening or turning clearance in each successive sublevel of all 30 maneuvers', async () => {
  assert.deepEqual(Object.keys(primaryClearance).sort(), campaignFamilies.map(({ id }) => id).sort())
  for (const { id, variants } of campaignFamilies) {
    const widths = await Promise.all(variants.map(async variant => primaryClearance[id](await loadScenario(variant.id))))
    assert.ok(widths[0] > widths[1] && widths[1] > widths[2], `${id}: ${widths.map(width => width.toFixed(2)).join(' → ')}`)
  }
})

test('pairs each turnaround entry with the same painted boundary and a forward exit', async () => {
  for (const family of ['C09', 'S07', 'S09', 'T08']) {
    for (const variant of ['A', 'B', 'C']) {
      const scenario = await loadScenario(`${family}-${variant}`)
      const [entry, turn, exit] = scenario.phases[0].goals
      assert.ok(entry.kind === 'gate' && entry.method === 'visit', scenario.id)
      assert.equal(turn.kind, 'turn', scenario.id)
      assert.ok(exit.kind === 'gate' && exit.facing === 'forward', scenario.id)
      assert.deepEqual(entry.zone, turn.zone, scenario.id)
      assert.equal(turn.yaw, exit.zone.yaw, scenario.id)
      assert.equal(turn.trailerTolerance !== undefined, scenario.mode === 'truck', scenario.id)
    }
  }
})
