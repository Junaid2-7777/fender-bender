import { campaignScenarios, loadScenario } from '../src/campaign'
import type { Goal, ParkGoal, Point, Pose, Rectangle, Scenario } from '../src/scenario-types'
import { DrivingSimulation, SIMULATION_DT, pointInRectangle, rectangleCorners, rectanglesOverlap, vehicleFootprints, type DriveInput } from '../src/simulation'

// Route candidates use short geometric steps. The production simulation verifies every reported witness.
// Use --digital --compact --limit=27000 to regenerate fixtures with the game's fixed step.

interface Move {
  steer: number
  direction: 1 | -1
  seconds: number
}

interface SearchNode {
  pose: Pose
  goalIndex: number
  gate: boolean
  gateStarted: boolean
  length: number
  rank: number
  parent?: SearchNode
  move?: Move
}

const TAU = 2 * Math.PI
const PI = Math.PI
const TOLERANCE = 0.025
const OBSTACLE_MARGIN = 0.22
const PRECISION_SPEED = 0.95
const ACCELERATION = 3.6
const BRAKING = 17
const DRIVE_TIMES = [156, 79, 46].map(frames => frames * SIMULATION_DT)
const BRAKE_TIME = 7 * SIMULATION_DT
const STEERING_INPUTS = [0, -1, 1, -0.55, 0.55]

function angle(value: number): number {
  return Math.atan2(Math.sin(value), Math.cos(value))
}

function offset(point: Point, heading: number, distance: number): Point {
  return { x: point.x + Math.sin(heading) * distance, z: point.z + Math.cos(heading) * distance }
}

function local(zone: Rectangle, point: Point): Point {
  const dx = point.x - zone.x
  const dz = point.z - zone.z
  const yaw = zone.yaw ?? 0
  return { x: dx * Math.cos(yaw) - dz * Math.sin(yaw), z: dx * Math.sin(yaw) + dz * Math.cos(yaw) }
}

function projectedPose(scenario: Scenario, pose: Pose, steer: number, distance: number): Pose {
  const { vehicle } = scenario
  const trailer = vehicle.trailer!
  const rearAxle = offset(pose, pose.yaw, -vehicle.rearAxle)
  const turn = Math.tan(steer * vehicle.maxSteer) / vehicle.wheelbase * distance
  const yaw = angle(pose.yaw + turn)
  const chord = turn ? distance * 2 * Math.sin(turn / 2) / turn : distance
  const center = offset(offset(rearAxle, pose.yaw + turn / 2, chord), yaw, vehicle.rearAxle)
  const hitch = offset(pose, pose.yaw, -trailer.hitchOffset)
  const nextHitch = offset(center, yaw, -trailer.hitchOffset)
  const start = pose.trailerYaw ?? pose.yaw
  const dx = nextHitch.x - hitch.x
  const dz = nextHitch.z - hitch.z
  const rate = (heading: number) => (dx * Math.cos(heading) - dz * Math.sin(heading)) / trailer.axleFromHitch
  return { ...center, yaw, trailerYaw: angle(start + rate(start + rate(start) / 2)) }
}

function moveDistance(seconds: number): number {
  let speed = 0
  let distance = 0
  for (const [duration, acceleration] of [[seconds, ACCELERATION], [BRAKE_TIME, -BRAKING]]) {
    const steps = Math.ceil(duration * 120)
    const elapsed = duration / steps
    for (let i = 0; i < steps; i++) {
      const nextSpeed = Math.min(PRECISION_SPEED, Math.max(0, speed + acceleration * elapsed))
      distance += (speed + nextSpeed) / 2 * elapsed
      speed = nextSpeed
    }
  }
  return distance
}

