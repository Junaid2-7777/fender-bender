import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Pose } from '../../src/scenario-types'
import type { DriveInput, DrivingSimulation } from '../../src/simulation'

export const carSuvWitnesses = JSON.parse(readFileSync(
  new URL('./car-suv-keyboard-witnesses.json', import.meta.url), 'utf8',
)) as Record<string, string[]>

// Each letter is one timed precision move. Uppercase L/R steer while driving
// forward, lowercase l/r steer while backing, and F/B travel straight.
const carSuvMoves: Record<string, DriveInput> = {
  F: { forward: true },
  L: { forward: true, left: true },
  R: { forward: true, right: true },
  B: { reverse: true },
  l: { reverse: true, left: true },
  r: { reverse: true, right: true },
}

// Longer, whole-frame holds model the decisions a player can make from the
// markings. Each string ends at a stop or at a compound job's checkpoint.
export const frameRoutes: Record<string, string[]> = {
  'C03-A': ['F172 L81 F284 R81'],
  'C07-A': ['F626 L298 F788'],
  'C07-B': ['F681 R287 F830'],
  'C07-C': ['F692 L277 F830'],
  'S01-A': ['F380 L42 F472'],
  'S02-A': ['B575 L414 F900'],
  'S03-A': ['r400 B416'],
  'S03-B': ['B69 l400 B459'],
  'S03-C': ['B109 r400 B502'],
  'S06-A': ['F868 L400 F243 L400 F662'],
  'S06-B': ['F899 L400 F276 L400 F701'],
  'S06-C': ['F930 R400 F308 R400 F740'],
  'S10-A': ['r400 B416', 'F257 R400 F640'],
  'S10-C': ['L43 F504 R400 F51 L400 F705', 'L440 F863'],
}

const driveFrames = [156, 79, 46] as const

