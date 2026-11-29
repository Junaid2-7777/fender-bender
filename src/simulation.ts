import type { EntryGoal, GateGoal, Goal, Obstacle, Point, Pose, Rectangle, Scenario, ScenarioPhase, VehicleSpec } from './scenario-types'

export const SIMULATION_DT = 1 / 60

const MAX_SUBSTEP = 1 / 120
const PARK_SETTLE_SECONDS = 0.35
const CONTACT_SEPARATION = 0.06
const EPSILON = 1e-7
const SNAPSHOT_LIMIT = 60

export interface DriveInput {
  forward?: boolean
  reverse?: boolean
  left?: boolean
  right?: boolean
  brake?: boolean
  precision?: boolean
  /** Direct yaw-axis input for authored routes. Positive points the nose toward +X at yaw zero. */
  steer?: number
}

export type VehiclePart = 'body' | 'trailer'

export interface BodyFootprint extends Rectangle {
  yaw: number
  height: number
  part: VehiclePart
}

export interface SweepSample {
  pose: Pose
  bodies: BodyFootprint[]
}

export interface ReplayFrame {
  time: number
  pose: Pose
  steering: number
}

export interface ContactEvent {
  obstacleId: string
  part: VehiclePart
  point: Point
  time: number
  pose: Pose
  frames: ReplayFrame[]
}

export interface SimulationFeedback {
  kind: 'contact' | 'articulation' | 'wrong-entry' | 'missed-gate' | 'outside-goal' | 'heading' | 'keep-clear' | 'settling' | 'phase-blocked'
  message: string
  point?: Point
  part?: VehiclePart
}

interface BlockingContact {
  id: string
  part: VehiclePart
  point: Point
}

interface Projection {
  min: number
  max: number
}

interface GateState {
  armed: boolean
  crossed: boolean
  rejected?: 'wrong-entry' | 'missed-gate'
}

interface Checkpoint {
  phaseIndex: number
  pose: Pose
}

