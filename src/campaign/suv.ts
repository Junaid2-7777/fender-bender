import type { Goal, Obstacle, Scenario, ScenarioMeta } from '../scenario-types'
import {
  assemble, box, cue, gate, halfTurn, left, neighbor, park, phase, pose, prop, right, site, variantOf, visit,
  type Choice, type Layout, type Site, type Variant,
} from './layout'

const sites: Record<string, Choice<Site>> = {
  S01: [site('estate', '#92ab7e', ['pickup:#a1a984', 'van:#b2a880', 'kei:#5c9984'], '#8e9d73'),
    site('crossover', '#b87856', ['wagon:#748f9d', 'bus:#b3b5a8', 'van:#719396'], '#79909b', right),
    site('utility', '#4c6885', ['coupe:#b18870', 'van:#a69d84', 'sedan:#848782'], '#af846e', halfTurn, true)],
  S02: [site('crossover', '#697b88', ['hatch:#aa9b77', 'wagon:#7f9e96', 'van:#cdc0a6'], '#55a29f'),
    site('touring', '#dad8ce', ['van:#899caa', 'wagon:#858b73', 'sedan:#a1838c'], '#a7b39a', right, true),
    site('sport', '#866683', ['sedan:#bdc0bd', 'pickup:#697681', 'van:#b29b78'], '#b08a4d', halfTurn)],
  S03: [site('estate', '#c8a352', ['van:#aa8769', 'pickup:#759684', 'wagon:#a99888'], '#c18e77'),
    site('utility', '#b2b9b8', ['wagon:#526e8c', 'truck:#a9a790', 'kei:#c6ab88'], '#8a88a4', right, true),
    site('box', '#606777', ['hatch:#c38374', 'van:#d8cbab', 'coupe:#728985'], '#a07572', halfTurn)],
  S04: [site('crossover', '#e0d5bd', ['van:#ceaa8a', 'kei:#808c67', 'sedan:#769285'], '#8d9a6d'),
    site('touring', '#558d92', ['wagon:#9daeb4', 'pickup:#b0a477', 'van:#c0b19e'], '#b2a153', right),
    site('estate', '#ae695a', ['pickup:#657f6c', 'truck:#8ba2a6', 'kei:#c9aa76'], '#779a9c', halfTurn, true)],
  S05: [site('utility', '#ded3ac', ['van:#5c839c', 'hatch:#a29183', 'pickup:#849891'], '#67928c'),
    site('sport', '#557765', ['wagon:#788391', 'van:#ad8b76', 'kei:#a0aa92'], '#a4927f', right, true),
    site('box', '#a98256', ['bus:#c4b3aa', 'wagon:#899ca2', 'van:#7f776e'], '#938487', halfTurn)],
  S06: [site('utility', '#6d95b2', ['pickup:#829a82', 'hatch:#c0ab8c', 'van:#8d8b76'], '#7a9a75'),
    site('estate', '#c49455', ['van:#a1aaa4', 'pickup:#788690', 'kei:#a9a28d'], '#83909e', right),
    site('crossover', '#66717d', ['kei:#c5b580', 'van:#798b73', 'sedan:#846e78'], '#849299', halfTurn, true)],
  S07: [site('utility', '#aa6559', ['van:#cf9e76', 'kei:#8d926a', 'wagon:#7f8995'], '#a58a69'),
    site('touring', '#4e6a86', ['pickup:#8f8779', 'van:#92a8af', 'kei:#a87c68'], '#719593', right, true),
    site('estate', '#c3a375', ['wagon:#8a8b89', 'kei:#ab917d', 'van:#7d8d7e'], '#a89a81', halfTurn)],
  S08: [site('estate', '#9d8eac', ['van:#a6a19b', 'sedan:#8a969a', 'kei:#b6aa78'], '#9a9b8c'),
    site('touring', '#965864', ['van:#a48683', 'sedan:#d0a754', 'coupe:#a2acba'], '#8d728a', right),
    site('crossover', '#739279', ['van:#a59286', 'kei:#cca25d', 'wagon:#8e87a4'], '#a8977f', halfTurn, true)],
  S09: [site('box', '#587762', ['pickup:#8f9376', 'kei:#b9a493', 'wagon:#87929a'], '#8c906f'),
    site('sport', '#535d7e', ['truck:#a79176', 'kei:#8a9e96', 'van:#686975'], '#9b826f', right, true),
    site('utility', '#af6e60', ['wagon:#ded5b2', 'hatch:#849798', 'pickup:#b3937d'], '#a69a7d', halfTurn)],
  S10: [site('estate', '#6c9d90', ['wagon:#b0a794', 'van:#64879a', 'bus:#b69d79'], '#6f988d'),
    site('crossover', '#678fb7', ['kei:#a79e72', 'van:#789698', 'van:#7994a2'], '#a78868', right),
    site('touring', '#e0ddd1', ['van:#9587a5', 'wagon:#b0a391', 'bus:#b58b70'], '#927e9f', halfTurn, true)],
}

