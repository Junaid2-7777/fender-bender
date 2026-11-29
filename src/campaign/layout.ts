import type {
  Cue, EntryGoal, GateGoal, Goal, Obstacle, ParkGoal, Point, Pose, PropStyle,
  Rectangle, Scenario, ScenarioMeta, ScenarioPhase, TurnGoal, VehicleSpec,
} from '../scenario-types'

export type Variant = 0 | 1 | 2
export type Choice<T> = readonly [T, T, T]

export interface Site {
  model: string
  paint: string
  neighbors: Choice<string>
  accent: string
  trailer?: string
  angle?: number
  mirror?: boolean
}

export interface Layout {
  spawn: Pose
  bounds: Rectangle
  obstacles: Obstacle[]
  scenery?: Obstacle[]
  phases: ScenarioPhase[]
  view?: Scenario['view']
}

export const halfTurn = Math.PI
export const right = Math.PI / 2
export const left = -right

export function variantOf(id: string): Variant {
  switch (id.at(-1)) {
    case 'A': return 0
    case 'B': return 1
    case 'C': return 2
    default: throw new Error(`Unknown campaign variant ${id}`)
  }
}

export function site(
  model: string,
  paint: string,
  neighbors: Choice<string>,
  accent: string,
  angle = 0,
  mirror = false,
  trailer?: string,
): Site {
  return { model, paint, neighbors, accent, angle, mirror, trailer }
}

export function box(x: number, z: number, width: number, length: number, yaw = 0): Rectangle {
  return { x, z, width, length, yaw }
}

export function pose(x: number, z: number, yaw = 0, trailerYaw?: number): Pose {
  return { x, z, yaw, trailerYaw }
}

export function prop(id: string, style: PropStyle, zone: Rectangle, color?: string, height?: number): Obstacle {
  return { id, style, ...zone, color, height }
}

const neighborNames = ['Lead parked vehicle', 'Rear parked vehicle', 'Across the lane']
const neighborModels: Record<string, { style: PropStyle; width: number; length: number; height: number }> = {
  hatch: { style: 'car', width: 1.74, length: 3.75, height: 1.43 },
  coupe: { style: 'car', width: 1.82, length: 4.0, height: 1.32 },
  sedan: { style: 'car', width: 1.84, length: 4.34, height: 1.46 },
  wagon: { style: 'car', width: 1.88, length: 4.56, height: 1.55 },
  kei: { style: 'car', width: 1.56, length: 3.33, height: 1.59 },
  van: { style: 'suv', width: 1.95, length: 4.55, height: 1.98 },
  pickup: { style: 'suv', width: 2.11, length: 4.97, height: 1.84 },
  bus: { style: 'truck', width: 2.46, length: 6.3, height: 2.65 },
  truck: { style: 'truck', width: 2.41, length: 6.15, height: 2.8 },
}

export function neighbor(
  art: Site,
  index: Variant,
  x: number,
  z: number,
  yaw = 0,
  id = neighborNames[index],
): Obstacle {
  const [model, color] = art.neighbors[index].split(':')
  const profile = neighborModels[model] ?? neighborModels.hatch
  return { ...profile, id, model, color, x, z, yaw }
}

export function park(label: string, zone: Rectangle, yaw = zone.yaw ?? 0, keepClear?: Rectangle[]): ParkGoal {
  return { kind: 'park', label, zone, yaw, tolerance: 0.15, keepClear }
}

export function gate(label: string, zone: Rectangle, facing: GateGoal['facing'] = 'forward'): GateGoal {
  return { kind: 'gate', label, zone, facing }
}

export function visit(label: string, zone: Rectangle): GateGoal {
  return { kind: 'gate', label, zone, method: 'visit' }
}

export function turn(label: string, zone: Rectangle, yaw: number, tolerance: number, trailerTolerance?: number): TurnGoal {
  return { kind: 'turn', label, zone, yaw, tolerance, trailerTolerance }
}

export function entry(label: string, zone: Rectangle, facing: EntryGoal['facing']): EntryGoal {
  return { kind: 'entry', label, zone, facing }
}

export function cue(text: string, focus: Rectangle, options: Omit<Cue, 'text' | 'focus'> = {}): Cue {
  return { text, focus, ...options }
}

export function phase(label: string, goals: Goal[], cues: Cue[], hints: Cue[]): ScenarioPhase {
  return { label, goals, cues, hints }
}