const dynamics = {
  car: { forward: 5, reverse: 2.6, precision: 1.15, acceleration: 4.8 },
  suv: { forward: 4.6, reverse: 2.35, precision: 1.05, acceleration: 4.3 },
  truck: { forward: 4.1, reverse: 1.95, precision: 0.95, acceleration: 3.6 },
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

function approach(value: number, target: number, delta: number): number {
  return value < target ? Math.min(target, value + delta) : Math.max(target, value - delta)
}

function angleDifference(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}

function normalizePose(vehicle: VehicleSpec, pose: Pose): Pose {
  return vehicle.trailer ? { ...pose, trailerYaw: pose.trailerYaw ?? pose.yaw } : { ...pose }
}

function offset(point: Point, yaw: number, distance: number): Point {
  return { x: point.x + Math.sin(yaw) * distance, z: point.z + Math.cos(yaw) * distance }
}

function localPoint(rectangle: Rectangle, point: Point): Point {
  const yaw = rectangle.yaw ?? 0
  const x = point.x - rectangle.x
  const z = point.z - rectangle.z
  return { x: x * Math.cos(yaw) - z * Math.sin(yaw), z: x * Math.sin(yaw) + z * Math.cos(yaw) }
}

function worldPoint(rectangle: Rectangle, point: Point): Point {
  const yaw = rectangle.yaw ?? 0
  return {
    x: rectangle.x + point.x * Math.cos(yaw) + point.z * Math.sin(yaw),
    z: rectangle.z - point.x * Math.sin(yaw) + point.z * Math.cos(yaw),
  }
}

export function rectangleCorners(rectangle: Rectangle): Point[] {
  const x = rectangle.width / 2
  const z = rectangle.length / 2
  return [
    worldPoint(rectangle, { x: -x, z: -z }),
    worldPoint(rectangle, { x, z: -z }),
    worldPoint(rectangle, { x, z }),
    worldPoint(rectangle, { x: -x, z }),
  ]
}

export function pointInRectangle(rectangle: Rectangle, point: Point, padding = 0): boolean {
  const local = localPoint(rectangle, point)
  return Math.abs(local.x) <= rectangle.width / 2 + padding + EPSILON &&
    Math.abs(local.z) <= rectangle.length / 2 + padding + EPSILON
}

function inside(zone: Rectangle, body: Rectangle): boolean {
  return rectangleCorners(body).every(corner => pointInRectangle(zone, corner))
}

export function vehicleFootprints(vehicle: VehicleSpec, pose: Pose): BodyFootprint[] {
  const bodies: BodyFootprint[] = [{
    x: pose.x, z: pose.z, yaw: pose.yaw, width: vehicle.width, length: vehicle.length,
    height: vehicle.height, part: 'body',
  }]
  const trailer = vehicle.trailer
  if (trailer) {
    const yaw = pose.trailerYaw ?? pose.yaw
    const hitch = offset(pose, pose.yaw, -trailer.hitchOffset)
    bodies.push({
      ...offset(hitch, yaw, -trailer.centerFromHitch), yaw, width: trailer.width,
      length: trailer.length, height: trailer.height, part: 'trailer',
    })
  }
  return bodies
}

/** Separate along the two side/forward axes of each oriented rectangle. */
export function rectanglesOverlap(a: Rectangle, b: Rectangle, padding = 0): boolean {
  const aYaw = a.yaw ?? 0
  const bYaw = b.yaw ?? 0
  const dx = b.x - a.x
  const dz = b.z - a.z
  const aRadius = Math.hypot(a.width, a.length) / 2
  const bRadius = Math.hypot(b.width, b.length) / 2
  if (Math.abs(dx) >= aRadius + bRadius + padding || Math.abs(dz) >= aRadius + bRadius + padding) return false

  const deltaCos = Math.abs(Math.cos(aYaw - bYaw))
  const deltaSin = Math.abs(Math.sin(aYaw - bYaw))
  const aWidth = a.width / 2
  const aLength = a.length / 2
  const bWidth = b.width / 2
  const bLength = b.length / 2
  const aX = dx * Math.cos(aYaw) - dz * Math.sin(aYaw)
  const aZ = dx * Math.sin(aYaw) + dz * Math.cos(aYaw)
  const bX = dx * Math.cos(bYaw) - dz * Math.sin(bYaw)
  const bZ = dx * Math.sin(bYaw) + dz * Math.cos(bYaw)

  return Math.abs(aX) < aWidth + bWidth * deltaCos + bLength * deltaSin + padding &&
    Math.abs(aZ) < aLength + bLength * deltaCos + bWidth * deltaSin + padding &&
    Math.abs(bX) < bWidth + aWidth * deltaCos + aLength * deltaSin + padding &&
    Math.abs(bZ) < bLength + aLength * deltaCos + aWidth * deltaSin + padding
}

function nearestBoundaryPoint(rectangle: Rectangle, point: Point): Point {
  const local = localPoint(rectangle, point)
  const halfWidth = rectangle.width / 2
  const halfLength = rectangle.length / 2
  const x = clamp(local.x, -halfWidth, halfWidth)
  const z = clamp(local.z, -halfLength, halfLength)
  if (x !== local.x || z !== local.z) return worldPoint(rectangle, { x, z })
  if (halfWidth - Math.abs(x) < halfLength - Math.abs(z)) {
    return worldPoint(rectangle, { x: Math.sign(x || 1) * halfWidth, z })
  }
  return worldPoint(rectangle, { x, z: Math.sign(z || 1) * halfLength })
}

function collidesVertically(body: BodyFootprint, obstacle: Obstacle): boolean {
  const base = obstacle.base ?? 0
  return obstacle.solid !== false && base < body.height - EPSILON && base + (obstacle.height ?? 2) > EPSILON
}

function projectToGate(zone: Rectangle, bodies: BodyFootprint[]): Point[][] {
  return bodies.map(body => rectangleCorners(body).map(corner => localPoint(zone, corner)))
}

function lengthRange(polygons: Point[][]): Projection {
  let min = Infinity
  let max = -Infinity
  for (const corners of polygons) {
    for (const corner of corners) {
      min = Math.min(min, corner.z)
      max = Math.max(max, corner.z)
    }
  }
  return { min, max }
}

function outsideGateSpan(zone: Rectangle, polygons: Point[][]): boolean {
  const halfWidth = zone.width / 2 + EPSILON
  for (const corners of polygons) {
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]
      const b = corners[(i + 1) % corners.length]
      if (Math.abs(a.z) <= EPSILON && Math.abs(a.x) > halfWidth) return true
      if (a.z * b.z < 0) {
        const x = a.x + (b.x - a.x) * (-a.z / (b.z - a.z))
        if (Math.abs(x) > halfWidth) return true
      }
    }
  }
  return false
}

