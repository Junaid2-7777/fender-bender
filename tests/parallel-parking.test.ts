import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadScenario } from '../src/campaign'
import { DrivingSimulation } from '../src/simulation'
import { replayCarSuv } from './fixtures/keyboard-routes'

// From the normal spawn, pass the gap and park in the opposite gear to the lesson.
const alternateApproaches = {
  'C03-A': 'F860 l95 B273 r95',
  'C03-B': 'F860 l95 B273 r95',
  'C03-C': 'F860 r95 B273 l95',
  'C04-A': 'B630 L82 F255 R82',
  'C04-B': 'B655 R82 F285 L82',
  'C04-C': 'B670 L88 F285 R88',
}

test('a clean parallel park counts from either end of the street in every C03 and C04 bay', async () => {
  for (const [id, route] of Object.entries(alternateApproaches)) {
    const sim = new DrivingSimulation(await loadScenario(id))
    replayCarSuv(sim, [route])
    assert.equal(sim.contactCount, 0, id)
    assert.equal(sim.complete, true, id)
  }
})

test('parallel bays still require the whole car inside, the indicated heading and a full stop', async () => {
  for (const id of Object.keys(alternateApproaches)) {
    const scenario = await loadScenario(id)
    const goal = scenario.phases[0].goals.find(goal => goal.kind === 'park')!
    const yaw = goal.yaw!
    const { x, z, width } = goal.zone
    const lateral = (width - scenario.vehicle.width) / 2 + 0.15
    const outside = new DrivingSimulation({ ...scenario, spawn: {
      x: x + lateral * Math.cos(yaw), z: z - lateral * Math.sin(yaw), yaw,
    } })
    outside.step({ brake: true }, 1)
    assert.equal(outside.complete, false, id)
    assert.equal(outside.feedback?.kind, 'outside-goal', id)

    const backwards = new DrivingSimulation({ ...scenario, spawn: { x, z, yaw: yaw + Math.PI } })
    backwards.step({ brake: true }, 1)
    assert.equal(backwards.complete, false, id)
    assert.equal(backwards.feedback?.kind, 'heading', id)

    const correction = new DrivingSimulation({ ...scenario, spawn: { x, z, yaw } })
    correction.step({ reverse: true, precision: true }, 0.4)
    assert.equal(correction.feedback?.kind, 'inside-goal', id)
    correction.step({ brake: true }, 0.12)
    assert.equal(correction.complete, false, id)
    correction.step({ brake: true }, 0.5)
    assert.equal(correction.clean, true, id)
  }
})
