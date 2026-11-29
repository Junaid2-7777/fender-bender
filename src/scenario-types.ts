export type VehicleClass = 'car' | 'suv' | 'truck'
export type Assistance = 'guided' | 'hint' | 'solo'
export type Graphics = 'auto' | 'low' | 'medium' | 'high'
export type Theme = 'coast' | 'market' | 'city' | 'garden' | 'industry' | 'night' | 'alpine' | 'garage'
export type PropStyle = 'car' | 'suv' | 'truck' | 'trailer' | 'curb' | 'wall' | 'bollard' | 'planter' | 'cone' | 'gate' | 'roof' | 'crate' | 'island' | 'building' | 'barrier'

export interface Point {
  x: number
  z: number
}

export interface Pose extends Point {
  yaw: number
  trailerYaw?: number
}

export type GuidedSteering = 'left' | 'right' | 'center'

export interface GuidedSteeringCue {
  /** Index of the route point where this steering input begins. */
  at: number
  action: GuidedSteering
}

export interface GuidedSegment {
  step: number
  direction: 'forward' | 'reverse'
  points: readonly Pose[]
  steering: readonly GuidedSteeringCue[]
}

/** One list of movement segments for each job phase. */
export type GuidedRoute = readonly (readonly GuidedSegment[])[]

export interface Rectangle extends Point {
  width: number
  length: number
  yaw?: number
}

export interface Obstacle extends Rectangle {
  id: string
  style: PropStyle
  color?: string
  model?: string
  /** Vertical bounds above the driving plane. */
  base?: number
  height?: number
  solid?: boolean
}

export interface VehicleSpec {
  kind: VehicleClass
  model: string
  color: string
  width: number
  length: number
  height: number
  wheelbase: number
  maxSteer: number
  rearAxle: number
  trailer?: {
    model: string
    color: string
    width: number
    length: number
    height: number
    hitchOffset: number
    axleFromHitch: number
    centerFromHitch: number
    maxArticulation: number
  }
}

export interface ParkGoal {
  kind: 'park'
  label: string
  zone: Rectangle
  yaw?: number
  tolerance?: number
  trailerZone?: Rectangle
  trailerYaw?: number
  keepClear?: Rectangle[]
}

export interface GateGoal {
  kind: 'gate'
  label: string
  /** The rectangle center is the line midpoint, yaw points in the crossing direction. */
  zone: Rectangle
  facing?: 'forward' | 'reverse'
  /** Visit is satisfied inside the area. Cross requires the whole body on the far side. */
  method?: 'cross' | 'visit'
}

export interface EntryGoal {
  kind: 'entry'
  label: string
  zone: Rectangle
  facing: 'forward' | 'reverse'
}

export interface TurnGoal {
  kind: 'turn'
  label: string
  zone: Rectangle
  yaw: number
  tolerance: number
  trailerTolerance?: number
}

export type Goal = ParkGoal | GateGoal | EntryGoal | TurnGoal

export type CueRecovery = 'wrong-entry' | 'missed-gate' | 'keep-clear' | 'heading' | 'articulation'

export interface Cue {
  /** A second request at the same pose can reveal the action after the observation. */
  followUp?: string
  /** Restrict a cue to an aligned or misaligned pose, in radians. */
  heading?: { yaw: number; tolerance: number; aligned?: boolean; part?: 'body' | 'trailer' }
  recovery?: CueRecovery
  /** The intended direction when the vehicle is stopped. */
  preview?: 'forward' | 'reverse' | 'off'
  text: string
  /** Optional marker/approach region shown by the coach. */
  focus?: Rectangle
  /** When set, this instruction is active near the authored region. */
  near?: Rectangle
  /** Phase-local objective index. */
  step?: number
}

export interface ScenarioPhase {
  label: string
  goals: Goal[]
  cues: Cue[]
  hints: Cue[]
  /** Apply the layout change while the vehicle remains at its accepted pose. */
  remove?: string[]
  add?: Obstacle[]
}

export interface ScenarioMeta {
  id: string
  family: string
  mode: VehicleClass
  assistance: Assistance
  title: string
  place: string
  objective: string
  theme: Theme
}

export interface FamilyMeta {
  id: string
  mode: VehicleClass
  title: string
  description: string
  variants: ScenarioMeta[]
}

export interface Scenario extends ScenarioMeta {
  vehicle: VehicleSpec
  spawn: Pose
  bounds: Rectangle
  obstacles: Obstacle[]
  scenery?: Obstacle[]
  /** Full stops occur at phase boundaries before the next phase is revealed. */
  phases: ScenarioPhase[]
  guidedRoute?: GuidedRoute
  /** Optional framing center and zoom. */
  view?: { center?: Point; size?: number }
  /** Deterministic variation for surrounding landscape and dressing. */
  seed: number
}
