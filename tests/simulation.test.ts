import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DrivingSimulation, pointInRectangle, rectangleCorners, rectanglesOverlap, vehicleFootprints } from '../src/simulation'
import type { Goal, Scenario, VehicleSpec } from '../src/scenario-types'

const car: VehicleSpec = {
  kind: 'car', model: 'car-hatch', color: '#ee704f', width: 1.8, length: 4.2, height: 1.5,
  wheelbase: 2.6, maxSteer: 0.6, rearAxle: 1.25,
}

const truck: VehicleSpec = {
  kind: 'truck', model: 'truck-day', color: '#276b78', width: 2.5, length: 5.4, height: 2.95,
  wheelbase: 3.25, maxSteer: 0.64, rearAxle: 1.45,
  trailer: {
    model: 'trailer-box', color: '#dddddd', width: 2.48, length: 7.5, height: 3.35,
    hitchOffset: 2.75, axleFromHitch: 4.85, centerFromHitch: 4.1, maxArticulation: 1.12,
  },
}

const finish: Goal = { kind: 'gate', label: 'Finish', zone: { x: 0, z: 40, width: 20, length: 0.2, yaw: 0 }, facing: 'forward' }

function makeScenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: 'TEST-A', family: 'TEST', title: 'Test drive', place: 'Training court', objective: 'Finish the route',
    mode: 'car', assistance: 'guided', theme: 'market', seed: 7, vehicle: car,
    spawn: { x: 0, z: 0, yaw: 0 }, bounds: { x: 0, z: 0, width: 120, length: 120 },
    obstacles: [], phases: [{ label: 'Drive', goals: [finish], cues: [], hints: [] }], ...overrides,
  }
}

test('locates the trailer from the articulation pose and uses oriented footprints', () => {
  const [cab, trailer] = vehicleFootprints(truck, { x: 1, z: 2, yaw: Math.PI / 2, trailerYaw: 0 })
  assert.equal(cab.x, 1)
  assert.ok(Math.abs(trailer.x - (1 - 2.75)) < 1e-9)
  assert.ok(Math.abs(trailer.z - (2 - 4.1)) < 1e-9)
  assert.equal(trailer.part, 'trailer')
  assert.equal(rectanglesOverlap({ x: 0, z: 0, width: 2, length: 4 }, { x: 2.2, z: 0, width: 2, length: 4 }), false)
  assert.equal(rectanglesOverlap({ x: 0, z: 0, width: 2, length: 4 }, { x: 2.2, z: 0, width: 2, length: 4, yaw: Math.PI / 4 }), true)
})

test('accepts steering at rest, separates precision from normal speed, and gives brake priority', () => {
  const sim = new DrivingSimulation(makeScenario())
  sim.step({ right: true }, 0.4)
  assert.equal(sim.pose.yaw, 0)
  assert.equal(sim.steering, -car.maxSteer)
  sim.step({ forward: true, right: true, precision: true }, 1)
  assert.ok(sim.pose.x < 0)
  assert.ok(sim.pose.yaw < 0)
  assert.ok(sim.speed > 0 && sim.speed < 1.3)
  sim.step({ forward: true }, 1.5)
  assert.ok(sim.speed > 3)
  sim.step({ forward: true, brake: true }, 0.4)
  assert.equal(sim.speed, 0)
  sim.step({ reverse: true }, 1)
  assert.ok(sim.speed < 0)
  assert.equal(sim.direction, 'reverse')
  sim.halt()
  assert.equal(sim.speed, 0)
})

test('requires a fresh direction input after forward and reverse conflict', () => {
  const sim = new DrivingSimulation(makeScenario())
  sim.step({ forward: true, reverse: true }, 0.3)
  sim.step({ forward: true }, 0.3)
  assert.equal(sim.pose.z, 0)
  assert.equal(sim.feedback?.kind, 'direction-conflict')
  sim.step({}, 0.1)
  assert.equal(sim.feedback, undefined)
  sim.step({ forward: true }, 0.3)
  assert.ok(sim.pose.z > 0)

  sim.step({ forward: true, reverse: true }, 0.1)
  sim.halt()
  const paused = sim.pose.z
  sim.step({ forward: true }, 0.2)
  assert.ok(sim.pose.z > paused)
})