// F and R hold a direction. Letters a-c keep steering centered, d-f hold right,
// and g-i hold left. Each group uses the three 60 Hz frame counts above.
export const truckWitnesses: Record<string, string> = {
  'T01-A': 'Fa Fg Fa Fa Fa Fd Fa Fa Fa Fa',
  'T01-B': 'Fa Fd Fa Fa Fa Fg Fa Fa Fa Fa',
  'T01-C': 'Fa Fg Fa Fa Fa Fd Fa Fa Fa Fa',
  'T02-A': 'Fg Fg Fa Fb Fe Fb Fe Fe Fa Fg Fe Fh Fb Fh Re Rh Fb Fg Fa Fa Fa Fb Fe Fa Fa Fa Fa Fa Fa',
  'T02-B': 'Fd Fd Fa Fb Fh Fh Fb Fh Fa Fa Fe Fa Fe Rh Rb Fh Fd Fa Fa Fa Fa Fa Fa Fa Fa Fa Fe Fa Fa',
  'T02-C': 'Fg Fg Fa Fb Fe Fe Fb Fe Fe Fa Fg Fa Fh Re Rh Fe Fa Fg Fg Fa Fa Fa Fe Fa Fa Fa Fa Fa Fa Fa',
  'T03-A': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fb Fg Fh Fh Fh Fa Fd Fa Fd Rh Re Fa Fe Fa Fa Fa',
  'T03-B': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fd Fb Fe Fd Fa Fa Fg Fg Fg Fa Fe Fa Fa',
  'T03-C': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fg Fg Fb Fh Fa Fa Fd Fe Rh Re Fh Fa Fd Fe Fa Fa Fa',
  'T04-A': 'Ra Ra Rh Ra Ra Ra Re Ra Rb',
  'T04-B': 'Ra Ra Re Ra Ra Ra Rh Ra Rb',
  'T04-C': 'Ra Ra Rh Ra Ra Ra Re Ra Rb',
  'T05-A': 'Ra Ra Ra Ra Ra Re Rb Rh Re Rh Rh Ra Rb Fh Fh Fe Rh Ra Rb Rh Rd Fb Fi Fb Fc Ff Ri Rb Rc Rf',
  'T05-B': 'Ra Ra Ra Ra Rb Rh Rb Re Rh Rd Rb Rb Re Ra Ra Rg Fa Ff Fb Fc Fi Rf Rb Rb Rc Ri Ff Fb Fi',
  'T05-C': 'Ra Ra Ra Rb Re Rb Rh Ra Rh Ra Ra Rh Ra Re Rb Re Fb Fi Fb Fb Fc Rh Rb Rc Rf Fi Fc Ff',
  'T06-A': 'Ra Ra Rh Rh Ra Ra Re Ra Rb',
  'T06-B': 'Ra Ra Re Re Ra Ra Rh Ra Rb',
  'T06-C': 'Ra Ra Rh Rh Ra Ra Re Ra Rb',
  'T07-A': 'Rg Fd Fb Fd Fb Fe Fb Fh Re Ra Ra Ra Rb Rh Fe Fa Fh Rb Re Rb Rh Re Rb Re Ra Ra Ra Rh Fe Fh Re Ra Ra Rg Fb Ff Fb Fc Fh Rb Ra Ri Fa',
  'T07-B': 'Rd Fg Fb Fg Fb Fh Fe Fb Rh Ra Ra Rb Re Fh Fa Fe Rh Ra Re Rb Rh Ra Rh Ra Re Rh Ra Re Fh Fb Fe Rh Ra Rh Ra Ra Re Fh Rb Rf Fh Fb Ff Rh Rc Re Fa',
  'T07-C': 'Rg Fd Fb Fd Fb Fe Fb Fh Re Ra Ra Ra Rb Rh Fe Fb Fh Re Ra Ra Rh Fe Fh Fb Re Ra Rb Re Ra Ra Ra Fe Fd Fb Fh Re Ra Ra Rb Re Rh Rc Ri Fe Fc Fh Ra',
  'T08-A': 'Fd Fa Fa Fa Fh Fb Fg Fd Fh Fa Fb Fb Rh Rd Re Fg Fb Fg Fb Fg Fb Fg Fa Fg Fa Fa Fa Fb Fh Fa Fa Fa Fa Fa Fa',
  'T08-B': 'Fg Fa Fa Fa Fe Fb Fd Fa Fg Fb Re Rb Fd Rg Fd Fb Fd Fb Fd Fb Fd Fa Fd Fa Fa Fa Fe Fa Fa Fa Fa Fa Fa Fa',
  'T08-C': 'Fd Fa Fa Fa Fh Fb Fg Fd Fh Fb Fh Fb Fh Fa Fa Fd Fh Rd Fg Fb Fg Fb Fg Fb Fg Fa Fh Fa Fa Fa Fa Fa Fa Fg Fa Fa Fd Fa Fa Fb Fa',
  'T09-A': 'Ra Ra Re Rb Rh Ra Rh Rb Ra Ra Re Fh Fb Fe Fe Ra Ra Re',
  'T09-B': 'Ra Ra Ra Rh Rb Re Ra Re Re Ra Rh Ra Rh Fe Fa Fe Fb Fh Fi Fh Fb Ff Rh Rb Rf',
  'T09-C': 'Ra Ra Re Rb Rh Ra Rh Rb Rh Ra Rb Rb Rd Fb Fg Fb Fd Fa Re Re Rg Fa',
  'T10-A': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fb Fg Fg Fe Fa Fa Fh Fh Re Rh Fe Fb Fh Re Rh Fb Fe Fg Fa Fa Fa Fa Fa Fa Fa Fb Ra Ra Ra Ra Ri',
  'T10-B': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fd Fd Fa Fh Fe Fa Fh Fd Rb Fh Fe Rh Fb Fe Fh Fa Fa Fa Fa Fa Fa Fa Ra Ra Ra Ra Rf Rb Fi Ff',
  'T10-C': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fg Fg Fh Fb Fe Fe Fa Fh Fb Fh Re Rh Fb Fe Fb Fh Re Rb Fe Fa Re Fa Fa Fa Fa Fa Fa Fa Fa Ra Ra Ra Ra Rc Ri Rc Rf Fb',
}

export const truckCommands = {
  F: { forward: true },
  FL: { forward: true, left: true },
  FR: { forward: true, right: true },
  B: { reverse: true },
  BL: { reverse: true, left: true },
  BR: { reverse: true, right: true },
} satisfies Record<string, DriveInput>

export type TruckMove = readonly [command: keyof typeof truckCommands, frames: number]