function gateWalls(id: string, center: number, z: number, clear: number, border: number, art: Site, style: Obstacle['style'] = 'wall'): Obstacle[] {
  const leftEdge = center - clear / 2
  const rightEdge = center + clear / 2
  return [prop(`${id} west`, style, box((-border + leftEdge) / 2, z, border + leftEdge, 0.68), art.accent, 0.85),
    prop(`${id} east`, style, box((border + rightEdge) / 2, z, border - rightEdge, 0.68), art.accent, 0.85)]
}

function narrowGate(art: Site, i: Variant): Layout {
  const approachX = [1.1, -1.55, 1.85][i]
  const opening = box(0, -0.4, 3.65 - i * 0.3, 0.26)
  const destination = box(0.3 * i, 6.0 + i * 0.65, 3.65, 6.4)
  return {
    spawn: pose(approachX, -9.2 - 0.45 * i, -approachX * 0.13), bounds: box(0, 1.1, 22, 29),
    obstacles: [...gateWalls('Gate sides', 0, -0.4, opening.width, 11, art, i === 1 ? 'barrier' : 'wall'),
      prop('Left post', 'bollard', box(-opening.width / 2 - 0.36, -0.4, 0.72, 0.8), art.accent, 1.9),
      prop('Right post', 'bollard', box(opening.width / 2 + 0.36, -0.4, 0.72, 0.8), art.accent, 1.9),
      neighbor(art, 0, -4.4 - i * 0.4, -4.2 + i * 0.55), neighbor(art, 1, 4.55 - i * 0.35, -4.9 - i * 0.5),
      neighbor(art, 2, -5.7, 6.6 + i, right)],
    phases: [phase('Clear the opening and park', [gate('Clear the opening', opening), park('Park in the destination bay', destination)], [
      cue('Stop short of the posts and compare the gaps beside both mirrors.', opening, 0),
      cue('Use the centerline in the approach to square up before entering.', box(0, -4.8, 3.5, 5), 0, box(0, -6, 8, 7)),
      cue('Once the whole SUV is through, continue straight into the marked bay and stop.', destination, 1),
    ])], view: { size: 20.9 },
  }
}

function perpendicular(art: Site, i: Variant, depart: boolean): Layout {
  const bay = box(0, 5.4 + i * 0.15, 3.62 - i * 0.18, 6.28 - i * 0.14)
  const upright = prop('Pillar base', 'bollard', box(-2.42, 3.9 - i * 0.3, 1.22, 1.23), art.accent, 2.9)
  const pocket = box(0.2, -3.45 - i * 0.25, 6.45, 7.4)
  const exit = box(11.7 + i * 0.2, -3.1 - i * 0.38, 7.25, 0.22, right)
  const obstacles = [neighbor(art, 0, 3.45 - i * 0.19, 5.35 - i * 0.27),
    depart ? upright : i === 1 ? prop('Telescope crate', 'crate', box(-3.22, 5.8, 2, 4), art.accent, 1.45) : neighbor(art, 1, -3.55, 5.8),
    prop('Wheel stop', 'curb', box(0, 9.08 + i * 0.07, 15, 0.39), art.accent, 0.18),
    neighbor(art, 2, depart ? -2.6 + i * 1.4 : -6.8, depart ? -8.9 - i * 0.37 : -8.85 - i, right)]
  if (!depart && i === 1) obstacles.push(prop('Retaining wall', 'wall', box(2.3, -10.25, 18.5, 0.7), art.accent, 1.1))
  return {
    spawn: depart ? pose(0, bay.z) : pose(6.2 + i * 0.7, -4.8 - i * 0.6, right),
    bounds: box(1.7, -1.35, 32, 27), obstacles,
    phases: [depart
      ? phase('Back out, then leave', [visit('Back fully into the aisle', pocket), gate('Clear the departure lane', exit)], [
        cue('Back mostly straight until the entire nose clears the pillar base.', upright, 0),
        cue('Check the space across the aisle before turning. The front corner sweeps toward the pillar side.', pocket, 0),
        cue('Line up the nose with the exit and clear the stripe with the rear bumper.', exit, 1),
      ])
      : phase('Reverse into the bay', [park('Park with the nose facing the aisle', bay, halfTurn)], [
        cue('Set up beyond the opening, then reverse toward the near stripe.', box(4.2, -4.7, 7.6, 4.4), 0),
        cue('Watch the rear corner at the bay edge and the outside front corner across the aisle.', bay, 0, box(2.4, -1.6, 7.3, 4.8)),
        cue('Straighten when your sides follow the stripes. Stop with both bumpers inside.', bay, 0, bay),
      ])], view: { center: { x: 1.4, z: -0.5 }, size: 23.9 },
  }
}

