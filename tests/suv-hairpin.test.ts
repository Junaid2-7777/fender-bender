import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadScenario } from '../src/campaign'
import { DrivingSimulation } from '../src/simulation'
import { replayCarSuv } from './fixtures/keyboard-routes'

// An early turn skims the inner curb. A later turn takes the same SUV
// around the outside of the bend, close to the retaining wall.
const hairpins = [
  { id: 'S06-A', inner: 750, outer: 1098, turn: 'L400', across: 243 },
  { id: 'S06-B', inner: 781, outer: 1097, turn: 'L400', across: 276 },
  { id: 'S06-C', inner: 812, outer: 1093, turn: 'R400', across: 308 },
]

for (const { id, inner, outer, turn, across } of hairpins) {
  test(`${id} counts clean hairpins along either wall before the forward exit`, async () => {
    const scenario = await loadScenario(id)
    for (const approach of [inner, outer]) {
      const sim = new DrivingSimulation(scenario)
      replayCarSuv(sim, [`F${approach} ${turn} F${across} ${turn}`])
      assert.equal(sim.stepIndex, 1, `approach ${approach}: the turn should register`)
      assert.equal(sim.complete, false)
      replayCarSuv(sim, ['F1200'])
      assert.equal(sim.contactCount, 0)
      assert.equal(sim.complete, true)
    }

    const straight = new DrivingSimulation(scenario)
    replayCarSuv(straight, ['F1600'])
    assert.equal(straight.lastContact?.obstacleId, 'Outer retaining wall')
    assert.equal(straight.stepIndex, 0, 'Driving straight up the approach bypasses the bend')
  })
}