test('stops before colliding, preserves replay poses, and permits a fresh contact after separating', () => {
  const obstacle = { id: 'wall', style: 'wall' as const, x: 0, z: 4.1, width: 6, length: 0.2 }
  const sim = new DrivingSimulation(makeScenario({ obstacles: [obstacle] }))
  sim.step({ brake: true }, 2.1)
  sim.step({ forward: true }, 3)
  assert.equal(sim.contactCount, 1)
  assert.equal(sim.speed, 0)
  assert.equal(sim.lastContact?.obstacleId, 'wall')
  assert.equal(sim.lastContact?.phase, 0)
  assert.equal(sim.lastContact?.step, 0)
  const frames = sim.lastContact!.frames
  assert.ok(frames.at(-1)!.time - frames[0].time >= 1.98)
  assert.ok(frames.some(frame => frame.braking))
  assert.equal(frames.at(-1)!.braking, false)
  assert.equal(rectanglesOverlap(vehicleFootprints(car, sim.pose)[0], obstacle), false)
  const stopped = sim.pose.z
  sim.step({ forward: true }, 1)
  assert.equal(sim.pose.z, stopped)
  assert.equal(sim.contactCount, 1)
  assert.equal(sim.feedback?.kind, 'contact')
  sim.step({ reverse: true }, 0.8)
  assert.ok(sim.pose.z < stopped - 0.06)
  assert.equal(sim.feedback, undefined)
  assert.equal(sim.lastContact?.obstacleStyle, 'wall')
  sim.step({ forward: true }, 1.5)
  assert.equal(sim.contactCount, 2)
})

test('ends On Demand and Solo attempts at the first collision until a full retry', () => {
  const obstacle = { id: 'wall', style: 'wall' as const, x: 0, z: 4.1, width: 6, length: 0.2 }
  for (const assistance of ['hint', 'solo'] as const) {
    const sim = new DrivingSimulation(makeScenario({ assistance, obstacles: [obstacle] }))
    sim.step({ forward: true }, 3)
    const stopped = { ...sim.pose }
    assert.equal(sim.failed, true)
    assert.equal(sim.complete, false)
    assert.equal(sim.speed, 0)
    assert.equal(sim.contactCount, 1)
    assert.equal(sim.lastContact?.obstacleId, 'wall')
    sim.step({ reverse: true }, 3)
    sim.step({ forward: true }, 3)
    assert.deepEqual(sim.pose, stopped)
    assert.equal(sim.contactCount, 1)
    assert.equal(sim.restartCheckpoint(), false)
    sim.restart()
    assert.equal(sim.failed, false)
    assert.equal(sim.contactCount, 0)
    assert.equal(sim.lastContact, undefined)
    assert.deepEqual(sim.pose, sim.scenario.spawn)
  }
})

test('holds the full car inside an entered turnaround until it faces the exit', () => {
  const zone = { x: 0, z: 0, width: 24, length: 18 }
  const goals: Goal[] = [
    { kind: 'gate', label: 'Enter', method: 'visit', zone },
    { kind: 'turn', label: 'Turn around', zone, yaw: Math.PI, tolerance: 0.18 },
    { ...finish, zone: { ...finish.zone, z: -15, yaw: Math.PI } },
  ]
  const sim = new DrivingSimulation(makeScenario({
    assistance: 'solo', spawn: { x: -4, z: -12, yaw: 0 }, phases: [{ label: 'Turnaround', goals, cues: [], hints: [] }],
  }))
  sim.step({ forward: true }, 8)
  assert.equal(sim.goal, goals[1])
  assert.equal(sim.feedback?.kind, 'turn-boundary')
  assert.equal(sim.contactCount, 0)
  assert.equal(sim.failed, false)
  assert.ok(rectangleCorners(vehicleFootprints(car, sim.pose)[0]).every(corner => pointInRectangle(zone, corner)))
  sim.step({ reverse: true }, 2)
  sim.step({ brake: true, left: true }, 1)
  for (let frame = 0; frame < 750 && sim.goal === goals[1]; frame++) sim.step({ forward: true, left: true, precision: true })
  assert.equal(sim.goal, goals[2])
  sim.step({ forward: true }, 8)
  assert.equal(sim.complete, true)
  assert.equal(sim.contactCount, 0)
})

