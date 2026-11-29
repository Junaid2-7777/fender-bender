import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignScenarios, loadScenario } from '../src/campaign'
import { pickCue } from '../src/coaching'
import { DrivingSimulation, pointInRectangle } from '../src/simulation'
import {
  decodeTruckMove, dispatchRoutes, driveTruck as drive, holdFrames as hold, truckCommands as commands,
  truckWitnesses as witnesses, turnaroundApproach, turnaroundExit, turnaroundLoop, type TruckMove as Move,
} from './fixtures/keyboard-routes'

const trucks = campaignScenarios.filter(scenario => scenario.mode === 'truck')

test('parked vehicles block the straight approach in all nine staging and angled jobs', async () => {
  for (const { id } of trucks.filter(({ family }) => ['T01', 'T04', 'T06'].includes(family))) {
    const sim = new DrivingSimulation(await loadScenario(id))
    const driveForward = id.startsWith('T01')
    hold(sim, { [driveForward ? 'forward' : 'reverse']: true, precision: true }, 1500)
    assert.equal(sim.lastContact?.obstacleId,
      id.startsWith('T06') ? 'Parked beside the diagonal approach' : 'Parked across the approach', id)
    assert.equal(sim.complete, false, id)
  }
})

function follow(sim: DrivingSimulation, moves: readonly Move[]): void {
  for (const [command, frames] of moves) drive(sim, commands[command], frames)
}

test('every truck scenario has a driving witness', () => {
  assert.deepEqual(Object.keys(witnesses).sort(), trucks.map(scenario => scenario.id).sort())
})

for (const { id } of trucks) {
  test(`${id} completes without contact using digital steering`, async () => {
    const sim = new DrivingSimulation(await loadScenario(id))
    for (const move of witnesses[id].split(' ')) {
      const [input, frames] = decodeTruckMove(move)
      drive(sim, input, frames)
      assert.equal(sim.contactCount, 0, `${id} touched ${sim.lastContact?.obstacleId ?? 'an obstacle'}`)
    }
    hold(sim, { brake: true }, 25)
    assert.equal(sim.clean, true, `${id} stopped at objective ${sim.stepIndex + 1}: ${sim.feedback?.message ?? 'unfinished'}`)
  })
}

test('yard routes stay clean when any one hold ends 100 ms early or late', async () => {
  for (const [id, moves] of Object.entries(dispatchRoutes)) {
    const scenario = await loadScenario(id)
    for (const [shifted, offset] of [[-1, 0], ...moves.flatMap((_, index) => [[index, -6], [index, 6]])]) {
      const sim = new DrivingSimulation(scenario)
      const trial = shifted < 0 ? id : `${id} move ${shifted + 1} (${offset} frames)`
      moves.forEach(([command, frames], index) => {
        drive(sim, commands[command], frames + (index === shifted ? offset : 0))
        assert.notEqual(sim.feedback?.kind, 'articulation', `${trial} reached the hitch limit`)
      })
      hold(sim, { brake: true }, 25)
      assert.equal(sim.contactCount, 0, `${trial} touched ${sim.lastContact?.obstacleId}`)
      assert.equal(sim.clean, true, `${trial} stopped at ${sim.goal?.label ?? sim.feedback?.message}`)
    }
  }
})