function advancePose(vehicle: VehicleSpec, pose: Pose, steering: number, distance: number): Pose {
  const axle = offset(pose, pose.yaw, -vehicle.rearAxle)
  const turn = Math.tan(steering) / vehicle.wheelbase * distance
  const yaw = angleDifference(pose.yaw + turn, 0)
  const chord = Math.abs(turn) < EPSILON ? distance : distance * 2 * Math.sin(turn / 2) / turn
  const nextAxle = offset(axle, pose.yaw + turn / 2, chord)
  const nextPose: Pose = { ...offset(nextAxle, yaw, vehicle.rearAxle), yaw }

  const trailer = vehicle.trailer
  if (trailer) {
    const trailerYaw = pose.trailerYaw ?? pose.yaw
    const hitch = offset(pose, pose.yaw, -trailer.hitchOffset)
    const nextHitch = offset(nextPose, yaw, -trailer.hitchOffset)
    const dx = nextHitch.x - hitch.x
    const dz = nextHitch.z - hitch.z
    const turnRate = (heading: number) => (dx * Math.cos(heading) - dz * Math.sin(heading)) / trailer.axleFromHitch
    nextPose.trailerYaw = angleDifference(trailerYaw + turnRate(trailerYaw + turnRate(trailerYaw) / 2), 0)
  }
  return nextPose
}

function steeringAxis(input: DriveInput): number {
  if (input.steer !== undefined && Number.isFinite(input.steer)) return clamp(input.steer, -1, 1)
  return Number(Boolean(input.left)) - Number(Boolean(input.right))
}

function driveDirection(input: DriveInput): number {
  return Number(Boolean(input.forward)) - Number(Boolean(input.reverse))
}

function nextSpeed(vehicle: VehicleSpec, speed: number, requested: number, input: DriveInput, elapsed: number): number {
  const settings = dynamics[vehicle.kind]
  if (input.brake) return approach(speed, 0, 17 * elapsed)
  if (!requested || speed * requested < 0) return approach(speed, 0, 7 * elapsed)
  const normal = requested > 0 ? settings.forward : settings.reverse
  const target = (input.precision ? Math.min(normal, settings.precision) : normal) * requested
  const rate = Math.abs(target) > Math.abs(speed) ? settings.acceleration : 7
  return approach(speed, target, rate * elapsed)
}

export class DrivingSimulation {
  pose: Pose
  speed = 0
  steering = 0
  phaseIndex = 0
  stepIndex = 0
  contactCount = 0
  hintCount = 0
  lastContact: ContactEvent | undefined
  complete = false
  needsPhaseResume = false
  obstacles: Obstacle[]

  private elapsed = 0
  private headingDirection = 1
  private blockedDirection = 0
  private directionConflict = false
  private settledSeconds = 0
  private activeContacts = new Set<string>()
  private history: ReplayFrame[] = []
  private checkpoint: Checkpoint | undefined
  private gate: GateState = { armed: false, crossed: false }
  private entryIndex: number | undefined
  private goalFeedback: SimulationFeedback | undefined
  private notice: { feedback: SimulationFeedback; until: number } | undefined