test('waits for the trailer to align before releasing the turnaround boundary', () => {
  const zone = { x: 0, z: 0, width: 24, length: 24 }
  const turn: Goal = { kind: 'turn', label: 'Align cab and trailer', zone, yaw: 0, tolerance: 0.2, trailerTolerance: 0.24 }
  const sim = new DrivingSimulation(makeScenario({
    vehicle: truck, spawn: { x: 0, z: -1, yaw: 0, trailerYaw: 0.6 }, phases: [{ label: 'Turnaround', goals: [turn, finish], cues: [], hints: [] }],
  }))
  sim.step({ brake: true }, 0.2)
  assert.equal(sim.goal, turn)
  for (let frame = 0; frame < 400 && sim.goal === turn; frame++) sim.step({ forward: true, precision: true })
  assert.equal(sim.goal, finish)
  assert.equal(sim.contactCount, 0)
})

test('marks the corner that actually hits a curb, rather than the vehicle centerline', () => {
  const curb = { id: 'curb', style: 'curb' as const, x: 0, z: 4, width: 20, length: 0.25, height: 0.2 }
  const sim = new DrivingSimulation(makeScenario({ spawn: { x: 0, z: 0, yaw: Math.PI / 6 }, obstacles: [curb] }))
  sim.step({ forward: true }, 2)
  const event = sim.lastContact
  assert.ok(event)
  assert.equal(event.obstacleStyle, 'curb')
  assert.equal(event.side, 'front-right')
  assert.equal(event.message, 'Vehicle front-right corner touched the curb')
  assert.ok(event.impactSpeed > 0)
  const expected = rectangleCorners(vehicleFootprints(car, sim.pose)[0]).sort((a, b) => b.z - a.z)[0]
  assert.ok(Math.hypot(event.point.x - expected.x, event.point.z - expected.z) < 0.001)
})

test('checks overhead clearance against the contacting body height', () => {
  const roof = { id: 'roof', style: 'roof' as const, x: 0, z: 0, width: 5, length: 1, base: 3.1, height: 0.5 }
  const carSim = new DrivingSimulation(makeScenario({ spawn: { x: 0, z: -5, yaw: 0 }, obstacles: [roof] }))
  carSim.step({ forward: true }, 3)
  assert.equal(carSim.contactCount, 0)
  assert.ok(carSim.pose.z > 4)

  const rigSim = new DrivingSimulation(makeScenario({ vehicle: truck, spawn: { x: 0, z: -5, yaw: 0 }, obstacles: [roof] }))
  rigSim.step({ forward: true }, 5)
  assert.equal(rigSim.contactCount, 1)
  assert.equal(rigSim.lastContact?.part, 'trailer')
  assert.equal(rigSim.lastContact.side, 'roof')
  assert.equal(rigSim.lastContact.message, 'Trailer roof touched the overhead structure')
  rigSim.step({ reverse: true }, 1)
  assert.ok(rigSim.pose.z < 2.2)
})

test('counts a gate only when the whole vehicle crosses between the endpoints', () => {
  const gate: Goal = { kind: 'gate', label: 'Opening', zone: { x: 0, z: 4, width: 2.2, length: 0.15 }, facing: 'forward' }
  const phase = { label: 'Drive', goals: [gate], cues: [], hints: [] }
  const sim = new DrivingSimulation(makeScenario({ phases: [phase] }))
  sim.step({ forward: true, precision: true }, 3)
  assert.ok(sim.pose.z > 2)
  assert.equal(sim.complete, false)
  sim.step({ forward: true, precision: true }, 3)
  assert.equal(sim.complete, true)
  assert.equal(sim.clean, true)

  const bypass = new DrivingSimulation(makeScenario({ spawn: { x: 4, z: 0, yaw: 0 }, phases: [phase] }))
  bypass.step({ forward: true }, 3)
  assert.equal(bypass.complete, false)
  assert.equal(bypass.feedback?.kind, 'missed-gate')
  assert.equal(bypass.feedback?.message, 'Outside the end marks · return behind the stripe')
})

