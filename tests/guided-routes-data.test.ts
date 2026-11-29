import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { campaignScenarios, loadScenario } from '../src/campaign'
import type { GuidedSegment, GuidedSteering, Pose } from '../src/scenario-types'
import { DrivingSimulation } from '../src/simulation'
import { generate } from '../tools/generate-guided-routes'
import { replayKeyboardRoute } from './fixtures/keyboard-routes'

const generatedRoutes = new URL('../src/campaign/guided-routes.ts', import.meta.url)
const near = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z) < 0.003

test('compiled guide data matches the clean keyboard traces', () => {
  assert.ok(readFileSync(generatedRoutes, 'utf8').replaceAll('\r\n', '\n') === generate(),
    'Run npx tsx tools/generate-guided-routes.ts to refresh the Guided routes')
})

test('each Guided job has one connected route through all phases and only Guided jobs load a route', async () => {
  for (const meta of campaignScenarios) {
    const scenario = await loadScenario(meta.id)
    const route = scenario.guidedRoute
    if (meta.assistance !== 'guided') {
      assert.equal(route, undefined, meta.id)
      continue
    }
    assert.ok(route && route.length === scenario.phases.length, meta.id)
    let previous = scenario.spawn
    for (let i = 0; i < route.length; i++) {
      const segments: readonly GuidedSegment[] = route[i]
      assert.ok(segments.length, `${meta.id}: phase ${i + 1} has no route`)
      assert.equal(new Set(segments.map(segment => segment.step)).size, scenario.phases[i].goals.length,
        `${meta.id}: phase ${i + 1} has a missing route step`)
      let lastStep = 0
      for (const segment of segments) {
        const { points, step, steering } = segment
        const label = `${meta.id}: phase ${i + 1}, step ${step + 1}`
        assert.ok(step >= lastStep && step < scenario.phases[i].goals.length, `${label} is out of sequence`)
        assert.ok(points.length >= 2 && near(previous, points[0]), `${label} does not connect to the previous segment`)
        assert.equal(steering[0]?.at, 0, `${label} has no starting steering cue`)
        for (const [index, cue] of steering.entries()) {
          assert.ok(Number.isInteger(cue.at) && cue.at < points.length - 1, `${label} has a cue without remaining travel`)
          assert.ok(['left', 'right', 'center'].includes(cue.action), `${label} has an invalid steering cue`)
          const prior = steering[index - 1]
          if (prior) assert.ok(cue.at > prior.at && cue.action !== prior.action, `${label} repeats or reorders a steering cue`)
        }
        for (let p = 0; p < points.length; p++) {
          const { x, z, yaw, trailerYaw } = points[p]
          assert.ok([x, z, yaw].every(Number.isFinite), `${label} has an invalid pose`)
          assert.equal(Number.isFinite(trailerYaw), meta.mode === 'truck', `${label} has wrong trailer pose data`)
          if (p > 0) assert.ok(Math.hypot(x - points[p - 1].x, z - points[p - 1].z) <= 0.58, `${label} has a gap`)
        }
        previous = points.at(-1)!
        lastStep = step
      }
    }
  }
})

test('the T04-A reverse guide uses the actual steering keys and their positions', async () => {
  const scenario = await loadScenario('T04-A')
  const simulation = new DrivingSimulation(scenario)
  const segment = scenario.guidedRoute?.[0][0]
  assert.ok(segment && segment.direction === 'reverse')
  const expected: { action: GuidedSteering; pose: Pose }[] = []
  replayKeyboardRoute(simulation, (previous, _phase, _step, input) => {
    if (!input.reverse || !input.precision || simulation.pose === previous) return
    const action = input.left ? 'left' : input.right ? 'right' : 'center'
    if (expected.at(-1)?.action !== action) expected.push({ action, pose: previous })
  })
  assert.equal(simulation.clean, true)
  assert.deepEqual(expected.map(cue => cue.action), ['center', 'left', 'center', 'right', 'center'])
  assert.deepEqual(segment.steering.map(cue => cue.action), expected.map(cue => cue.action))
  segment.steering.forEach(({ at }, index) => assert.ok(near(segment.points[at], expected[index].pose)))
})