  constructor(readonly scenario: Scenario) {
    this.pose = normalizePose(scenario.vehicle, scenario.spawn)
    this.obstacles = this.obstaclesForPhase(0)
    this.resetGoalTracking()
    this.saveReplayFrame()
  }

  get phase(): ScenarioPhase {
    return this.scenario.phases[this.phaseIndex]
  }

  get goal(): Goal | undefined {
    return this.phase?.goals[this.stepIndex]
  }

  get clean(): boolean {
    return this.complete && this.contactCount === 0
  }

  /** Most recent travel direction, still available when the vehicle comes to rest. */
  get direction(): 'forward' | 'reverse' {
    return this.headingDirection < 0 ? 'reverse' : 'forward'
  }

  get feedback(): SimulationFeedback | undefined {
    return this.notice && this.elapsed < this.notice.until ? this.notice.feedback : this.goalFeedback
  }

  step(input: DriveInput, seconds = SIMULATION_DT): void {
    if (this.complete || this.needsPhaseResume || !Number.isFinite(seconds) || seconds <= 0) return
    const duration = Math.min(seconds, 10)
    const steps = Math.ceil(duration / MAX_SUBSTEP)
    const elapsed = duration / steps
    for (let i = 0; i < steps && !this.complete && !this.needsPhaseResume; i++) {
      this.tick(input, elapsed)
    }
  }

  halt(): void {
    this.speed = 0
    this.settledSeconds = 0
    this.blockedDirection = 0
    this.directionConflict = false
  }

  recordHint(): void {
    if (!this.complete && !this.needsPhaseResume && this.scenario.assistance === 'hint') this.hintCount++
  }

  restart(): void {
    this.contactCount = 0
    this.hintCount = 0
    this.lastContact = undefined
    this.checkpoint = undefined
    this.elapsed = 0
    this.resetAttemptPosition(0, this.scenario.spawn)
  }

  restartCheckpoint(): boolean {
    if (!this.checkpoint) return false
    this.resetAttemptPosition(this.checkpoint.phaseIndex, this.checkpoint.pose)
    return true
  }

  resumePhase(): void {
    this.needsPhaseResume = false
  }

  predictSweep(input?: DriveInput, seconds = 1.55): SweepSample[] {
    const vehicle = this.scenario.vehicle
    const preview = input ?? {
      forward: this.headingDirection > 0,
      reverse: this.headingDirection < 0,
      steer: this.steering / vehicle.maxSteer,
      precision: true,
    }
    const direction = driveDirection(preview)
    const steering = steeringAxis(preview) * vehicle.maxSteer
    const samples: SweepSample[] = [{ pose: { ...this.pose }, bodies: vehicleFootprints(vehicle, this.pose) }]
    if (!direction || preview.brake || !Number.isFinite(seconds)) return samples

    let pose = this.pose
    let speed = this.speed
    const steps = Math.ceil(clamp(seconds, 0, 4) / MAX_SUBSTEP)
    for (let i = 1; i <= steps; i++) {
      const previousSpeed = speed
      speed = nextSpeed(vehicle, speed, direction, preview, MAX_SUBSTEP)
      const nextPose = advancePose(vehicle, pose, steering, (previousSpeed + speed) / 2 * MAX_SUBSTEP)
      const bodies = vehicleFootprints(vehicle, nextPose)
      if (this.findCollision(bodies) || this.exceedsHitchLimit(pose, nextPose)) break
      pose = nextPose
      if (i % 12 === 0 || i === steps) samples.push({ pose, bodies })
    }
    return samples
  }

