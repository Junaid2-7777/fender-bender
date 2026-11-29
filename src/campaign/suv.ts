import type { Goal, Obstacle, Scenario, ScenarioMeta } from '../scenario-types'
import {
  assemble, box, cue, gate, halfTurn, left, neighbor, park, phase, pose, prop, right, site, turn, variantOf, visit,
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
  const approach = box(0, -4.8, opening.width, 5)
  const atPosts = box(0, -0.3, 6.2, 7.1)
  return {
    spawn: pose(approachX, -9.2 - 0.45 * i, -approachX * 0.13), bounds: box(0, 1.1, 22, 29),
    obstacles: [...gateWalls('Gate sides', 0, -0.4, opening.width + 1.52, 11, art, i === 1 ? 'barrier' : 'wall'),
      prop('Left post', 'bollard', box(-opening.width / 2 - 0.36, -0.4, 0.72, 0.8), art.accent, 1.9),
      prop('Right post', 'bollard', box(opening.width / 2 + 0.36, -0.4, 0.72, 0.8), art.accent, 1.9),
      neighbor(art, 0, -4.4 - i * 0.4, -4.2 + i * 0.55), neighbor(art, 1, 4.55 - i * 0.35, -4.9 - i * 0.5),
      neighbor(art, 2, -5.7, 6.6 + i, right)],
    phases: [phase('Drive through the gate and park', [gate('Clear the gate between both posts', opening), park('Park inside the bay', destination)], [
      cue('Aim between the two posts. Compare the room beside each mirror before you enter.', approach, { step: 0, preview: 'forward' }),
      cue('Stop short of the posts and line up with the opening.', opening, { step: 0, near: atPosts, heading: { yaw: 0, tolerance: 0.09, aligned: false }, preview: 'off' }),
      cue('Hold the wheels straight until the rear bumper is past both posts.', opening, { step: 0, near: atPosts, heading: { yaw: 0, tolerance: 0.09 }, preview: 'forward' }),
      cue('Stop with the whole SUV inside the marked bay beyond the gate.', destination, { step: 1, preview: 'forward' }),
    ], [
      cue('The posts are the narrowest point. If one mirror is closer, back up and line up before trying again.', opening, { step: 0, preview: 'forward', followUp: 'Leave a similar gap on both sides, then hold the wheels straight through the opening.' }),
      cue('Use both bay lines to check the angle. Stop once the rear bumper is inside.', destination, { step: 1, preview: 'off' }),
    ])], view: { size: 20.9 },
  }
}

