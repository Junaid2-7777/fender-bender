import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignScenarios, loadScenario } from '../src/campaign'
import { pickCue } from '../src/coaching'
import { DrivingSimulation, pointInRectangle, type DriveInput } from '../src/simulation'

const driveFrames = [156, 79, 46] as const

// F and R hold a direction. Letters a-c keep steering centered, d-f hold right,
// and g-i hold left. Each group uses the three 60 Hz frame counts above.
const witnesses: Record<string, string> = {
  'T01-A': 'Fa Fa Fa Fa Fa Fa Fa Fa',
  'T01-B': 'Fa Fa Fa Fa Fa Fa Fa Fa',
  'T01-C': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa',
  'T02-A': 'Fg Fg Fa Fb Fe Fb Fe Fe Fa Fg Fe Fh Fb Fh Re Rh Fb Fg Fa Fa Fa Fb Fe Fa Fa Fa Fa Fa Fa',
  'T02-B': 'Fd Fd Fa Fb Fh Fh Fb Fh Fa Fa Fe Fa Fe Rh Rb Fh Fd Fa Fa Fa Fa Fa Fa Fa Fa Fa Fe Fa Fa',
  'T02-C': 'Fg Fg Fa Fb Fe Fe Fb Fe Fe Fa Fg Fa Fh Re Rh Fe Fa Fg Fg Fa Fa Fa Fe Fa Fa Fa Fa Fa Fa Fa',
  'T03-A': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fb Fg Fh Fh Fh Fa Fd Fa Fd Rh Re Fa Fe Fa Fa Fa',
  'T03-B': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fd Fb Fe Fd Fa Fa Fg Fg Fg Fa Fe Fa Fa',
  'T03-C': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fg Fg Fb Fh Fa Fa Fd Fe Rh Re Fh Fa Fd Fe Fa Fa Fa',
  'T04-A': 'Ra Ra Ra Ra Ra Rb',
  'T04-B': 'Ra Ra Ra Ra Ra Rb',
  'T04-C': 'Ra Ra Ra Ra Ra Rb',
  'T05-A': 'Ra Ra Ra Ra Ra Re Rb Rh Re Rh Rh Ra Rb Fh Fh Fe Rh Ra Rb Rh Rd Fb Fi Fb Fc Ff Ri Rb Rc Rf',
  'T05-B': 'Ra Ra Ra Ra Rb Rh Rb Re Rh Rd Rb Rb Re Ra Ra Rg Fa Ff Fb Fc Fi Rf Rb Rb Rc Ri Ff Fb Fi',
  'T05-C': 'Ra Ra Ra Rb Re Rb Rh Ra Rh Ra Ra Rh Ra Re Rb Re Fb Fi Fb Fb Fc Rh Rb Rc Rf Fi Fc Ff',
  'T06-A': 'Ra Ra Ra Ra Ra Ra Ra Ra Ra',
  'T06-B': 'Ra Ra Ra Ra Ra Ra Ra Ra Ra',
  'T06-C': 'Ra Ra Ra Ra Ra Ra Ra Ra Ra',
  'T07-A': 'Rg Fd Fb Fd Fb Fe Fb Fh Re Ra Ra Ra Rb Rh Fe Fa Fh Rb Re Rb Rh Re Rb Re Ra Ra Ra Rh Fe Fh Re Ra Ra Rg Fb Ff Fb Fc Fh Rb Ra Ri Fa',
  'T07-B': 'Rd Fg Fb Fg Fb Fh Fe Fb Rh Ra Ra Rb Re Fh Fa Fe Rh Ra Re Rb Rh Ra Rh Ra Re Rh Ra Re Fh Fb Fe Rh Ra Rh Ra Ra Re Fh Rb Rf Fh Fb Ff Rh Rc Re Fa',
  'T07-C': 'Rg Fd Fb Fd Fb Fe Fb Fh Re Ra Ra Ra Rb Rh Fe Fb Fh Re Ra Ra Rh Fe Fh Fb Re Ra Rb Re Ra Ra Ra Fe Fd Fb Fh Re Ra Ra Rb Re Rh Rc Ri Fe Fc Fh Ra',
  'T08-A': 'Fd Fa Fa Fa Fh Fb Fg Fd Fh Fa Fb Fb Rh Rd Re Fg Fb Fg Fb Fg Fb Fg Fa Fg Fa Fa Fa Fb Fh Fa Fa Fa Fa Fa Fa',
  'T08-B': 'Fg Fa Fa Fa Fe Fb Fd Fa Fg Fb Re Rb Fd Rg Fd Fb Fd Fb Fd Fb Fd Fa Fd Fa Fa Fa Fe Fa Fa Fa Fa Fa Fa Fa',
  'T08-C': 'Fd Fa Fa Fa Fh Fb Fg Fd Fh Fb Fh Fb Fh Fa Fa Fd Fh Rd Fg Fb Fg Fb Fg Fb Fg Fa Fh Fa Fa Fa Fa Fa Fa Fg Fa Fa Fd Fa Fa Fb Fa',
  'T09-A': 'Ra Ra Re Rb Rh Ra Rh Rb Ra Ra Re Fh Fb Fe Fe Ra Ra Re',
  'T09-B': 'Ra Ra Ra Rh Rb Re Ra Re Re Ra Rh Ra Rh Fe Fa Fe Fb Fh Fi Fh Fb Ff Rh Rb Rf',
  'T09-C': 'Ra Ra Re Rb Rh Ra Rh Rb Rh Ra Rb Rb Rd Fb Fg Fb Fd Fa Re Re Rg Fa',
  'T10-A': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fb Fg Fg Fe Fa Fa Fh Fh Re Rh Fe Fb Fh Re Rh Fb Fe Fg Fa Fa Fa Fa Fa Fa Fa Fb Ra Ra Ra Ra Ri',
  'T10-B': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fd Fd Fa Fh Fe Fa Fh Fd Rb Fh Fe Rh Fb Fe Fh Fa Fa Fa Fa Fa Fa Fa Ra Ra Ra Ra Rf Rb Fi Ff',
  'T10-C': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fg Fg Fh Fb Fe Fe Fa Fh Fb Fh Re Rh Fb Fe Fb Fh Re Rb Fe Fa Re Fa Fa Fa Fa Fa Fa Fa Fa Ra Ra Ra Ra Rc Ri Rc Rf Fb',
}

