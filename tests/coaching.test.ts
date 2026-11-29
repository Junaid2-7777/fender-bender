import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadScenario } from '../src/campaign'
import { pickCue, sameHintPose } from '../src/coaching'
import type { Cue, Pose } from '../src/scenario-types'

const pose: Pose = { x: 0, z: 0, yaw: 0 }
const lane = { x: 0, z: 0, width: 4, length: 8 }
const bay = { x: 0, z: 0, width: 2, length: 3 }

test('selects a local coaching instruction from the most relevant region and heading', () => {
  const approach: Cue = { text: 'Move into the lane', near: lane, step: 1 }
  const settle: Cue = { text: 'Brake inside the bay', near: bay, heading: { yaw: 0, tolerance: .08 }, step: 1 }
  assert.equal(pickCue([approach, settle], pose, 1, 'guided'), settle)
  assert.equal(pickCue([approach, settle], { ...pose, yaw: .3 }, 1, 'guided'), approach)
  assert.equal(pickCue([approach, settle], pose, 0, 'guided'), undefined)
})

test('an aligned fallback wins over an unqualified fallback', () => {
  const turn: Cue = { text: 'Turn inside the square' }
  const leave: Cue = { text: 'Drive out', heading: { yaw: Math.PI, tolerance: .12 } }
  assert.equal(pickCue([turn, leave], { ...pose, yaw: -Math.PI + .04 }, 0, 'guided'), leave)
  assert.equal(pickCue([turn, leave], pose, 0, 'guided'), turn)
})

test('trailer alignment cues follow the trailer independently of the cab', () => {
  const aim: Cue = { text: 'Aim the trailer between the rails', near: lane }
  const alignCab: Cue = { text: 'Straighten the cab', near: bay, heading: { yaw: 0, tolerance: .15, part: 'trailer' } }
  assert.equal(pickCue([aim, alignCab], { ...pose, yaw: .4, trailerYaw: .04 }, 0, 'guided'), alignCab)
  assert.equal(pickCue([aim, alignCab], { ...pose, trailerYaw: .4 }, 0, 'guided'), aim)
})

test('a recovery hint only appears for a matching issue and may point to a distant target', () => {
  const park: Cue = { text: 'Read both guide lines', focus: bay }
  const recover: Cue = { text: 'Pull ahead to straighten the hitch', recovery: 'articulation', focus: { ...bay, x: 40 } }
  assert.equal(pickCue([park, recover], pose, 0, 'hint'), park)
  assert.equal(pickCue([park, recover], pose, 0, 'hint', 'articulation'), recover)
})

test('next hint only advances at the same truck and trailer pose', () => {
  const started = { x: 2, z: 3, yaw: Math.PI, trailerYaw: -.5 }
  assert.ok(sameHintPose(started, { ...started, yaw: -Math.PI + .05, x: 2.1 }))
  assert.ok(!sameHintPose(started, { ...started, trailerYaw: -.77 }))
  assert.ok(!sameHintPose(started, { ...started, z: 4.2 }))
})

test('Canal promenade coaches each part of the nose-first route as the car reaches it', async () => {
  const scenario = await loadScenario('C03-A')
  const { cues } = scenario.phases[0]
  const instruction = (at: Pose, step = 0) => pickCue(cues, at, step, 'guided')?.text ?? ''
  assert.match(instruction(scenario.spawn), /drive straight.*turn left at the dashed bend/i)
  assert.match(instruction({ x: 2.59, z: -5.38, yaw: .4 }), /release steering.*diagonally/i)
  assert.match(instruction({ x: 4.65, z: -.45, yaw: .4 }), /steer right/i)
  assert.match(instruction({ x: 4.48, z: 1.06, yaw: 0 }, 1), /brake with the whole car inside/i)
})