function perpendicular(art: Site, i: Variant, depart: boolean): Layout {
  const bay = box(0, 5.4 + i * 0.15, 3.62 - i * 0.18, 6.28 - i * 0.14)
  const upright = prop('Pillar base', 'bollard', box(-2.42 + i * 0.08, 3.9 - i * 0.3, 1.22 + i * 0.08, 1.23), art.accent, 2.9)
  const pocket = box(0.2, -3.45 - i * 0.25, 6.65 - i * 0.2, 7.5 - i * 0.12)
  const exit = box(11.7 + i * 0.2, -3.1 - i * 0.38, 7.45 - i * 0.25, 0.22, right)
  const acrossAisle = neighbor(art, 2, depart ? -2.6 + i * 1.4 : i === 1 ? -10 : -6.8, depart ? -8.9 - i * 0.37 : -8.85 - i, right)
  const obstacles = [neighbor(art, 0, 3.45 - i * 0.19, 5.35 - i * 0.27),
    depart ? upright : i === 1 ? prop('Telescope crate', 'crate', box(-3.22, 5.8, 2, 4), art.accent, 1.45) : neighbor(art, 1, -3.55, 5.8),
    prop('Wheel stop', 'curb', box(0, 9.08 + i * 0.07, 15, 0.39), art.accent, 0.18),
    acrossAisle]
  if (!depart && i === 1) obstacles.push(prop('Retaining wall', 'wall', box(2.3, -10.25, 18.5, 0.7), art.accent, 1.1))
  const mouth = box(0, bay.z - bay.length / 2, bay.width, 0.55)
  const setup = box(4.2, -4.7, 7.6, 4.4)
  return {
    spawn: depart ? pose(0, bay.z) : pose(6.2 + i * 0.7, -4.8 - i * 0.6, right),
    bounds: box(1.7, -1.35, 32, 27), obstacles,
    phases: [depart
      ? phase('Back out and drive away', [visit('Back fully into the marked aisle', pocket), gate('Drive through the exit nose-first', exit)], [
        cue('Back straight past the pillar. Keep the wheels centered.', upright, { step: 0, preview: 'reverse' }),
        cue('Follow the dashed line into the aisle. Keep the front corner clear of the pillar as you turn.', pocket, { step: 0, near: box(0, 0.6, 5.5, 6.3), preview: 'off' }),
        cue('Use the open side to turn toward the exit. Watch the parked vehicle across the aisle.', acrossAisle, { step: 1, preview: 'off' }),
        cue('The nose faces the exit. Drive forward until the rear bumper crosses the stripe.', exit, { step: 1, heading: { yaw: right, tolerance: 0.35 }, preview: 'forward' }),
      ], [
        cue('Keep the front corner beside the pillar clear. The whole SUV has to enter the marked aisle.', upright, { step: 0, preview: 'reverse', followUp: 'Back straight until the front bumper is inside the marked rectangle, then turn.' }),
        cue('The parked vehicle across the aisle limits how far you can back. Use the open side to turn.', acrossAisle, { step: 1, preview: 'off', followUp: 'Turn toward the exit arrow and cross the stripe nose-first.' }),
        cue('Once the nose faces the exit, follow the arrow until your rear bumper is through.', exit, { step: 1, heading: { yaw: right, tolerance: 0.35 }, preview: 'forward' }),
      ])
      : phase('Back into the bay', [park('Park with the nose facing the aisle', bay, halfTurn)], [
        cue('From past the opening, back slowly and aim the rear between the bay stripes.', setup, { preview: 'reverse' }),
        cue('Watch the rear corner at the stripe and the front corner across the aisle.', mouth, { near: box(1.2, 0.75, 9.1, 8.8), preview: 'reverse' }),
        cue('The SUV is lined up. Back slowly until both bumpers fit inside.', bay, { near: box(0, 4.8, 5, 8.5), heading: { yaw: halfTurn, tolerance: 0.16 }, preview: 'reverse' }),
      ], [
        cue('Watch the retaining wall as the front corner swings out. Keep a gap there and at the bay stripe.', box(1.9, -6.7, 8.5, 3.7), { preview: 'reverse', followUp: 'If either gap is too small, pull forward and start the reverse turn from farther along the aisle.' }),
        cue('Match the sides of the SUV to the stripes. Use the opening to check the front bumper.', mouth, { near: bay, preview: 'off' }),
      ])], view: { center: { x: 1.4, z: -0.5 }, size: 23.9 },
  }
}

