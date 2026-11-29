import type { EntryGoal, GateGoal, Goal, Obstacle, Point, Pose, PropStyle, Rectangle, Scenario, ScenarioPhase, VehicleSpec } from './scenario-types'

export const SIMULATION_DT = 1 / 60

const MAX_SUBSTEP = 1 / 120
const PARK_SETTLE_SECONDS = 0.35
const PARK_FEEDBACK_MARGIN = 0.35
const CONTACT_SEPARATION = 0.06
const EPSILON = 1e-7
const SNAPSHOT_LIMIT = 120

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
export type ContactSide = 'front' | 'rear' | 'left' | 'right' | 'front-left' | 'front-right' | 'rear-left' | 'rear-right' | 'roof'
export type ContactStyle = PropStyle | 'boundary'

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
  braking: boolean
}

export interface ContactEvent {
  obstacleId: string
  obstacleStyle: ContactStyle
  part: VehiclePart
  side: ContactSide
  message: string
  impactSpeed: number
  point: Point
  time: number
  phase: number
  step: number
  pose: Pose
  frames: ReplayFrame[]
}

export interface SimulationFeedback {
  kind: 'contact' | 'articulation' | 'wrong-entry' | 'missed-gate' | 'outside-goal' | 'heading' | 'keep-clear' | 'inside-goal' | 'settling' | 'phase-blocked' | 'direction-conflict' | 'turn-boundary'
  message: string
  point?: Point
  part?: VehiclePart
}

interface BlockingContact {
  id: string
  part: VehiclePart
  point: Point
  obstacleStyle: ContactStyle
  side: ContactSide
}

type CollisionMatch = { body: BodyFootprint; obstacle: Obstacle } | { body: BodyFootprint; outside: Point }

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

function contactPoint(body: Rectangle, obstacle: Rectangle): Point {
  // At the blocking pose, contact is a corner against an edge or two edges meeting.
  const candidates = rectangleCorners(body).map(corner => ({ corner, point: nearestBoundaryPoint(obstacle, corner) }))
  candidates.push(...rectangleCorners(obstacle).map(point => ({ corner: nearestBoundaryPoint(body, point), point })))
  const distances = candidates.map(({ corner, point }) => Math.hypot(corner.x - point.x, corner.z - point.z))
  const closest = Math.min(...distances)
  // Average equally close contacts so a square approach marks the middle of the bumper.
  const touching = candidates.filter((_, index) => distances[index] <= closest + 0.0001)
  const sum = touching.reduce((total, { point }) => ({ x: total.x + point.x, z: total.z + point.z }), { x: 0, z: 0 })
  return { x: sum.x / touching.length, z: sum.z / touching.length }
}

function contactSide(body: BodyFootprint, point: Point, obstacle?: Obstacle): ContactSide {
  if ((obstacle?.base ?? 0) > body.height / 2) return 'roof'
  const local = localPoint(body, point)
  const lateral = local.x >= 0 ? 'left' : 'right'
  const end = local.z >= 0 ? 'front' : 'rear'
  const across = Math.abs(local.x) / (body.width / 2)
  const along = Math.abs(local.z) / (body.length / 2)
  if (along >= 0.8 && across >= 0.8) return `${end}-${lateral}`
  return across > along ? lateral : end
}