test('checks the trailer when visiting an intermediate area and crossing an ordered exit', () => {
  const visit: Goal = { kind: 'gate', label: 'Turning area', zone: { x: 0, z: 0, width: 4, length: 20 }, method: 'visit' }
  const exit: Goal = { kind: 'gate', label: 'Exit', zone: { x: 0, z: 17, width: 4, length: 0.15 }, facing: 'forward' }
  const sim = new DrivingSimulation(makeScenario({ vehicle: truck, spawn: { x: 0, z: -2, yaw: 0 }, phases: [{ label: 'Route', goals: [visit, exit], cues: [], hints: [] }] }))
  sim.step({ forward: true, precision: true }, 1)
  assert.equal(sim.stepIndex, 0)
  sim.step({ forward: true, precision: true }, 3)
  assert.equal(sim.stepIndex, 1)
  sim.step({ forward: true }, 5)
  assert.ok(sim.pose.z > exit.zone.z)
  assert.equal(sim.complete, false)
  sim.step({ forward: true }, 3)
  assert.equal(sim.complete, true)
})

test('rejects the wrong entry direction until the rig fully returns to the approach', () => {
  const gate: Goal = { kind: 'entry', label: 'Rear-first bay', zone: { x: 0, z: 4, width: 7, length: 0.15 }, facing: 'reverse' }
  const park: Goal = { kind: 'park', label: 'Bay', zone: { x: 0, z: 7, width: 3, length: 5 }, yaw: Math.PI }
  const phase = { label: 'Drive', goals: [gate, park], cues: [], hints: [] }
  const wrong = new DrivingSimulation(makeScenario({ phases: [phase] }))
  wrong.step({ forward: true }, 2.2)
  assert.equal(wrong.feedback?.kind, 'wrong-entry')
  assert.equal(wrong.stepIndex, 0)
  wrong.step({ reverse: true }, 5)
  assert.equal(wrong.feedback, undefined)

  const correct = new DrivingSimulation(makeScenario({ spawn: { x: 0, z: 0, yaw: Math.PI }, phases: [phase] }))
  correct.step({ reverse: true }, 3)
  assert.equal(correct.stepIndex, 1)
  correct.step({ brake: true }, 1)
  assert.equal(correct.complete, true)
})

test('waits for a settled full-body park and treats keep-clear as an objective constraint', () => {
  const park: Goal = { kind: 'park', label: 'Parking bay', zone: { x: 0, z: 0, width: 3.6, length: 5.5 }, yaw: 0 }
  const phase = { label: 'Drive', goals: [park], cues: [], hints: [] }
  const sim = new DrivingSimulation(makeScenario({ phases: [phase] }))
  sim.step({}, 0.3)
  assert.equal(sim.complete, false)
  sim.step({}, 0.06)
  assert.equal(sim.complete, true)

  const noPark = new DrivingSimulation(makeScenario({ phases: [{ ...phase, goals: [{ ...park, keepClear: [{ x: 0.8, z: 0, width: 0.5, length: 4 }] }] }] }))
  noPark.step({}, 1)
  assert.equal(noPark.complete, false)
  assert.equal(noPark.contactCount, 0)
  assert.equal(noPark.feedback?.kind, 'keep-clear')
})

test('keeps distant bay status quiet and reflects the nearby placement and stop states', () => {
  const park: Goal = { kind: 'park', label: 'Parking bay', zone: { x: 0, z: 4, width: 3.6, length: 6 }, yaw: 0 }
  const sim = new DrivingSimulation(makeScenario({
    spawn: { x: 0, z: -6, yaw: 0 }, phases: [{ label: 'Drive', goals: [park], cues: [], hints: [] }],
  }))
  sim.step({})
  const distant = sim.feedback
  assert.equal(distant, undefined)
  sim.step({ forward: true, precision: true }, 5)
  assert.equal(sim.feedback?.kind, 'outside-goal')
  assert.ok(sim.feedback?.point)
  sim.step({ forward: true, precision: true }, 4)
  assert.equal(sim.feedback?.kind, 'inside-goal')
  const moving = sim.pose.z
  sim.step({ brake: true }, 0.12)
  assert.ok(sim.pose.z - moving < 0.05)
  assert.equal(sim.feedback?.kind, 'settling')
  assert.equal(sim.complete, false)
  sim.step({ brake: true }, 0.35)
  assert.equal(sim.clean, true)
})