function offsetGates(art: Site, i: Variant, parkBeyond = false): Layout {
  const a = box(-3.4 - i * 0.6, -5.7 - i * 0.55, 4.65 - i * 0.2, 0.26)
  const b = box(3.9 + i * 0.6, 9.5 - i * 0.35, 4.6 - i * 0.2, 0.26)
  const exit = box(b.x, 16.2 - i * 0.15, 6.4, 0.26)
  const destination = box(b.x, 17.2, 4.5, 6.75)
  const middle = box(0, 2.4, 13.2, 10.5)
  const goals: Goal[] = [gate('Clear gate 1', a), gate('Clear gate 2', b)]
  if (parkBeyond) goals.push(park('Park in the courtyard bay', destination))
  else if (i !== 0) goals.push(gate('Clear the path-side exit', exit))
  return {
    spawn: pose(a.x - 0.5 + i * 0.4, -13.25, 0.075 * i), bounds: box(0, 1.7, 29, 44),
    obstacles: [...gateWalls('First opening', a.x, a.z, a.width, 14.5, art, i === 0 ? 'planter' : 'barrier'),
      ...gateWalls('Second opening', b.x, b.z, b.width, 14.5, art),
      neighbor(art, 0, -8.15 - i * 0.35, -10.25, -0.06), neighbor(art, 1, 10.7 + i * 0.2, 4.2 - i * 1.15),
      neighbor(art, 2, -9.85, 5.7 + i * 0.2, right)],
    phases: [phase(parkBeyond ? 'Clear both gates and park' : 'Clear both gates in order', goals, [
      cue('Cross gate 1 straight. Wait for the rear bumper to pass the barriers before turning.', a, { step: 0, preview: 'forward' }),
      cue('Steer across the gap between the gates. Line up with gate 2 before reaching the second wall.', middle, { step: 1, preview: 'forward' }),
      ...(goals.length === 3 ? [cue(parkBeyond ? 'Straighten and stop with the whole SUV inside the bay beyond gate 2.' : 'Drive the whole SUV across the exit stripe.', parkBeyond ? destination : exit, { step: 2, preview: 'forward' })] : []),
    ], [
      cue('The rear bumper must pass gate 1 before you start across the lane.', a, { step: 0, preview: 'forward' }),
      cue('The room to change lanes is between the first barrier and the second wall. Use it before steering into gate 2.', middle, { step: 1, preview: 'forward', followUp: 'Get both sides between the gate ends before you cross.' }),
      ...(goals.length === 3 ? [cue(parkBeyond ? 'Check both bay edges before stopping.' : 'Keep going until the rear bumper passes the last stripe.', parkBeyond ? destination : exit, { step: 2, preview: 'forward' })] : []),
    ])], view: { size: 27 + i },
  }
}

function roofFork(art: Site, i: Variant): Layout {
  const low = box(-4.55 - i * 0.35, 0.6 + i * 0.5, 7.55, 4.15 + i * 0.5)
  const high = box(6.64 + i * 0.055, 1.15, 6.06 - i * 0.2, 0.28)
  const destination = box(2.6 + i * 0.65, 12.6 - i * 0.3, 4.15, 6.9)
  const roof: Obstacle = { ...prop('Low clearance', 'roof', low, art.accent, 0.26), base: 1.55 + i * 0.11, model: `${(1.55 + i * 0.11).toFixed(2)} m` }
  return {
    spawn: pose(-0.9 + i * 0.3, -12.7 + i * 0.22, 0.04 * i), bounds: box(0.3, 0.3, 27.2, 37.2),
    obstacles: [roof, prop('Split island', i === 1 ? 'island' : 'planter', box(0.1, 0.1, 2.1 + i * 0.35, 7.2), art.accent, 0.66),
      prop('Low-route shoulder', 'wall', box(-10.15, 0.2, 3.65, 0.63), art.accent, 1.1),
      prop('Bypass shoulder', 'planter', box(10.8 - i * 0.045, 0.8 - i * 0.35, 2.1, 6.2), art.accent, 0.87),
      neighbor(art, 0, -8.1, -5.8 - i * 0.2), neighbor(art, 1, 10.6, 8.2 - i * 0.32), neighbor(art, 2, -6.1, 12.3, right)],
    phases: [phase('Take the lane with roof clearance', [gate('Clear the gate in the open lane', high), park('Park beyond the fork', destination)], [
      cue(`Your SUV is 1.92 m tall. The sign says ${roof.model}. Use the open lane beside the island.`, roof, { step: 0, preview: 'off' }),
      cue('Turn toward the open lane before reaching the island. Straighten through the gate.', high, { step: 0, near: box(6.5, -2.9, 10.4, 14.9), preview: 'forward' }),
      cue('Once clear of the island, turn toward the marked bay and stop fully inside.', destination, { step: 1, preview: 'forward' }),
    ], [
      cue(`Compare the clearance sign with the SUV’s 1.92 m height. There’s open sky on the other side of the island.`, roof, { step: 0, preview: 'off', followUp: 'If you’re too close to the low lane to turn, back to the fork first.' }),
      cue('The island is behind you. Use the open courtyard to line up for the bay.', destination, { step: 1, preview: 'forward' }),
    ])], view: { size: 24.6 },
  }
}