function bodyAtPark(goal: ParkGoal, scenario: Scenario, pose: Pose): boolean {
  const [cab, trailer] = vehicleFootprints(scenario.vehicle, pose)
  const tolerance = (goal.tolerance ?? PI / 18) - 0.006
  return (goal.yaw === undefined || Math.abs(angle(cab.yaw - goal.yaw)) <= tolerance) &&
    (goal.trailerYaw === undefined || Math.abs(angle(trailer.yaw - goal.trailerYaw)) <= tolerance) &&
    rectangleCorners(cab).every(point => pointInRectangle(goal.zone, point, -TOLERANCE)) &&
    rectangleCorners(trailer).every(point => pointInRectangle(goal.trailerZone ?? goal.zone, point, -TOLERANCE)) &&
    !goal.keepClear?.some(zone => rectanglesOverlap(cab, zone, TOLERANCE) || rectanglesOverlap(trailer, zone, TOLERANCE))
}

function crossedGate(polygons: Point[][], width: number): boolean {
  for (const corners of polygons) {
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]
      const b = corners[(i + 1) % corners.length]
      if (a.z * b.z > 0 || Math.abs(b.z - a.z) < 1e-8) continue
      const x = a.x - a.z * (b.x - a.x) / (b.z - a.z)
      if (Math.abs(x) > width / 2 - TOLERANCE) return false
    }
  }
  return true
}

function targetDistance(scenario: Scenario, goal: Goal, pose: Pose, gate: boolean): number {
  const { vehicle } = scenario
  const trailer = vehicle.trailer!
  const rearExtent = trailer.hitchOffset + trailer.centerFromHitch + trailer.length / 2
  const yaw = goal.zone.yaw ?? 0
  const { x, z } = local(goal.zone, pose)
  if (goal.kind === 'park') {
    const target = offset(goal.zone, goal.yaw ?? yaw, (rearExtent - vehicle.length / 2) / 2)
    return Math.hypot(pose.x - target.x, pose.z - target.z) +
      9 * Math.abs(angle(pose.yaw - (goal.yaw ?? yaw))) +
      7 * Math.abs(angle((pose.trailerYaw ?? pose.yaw) - (goal.trailerYaw ?? goal.yaw ?? yaw)))
  }
  if (goal.kind === 'gate' && goal.method === 'visit') {
    const center = offset(pose, pose.yaw, (vehicle.length / 2 - rearExtent) / 2)
    return Math.hypot(center.x - goal.zone.x, center.z - goal.zone.z)
  }
  const direction = goal.facing === 'reverse' ? -1 : 1
  const heading = yaw + (direction < 0 ? PI : 0)
  const headingPenalty = 4.5 * Math.abs(angle(pose.yaw - heading))
  const edge = (direction > 0 ? rearExtent : vehicle.length / 2) + 0.3
  if (!gate && z > -vehicle.length / 2) return Math.hypot(x, z + rearExtent + 1) + headingPenalty
  return Math.hypot(x * 1.65, z - edge) + headingPenalty
}

class SearchQueue {
  readonly nodes: SearchNode[] = []

  push(node: SearchNode): void {
    let index = this.nodes.length
    this.nodes.push(node)
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      if (this.nodes[parent].rank <= node.rank) break
      this.nodes[index] = this.nodes[parent]
      index = parent
    }
    this.nodes[index] = node
  }

  pop(): SearchNode | undefined {
    const first = this.nodes[0]
    const last = this.nodes.pop()
    if (!last || this.nodes.length === 0) return first
    let index = 0
    while (index * 2 + 1 < this.nodes.length) {
      const left = index * 2 + 1
      const right = left + 1
      const child = right < this.nodes.length && this.nodes[right].rank < this.nodes[left].rank ? right : left
      if (last.rank <= this.nodes[child].rank) break
      this.nodes[index] = this.nodes[child]
      index = child
    }
    this.nodes[index] = last
    return first
  }
}

function replay(scenario: Scenario, moves: Move[]): DrivingSimulation {
  const sim = new DrivingSimulation(scenario)
  const hold = (input: DriveInput, frames: number) => {
    for (let frame = 0; frame < frames && !sim.complete; frame++) sim.step(input)
  }
  for (const { steer, direction, seconds } of moves) {
    if (sim.needsPhaseResume) sim.resumePhase()
    hold({ steer }, 39)
    hold({ steer, precision: true, forward: direction > 0, reverse: direction < 0 }, Math.round(seconds / SIMULATION_DT))
    hold({ steer, brake: true }, 7)
    if (sim.contactCount > 0) return sim
  }
  hold({ brake: true }, 25)
  return sim
}