export function perimeter(bounds: Rectangle, art: Site, name: string): Obstacle[] {
  const { x, z, width, length } = bounds
  return [
    { ...prop(`${name} west`, 'building', box(x - width / 2 - 3.5, z - length * 0.25, 4, 9), art.accent, 3.8), solid: false },
    { ...prop(`${name} east`, 'building', box(x + width / 2 + 3.5, z + length * 0.2, 4, 7), art.accent, 3.1), solid: false },
  ]
}

const vehicleProfiles: Record<ScenarioMeta['mode'], Omit<VehicleSpec, 'model' | 'color'>> = {
  car: { kind: 'car', width: 1.82, length: 4.18, height: 1.47, wheelbase: 2.56, maxSteer: 0.61, rearAxle: 1.2 },
  suv: { kind: 'suv', width: 2.15, length: 4.86, height: 1.92, wheelbase: 2.88, maxSteer: 0.58, rearAxle: 1.38 },
  truck: { kind: 'truck', width: 2.48, length: 5.4, height: 2.96, wheelbase: 3.25, maxSteer: 0.63, rearAxle: 1.44 },
}

export function vehicleFor(meta: ScenarioMeta, art: Site): VehicleSpec {
  const vehicle: VehicleSpec = { ...vehicleProfiles[meta.mode], model: art.model, color: art.paint }
  if (meta.mode === 'truck') {
    const [model, color] = (art.trailer ?? 'panel:#d2ae80').split(':')
    vehicle.trailer = {
      model, color, width: 2.43, length: 7.35, height: 2.89,
      hitchOffset: 2.71, axleFromHitch: 4.92, centerFromHitch: 4.3, maxArticulation: 1.13,
    }
  }
  return vehicle
}

export function assemble(meta: ScenarioMeta, art: Site, layout: Layout): Scenario {
  const { angle = 0, mirror = false } = art
  const sign = mirror ? -1 : 1
  const cosine = Math.cos(angle)
  const sine = Math.sin(angle)
  const yaw = (value: number): number => angle + sign * value
  const point = ({ x, z }: Point): Point => ({ x: sign * x * cosine + z * sine, z: z * cosine - sign * x * sine })
  const rectangle = <T extends Rectangle>(zone: T): T => ({ ...zone, ...point(zone), yaw: yaw(zone.yaw ?? 0) })
  const marker = (prompt: Cue): Cue => ({
    ...prompt,
    focus: prompt.focus && rectangle(prompt.focus),
    near: prompt.near && rectangle(prompt.near),
    heading: prompt.heading && { ...prompt.heading, yaw: yaw(prompt.heading.yaw) },
  })
  const goal = (objective: Goal): Goal => {
    const zone = rectangle(objective.zone)
    if (objective.kind === 'turn') return { ...objective, zone, yaw: yaw(objective.yaw) }
    if (objective.kind !== 'park') return { ...objective, zone }
    return {
      ...objective, zone,
      yaw: objective.yaw === undefined ? undefined : yaw(objective.yaw),
      trailerZone: objective.trailerZone && rectangle(objective.trailerZone),
      trailerYaw: objective.trailerYaw === undefined ? undefined : yaw(objective.trailerYaw),
      keepClear: objective.keepClear?.map(rectangle),
    }
  }
  const { spawn } = layout
  const seed = Array.from(meta.id).reduce((hash, character) => hash * 31 + character.charCodeAt(0), 7) >>> 0
  return {
    ...meta,
    vehicle: vehicleFor(meta, art),
    spawn: { ...point(spawn), yaw: yaw(spawn.yaw), trailerYaw: spawn.trailerYaw === undefined ? undefined : yaw(spawn.trailerYaw) },
    bounds: rectangle(layout.bounds),
    obstacles: layout.obstacles.map(rectangle),
    scenery: [...perimeter(layout.bounds, art, meta.place), ...layout.scenery ?? []].map(rectangle),
    phases: layout.phases.map((stage) => ({
      ...stage,
      goals: stage.goals.map(goal),
      cues: stage.cues.map(marker),
      hints: stage.hints.map(marker),
      add: stage.add?.map(rectangle),
    })),
    view: layout.view && { ...layout.view, center: layout.view.center && point(layout.view.center) },
    seed,
  }
}