function hairpin(art: Site, i: Variant): Layout {
  const radius = 6.3 + i * 0.36
  const top = 13.45 - i * 0.34
  const terrace = box(0, -5.1, 5.4 + i * 0.48, 16.4 + i * 0.4)
  const apexStart = terrace.z + terrace.length / 2 + 0.055
  const apexEnd = 3.775 + i * 0.25
  const crest = box(0, (apexEnd + top) / 2, radius * 2 + 1.4, top - apexEnd)
  const exit = box(radius, -7.0 - i * 0.4, 6.08 - i * 0.2, 0.2, halfTurn)
  const across = box(-1.1, top - 5.0, 7.7, 5.3)
  return {
    spawn: pose(-radius - 0.35 + i * 0.15, -11.1 - i * 0.26), bounds: box(0, -0.4, 29, 37),
    obstacles: [prop('Inner terrace', i === 2 ? 'building' : 'island', terrace, art.accent, 1.05),
      prop('Outer retaining wall', 'wall', box(0, top + 0.5, 25.8, 1), art.accent, 1.2),
      prop('Inner apex', 'curb', box(0.2 * i, (apexStart + apexEnd) / 2, 3.7 + i * 0.15, apexEnd - apexStart), art.accent, 0.32),
      neighbor(art, 0, -10.1 + i * 0.18, -5.3 + i * 1.15), neighbor(art, 1, 11.5 - i * 0.3, -3.0 - i * 0.7),
      neighbor(art, 2, -12.4, 7.1, right)],
    phases: [phase('Follow the hairpin', [visit('Round the end of the terrace', crest), gate('Clear the exit in the return lane', exit)], [
      cue('Drive straight until the middle of the SUV passes the end of the terrace.', box(-radius - 0.7, 0.4, 3.7, 6.6), { step: 0, preview: 'forward' }),
      cue('Turn so the nose points across the open end. Keep the inside rear corner clear of the curb.', box(0, 3.25, 4.8, 3.6), { step: 0, near: box(-4.1, 4.4, 7.4, 7.3), preview: 'forward' }),
      cue('Straighten the wheels and cross the open end of the terrace.', across, { step: 1, near: across, heading: { yaw: right, tolerance: 0.24 }, preview: 'forward' }),
      cue('Once you’re across the end, turn into the return lane.', exit, { step: 1, preview: 'forward' }),
      cue('The nose is pointing down the return lane. Straighten and clear the exit stripe.', exit, { step: 1, heading: { yaw: halfTurn, tolerance: 0.25 }, preview: 'forward' }),
    ], [
      cue('The end of the divider is the tight spot for the rear wheel.', box(0, 3.25, 4.8, 3.6), { step: 0, preview: 'forward', followUp: 'Start the turn after the middle of the SUV passes the end. Aim across the open space first.' }),
      cue('There’s room to drive straight across the open end before you turn into the return lane.', across, { step: 1, preview: 'forward', followUp: 'Turn toward the exit once the SUV reaches the other side of the terrace.' }),
    ])], view: { size: 24.8 },
  }
}