function movementTo(node: SearchNode): Move[] {
  const moves: Move[] = []
  for (let current: SearchNode | undefined = node; current?.move; current = current.parent) moves.push(current.move)
  return moves.reverse()
}

function search(scenario: Scenario, nodeLimit: number): { moves?: Move[]; expanded: number; progress: number; remaining: number; closest?: Pose } {
  const goals = scenario.phases.flatMap(phase => phase.goals)
  const vehicle = scenario.vehicle
  const maxArticulation = vehicle.trailer!.maxArticulation - TOLERANCE
  const solid = scenario.obstacles.filter(obstacle => obstacle.solid !== false)
  const getCorners = (pose: Pose) => vehicleFootprints(vehicle, pose).map(rectangleCorners)
  const behind = (goal: Goal, pose: Pose) => getCorners(pose).flat().every(point => local(goal.zone, point).z <= 0)
  const initial: SearchNode = { pose: scenario.spawn, goalIndex: 0, gate: behind(goals[0], scenario.spawn), gateStarted: false, length: 0, rank: 0 }
  const queue = new SearchQueue()
  const seen = new Set<string>()
  const positionQuantum = 0.57
  const angleQuantum = TAU / 48
  const keyFor = ({ pose, goalIndex, gate, gateStarted }: SearchNode) => [
    Math.round(pose.x / positionQuantum), Math.round(pose.z / positionQuantum), Math.round(angle(pose.yaw) / angleQuantum),
    Math.round(angle(pose.yaw - (pose.trailerYaw ?? pose.yaw)) / angleQuantum), goalIndex, Number(gate), Number(gateStarted),
  ].join(',')
  const driveTimes = DRIVE_TIMES.map(seconds => ({ seconds, distance: moveDistance(seconds) }))
  const steering = process.argv.includes('--digital') ? STEERING_INPUTS.slice(0, 3) : STEERING_INPUTS
  queue.push(initial)
  let expanded = 0
  let progress = 0
  let remaining = Infinity
  let closest: Pose | undefined
  let rejected = 0

  while (expanded < nodeLimit) {
    const current = queue.pop()
    if (!current) break
    const key = keyFor(current)
    if (seen.has(key)) continue
    seen.add(key)
    expanded++
    const goal = goals[current.goalIndex]
    const h = targetDistance(scenario, goal, current.pose, current.gate)
    if (current.goalIndex > progress || (current.goalIndex === progress && h < remaining)) {
      progress = current.goalIndex
      remaining = h
      closest = current.pose
    }
    const directions = goal.kind === 'park' ? [-1, 1] as const : [1, -1] as const
    for (const direction of directions) {
      for (const steer of steering) {
        for (const { seconds, distance } of goal.kind === 'park' && h < 6 ? driveTimes : driveTimes.slice(0, 2)) {
          const subdivisions = Math.ceil(distance / 0.14)
          let pose = current.pose
          let gate = current.gate
          let gateStarted = current.gateStarted
          let goalIndex = current.goalIndex
          let blocked = false
          for (let index = 0; index < subdivisions; index++) {
            const currentGoal = goals[goalIndex]
            pose = projectedPose(scenario, pose, steer, direction * distance / subdivisions)
            const bodies = vehicleFootprints(vehicle, pose)
            const corners = bodies.map(rectangleCorners)
            if (Math.abs(angle(pose.yaw - pose.trailerYaw!)) > maxArticulation || bodies.some((body, i) =>
              corners[i].some(point => !pointInRectangle(scenario.bounds, point, -TOLERANCE)) ||
              solid.some(obstacle => (obstacle.base ?? 0) < body.height && rectanglesOverlap(body, obstacle, OBSTACLE_MARGIN)),
            )) {
              blocked = true
              break
            }
            if (currentGoal.kind === 'gate' && currentGoal.method === 'visit') {
              if (corners.flat().every(point => pointInRectangle(currentGoal.zone, point, -TOLERANCE))) goalIndex++
            } else if (currentGoal.kind !== 'park') {
              const projected = corners.map(points => points.map(point => local(currentGoal.zone, point)))
              const zs = projected.flat().map(point => point.z)
              if (Math.max(...zs) <= 0) {
                gate = true
                gateStarted = false
              } else if (gate) {
                const facing = currentGoal.facing === 'reverse' ? -1 : 1
                if (!gateStarted && currentGoal.facing && (direction !== facing || Math.cos(angle(pose.yaw - (currentGoal.zone.yaw ?? 0))) * facing <= 0.14)) {
                  blocked = true
                  break
                }
                gateStarted = true
                if (!crossedGate(projected, currentGoal.zone.width)) {
                  blocked = true
                  break
                }
                if (Math.min(...zs) > TOLERANCE) goalIndex++
              }
            }
            if (goalIndex >= goals.length) break
            if (currentGoal !== goals[goalIndex]) {
              gate = behind(goals[goalIndex], pose)
              gateStarted = false
            }
          }
          if (blocked) continue
          if (goalIndex < goals.length) {
            const objective = goals[goalIndex]
            if (objective.kind === 'park' && bodyAtPark(objective, scenario, pose)) goalIndex++
          }
          const move = { steer, direction, seconds }
          const length = current.length + distance + (current.move?.direction === direction ? 0 : 0.45)
          const child: SearchNode = { pose, gate, gateStarted, goalIndex, length, rank: 0, parent: current, move }
          if (goalIndex >= goals.length) {
            const moves = movementTo(child)
            const verification = replay(scenario, moves)
            if (verification.clean) return { moves, expanded, progress: goalIndex, remaining: 0 }
            if (rejected++ < 5 && process.argv.includes('--debug')) {
              console.log(`Rejected ${scenario.id} candidate`, verification.stepIndex, verification.feedback?.kind, verification.lastContact?.obstacleId, verification.pose)
            }
            continue
          }
          if (!seen.has(keyFor(child))) {
            child.rank = length + 3.25 * targetDistance(scenario, goals[goalIndex], pose, gate) - goalIndex * 210
            queue.push(child)
          }
        }
      }
    }
  }
  return { expanded, progress, remaining, closest }
}