function offsetGates(art: Site, i: Variant, parkBeyond = false): Layout {
  const a = box(-3.4 - i * 0.6, -5.7 - i * 0.55, 4.65 - i * 0.2, 0.26)
  const b = box(3.9 + i * 0.6, 9.5 - i * 0.35, 4.6 - i * 0.2, 0.26)
  const exit = box(b.x, 16.2 - i * 0.15, 6.4, 0.26)
  const destination = box(b.x, 17.2, 4.5, 6.75)
  const goals: Goal[] = [gate('Clear gate 1', a), gate('Clear gate 2', b)]
  if (parkBeyond) goals.push(park('Park in the courtyard bay', destination))
  else if (i !== 0) goals.push(gate('Clear the path-side exit', exit))
  return {
    spawn: pose(a.x - 0.5 + i * 0.4, -13.25, 0.075 * i), bounds: box(0, 1.7, 29, 44),
    obstacles: [...gateWalls('First opening', a.x, a.z, a.width, 14.5, art, i === 0 ? 'planter' : 'barrier'),
      ...gateWalls('Second opening', b.x, b.z, b.width, 14.5, art),
      neighbor(art, 0, -8.15 - i * 0.35, -10.25, -0.06), neighbor(art, 1, 10.7 + i * 0.2, 4.2 - i * 1.15),
      neighbor(art, 2, -9.85, 5.7 + i * 0.2, right)],
    phases: [phase(parkBeyond ? 'Clear both gates and park' : 'Clear both openings in order', goals, [
      cue('Line up with gate 1. Wait for the rear bumper to clear both barriers before steering across.', a, 0),
      cue('Use the middle pocket to shift across. The outside front corner needs room at the second wall.', box(0, 2.4, 13.2, 10.5), 1),
      cue(parkBeyond ? 'Use the marked bay beyond gate 2 and stop wholly inside.' : 'Straighten and cross the final line.', parkBeyond ? destination : exit, 2),
    ])], view: { size: 27 + i },
  }
}

function roofFork(art: Site, i: Variant): Layout {
  const low = box(-4.55 - i * 0.35, 0.6 + i * 0.5, 7.55, 4.15 + i * 0.5)
  const high = box(6.6 + i * 0.45, 1.15, 6.2 - i * 0.15, 0.28)
  const destination = box(2.6 + i * 0.65, 12.6 - i * 0.3, 4.15, 6.9)
  const roof: Obstacle = { ...prop('Low clearance', 'roof', low, art.accent, 0.26), base: 1.55 + i * 0.11, model: `${(1.55 + i * 0.11).toFixed(2)} m` }
  return {
    spawn: pose(-0.9 + i * 0.3, -12.7 + i * 0.22, 0.04 * i), bounds: box(0.3, 0.3, 27.2, 37.2),
    obstacles: [roof, prop('Split island', i === 1 ? 'island' : 'planter', box(0.1, 0.1, 2.1 + i * 0.35, 7.2), art.accent, 0.66),
      prop('Low-route shoulder', 'wall', box(-10.15, 0.2, 3.65, 0.63), art.accent, 1.1),
      prop('Bypass shoulder', 'planter', box(10.8 + i * 0.28, 0.8 - i * 0.35, 2.1, 6.2), art.accent, 0.87),
      neighbor(art, 0, -8.1, -5.8 - i * 0.2), neighbor(art, 1, 10.6, 8.2 - i * 0.32), neighbor(art, 2, -6.1, 12.3, right)],
    phases: [phase('Read clearance and park', [gate('Use the signed clear bypass', high), park('Park beyond the fork', destination)], [
      cue(`The SUV is 1.92 m tall. The covered lane is marked ${roof.model}. Take the open bypass.`, roof, 0),
      cue('Turn toward the open side while there is setup room, then pass the island slowly.', high, 0, box(1.9, -5.5, 9.8, 5)),
      cue('Rejoin the courtyard after the island and stop in the marked bay.', destination, 1),
    ])], view: { size: 24.6 },
  }
}