test('dock coaching points from the apron to the rails and then the bay mouth', async () => {
  const sim = new DrivingSimulation(await loadScenario('T07-A'))
  const coach = () => pickCue(sim.phase.cues, sim.pose, sim.stepIndex, 'guided')
  const staging = coach()?.focus
  assert.match(coach()?.text ?? '', /Back into the open yard.*pull forward into the marked apron/)
  follow(sim, [['B', 740]])
  assert.match(coach()?.text ?? '', /pull forward into the marked apron/)
  follow(sim, [['FR', 430], ['F', 326]])
  assert.ok(staging && pointInRectangle(staging, sim.pose))
  assert.match(coach()?.text ?? '', /compare the trailer’s long sides with the marked rails/)
  follow(sim, [['BR', 136], ['B', 565]])
  assert.match(coach()?.text ?? '', /Back through the gap.*Pull forward to straighten/)
  follow(sim, [['BL', 249], ['B', 187]])
  assert.ok(Math.abs(sim.pose.yaw) > 0.25 && Math.abs(sim.pose.trailerYaw!) < 0.25)
  assert.match(coach()?.text ?? '', /Straighten the cab to match the trailer/)
  assert.equal(sim.contactCount, 0)

  const mirrored = new DrivingSimulation(await loadScenario('T07-B'))
  const hint = () => pickCue(mirrored.phase.hints, mirrored.pose, mirrored.stepIndex, 'hint')
  const mirroredApron = hint()?.focus
  assert.match(hint()?.text ?? '', /Pull forward into the open apron/)
  follow(mirrored, [['B', 565], ['FL', 430], ['FR', 34], ['FL', 187], ['FR', 187]])
  assert.ok(mirroredApron && pointInRectangle(mirroredApron, mirrored.pose))
  follow(mirrored, [['B', 565], ['BL', 58], ['B', 565]])
  assert.match(hint()?.text ?? '', /Check both trailer corners/)
  assert.equal(mirrored.contactCount, 0)
})

test('the mirrored parallel hint checks the trailer before suggesting final cab alignment', async () => {
  const scenario = await loadScenario('T09-B')
  const { hints } = scenario.phases[0]
  // Two poses captured on the clean keyboard route in the mirrored yard.
  const trailerAligned = { x: -2.373, z: 7.626, yaw: 1.266, trailerYaw: 1.481 }
  const cabAligned = { x: 0.792, z: 8.926, yaw: 1.359, trailerYaw: 1.277 }
  assert.match(pickCue(hints, trailerAligned, 0, 'hint')?.text ?? '', /straighten the cab/)
  assert.doesNotMatch(pickCue(hints, cabAligned, 0, 'hint')?.text ?? '', /straighten the cab and stop/)
})

test('the turnaround coach leads a forward loop from the turning area to the exit', async () => {
  const sim = new DrivingSimulation(await loadScenario('T08-A'))
  const coach = () => pickCue(sim.phase.cues, sim.pose, sim.stepIndex, 'guided')
  follow(sim, turnaroundApproach.slice(0, 1))
  assert.equal(sim.stepIndex, 1)
  assert.match(coach()?.text ?? '', /wide forward loop/)
  follow(sim, turnaroundLoop.slice(1))
  assert.match(coach()?.text ?? '', /between the ends of the stripe/)
  const cabPastStripe = { x: -6.48, z: -17.96, yaw: -2.68, trailerYaw: -2.68 }
  assert.match(pickCue(sim.phase.cues, cabPastStripe, sim.stepIndex, 'guided')?.text ?? '', /trailer tail clears it/)
  follow(sim, [turnaroundExit])
  assert.equal(sim.contactCount, 0)
  assert.equal(sim.clean, true)
})

test('turnaround recovery cues override the normal exit plan at the hitch limit and outside the end marks', async () => {
  const sim = new DrivingSimulation(await loadScenario('T08-A'))
  const coach = () => pickCue(sim.phase.cues, sim.pose, sim.stepIndex, 'guided', sim.feedback?.kind)
  const hint = () => pickCue(sim.phase.hints, sim.pose, sim.stepIndex, 'hint', sim.feedback?.kind)

  follow(sim, [...turnaroundApproach, ['FL', 252]])
  assert.equal(sim.feedback?.kind, 'articulation')
  assert.match(coach()?.text ?? '', /Straighten the wheels and pull forward/)
  assert.equal(hint()?.preview, 'forward')

  follow(sim, [['F', 150], ['FR', 180], ['F', 625]])
  assert.equal(sim.feedback?.kind, 'missed-gate')
  assert.match(coach()?.text ?? '', /Back the whole rig to the yard side/)
  assert.equal(hint()?.preview, 'reverse')

  follow(sim, [['B', 150]])
  assert.notEqual(sim.feedback?.kind, 'missed-gate')
  assert.equal(sim.contactCount, 0)
})
