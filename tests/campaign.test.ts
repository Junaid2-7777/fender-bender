import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { campaignScenarios, loadScenario } from '../src/campaign'
import { DrivingSimulation, type DriveInput } from '../src/simulation'

const witnesses = JSON.parse(readFileSync(
  new URL('./fixtures/car-suv-keyboard-witnesses.json', import.meta.url), 'utf8',
)) as Record<string, string[]>

// Each letter is one timed precision move. Uppercase L/R steer while driving
// forward, lowercase l/r steer while backing, and F/B travel straight.
const moves: Record<string, DriveInput> = {
  F: { forward: true },
  L: { forward: true, left: true },
  R: { forward: true, right: true },
  B: { reverse: true },
  l: { reverse: true, left: true },
  r: { reverse: true, right: true },
}

const witnessScenarios = campaignScenarios.filter(({ mode }) => mode !== 'truck')

test('provides a keyboard replay for every Car and SUV scenario', () => {
  assert.equal(witnessScenarios.length, 60)
  assert.deepEqual(Object.keys(witnesses).sort(), witnessScenarios.map(({ id }) => id).sort())
})

test('completes all Car and SUV scenarios without contacts using discrete driving inputs', async () => {
  for (const { id, mode } of witnessScenarios) {
    const scenario = await loadScenario(id)
    const sim = new DrivingSimulation(scenario)
    const precisionHold = mode === 'car' ? 0.99903 : 1.09087

    for (const segment of witnesses[id]) {
      if (sim.needsPhaseResume) sim.resumePhase()
      for (const code of segment) {
        const move = moves[code]
        assert.ok(move, `${id} has an invalid replay instruction ${code}`)
        const steering = { left: move.left, right: move.right }
        sim.step({ ...steering, brake: true }, 0.6)
        sim.step({ ...move, precision: true }, precisionHold)
        sim.step({ ...steering, brake: true }, 0.1)
      }
      sim.step({ brake: true }, 0.55)
    }

    assert.equal(sim.contactCount, 0, `${id} hit ${sim.lastContact?.obstacleId}`)
    assert.equal(sim.complete, true, `${id} did not complete: ${sim.feedback?.message ?? sim.goal?.label}`)
  }
})
