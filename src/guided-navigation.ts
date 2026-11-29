import type { GuidedRoute, GuidedSegment, GuidedSteeringCue, Point, Pose, VehicleSpec } from './scenario-types'
import { vehicleFootprints } from './simulation'

export interface GuidedMove {
  segment: GuidedSegment
  from: number
  stopAtEnd: boolean
  steering: GuidedSteeringCue
  nextSteering?: GuidedSteeringCue
}

function angleBetween(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
}

function moveAt(segment: GuidedSegment, from: number, stopAtEnd: boolean, pose: Pose): GuidedMove {
  let reached = from
  if (from > 0) {
    const point = segment.points[from]
    const before = segment.points[from - 1]
    const dx = point.x - before.x
    const dz = point.z - before.z
    // Nearest-sample selection can jump half a dash early. Switch the instruction at the sign.
    if ((pose.x - point.x) * dx + (pose.z - point.z) * dz < -.035 * Math.hypot(dx, dz)) reached--
  }
  const next = segment.steering.findIndex(cue => cue.at > reached)
  return {
    segment, from, stopAtEnd,
    steering: next < 0 ? segment.steering.at(-1)! : segment.steering[next - 1],
    nextSteering: segment.steering[next],
  }
}

/** Follow the nearby portion of a clean example. The route never controls the vehicle. */
export class GuidedNavigation {
  private phase = -1
  private step = -1
  private segment = -1
  private point = 0

  constructor(private readonly route: GuidedRoute) {}

  reset(): void {
    this.phase = -1
  }

  move(phase: number, step: number, pose: Pose, speed: number): GuidedMove | undefined {
    const segments = this.route[phase]
    if (!segments) return
    if (this.phase !== phase || this.step !== step) {
      this.phase = phase
      this.step = step
      this.segment = segments.findIndex(segment => segment.step === step)
      this.point = 0
    }
    const segment = segments[this.segment]
    if (!segment) return

    // Restrict the search so a crossover later in the maneuver can't select the wrong branch.
    let closest = Infinity
    let best = this.point
    for (let i = Math.max(0, this.point - 3); i < Math.min(segment.points.length, this.point + 16); i++) {
      const point = segment.points[i]
      const distance = Math.hypot(pose.x - point.x, pose.z - point.z) + angleBetween(pose.yaw, point.yaw)
      if (distance < closest) {
        closest = distance
        best = i
      }
    }
    this.point = best
    const next = segments[this.segment + 1]
    const stopAtEnd = next?.step === step && next.direction !== segment.direction
    const end = segment.points.at(-1)!
    if (stopAtEnd && this.point >= segment.points.length - 3 && Math.abs(speed) <= .45 &&
      Math.hypot(pose.x - end.x, pose.z - end.z) <= .8 && angleBetween(pose.yaw, end.yaw) <= .26 &&
      (end.trailerYaw === undefined || angleBetween(pose.trailerYaw ?? pose.yaw, end.trailerYaw) <= .35)) {
      this.segment++
      this.point = 0
      const following = segments[this.segment + 1]
      return moveAt(next, 0, following?.step === step && following.direction !== next.direction, pose)
    }
    return moveAt(segment, this.point, stopAtEnd, pose)
  }
}

/** Trace the end the player is moving toward, including the trailer when backing. */
export function guidingEdge(point: Pose, vehicle: VehicleSpec, direction: GuidedSegment['direction']): Point {
  const backing = direction === 'reverse'
  const [cab, trailer] = vehicleFootprints(vehicle, point)
  const { x, z, yaw, length } = backing ? trailer ?? cab : cab
  const offset = (backing ? -.5 : .5) * length
  return { x: x + Math.sin(yaw) * offset, z: z + Math.cos(yaw) * offset }
}