function turnaround(art: Site, i: Variant, reverseApproach: boolean): Layout {
  const pocket = reverseApproach
    ? box([-1.45, -2.65, -0.72][i], [-3.8, -3.9, -3.25][i], 13 - i * 0.65, 17.4 - i * 0.8)
    : box(0.1, -0.2 - i * 0.3, 12.5 - i * 0.65, 16.2 - i * 0.4)
  const exitHeading = { yaw: halfTurn, tolerance: 0.74 - i * 0.12 }
  const exit = box(0, reverseApproach ? -13.2 : -8.5, 6.8 - i * 0.15, 0.24, halfTurn)
  const eastFence = 3.69 - i * 0.34
  const westFence = [-4, -3.95, -4.05][i]
  const curbStart = -7.75
  const wallZ = 8.85 - i * 0.28
  const curbEnd = wallZ - 0.42
  const obstacles = reverseApproach
    ? [prop('Locked closure', 'gate', box((eastFence + westFence) / 2, 14.1 - i * 0.24, eastFence - westFence - 0.77, 0.7), art.accent, 1.2),
      prop('East fence', 'wall', box(eastFence, 8.2, 0.65, 11.6), art.accent, 0.9),
      prop('West fence', 'wall', box(westFence, 5.9, 0.65, 15.8), art.accent, 0.78),
      neighbor(art, 0, i === 2 ? 5.7 : 6.65, i === 2 ? 5.2 : 9.2), neighbor(art, 1, -7.65, -2.9 - i * 0.2, right),
      neighbor(art, 2, 5.75 - i * 0.3, -8.4 - i * 0.1)]
    : [prop('End wall', 'wall', box(0, wallZ, 15.3, 0.67), art.accent, 0.93),
      prop('Long wall', 'curb', box(-5.85 + i * 0.28, (curbStart + curbEnd) / 2, 0.69, curbEnd - curbStart), art.accent, 0.37),
      neighbor(art, 0, 5.8 + i * 0.25, 1.1 - i * 0.55), neighbor(art, 1, -9.15, 5.25 + i * 0.1, right),
      neighbor(art, 2, 6.35, -6.7, 0)]
  return {
    spawn: reverseApproach ? pose(0.55 - i * 0.2, 9.35 - i * 0.15, -0.04 * i) : pose(-0.65 + i * 0.4, -11.6),
    bounds: box(0, reverseApproach ? -2.2 : -2.6, 25, reverseApproach ? 39 : 34), obstacles,
    phases: [phase(reverseApproach ? 'Back to the turning pocket' : 'Turn around and drive out', [
      visit('Bring the whole SUV into the turning area', pocket),
      turn('Face the exit inside the turning area', pocket, exitHeading.yaw, exitHeading.tolerance),
      gate('Drive out nose-first', exit),
    ], [
      cue(reverseApproach ? 'Back between the fences. Wait for the whole SUV to reach the open area before turning.' : 'Drive fully into the marked area. Leave room for the nose to swing before the end wall.', pocket, { step: 0, preview: reverseApproach ? 'reverse' : 'forward' }),
      cue('Follow the dashed line inside the outline. Watch the front corners as you turn toward the exit.', pocket, { step: 1, preview: 'off' }),
      cue('Straighten and drive the whole SUV across the line.', exit, { step: 2, preview: 'forward' }),
    ], [
      cue(reverseApproach ? 'The open area behind the fences is wide enough to turn. Keep the rear corners clear until you reach it.' : 'The open side of the marked area gives the rear more room than the parked row.', pocket, { step: 0, preview: reverseApproach ? 'reverse' : 'forward' }),
      cue('Look behind the rear corner before backing. Use the open space inside the outline.', pocket, { step: 1, preview: 'reverse', followUp: 'Point the nose toward the exit to release the boundary.' }),
      cue('Follow the exit arrow until the rear bumper clears the line.', exit, { step: 2, preview: 'forward' }),
    ])], view: { size: 23.5 + i, center: { x: 0, z: 0 } },
  }
}