const trucks = campaignScenarios.filter(scenario => scenario.mode === 'truck')

const commands = {
  F: { forward: true },
  FL: { forward: true, left: true },
  FR: { forward: true, right: true },
  B: { reverse: true },
  BL: { reverse: true, left: true },
  BR: { reverse: true, right: true },
} satisfies Record<string, DriveInput>

type Move = readonly [command: keyof typeof commands, frames: number]

// Full-length holds keep the gate approach and dock setup in recognizable legs.
const dispatchRoutes = {
  'T10-A': [['F', 1680], ['FL', 249], ['F', 740], ['FL', 249], ['F', 1024], ['B', 581], ['BL', 54]],
  'T10-B': [['F', 1680], ['FR', 249], ['F', 740], ['FR', 249], ['F', 1290], ['B', 984], ['BR', 94], ['F', 94]],
  'T10-C': [['F', 1680], ['FL', 249], ['F', 740], ['FL', 249], ['F', 1290], ['B', 740], ['BL', 58]],
} satisfies Record<string, Move[]>

const turnaroundApproach: Move[] = [
  ['F', 1290], ['F', 94], ['FL', 430], ['F', 136], ['FL', 249], ['F', 136], ['FL', 187], ['F', 94],
]

function hold(sim: DrivingSimulation, input: DriveInput, frames: number): void {
  for (let frame = 0; frame < frames && !sim.complete && !sim.needsPhaseResume; frame++) sim.step(input)
}

function drive(sim: DrivingSimulation, input: DriveInput, frames: number): void {
  if (sim.needsPhaseResume) sim.resumePhase()
  const steering = { right: input.right, left: input.left }
  hold(sim, steering, 39)
  hold(sim, { ...input, precision: true }, frames)
  hold(sim, { ...steering, brake: true }, 7)
}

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
      const maneuver = move.charCodeAt(1) - 'a'.charCodeAt(0)
      const right = maneuver >= 3 && maneuver < 6
      const left = maneuver >= 6
      drive(sim, { right, left, forward: move[0] === 'F', reverse: move[0] === 'R' }, driveFrames[maneuver % 3])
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
  assert.match(coach()?.text ?? '', /pull forward into the marked apron/)
  follow(sim, [['B', 740]])
  assert.match(coach()?.text ?? '', /pull forward into the marked apron/)
  follow(sim, [['FR', 430], ['F', 326]])
  assert.ok(staging && pointInRectangle(staging, sim.pose))
  assert.match(coach()?.text ?? '', /compare the trailer’s long sides with the marked rails/)
  follow(sim, [['BR', 136], ['B', 565]])
  assert.match(coach()?.text ?? '', /Back through the gap/)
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
  follow(sim, [...turnaroundApproach.slice(1), ['FL', 187], ['F', 1680]])
  assert.match(coach()?.text ?? '', /between the ends of the stripe/)
  const cabPastStripe = { x: -6.48, z: -17.96, yaw: -2.68, trailerYaw: -2.68 }
  assert.match(pickCue(sim.phase.cues, cabPastStripe, sim.stepIndex, 'guided')?.text ?? '', /trailer tail clears it/)
  follow(sim, [['FR', 326]])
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