  private tick(input: DriveInput, elapsed: number): void {
    this.elapsed += elapsed
    const vehicle = this.scenario.vehicle
    const steerTarget = steeringAxis(input) * vehicle.maxSteer
    this.steering = approach(this.steering, steerTarget, vehicle.maxSteer * (steerTarget === 0 ? 4.7 : 3.3) * elapsed)

    if (input.forward && input.reverse) this.directionConflict = true
    if (!input.forward && !input.reverse) this.directionConflict = false
    if ((this.blockedDirection > 0 && !input.forward) || (this.blockedDirection < 0 && !input.reverse)) this.blockedDirection = 0
    const direction = driveDirection(input)
    const blocked = this.directionConflict || direction === this.blockedDirection
    const speed = nextSpeed(vehicle, this.speed, blocked ? 0 : direction, input, elapsed)
    const distance = (this.speed + speed) / 2 * elapsed
    this.speed = speed

    if (Math.abs(distance) > EPSILON) {
      this.headingDirection = Math.sign(distance)
      this.move(distance)
    }
    const bodies = vehicleFootprints(vehicle, this.pose)
    this.releaseSeparatedContacts(bodies)
    this.updateGoal(bodies, elapsed, direction !== 0 && !input.brake)
    if (!this.needsPhaseResume && !this.complete) this.saveReplayFrame()
  }

  private move(distance: number): void {
    const vehicle = this.scenario.vehicle
    const previous = this.pose
    const proposed = advancePose(vehicle, previous, this.steering, distance)
    const collision = this.findCollision(vehicleFootprints(vehicle, proposed))
    const articulation = this.exceedsHitchLimit(previous, proposed)
    if (!collision && !articulation) {
      this.pose = proposed
      return
    }

    // Keep the latest valid fraction of this short step. A reversed input can move away from it.
    let clear = 0
    let blocked = 1
    let hit = collision
    let hitchStopped = articulation
    for (let i = 0; i < 12; i++) {
      const fraction = (clear + blocked) / 2
      const candidate = advancePose(vehicle, previous, this.steering, distance * fraction)
      const candidateHit = this.findCollision(vehicleFootprints(vehicle, candidate))
      const candidateArticulation = this.exceedsHitchLimit(previous, candidate)
      if (candidateHit || candidateArticulation) {
        blocked = fraction
        hit = candidateHit
        hitchStopped = candidateArticulation
      } else {
        clear = fraction
        this.pose = candidate
      }
    }

    this.speed = 0
    this.blockedDirection = Math.sign(distance)
    if (hit) this.recordContact(hit)
    else if (hitchStopped) {
      this.notice = { feedback: { kind: 'articulation', message: 'Hitch angle limit', part: 'trailer' }, until: this.elapsed + 1.35 }
    }
  }

  private exceedsHitchLimit(previous: Pose, proposed: Pose): boolean {
    const trailer = this.scenario.vehicle.trailer
    if (!trailer) return false
    const prior = Math.abs(angleDifference(previous.yaw, previous.trailerYaw ?? previous.yaw))
    const next = Math.abs(angleDifference(proposed.yaw, proposed.trailerYaw ?? proposed.yaw))
    return next > trailer.maxArticulation + EPSILON && next > prior + EPSILON
  }

  private findCollision(bodies: BodyFootprint[], obstacles = this.obstacles): BlockingContact | undefined {
    for (const body of bodies) {
      const outside = rectangleCorners(body).find(corner => !pointInRectangle(this.scenario.bounds, corner))
      if (outside) return { id: 'bounds', part: body.part, point: nearestBoundaryPoint(this.scenario.bounds, outside) }
      for (const obstacle of obstacles) {
        if (collidesVertically(body, obstacle) && rectanglesOverlap(body, obstacle)) {
          return { id: obstacle.id, part: body.part, point: nearestBoundaryPoint(obstacle, body) }
        }
      }
    }
    return undefined
  }

  private releaseSeparatedContacts(bodies: BodyFootprint[]): void {
    for (const id of this.activeContacts) {
      if (id === 'bounds') {
        const clear = bodies.every(body => rectangleCorners(body).every(corner => pointInRectangle(this.scenario.bounds, corner, -CONTACT_SEPARATION)))
        if (clear) this.activeContacts.delete(id)
      } else {
        const obstacle = this.obstacles.find(item => item.id === id)
        if (!obstacle || bodies.every(body => !collidesVertically(body, obstacle) || !rectanglesOverlap(body, obstacle, CONTACT_SEPARATION))) {
          this.activeContacts.delete(id)
        }
      }
    }
  }