function access(art: Site, i: Variant): Layout {
  const bay = box(4.42 + i * 0.2, 0.1, 4.65 - i * 0.19, 10.15 - i * 0.85)
  const strip = box(bay.x + bay.width / 2 - 0.55, bay.z, 1.12, bay.length)
  const center = box(bay.x - 0.55, bay.z, 3.3 - i * 0.08, bay.length)
  const lead = neighbor(art, 0, bay.x + 0.14, bay.length / 2 + 3.15 + i * 0.2)
  const behind = neighbor(art, 1, bay.x - 0.1, -bay.length / 2 - 3.55 - i * 0.1)
  const landing = box(7.95 + i * 0.18, -bay.length * 0.41, 0.9, 2.2)
  return {
    spawn: i === 1 ? pose(1.18, 6.2) : pose(1.47 + i * 0.22, -11.4 - i * 0.15), bounds: box(0, 0, 21.6, 37.4),
    obstacles: [lead, behind, prop('Service curb', 'curb', box(7.02 + i * 0.18, 1.0, 0.58, 32), art.accent, 0.25),
      prop(i === 2 ? 'Book return plinth' : 'Access landing', i === 2 ? 'bollard' : 'island', landing, art.accent, 0.52),
      neighbor(art, 2, -5.4 - i * 0.4, -3.75 + i * 2, 0)],
    phases: [phase('Leave room beside the SUV', [park('Park with the hatched strip clear', bay, 0, [strip])], [
      cue('Aim for the unmarked part of the bay. Leave the hatched strip open beside the curb.', center, { preview: 'forward' }),
      cue('Keep both corners on the curb side outside the hatch marks as you straighten.', strip, { near: box(3.8, 0, 7.2, 12.5), preview: 'off' }),
      cue('Stop parallel with the SUV inside the outline and the hatched strip still clear.', strip, { near: bay, heading: { yaw: 0, tolerance: 0.13 }, preview: 'off' }),
    ], [
      cue('Use the space between the street-side line and the hatch marks. Leave the strip by the curb clear.', center, { preview: 'off', followUp: 'Check both corners on the curb side. If either is over the hatch marks, move away from the strip.' }),
      cue('One side is over the hatch marks. Use the aisle to set up farther from the strip.', strip, { recovery: 'keep-clear', preview: 'off' }),
    ])], view: { center: { x: 1.2, z: 0 }, size: 23.5 },
  }
}

function returnTrip(art: Site, i: Variant): Layout {
  const base = i === 0 ? perpendicular(art, 0, false) : i === 1 ? roofFork(art, 1) : offsetGates(art, 2, true)
  const exitWidth = 9.2 - i * 0.4
  const exit = i === 0 ? box(11.8, -3.9, exitWidth, 0.25, right) : i === 1 ? box(10.75, 8.7, exitWidth, 0.25, right) : box(-8.2, 15.85, exitWidth, 0.25, left)
  const newVehicle = i === 0 ? neighbor(art, 2, -1.8, -5.8, right, 'Arriving shuttle')
    : i === 1 ? neighbor(art, 2, 1.8, 6.5, right, 'Fish van') : neighbor(art, 2, 4.4, 10.45, 0, 'Event shuttle')
  const room = i === 0 ? box(4.15, -2.5, 6.7, 8.5) : i === 1 ? box(8.7, 13.1, 7.8, 7.6) : box(-1.45, 17, 9.9, 7.8)
  const next = phase('Find the open exit', [gate('Clear the new exit', exit)], [
    cue('A shuttle has parked in the old aisle. Pull out toward the open side of the bay.', newVehicle, { preview: 'forward' }),
    cue('Use the open pocket to turn. Keep the outside front corner clear of the shuttle.', room, { near: room, preview: 'forward' }),
    cue('Drive across the new exit stripe until the rear bumper is through.', exit, { heading: { yaw: exit.yaw ?? 0, tolerance: 0.28 }, preview: 'forward' }),
  ], [
    cue('The fish van took up space on the arrival side. There’s a free turning area on the other side.', newVehicle, { preview: 'off', followUp: 'If you’re still parked, back toward the free pocket before turning toward the exit.' }),
    cue('Check that both ends of the SUV fit between the ends of the exit stripe.', exit, { heading: { yaw: exit.yaw ?? 0, tolerance: 0.42 }, preview: 'forward' }),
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