test('applies phase changes at a stop and restores a checkpoint with the attempt counts', () => {
  const park: Goal = { kind: 'park', label: 'Parking bay', zone: { x: 0, z: 0, width: 3.6, length: 5.5 }, yaw: 0 }
  const incoming = { id: 'shuttle', x: 4, z: 4, width: 2, length: 5, style: 'suv' as const }
  const sim = new DrivingSimulation(makeScenario({
    assistance: 'hint', phases: [
      { label: 'Arrive', goals: [park], cues: [], hints: [] },
      { label: 'Depart', goals: [finish], cues: [], hints: [], add: [incoming] },
    ],
  }))
  sim.recordHint()
  sim.step({}, 0.5)
  assert.equal(sim.phaseIndex, 1)
  assert.equal(sim.needsPhaseResume, true)
  assert.equal(sim.obstacles[0].id, 'shuttle')
  sim.step({ forward: true }, 1)
  assert.equal(sim.pose.z, 0)
  sim.resumePhase()
  sim.step({ forward: true }, 1)
  assert.ok(sim.pose.z > 0)
  assert.equal(sim.restartCheckpoint(), true)
  assert.equal(sim.pose.z, 0)
  assert.equal(sim.hintCount, 1)
  sim.restart()
  assert.equal(sim.phaseIndex, 0)
  assert.equal(sim.hintCount, 0)
  assert.equal(sim.obstacles.length, 0)
  assert.equal(sim.restartCheckpoint(), false)
})

test('stops articulation at the allowed angle and pulls forward to recover without an impact', () => {
  const sim = new DrivingSimulation(makeScenario({ vehicle: truck, spawn: { x: 0, z: 0, yaw: 0, trailerYaw: 0.6 } }))
  sim.step({ reverse: true }, 4)
  assert.equal(sim.speed, 0)
  assert.ok(Math.abs(sim.pose.trailerYaw ?? 0) <= truck.trailer!.maxArticulation + 1e-6)
  assert.equal(sim.contactCount, 0)
  const before = Math.abs(sim.pose.trailerYaw ?? 0)
  sim.step({ forward: true }, 2)
  assert.ok(Math.abs(sim.pose.trailerYaw ?? 0) < before)
})

test('predicts both bodies along a steering sweep without changing the current attempt', () => {
  const sim = new DrivingSimulation(makeScenario({ vehicle: truck }))
  const pose = { ...sim.pose }
  const sweep = sim.predictSweep({ forward: true, steer: 1, precision: true }, 1.5)
  assert.ok(sweep.length > 2)
  assert.equal(sweep[0].bodies.length, 2)
  assert.equal(sweep.at(-1)?.bodies[1].part, 'trailer')
  assert.ok((sweep.at(-1)?.pose.x ?? 0) > 0)
  assert.notEqual(sweep.at(-1)?.pose.yaw, sweep.at(-1)?.pose.trailerYaw)
  assert.deepEqual(sim.pose, pose)
  assert.equal(sim.speed, 0)
  assert.equal(sim.contactCount, 0)
})

test('matches live steering buildup in the preview and retains a last clear pose before contact', () => {
  const ramp = new DrivingSimulation(makeScenario())
  ramp.step({ left: true }, 0.12)
  const input = { forward: true, right: true, precision: true }
  const prediction = ramp.predictSweep(input, 0.39).at(-1)?.pose
  ramp.step(input, 0.39)
  assert.deepEqual(prediction, ramp.pose)

  const curb = { id: 'curb', style: 'curb' as const, x: 0, z: 2.255, width: 20, length: 0.13 }
  const blocked = new DrivingSimulation(makeScenario({ obstacles: [curb] }))
  const straight = { forward: true, precision: true }
  const lastClear = blocked.predictSweep(straight, 0.2).at(-1)?.pose
  assert.ok(lastClear && lastClear.z > 0.04)
  assert.ok(lastClear.z < curb.z - curb.length / 2 - car.length / 2)
  blocked.step(straight, 0.5)
  assert.equal(blocked.predictSweep(straight, 0.2).length, 1)
})