  private recordContact(contact: BlockingContact): void {
    this.notice = {
      feedback: {
        kind: 'contact', message: contact.id === 'bounds' ? 'Reached the driving boundary' : contact.part === 'trailer' ? 'Trailer contact' : 'Vehicle contact',
        point: contact.point, part: contact.part,
      },
      until: this.elapsed + 1.35,
    }
    if (this.activeContacts.has(contact.id)) return
    this.activeContacts.add(contact.id)
    this.contactCount++
    const frame = this.replayFrame()
    this.lastContact = { obstacleId: contact.id, part: contact.part, point: contact.point, time: frame.time, pose: frame.pose, frames: [...this.history, frame] }
  }

  private updateGoal(bodies: BodyFootprint[], elapsed: number, driving: boolean): void {
    this.goalFeedback = undefined
    if (this.entryIndex !== undefined) {
      const entry = this.phase.goals[this.entryIndex] as EntryGoal
      if (lengthRange(projectToGate(entry.zone, bodies)).max <= EPSILON) {
        this.stepIndex = this.entryIndex
        this.resetGoalTracking()
      }
    }

    const goal = this.goal
    if (!goal) return
    if (goal.kind === 'park') {
      const issue = this.parkingIssue(goal, bodies)
      if (issue || driving || Math.abs(this.speed) > EPSILON) {
        this.settledSeconds = 0
        this.goalFeedback = issue
      } else {
        this.settledSeconds += elapsed
        this.goalFeedback = { kind: 'settling', message: 'Hold the stop' }
        if (this.settledSeconds + EPSILON >= PARK_SETTLE_SECONDS) this.finishGoal(goal)
      }
      return
    }

    if (goal.kind === 'gate' && goal.method === 'visit') {
      if (bodies.every(body => inside(goal.zone, body))) this.finishGoal(goal)
      return
    }
    this.updateGate(goal, bodies)
  }

  private parkingIssue(goal: Extract<Goal, { kind: 'park' }>, [body, trailer]: BodyFootprint[]): SimulationFeedback | undefined {
    if (!inside(goal.zone, body)) {
      return { kind: 'outside-goal', message: 'Vehicle footprint outside the parking area', part: 'body' }
    }
    if (trailer && !inside(goal.trailerZone ?? goal.zone, trailer)) {
      return { kind: 'outside-goal', message: 'Trailer footprint outside the parking area', part: 'trailer' }
    }
    const tolerance = goal.tolerance ?? Math.PI / 18
    if (goal.yaw !== undefined && Math.abs(angleDifference(body.yaw, goal.yaw)) > tolerance) {
      return { kind: 'heading', message: 'Vehicle heading outside the marked direction', part: 'body' }
    }
    const trailerYaw = goal.trailerYaw ?? goal.yaw
    if (trailer && trailerYaw !== undefined && Math.abs(angleDifference(trailer.yaw, trailerYaw)) > tolerance) {
      return { kind: 'heading', message: 'Trailer heading outside the marked direction', part: 'trailer' }
    }
    if (goal.keepClear?.some(zone => rectanglesOverlap(zone, body) || (trailer && rectanglesOverlap(zone, trailer)))) {
      return { kind: 'keep-clear', message: 'Marked area must remain clear' }
    }
    return undefined
  }

