import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { campaignScenarios, loadScenario } from '../src/campaign'
import type { Scenario } from '../src/scenario-types'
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

// Longer, whole-frame holds model the decisions a player can make from the
// markings. Each string ends at a stop or at a compound job's checkpoint.
const frameRoutes: Record<string, string[]> = {
  'C07-A': ['F626 L298 F788'],
  'C07-B': ['F681 R287 F830'],
  'C07-C': ['F692 L277 F830'],
  'S01-A': ['F380 L42 F472'],
  'S03-A': ['r400 B416'],
  'S03-B': ['B69 l400 B459'],
  'S03-C': ['B109 r400 B502'],
  'S06-A': ['F868 L400 F243 L400 F662'],
  'S06-B': ['F899 L400 F276 L400 F701'],
  'S06-C': ['F930 R400 F308 R400 F740'],
  'S10-A': ['r400 B416', 'F257 R400 F640'],
  'S10-C': ['L43 F504 R400 F51 L400 F705', 'L440 F863'],
}

const witnessScenarios = campaignScenarios.filter(({ mode }) => mode !== 'truck')

function replay(scenario: Scenario, segments: string[], timingError: (move: number) => number = () => 0): DrivingSimulation {
  const sim = new DrivingSimulation(scenario)
  const defaultHold = scenario.mode === 'car' ? 60 : 65
  let moveIndex = 0
  const hold = (input: DriveInput, frames: number) => {
    for (let frame = 0; frame < frames && !sim.complete && !sim.needsPhaseResume; frame++) sim.step(input)
  }

  for (const segment of segments) {
    if (sim.needsPhaseResume) sim.resumePhase()
    const instructions = /\d/.test(segment) ? segment.split(' ') : [...segment]
    for (const instruction of instructions) {
      const move = moves[instruction[0]]
      const duration = instruction.length === 1 ? defaultHold : Number(instruction.slice(1))
      assert.ok(move && Number.isInteger(duration) && duration > 0, `${scenario.id} has an invalid replay instruction ${instruction}`)
      const steering = { left: move.left, right: move.right }
      hold({ ...steering, brake: true }, 36)
      hold({ ...move, precision: true }, duration + timingError(moveIndex++))
      hold({ ...steering, brake: true }, 6)
    }
    hold({ brake: true }, 33)
  }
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
