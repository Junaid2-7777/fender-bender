import type { Cue, Point, Pose, Rectangle } from './scenario-types'

function distanceToZone(point: Point, zone: Rectangle): number {
  const x = point.x - zone.x
  const z = point.z - zone.z
  const angle = zone.yaw ?? 0
  const across = Math.cos(angle) * x - Math.sin(angle) * z
  const along = Math.sin(angle) * x + Math.cos(angle) * z
  return Math.hypot(Math.max(Math.abs(across) - zone.width / 2, 0), Math.max(Math.abs(along) - zone.length / 2, 0))
}

function matchesHeading(cue: Cue, pose: Pose): boolean {
  if (!cue.heading) return true
  const yaw = cue.heading.part === 'trailer' ? pose.trailerYaw ?? pose.yaw : pose.yaw
  const delta = yaw - cue.heading.yaw
  const aligned = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) <= cue.heading.tolerance
  return aligned === (cue.heading.aligned ?? true)
}

export function pickCue(
  cues: readonly Cue[], pose: Pose, step: number, mode: 'guided' | 'hint', feedback?: string,
): Cue | undefined {
  let local: { cue: Cue; score: number } | undefined
  let nearest: { cue: Cue; distance: number } | undefined
  let fallback: { cue: Cue; score: number } | undefined
  for (const cue of cues) {
    if ((cue.step !== undefined && cue.step !== step) || !matchesHeading(cue, pose)) continue
    if (cue.recovery && feedback !== cue.recovery) continue
    const region = cue.near ?? (mode === 'hint' && !cue.recovery ? cue.focus : undefined)
    const priority = (cue.recovery ? 4 : 0) + (cue.heading ? 2 : 0) + (cue.step === step ? 1 : 0)
    if (!region) {
      if (!fallback || priority > fallback.score) fallback = { cue, score: priority }
      continue
    }
    const distance = distanceToZone(pose, region)
    if (distance <= (mode === 'guided' ? .03 : 2)) {
      const area = region.width * region.length
      const score = priority + 1 / (1 + distance + area / 10)
      if (!local || score > local.score) local = { cue, score }
    }
    if (!cue.recovery && (!nearest || distance < nearest.distance)) nearest = { cue, distance }
  }
  if (fallback?.cue.recovery && !local?.cue.recovery) return fallback.cue
  return local?.cue ?? fallback?.cue ?? nearest?.cue
}

export function sameHintPose(previous: Pose, current: Pose): boolean {
  const rotation = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
  return Math.hypot(current.x - previous.x, current.z - previous.z) < 1.1
    && rotation(current.yaw, previous.yaw) < .23
    && rotation(current.trailerYaw ?? current.yaw, previous.trailerYaw ?? previous.yaw) < .23
}