function contactMessage({ obstacleStyle, side, part }: BlockingContact): string {
  const body = part === 'trailer' ? 'Trailer' : 'Vehicle'
  const area = side.includes('-') ? `${side} corner` : side === 'roof' ? side : `${side} edge`
  let obstacle: string = obstacleStyle
  switch (obstacleStyle) {
    case 'boundary': obstacle = 'driving boundary'; break
    case 'roof': obstacle = 'overhead structure'; break
    case 'car':
    case 'suv':
    case 'truck':
    case 'trailer': obstacle = 'parked vehicle'; break
  }
  return `${body} ${area} touched the ${obstacle}`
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

function nextSteering(vehicle: VehicleSpec, steering: number, target: number, elapsed: number): number {
  return approach(steering, target, vehicle.maxSteer * (target === 0 ? 4.7 : 3.3) * elapsed)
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
  failed = false
  needsPhaseResume = false
  obstacles: Obstacle[]

  private elapsed = 0
  private headingDirection = 1
  private blockedDirection = 0
  private directionConflict = false
  private settledSeconds = 0
  private activeContacts = new Set<string>()
  private history: ReplayFrame[] = []
  private braking = false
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
    if (this.directionConflict) return { kind: 'direction-conflict', message: 'Release both drive controls to continue' }
    if (this.notice && (this.blockedDirection || this.elapsed < this.notice.until)) return this.notice.feedback
    return this.goalFeedback
  }

  step(input: DriveInput, seconds = SIMULATION_DT): void {
    if (this.complete || this.failed || this.needsPhaseResume || !Number.isFinite(seconds) || seconds <= 0) return
    const duration = Math.min(seconds, 10)
    const steps = Math.ceil(duration / MAX_SUBSTEP)
    const elapsed = duration / steps
    for (let i = 0; i < steps && !this.complete && !this.failed && !this.needsPhaseResume; i++) {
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
    if (!this.complete && !this.failed && !this.needsPhaseResume && this.scenario.assistance === 'hint') this.hintCount++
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
    if (!this.checkpoint || this.failed) return false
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
      precision: true,
    }
    const direction = driveDirection(preview)
    const target = input ? steeringAxis(input) * vehicle.maxSteer : this.steering
    const samples: SweepSample[] = [{ pose: { ...this.pose }, bodies: vehicleFootprints(vehicle, this.pose) }]
    if (this.failed || !direction || preview.brake || !Number.isFinite(seconds) || seconds <= 0
      || (input && (this.directionConflict || direction === this.blockedDirection))) return samples

    let pose = this.pose
    let speed = this.speed
    let steering = this.steering
    const duration = Math.min(seconds, 4)
    const steps = Math.ceil(duration / MAX_SUBSTEP)
    const elapsed = duration / steps
    for (let i = 1; i <= steps; i++) {
      const previousSpeed = speed
      steering = nextSteering(vehicle, steering, target, elapsed)
      speed = nextSpeed(vehicle, speed, direction, preview, elapsed)
      const nextPose = advancePose(vehicle, pose, steering, (previousSpeed + speed) / 2 * elapsed)
      const bodies = vehicleFootprints(vehicle, nextPose)
      if (this.findCollision(bodies) || this.exceedsHitchLimit(pose, nextPose) || this.outsideTurn(bodies)) {
        if (i > 1 && (i - 1) % 12 !== 0) samples.push({ pose, bodies: vehicleFootprints(vehicle, pose) })
        break
      }
      pose = nextPose
      if (i % 12 === 0 || i === steps) samples.push({ pose, bodies })
    }
    return samples
  }

  private tick(input: DriveInput, elapsed: number): void {
    this.elapsed += elapsed
    this.braking = !!input.brake
    const vehicle = this.scenario.vehicle
    const steerTarget = steeringAxis(input) * vehicle.maxSteer
    this.steering = nextSteering(vehicle, this.steering, steerTarget, elapsed)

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
    if (this.failed) return
    const bodies = vehicleFootprints(vehicle, this.pose)
    this.releaseSeparatedContacts(bodies)
    this.updateGoal(bodies, elapsed, direction !== 0 && !input.brake)
    if (!this.needsPhaseResume && !this.complete) this.saveReplayFrame()
  }

  private move(distance: number): void {
    const vehicle = this.scenario.vehicle
    const previous = this.pose
    const proposed = advancePose(vehicle, previous, this.steering, distance)
    const proposedBodies = vehicleFootprints(vehicle, proposed)
    const collision = this.findCollision(proposedBodies)
    const articulation = this.exceedsHitchLimit(previous, proposed)
    const turnBoundary = this.outsideTurn(proposedBodies)
    if (!collision && !articulation && !turnBoundary) {
      this.pose = proposed
      return
    }

    // Keep the latest valid fraction of this short step. A reversed input can move away from it.
    let clear = 0
    let blocked = 1
    let hit = collision
    let hitchStopped = articulation
    let turnStopped = turnBoundary
    for (let i = 0; i < 12; i++) {
      const fraction = (clear + blocked) / 2
      const candidate = advancePose(vehicle, previous, this.steering, distance * fraction)
      const bodies = vehicleFootprints(vehicle, candidate)
      const candidateHit = this.findCollision(bodies)
      const candidateArticulation = this.exceedsHitchLimit(previous, candidate)
      const candidateTurn = this.outsideTurn(bodies)
      if (candidateHit || candidateArticulation || candidateTurn) {
        blocked = fraction
        hit = candidateHit
        hitchStopped = candidateArticulation
        turnStopped = candidateTurn
      } else {
        clear = fraction
        this.pose = candidate
      }
    }

    const impactSpeed = Math.abs(this.speed)
    this.speed = 0
    this.blockedDirection = Math.sign(distance)
    if (hit) {
      const obstacle = 'obstacle' in hit ? hit.obstacle : undefined
      const point = 'obstacle' in hit ? contactPoint(hit.body, hit.obstacle) : nearestBoundaryPoint(this.scenario.bounds, hit.outside)
      this.recordContact({
        id: obstacle?.id ?? 'bounds', obstacleStyle: obstacle?.style ?? 'boundary',
        point, part: hit.body.part, side: contactSide(hit.body, point, obstacle),
      }, impactSpeed)
    } else if (hitchStopped) {
      this.notice = { feedback: { kind: 'articulation', message: 'Hitch angle limit', part: 'trailer' }, until: this.elapsed + 1.35 }
    } else if (turnStopped) {
      this.notice = {
        feedback: { kind: 'turn-boundary', message: 'Finish turning inside the marked area', point: turnStopped },
        until: this.elapsed + 1.35,
      }
    }
  }

  private outsideTurn(bodies: BodyFootprint[]): Point | undefined {
    const goal = this.goal
    if (goal?.kind !== 'turn') return
    for (const body of bodies) {
      const corner = rectangleCorners(body).find(point => !pointInRectangle(goal.zone, point))
      if (corner) return corner
    }
  }

  private exceedsHitchLimit(previous: Pose, proposed: Pose): boolean {
    const trailer = this.scenario.vehicle.trailer
    if (!trailer) return false
    const prior = Math.abs(angleDifference(previous.yaw, previous.trailerYaw ?? previous.yaw))
    const next = Math.abs(angleDifference(proposed.yaw, proposed.trailerYaw ?? proposed.yaw))
    return next > trailer.maxArticulation + EPSILON && next > prior + EPSILON
  }

  private findCollision(bodies: BodyFootprint[], obstacles = this.obstacles): CollisionMatch | undefined {
    for (const body of bodies) {
      const outside = rectangleCorners(body).find(corner => !pointInRectangle(this.scenario.bounds, corner))
      if (outside) return { body, outside }
      for (const obstacle of obstacles) {
        if (collidesVertically(body, obstacle) && rectanglesOverlap(body, obstacle)) {
          return { body, obstacle }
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
    if (!this.activeContacts.size && this.notice?.feedback.kind === 'contact') this.notice = undefined
  }

  private recordContact(contact: BlockingContact, impactSpeed: number): void {
    const message = contactMessage(contact)
    this.notice = {
      feedback: { kind: 'contact', message, point: contact.point, part: contact.part },
      until: this.elapsed + 1.35,
    }
    if (this.activeContacts.has(contact.id)) return
    this.activeContacts.add(contact.id)
    this.contactCount++
    const frame = this.replayFrame()
    this.lastContact = {
      obstacleId: contact.id, obstacleStyle: contact.obstacleStyle, side: contact.side, message, impactSpeed,
      part: contact.part, point: contact.point, time: frame.time, phase: this.phaseIndex, step: this.stepIndex,
      pose: frame.pose, frames: [...this.history, frame],
    }
    this.failed = this.scenario.assistance !== 'guided'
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
        if (!issue) {
          this.goalFeedback = { kind: 'inside-goal', message: 'Inside the bay · stop here' }
        } else if (bodies.some(body => rectanglesOverlap(body, body.part === 'trailer' ? goal.trailerZone ?? goal.zone : goal.zone, PARK_FEEDBACK_MARGIN))) {
          this.goalFeedback = issue
        }
      } else {
        this.settledSeconds += elapsed
        this.goalFeedback = { kind: 'settling', message: 'Inside the bay · stay stopped' }
        if (this.settledSeconds + EPSILON >= PARK_SETTLE_SECONDS) this.finishGoal(goal)
      }
      return
    }

    if (goal.kind === 'gate' && goal.method === 'visit') {
      if (bodies.every(body => inside(goal.zone, body))) this.finishGoal(goal)
      return
    }
    if (goal.kind === 'turn') {
      const [body, trailer] = bodies
      if (Math.abs(angleDifference(body.yaw, goal.yaw)) <= goal.tolerance &&
        (!trailer || Math.abs(angleDifference(trailer.yaw, goal.yaw)) <= (goal.trailerTolerance ?? goal.tolerance))) {
        if (this.notice?.feedback.kind === 'turn-boundary') this.notice = undefined
        this.finishGoal(goal)
      }
      return
    }
    this.updateGate(goal, bodies)
  }

  private parkingIssue(goal: Extract<Goal, { kind: 'park' }>, bodies: BodyFootprint[]): SimulationFeedback | undefined {
    for (const part of bodies) {
      const zone = part.part === 'trailer' ? goal.trailerZone ?? goal.zone : goal.zone
      const point = rectangleCorners(part).find(corner => !pointInRectangle(zone, corner))
      if (point) {
        const name = part.part === 'trailer' ? 'Trailer' : 'Vehicle'
        const position = rectanglesOverlap(part, zone) ? 'crosses a bay line' : 'is outside the bay'
        return { kind: 'outside-goal', message: `${name} ${position}`, part: part.part, point }
      }
    }
    const [body, trailer] = bodies
    const tolerance = goal.tolerance ?? Math.PI / 18
    if (goal.yaw !== undefined && Math.abs(angleDifference(body.yaw, goal.yaw)) > tolerance) {
      const front = trailer ? 'cab' : 'nose'
      return { kind: 'heading', message: `Point the ${front} along the bay arrow`, part: 'body' }
    }
    const trailerYaw = goal.trailerYaw ?? goal.yaw
    if (trailer && trailerYaw !== undefined && Math.abs(angleDifference(trailer.yaw, trailerYaw)) > tolerance) {
      return { kind: 'heading', message: 'Line up the trailer with the bay', part: 'trailer' }
    }
    if (goal.keepClear?.some(zone => rectanglesOverlap(zone, body) || (trailer && rectanglesOverlap(zone, trailer)))) {
      return { kind: 'keep-clear', message: 'Keep the hatched strip clear' }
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
      this.goalFeedback = { kind: 'wrong-entry', message: `Return fully behind the stripe, then cross ${direction}` }
    } else if (this.gate.rejected === 'missed-gate') {
      this.goalFeedback = { kind: 'missed-gate', message: 'Outside the end marks · return behind the stripe' }
    } else if (!this.gate.armed && range.min > EPSILON) {
      this.goalFeedback = { kind: 'missed-gate', message: 'Approach from the arrow side of the stripe' }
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
      this.goalFeedback = { kind: 'phase-blocked', message: 'Try another stopping spot for the next part' }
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
    this.braking = false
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
    this.failed = false
    this.needsPhaseResume = false
    this.headingDirection = 1
    this.blockedDirection = 0
    this.directionConflict = false
    this.activeContacts.clear()
    this.obstacles = this.obstaclesForPhase(phaseIndex)
    this.history = []
    this.braking = false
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
    return { time: this.elapsed, pose: { ...this.pose }, steering: this.steering, braking: this.braking }
  }

  private saveReplayFrame(): void {
    const last = this.history.at(-1)
    if (last && this.elapsed - last.time < SIMULATION_DT - EPSILON) return
    if (this.history.length === SNAPSHOT_LIMIT) this.history.shift()
    this.history.push(this.replayFrame())
  }
}
