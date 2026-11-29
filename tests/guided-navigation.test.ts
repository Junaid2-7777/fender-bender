import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GuidedNavigation, guidingEdge } from '../src/guided-navigation'
import type { GuidedSegment, VehicleSpec } from '../src/scenario-types'

const outbound: GuidedSegment = { step: 0, direction: 'forward', points: [0, 1, 2, 3].map(z => ({ x: 0, z, yaw: 0 })) }
const backing: GuidedSegment = { step: 0, direction: 'reverse', points: [3, 2, 1].map(z => ({ x: 0, z, yaw: 0 })) }
const finish: GuidedSegment = { ...outbound, step: 1 }

test('advances only when stopped and aligned at a change of direction', () => {
  const navigation = new GuidedNavigation([[outbound, backing, finish]])
  const select = (z: number, yaw = 0, speed = 0) => navigation.move(0, 0, { x: 0, z, yaw }, speed)
  assert.deepEqual(select(0), { segment: outbound, from: 0, stopAtEnd: true })
  assert.equal(select(3, 0, 1)?.segment, outbound)
  assert.equal(select(3, Math.PI)?.segment, outbound)
  assert.deepEqual(select(3), { segment: backing, from: 0, stopAtEnd: false })
  assert.equal(select(2)?.from, 1)
  assert.equal(navigation.move(0, 1, { x: 0, z: 0, yaw: 0 }, 0)?.segment, finish)
  navigation.reset()
  assert.equal(select(0)?.segment, outbound)
})

test('traces the trailer rear while backing an articulated rig', () => {
  const vehicle: VehicleSpec = {
    kind: 'truck', model: 'truck-day', color: '#151e20', length: 5, width: 2, height: 3,
    rearAxle: 1.5, wheelbase: 3, maxSteer: .633,
    trailer: {
      model: 'trailer-box', color: '#eee', length: 6, width: 2, height: 3,
      hitchOffset: 2.5, axleFromHitch: 5, centerFromHitch: 3.5, maxArticulation: 1,
    },
  }
  const pose = { x: 2, z: 10, yaw: 0, trailerYaw: Math.PI / 2 }
  assert.deepEqual(guidingEdge(pose, vehicle, 'forward'), { x: 2, z: 12.5 })
  assert.deepEqual(guidingEdge(pose, vehicle, 'reverse'), { x: -4.5, z: 7.5 })
})