// Full-length holds keep the gate approach and dock setup in recognizable legs.
export const dispatchRoutes = {
  'T10-A': [['F', 1680], ['FL', 249], ['F', 740], ['FL', 249], ['F', 1024], ['B', 581], ['BL', 54]],
  'T10-B': [['F', 1680], ['FR', 249], ['F', 740], ['FR', 249], ['F', 1290], ['B', 984], ['BR', 94], ['F', 94]],
  'T10-C': [['F', 1680], ['FL', 249], ['F', 740], ['FL', 249], ['F', 1290], ['B', 740], ['BL', 58]],
} satisfies Record<string, TruckMove[]>

export const turnaroundApproach: readonly TruckMove[] = [
  ['F', 1290], ['F', 94], ['FL', 430], ['F', 136], ['FL', 249], ['F', 136], ['FL', 187], ['F', 94],
]
export const turnaroundLoop: readonly TruckMove[] = [...turnaroundApproach, ['FL', 187], ['F', 1680]]
export const turnaroundExit: TruckMove = ['FR', 326]

type StepObserver = (previous: Pose, phaseIndex: number, stepIndex: number, input: Readonly<DriveInput>) => void

export function holdFrames(sim: DrivingSimulation, input: DriveInput, frames: number, observe?: StepObserver): void {
  for (let frame = 0; frame < frames && !sim.complete && !sim.needsPhaseResume; frame++) {
    const { pose, phaseIndex, stepIndex } = sim
    sim.step(input)
    observe?.(pose, phaseIndex, stepIndex, input)
  }
}

export function replayCarSuv(
  sim: DrivingSimulation, segments: readonly string[], timingError = (_move: number) => 0, observe?: StepObserver,
): void {
  const defaultHold = sim.scenario.mode === 'car' ? 60 : 65
  let moveIndex = 0
  for (const segment of segments) {
    if (sim.needsPhaseResume) sim.resumePhase()
    const instructions = /\d/.test(segment) ? segment.split(' ') : [...segment]
    for (const instruction of instructions) {
      const move = carSuvMoves[instruction[0]]
      const duration = instruction.length === 1 ? defaultHold : Number(instruction.slice(1))
      assert.ok(move && Number.isInteger(duration) && duration > 0, `${sim.scenario.id} has an invalid replay instruction ${instruction}`)
      const steering = { left: move.left, right: move.right }
      holdFrames(sim, { ...steering, brake: true }, 36, observe)
      holdFrames(sim, { ...move, precision: true }, duration + timingError(moveIndex++), observe)
      holdFrames(sim, { ...steering, brake: true }, 6, observe)
    }
    holdFrames(sim, { brake: true }, 33, observe)
  }
}

export function driveTruck(sim: DrivingSimulation, input: DriveInput, frames: number, observe?: StepObserver): void {
  if (sim.needsPhaseResume) sim.resumePhase()
  const steering = { right: input.right, left: input.left }
  holdFrames(sim, steering, 39, observe)
  holdFrames(sim, { ...input, precision: true }, frames, observe)
  holdFrames(sim, { ...steering, brake: true }, 7, observe)
}

export function decodeTruckMove(move: string): [DriveInput, number] {
  const steering = move.charCodeAt(1) - 'a'.charCodeAt(0)
  return [{
    right: steering >= 3 && steering < 6, left: steering >= 6, forward: move[0] === 'F', reverse: move[0] === 'R',
  }, driveFrames[steering % 3]]
}

export function replayKeyboardRoute(sim: DrivingSimulation, observe: StepObserver): void {
  const { id, mode } = sim.scenario
  if (mode !== 'truck') {
    replayCarSuv(sim, frameRoutes[id] ?? carSuvWitnesses[id], undefined, observe)
    return
  }
  const longHolds = id === 'T08-A' ? [...turnaroundLoop, turnaroundExit] : dispatchRoutes[id as keyof typeof dispatchRoutes]
  const moves: [DriveInput, number][] = longHolds
    ? longHolds.map(([command, frames]) => [truckCommands[command], frames])
    : truckWitnesses[id].split(' ').map(decodeTruckMove)
  for (const [input, frames] of moves) driveTruck(sim, input, frames, observe)
  holdFrames(sim, { brake: true }, 25, observe)
}