function hairpin(art: Site, i: Variant): Layout {
  const radius = 6.3 + i * 0.36
  const top = 12.35 + i * 0.35
  const crest = box(0, top - 4.0, radius * 2 + 1.4, 7.4)
  const exit = box(radius, -7.0 - i * 0.4, 5.8, 0.2, halfTurn)
  return {
    spawn: pose(-radius - 0.35 + i * 0.15, -11.1 - i * 0.26), bounds: box(0, -0.4, 29, 37),
    obstacles: [prop('Inner terrace', i === 2 ? 'building' : 'island', box(0, -5.1, 5.4 + i * 0.48, 16.4 + i * 0.4), art.accent, 1.05),
      prop('Outer retaining wall', 'wall', box(0, top + 0.5, 25.8, 1), art.accent, 1.2),
      prop('Inner apex', 'curb', box(0.2 * i, 3.15 + i * 0.25, 3.7 + i * 0.15, 1.25), art.accent, 0.32),
      neighbor(art, 0, -10.1 + i * 0.18, -5.3 + i * 1.15), neighbor(art, 1, 11.5 - i * 0.3, -3.0 - i * 0.7),
      neighbor(art, 2, -12.4, 7.1, right)],
    phases: [phase('Follow the switchback', [visit('Reach the bend', crest), gate('Cross the outbound line', exit)], [
      cue('Keep the approach wide so the rear wheels have room at the inside edge.', box(-radius - 0.7, 0.4, 3.7, 6.6), 0),
      cue('Watch the inner rear corner as the nose turns past the end of the terrace.', box(0, 3.25, 4.8, 3.6), 0, box(-4.1, 4.4, 7.4, 7.3)),
      cue('Straighten for the return lane. Continue until the whole SUV crosses the threshold.', exit, 1),
    ])], view: { size: 24.8 },
  }
}

function turnaround(art: Site, i: Variant, reverseApproach: boolean): Layout {
  const pocket = reverseApproach ? box(1.4, -1.7 - i * 0.5, 12.25 - i * 0.38, 8.4) : box(0.3 + i * 0.44, 3.65, 10.15 - i * 0.35, 7.5)
  const exit = box(0, reverseApproach ? -13.2 : -8.5, 6.8, 0.24, halfTurn)
  const obstacles = reverseApproach
    ? [prop('Locked closure', 'gate', box(0, 14.1 - i * 0.24, 10.5, 0.7), art.accent, 1.2),
      prop('East fence', 'wall', box(3.55 + i * 0.18, 8.2, 0.65, 11.6), art.accent, 0.9),
      prop('West fence', 'wall', box(-3.75 - i * 0.17, 5.9, 0.65, 15.8), art.accent, 0.78),
      neighbor(art, 0, i === 2 ? 5.7 : 6.65, i === 2 ? 5.2 : 9.2), neighbor(art, 1, -7.65, -2.9 - i * 0.2, right),
      neighbor(art, 2, 5.75 - i * 0.3, -8.4 - i * 0.1)]
    : [prop('End wall', 'wall', box(0, 8.85, 15.3, 0.67), art.accent, 0.93),
      prop('Long wall', 'curb', box(-5.85 + i * 0.28, 1.15, 0.69, 17.8), art.accent, 0.37),
      neighbor(art, 0, 5.8 + i * 0.25, 1.1 - i * 0.55), neighbor(art, 1, -7.5, 5.25 + i * 0.1, right),
      neighbor(art, 2, 6.35, -6.7, 0)]
  return {
    spawn: reverseApproach ? pose(0.55 - i * 0.2, 9.35 - i * 0.15, -0.04 * i) : pose(-0.65 + i * 0.4, -11.6),
    bounds: box(0, reverseApproach ? -2.2 : -2.6, 25, reverseApproach ? 39 : 34), obstacles,
    phases: [phase(reverseApproach ? 'Back to the pocket and turn' : 'Turn around and drive out', [visit('Reach the turning pocket', pocket), gate('Drive out front-first', exit)], [
      cue(reverseApproach ? 'Back down the lane. Keep both rear corners inside the fences until the full SUV reaches the pocket.' : 'Move into the turning pocket and choose the wider side before you start turning.', pocket, 0),
      cue('Check the space behind the rear corner. Use a short reverse move to open the next forward arc.', pocket, 1),
      cue('Point the nose toward the gate and clear the entire SUV before stopping.', exit, 1, exit),
    ])], view: { size: 23.5 + i, center: { x: 0, z: 0 } },
  }
}

