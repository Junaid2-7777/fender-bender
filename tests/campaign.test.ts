import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignScenarios, loadScenario } from '../src/campaign'
import type { Scenario } from '../src/scenario-types'
import { DrivingSimulation } from '../src/simulation'
import { carSuvWitnesses as witnesses, frameRoutes, replayCarSuv } from './fixtures/keyboard-routes'

const witnessScenarios = campaignScenarios.filter(({ mode }) => mode !== 'truck')

function replay(scenario: Scenario, segments: string[], timingError: (move: number) => number = () => 0): DrivingSimulation {
  const sim = new DrivingSimulation(scenario)
  replayCarSuv(sim, segments, timingError)
  return sim
}

function assertClean(sim: DrivingSimulation, trial = sim.scenario.id): void {
  assert.equal(sim.contactCount, 0, `${trial} hit ${sim.lastContact?.obstacleId}`)
  assert.equal(sim.complete, true, `${trial} did not complete: ${sim.feedback?.message ?? sim.goal?.label}`)
}

test('provides a keyboard replay for every Car and SUV scenario', () => {
  assert.equal(witnessScenarios.length, 60)
  assert.deepEqual(Object.keys(witnesses).sort(), witnessScenarios.map(({ id }) => id).sort())
})

test('completes all Car and SUV scenarios without contacts using 60 Hz keyboard inputs', async () => {
  for (const { id } of witnessScenarios) {
    const scenario = await loadScenario(id)
    assertClean(replay(scenario, frameRoutes[id] ?? witnesses[id]))
  }
})

test('shorter keyboard routes remain clean when a key release is one frame early or late', async () => {
  for (const [id, segments] of Object.entries(frameRoutes)) {
    const scenario = await loadScenario(id)
    const count = segments.join(' ').split(' ').length
    for (const frames of [-1, 1]) {
      for (let move = 0; move < count; move++) {
        assertClean(replay(scenario, segments, (index) => index === move ? frames : 0), `${id} move ${move + 1} (${frames})`)
      }
      assertClean(replay(scenario, segments, () => frames), `${id} all moves (${frames})`)
    }
  }
})