  private updateGate(goal: EntryGoal | GateGoal, bodies: BodyFootprint[]): void {
    const projected = projectToGate(goal.zone, bodies)
    const range = lengthRange(projected)
    if (range.max <= EPSILON) {
      this.gate = { armed: true, crossed: false }
      return
    }
    if (this.gate.armed) {
      if (!this.gate.crossed) {
        this.gate.crossed = true
        if (goal.facing) {
          const required = goal.facing === 'forward' ? 1 : -1
          const alignment = Math.cos(this.pose.yaw - (goal.zone.yaw ?? 0)) * required
          if (this.headingDirection !== required || alignment <= 0.1) this.gate.rejected = 'wrong-entry'
        }
      }
      if (!this.gate.rejected && outsideGateSpan(goal.zone, projected)) this.gate.rejected = 'missed-gate'
      if (!this.gate.rejected && range.min >= -EPSILON) {
        this.finishGoal(goal)
        return
      }
    }
    if (this.gate.rejected === 'wrong-entry') {
      const direction = goal.facing === 'forward' ? 'nose-first' : 'rear-first'
      this.goalFeedback = { kind: 'wrong-entry', message: `This opening requires a ${direction} crossing` }
    } else if (this.gate.rejected || (!this.gate.armed && range.min > EPSILON)) {
      this.goalFeedback = { kind: 'missed-gate', message: `Pending crossing · ${goal.label}` }
    }
  }

  private finishGoal(goal: Goal): void {
    const next = this.stepIndex + 1
    if (next < this.phase.goals.length) {
      this.stepIndex = next
      this.resetGoalTracking()
      if (goal.kind === 'entry') this.entryIndex = next - 1
      return
    }

    const nextPhase = this.phaseIndex + 1
    if (nextPhase === this.scenario.phases.length) {
      this.complete = true
      this.stepIndex = next
      this.halt()
      this.goalFeedback = undefined
      this.notice = undefined
      return
    }
    const obstacles = this.obstaclesForPhase(nextPhase)
    if (this.findCollision(vehicleFootprints(this.scenario.vehicle, this.pose), obstacles)) {
      this.goalFeedback = { kind: 'phase-blocked', message: 'The new layout needs more room at this stopping position' }
      return
    }

    this.halt()
    this.phaseIndex = nextPhase
    this.stepIndex = 0
    this.obstacles = obstacles
    this.checkpoint = { phaseIndex: nextPhase, pose: { ...this.pose } }
    this.needsPhaseResume = true
    this.activeContacts.clear()
    this.history = []
    this.notice = undefined
    this.resetGoalTracking()
    this.saveReplayFrame()
  }

  private resetGoalTracking(): void {
    this.settledSeconds = 0
    this.entryIndex = undefined
    this.goalFeedback = undefined
    this.gate = { armed: false, crossed: false }
    const goal = this.goal
    if (goal && (goal.kind === 'entry' || (goal.kind === 'gate' && goal.method !== 'visit'))) {
      const bodies = vehicleFootprints(this.scenario.vehicle, this.pose)
      this.gate.armed = lengthRange(projectToGate(goal.zone, bodies)).max <= EPSILON
    }
  }

  private resetAttemptPosition(phaseIndex: number, pose: Pose): void {
    this.pose = normalizePose(this.scenario.vehicle, pose)
    this.speed = 0
    this.steering = 0
    this.phaseIndex = phaseIndex
    this.stepIndex = 0
    this.complete = false
    this.needsPhaseResume = false
    this.headingDirection = 1
    this.blockedDirection = 0
    this.directionConflict = false
    this.activeContacts.clear()
    this.obstacles = this.obstaclesForPhase(phaseIndex)
    this.history = []
    this.notice = undefined
    this.resetGoalTracking()
    this.saveReplayFrame()
  }

  private obstaclesForPhase(index: number): Obstacle[] {
    const obstacles = new Map(this.scenario.obstacles.map(obstacle => [obstacle.id, obstacle]))
    for (const phase of this.scenario.phases.slice(0, index + 1)) {
      for (const id of phase.remove ?? []) obstacles.delete(id)
      for (const obstacle of phase.add ?? []) obstacles.set(obstacle.id, obstacle)
    }
    return [...obstacles.values()]
  }

  private replayFrame(): ReplayFrame {
    return { time: this.elapsed, pose: { ...this.pose }, steering: this.steering }
  }

  private saveReplayFrame(): void {
    if (this.history.length === SNAPSHOT_LIMIT) this.history.shift()
    this.history.push(this.replayFrame())
  }
}