function access(art: Site, i: Variant): Layout {
  const bay = box(4.42 + i * 0.2, 0.1, 4.65 - i * 0.19, 10.15 - i * 0.85)
  const strip = box(bay.x + bay.width / 2 - 0.55, bay.z, 1.12, bay.length)
  const center = box(bay.x - 0.55, bay.z, 3.3 - i * 0.08, bay.length)
  const lead = neighbor(art, 0, bay.x + 0.14, bay.length / 2 + 3.15 + i * 0.2)
  const behind = neighbor(art, 1, bay.x - 0.1, -bay.length / 2 - 3.55 - i * 0.1)
  const landing = box(6.9 + i * 0.18, -bay.length * 0.41, 0.9, 2.2)
  return {
    spawn: i === 1 ? pose(1.18, 6.2) : pose(1.47 + i * 0.22, -11.4 - i * 0.15), bounds: box(0, 0, 21.6, 37.4),
    obstacles: [lead, behind, prop('Service curb', 'curb', box(7.02 + i * 0.18, 1.0, 0.58, 32), art.accent, 0.25),
      prop(i === 2 ? 'Book return plinth' : 'Access landing', i === 2 ? 'bollard' : 'island', landing, art.accent, 0.52),
      neighbor(art, 2, -5.4 - i * 0.4, -3.75 + i * 2, 0)],
    phases: [phase('Protect the side-access strip', [park('Park and keep the access strip clear', bay, 0, [strip])], [
      cue('Locate the hatched curbside strip before choosing where to enter.', strip, 0),
      cue('Aim for the middle of the usable space. Check both body edges as you straighten.', center, 0, box(3.8, 0, 7.2, 12.5)),
      cue('Stop parallel with the whole SUV inside the outline and the hatch marks clear.', strip, 0, bay),
    ])], view: { center: { x: 1.2, z: 0 }, size: 23.5 },
  }
}

function returnTrip(art: Site, i: Variant): Layout {
  const base = i === 0 ? perpendicular(art, 0, false) : i === 1 ? roofFork(art, 1) : offsetGates(art, 2, true)
  const exit = i === 0 ? box(11.8, -3.9, 6.7, 0.25, right) : i === 1 ? box(10.75, 8.7, 8.55, 0.25, right) : box(-10.2, 15.85, 8.4, 0.25, left)
  const newVehicle = i === 0 ? neighbor(art, 2, -1.8, -5.8, right, 'Arriving shuttle')
    : i === 1 ? neighbor(art, 2, 1.8, 6.5, right, 'Fish van') : neighbor(art, 2, 4.4, 10.45, 0, 'Event shuttle')
  const room = i === 0 ? box(4.15, -2.5, 6.7, 8.5) : i === 1 ? box(8.7, 13.1, 7.8, 7.6) : box(-1.45, 17, 9.9, 7.8)
  const next = phase('Later: find the open outbound route', [gate('Clear the new exit', exit)], [
    cue('Check the changed vehicle position and find the open pocket beside the new route.', newVehicle, 0),
    cue('Use the open pocket to set up for the exit. Look for room at the outside nose corner.', room, 0, room),
    cue('Straighten across the marked exit and bring the rear bumper through.', exit, 0, exit),
  ])
  next.remove = i === 0 ? ['Across the lane'] : ['Rear parked vehicle', 'Across the lane']
  next.add = [newVehicle]
  if (i === 2) next.add.push(neighbor(art, 1, 10.8, 15.5, 0, 'New estate car'))
  return { ...base, bounds: i === 1 ? box(0.3, 0.3, 34, 39.2) : base.bounds, phases: [{ ...base.phases[0], label: 'Arrive and park' }, next] }
}

export function makeScenario(meta: ScenarioMeta): Scenario {
  const i = variantOf(meta.id)
  const art = sites[meta.family][i]
  let layout: Layout
  switch (meta.family) {
    case 'S01': layout = narrowGate(art, i); break
    case 'S02': layout = perpendicular(art, i, true); break
    case 'S03': layout = perpendicular(art, i, false); break
    case 'S04': layout = offsetGates(art, i); break
    case 'S05': layout = roofFork(art, i); break
    case 'S06': layout = hairpin(art, i); break
    case 'S07': layout = turnaround(art, i, false); break
    case 'S08': layout = access(art, i); break
    case 'S09': layout = turnaround(art, i, true); break
    case 'S10': layout = returnTrip(art, i); break
    default: throw new Error(`Unknown SUV family ${meta.family}`)
  }
  return assemble(meta, art, layout)
}