const ids = process.argv.slice(2).filter(arg => !arg.startsWith('--'))
const nodeLimit = Number(process.argv.find(arg => arg.startsWith('--limit='))?.slice(8) ?? 15000)
let failed = false
const selected = campaignScenarios.filter(entry => entry.mode === 'truck' && (!ids.length || ids.some(id => entry.id.startsWith(id))))
if (selected.length === 0) throw new Error('No Truck scenario matched.')
for (const metadata of selected) {
  const scenario = await loadScenario(metadata.id)
  const result = search(scenario, nodeLimit)
  if (result.moves) {
    console.log(`${metadata.id}: clean · ${result.moves.length} moves · ${result.expanded} explored`)
    if (process.argv.includes('--moves')) console.log(JSON.stringify(result.moves))
    if (process.argv.includes('--compact')) {
      const steps = result.moves.map(move => {
        const index = STEERING_INPUTS.indexOf(move.steer) * DRIVE_TIMES.length + DRIVE_TIMES.indexOf(move.seconds)
        return `${move.direction === 1 ? 'F' : 'R'}${String.fromCharCode(97 + index)}`
      })
      console.log(`${metadata.id}=${steps.join(' ')}`)
    }
  } else {
    console.log(`${metadata.id}: no witness within ${result.expanded} states · step ${result.progress + 1} · remaining estimate ${result.remaining.toFixed(1)} m`)
    if (process.argv.includes('--moves')) console.log('Closest pose', result.closest)
    failed = true
  }
}
if (failed) process.exitCode = 1
