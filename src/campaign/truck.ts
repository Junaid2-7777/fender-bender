import type { Goal, Obstacle, Rectangle, Scenario, ScenarioMeta } from '../scenario-types'
import {
  assemble, box, cue, gate, halfTurn, neighbor, park, phase, pose, prop, right, site, variantOf, visit,
  type Choice, type Layout, type Site, type Variant,
} from './layout'

const sites: Record<string, Choice<Site>> = {
  T01: [site('flat', '#dfd2b7', ['bus:#a4a5a7', 'van:#b39d82', 'pickup:#71959e'], '#7298a0', 0, false, 'panel:#648ead'),
    site('bonnet', '#739077', ['van:#aab489', 'truck:#ddd4bd', 'wagon:#b89464'], '#9fa47b', right, true, 'slat:#b79c79'),
    site('day', '#845e79', ['van:#9b7d68', 'hatch:#c6c084', 'truck:#8e9691'], '#ad806b', halfTurn, false, 'box:#e0ccab')],
  T02: [site('flat', '#579b99', ['truck:#727d8b', 'kei:#c6a557', 'van:#b49d7e'], '#8794a2', 0, false, 'utility:#cead68'),
    site('tow', '#8f5d67', ['pickup:#b39879', 'truck:#897b6b', 'van:#bbac83'], '#a59d7b', right, true, 'slat:#b5bbb9'),
    site('day', '#536883', ['bus:#d0b18a', 'van:#8b90a1', 'pickup:#b08470'], '#937e80', halfTurn, false, 'box:#c58272')],
  T03: [site('day', '#ded8c9', ['pickup:#779b96', 'van:#ab9b81', 'hatch:#7a8798'], '#75959c', 0, false, 'panel:#74a5a0'),
    site('bonnet', '#ae7657', ['truck:#a59880', 'pickup:#657c7a', 'van:#c5a37b'], '#a59880', right, true, 'box:#758690'),
    site('tow', '#dbba72', ['van:#769b81', 'kei:#b39569', 'hatch:#999a8c'], '#8e9f7d', halfTurn, false, 'panel:#adbdad')],
  T04: [site('flat', '#d19759', ['pickup:#7c9ba3', 'pickup:#a5a88b', 'van:#a68568'], '#6e8a99', 0, false, 'box:#bac1bc'),
    site('bonnet', '#93b0bc', ['truck:#aaaa9f', 'van:#927d96', 'wagon:#90a486'], '#8b9d99', right, true, 'refrigerated:#a9beb0'),
    site('tow', '#55576a', ['bus:#a77b8e', 'kei:#d0aa71', 'van:#7f858e'], '#a77c74', halfTurn, false, 'utility:#95687c')],
  T05: [site('day', '#84adc3', ['pickup:#b1ad7b', 'pickup:#779080', 'van:#bca991'], '#a99672', 0, false, 'panel:#e2cfad'),
    site('flat', '#617e69', ['pickup:#849896', 'truck:#d2c7b0', 'van:#a88c77'], '#917e65', right, true, 'utility:#a96c5b'),
    site('bonnet', '#a493b5', ['van:#b1a27c', 'truck:#a5b4ab', 'kei:#c39375'], '#ad8794', halfTurn, false, 'panel:#87aa98')],
  T06: [site('tow', '#a96759', ['van:#82a7ae', 'truck:#b6a184', 'pickup:#9a839b'], '#6f9aa3', 0, false, 'utility:#d3c3a7'),
    site('flat', '#6f8190', ['van:#949d96', 'truck:#af8d6e', 'wagon:#bbaba3'], '#aaa184', right, true, 'box:#cda064'),
    site('day', '#627fa8', ['van:#af777c', 'kei:#ab9a68', 'truck:#868f8a'], '#a58190', halfTurn, false, 'panel:#e2d9c4')],
  T07: [site('flat', '#6688af', ['van:#8a715c', 'truck:#a89a87', 'pickup:#999a87'], '#b39674', 0, false, 'box:#d9d1bc'),
    site('tow', '#e0d9c4', ['truck:#978a79', 'pickup:#758f88', 'van:#949ca3'], '#80978a', right, true, 'refrigerated:#b36f64'),
    site('bonnet', '#505e74', ['van:#8f837a', 'truck:#929995', 'kei:#b18768'], '#996d6b', halfTurn, false, 'slat:#bc955b')],
  T08: [site('day', '#aeb3ad', ['pickup:#879f91', 'van:#a4a48f', 'truck:#a18b74'], '#899792', 0, false, 'utility:#73a6a6'),
    site('bonnet', '#925e54', ['truck:#9c9b7a', 'kei:#ba9f61', 'pickup:#9a8479'], '#948b69', right, true, 'slat:#879c81'),
    site('flat', '#ad7474', ['van:#ab9f83', 'kei:#75a5a3', 'truck:#778287'], '#8d99aa', halfTurn, false, 'panel:#637a96')],
  T09: [site('tow', '#e0cda9', ['truck:#b09b82', 'van:#78899c', 'pickup:#7a9c8c'], '#a9957d', 0, false, 'panel:#9a81a6'),
    site('day', '#69a4a1', ['truck:#a89a88', 'van:#a8876e', 'wagon:#8c956e'], '#a48970', right, true, 'utility:#c6b28b'),
    site('bonnet', '#626971', ['truck:#849092', 'truck:#a6947c', 'van:#956f7a'], '#87838d', halfTurn, false, 'box:#af7f8d')],
  T10: [site('flat', '#cba463', ['truck:#777f8a', 'kei:#9b9b7e', 'van:#79928c'], '#78939b', 0, false, 'container:#708cac'),
    site('tow', '#477c7a', ['van:#998688', 'kei:#b59766', 'wagon:#6f8d87'], '#8f7178', right, true, 'utility:#ad7c66'),
    site('day', '#bf765c', ['truck:#c0bfb0', 'van:#7f9497', 'pickup:#a19b84'], '#9096a0', halfTurn, false, 'refrigerated:#656f79')],
}

function markedRigPark(label: string, bay: Rectangle): Goal {
  return { ...park(label, bay), trailerYaw: bay.yaw ?? 0, tolerance: 0.13 }
}

function barriers(art: Site, name: string, gate: Rectangle, width: number): Obstacle[] {
  const l = gate.x - gate.width / 2
  const r = gate.x + gate.width / 2
  return [prop(`${name} left`, 'barrier', box((l - width) / 2, gate.z, l + width, 0.82), art.accent, 1.2),
    prop(`${name} right`, 'barrier', box((r + width) / 2, gate.z, width - r, 0.82), art.accent, 1.2)]
}

function straight(art: Site, i: Variant, reverse: boolean): Layout {
  const bay = reverse ? box(0, -8.05 - i * 0.45, 5.35 - i * 0.42, 15.55 - i * 0.24)
    : box(0, 5.8 + i * 0.75, 5.85 - i * 0.48, 17.1 - i * 0.4)
  const back = box(0, bay.z - bay.length / 2 + 0.75, bay.width, 1.5)
  const end = box(0, bay.z + bay.length / 2 - 0.75, bay.width, 1.5)
  const obstacles = [neighbor(art, 0, -6.75 + i * 0.24, -4.5 + i * 2.4), neighbor(art, 1, 6.8 - i * 0.15, 0.3 - i * 2.25),
    neighbor(art, 2, 8.95, 11.2 + i, right),
    prop(reverse ? 'Tail stop' : 'Staging border', 'curb', box(0, (reverse ? back.z - 1.4 : end.z + 1.45), 11.4 + i, 0.45), art.accent, 0.24)]
  if (i > 0) obstacles.push(prop('Lane-side fixture', i === 1 ? 'crate' : 'bollard', box(-4.25, reverse ? -8.9 : 4.5, 0.85, 0.95), art.accent, 0.94))
  return {
    spawn: reverse ? pose(i * 0.26, 9.1 - i * 0.4, i * 0.025, i * 0.025) : pose(i * 0.27, -9 - i * 0.65, i * -0.025),
    bounds: box(0, -2.8, 30, 47.6), obstacles,
    phases: [phase(reverse ? 'Back into the staging lane' : 'Stage the entire rig', [markedRigPark('Stop with both bodies aligned inside the pad', bay)], reverse
      ? [cue('Compare the trailer side with the guide rail before backing.', bay, 0),
        cue('If the rail gap keeps shrinking, use a short pull-up and straighten the hitch.', box(0, 5.8, 8, 10), 0, box(0, 1.4, 9.5, 10)),
        cue('Watch the trailer tail at the stop band. Stop when both bodies fit.', back, 0, box(0, -3.5, 5, 5.5))]
      : [cue('Follow the pad rails and watch the trailer tail pass the entry stripes.', back, 0),
        cue('Continue until the full trailer clears the opening, then brake before the front limit.', end, 0, box(0, 7.5, 7.2, 10))])],
    view: { center: { x: 0, z: -2.0 }, size: 31 },
  }
}

function forwardCorner(art: Site, i: Variant): Layout {
  const northEdge = 17.45 - i * 0.45
  const innerZ = 0.9 + i * 0.42
  const exit = box(18.2 + i * 0.7, 9.65 + i * 0.2, 10.35 - i * 0.38, 0.25, right)
  return {
    spawn: pose(-9.95 - i * 0.24, -9.7 - i * 0.7, 0.035 * i), bounds: box(11.2, -1.6, 58.6, 49.4),
    obstacles: [prop('Inside wall', i === 1 ? 'curb' : 'wall', box(16.2, innerZ - 12.8, 29.9, 25.6), art.accent, i === 1 ? 0.43 : 1.45),
      prop('Turn outside wall', 'wall', box(10, northEdge, 53.6, 0.9), art.accent, 1.12),
      neighbor(art, 0, -15.45, -4.4 + i * 0.57, 0), neighbor(art, 1, 30.55 + i * 0.35, 14.3 - i * 0.48, right),
      neighbor(art, 2, -15.2, 10.7 - i * 0.15, right)],
    phases: [phase('Clear the inside of the corner', [gate('Take the full rig through the perpendicular exit', exit)], [
      cue('Leave the inside wall well clear. Prepare the turn from the outside of the approach.', box(-10, -4.8, 6.5, 9.6), 0),
      cue('Keep watching the inside trailer wheels after the cab reaches the corner.', box(1, innerZ, 6.4, 5.45), 0, box(-2.5, 4.25, 11.8, 12.7)),
      cue('Straighten and hold the exit lane. Finish when the trailer has crossed the gate.', exit, 0, box(13, 9.5, 12.4, 7.8)),
    ])], view: { center: { x: 2.8, z: 1.0 }, size: 36 },
  }
}

function offsetCourse(art: Site, i: Variant): Layout {
  const a = box(-6.0 - i * 0.58, -7.4 - i * 0.85, 7.85 - i * 0.35, 0.25)
  const b = box(5.15 + i * 0.55, 26.7 - i * 0.94, 8.75 - i * 0.5, 0.25)
  return {
    spawn: pose(a.x, -16.4 - i * 0.6), bounds: box(0, 5.6, 45.2, 85.6),
    obstacles: [...barriers(art, 'First obstacle row', a, 22.6), ...barriers(art, 'Second obstacle row', b, 22.6),
      neighbor(art, 0, -14.3 - i, 4.2 - i * 0.72, i * 0.12), neighbor(art, 1, 14.1 + i * 0.5, 16.3 + i * 0.65),
      neighbor(art, 2, -14.6 + i * 0.35, -16.25, 0)],
    phases: [phase('Clear both staggered openings', [gate('Pass the first opening', a), gate('Clear the second opening with the whole rig', b)], [
      cue('Use the first opening before making the lateral shift. Wait for the entire trailer to pass the first barrier.', a, 0),
      cue('Keep the rear corner free at the first obstacle while the cab approaches the second. Reduce the hitch angle before crossing.', box(0, 12.8, 14.5, 13.8), 1),
      cue('Straighten through the last stripes and check the trailer tail.', b, 1, box(b.x, 21.4, 8.4, 10.8)),
    ])], view: { size: 44.5, center: { x: 0, z: 7.0 } },
  }
}

function along(zone: Rectangle, distance: number, lateral = 0): [number, number] {
  const yaw = zone.yaw ?? 0
  return [zone.x + Math.sin(yaw) * distance + Math.cos(yaw) * lateral, zone.z + Math.cos(yaw) * distance - Math.sin(yaw) * lateral]
}

function reverseBerth(art: Site, i: Variant, kind: 'offset' | 'angled' | 'dock' | 'parallel'): Layout {
  const isParallel = kind === 'parallel'
  const isOffset = kind === 'offset'
  const dock = kind === 'dock'
  const yaw = kind === 'angled' ? 0.49 + i * 0.13 : 0
  const x = isParallel ? 8.85 : isOffset ? 4.2 + i * 0.36 : 0.5 * i
  const bay = box(x, isParallel ? -3.6 : -11.65, (isParallel ? 5.75 : dock ? 6.4 : 6.5) - i * 0.4, (isParallel ? 21.2 : 16.5) - i * 0.3, yaw)
  const tail = box(...along(bay, -bay.length / 2 + 0.85), bay.width, 1.65, yaw)
  const approach = box(...along(bay, bay.length / 2 + (dock ? 8.2 : 11.4), isParallel ? -6.3 : -1.3), 10.2, 13.8, yaw)
  const start = isParallel ? pose(x - 4.6 - i * 0.22, 16.4 - i * 0.7, 0, 0)
    : dock ? pose(15.2 + i * 0.46, 6.8 + i * 0.76, right, right)
      : pose(...along(bay, (isOffset ? 28.7 : 25.9) - i * 0.35, isOffset ? -5.0 - i * 0.54 : -0.74 - i * 0.68), yaw - 0.015 * i, yaw - 0.015 * i)
  const obstacles = isParallel
    ? [neighbor(art, 0, x + 0.32, bay.z + bay.length / 2 + 3.45, -0.023 * i),
      neighbor(art, 1, x - 0.14, bay.z - bay.length / 2 - 3.65, 0.03 * i),
      prop('Freight curb', 'curb', box(x + 3.12, -1.8, 0.62, 46.4), art.accent, 0.32),
      neighbor(art, 2, -10.2 + i * 0.4, 2.8 - i * 3.6)]
    : [prop(dock ? 'Loading face' : 'Berth back edge', dock ? 'building' : 'curb', box(...along(bay, -bay.length / 2 - 1.7), dock ? 22.2 : 14.5, dock ? 2.75 : 0.6, yaw), art.accent, dock ? 2.9 : 0.4),
      neighbor(art, 0, ...along(bay, -0.8 + i * 0.65, bay.width / 2 + 1.75), yaw),
      neighbor(art, 1, ...along(bay, -1.65 - i * 0.25, -bay.width / 2 - 1.86), yaw),
      neighbor(art, 2, ...along(bay, 18.8 - i * 0.65, dock ? -9.9 + i * 0.4 : -10.1), right + yaw)]
  if (dock && i > 0) obstacles.push(prop('Dock mouth protection', 'bollard', box(-bay.width / 2 - 0.65 + x, bay.z + bay.length / 2 - 0.35, 0.7, 0.7), art.accent, 1.1))
  return {
    spawn: start, bounds: box(0.8, 1, 53, 61), obstacles,
    phases: [phase('Stage the rig at the berth', [markedRigPark('Stop with both bodies inside the rails and the trailer short of the rear line', bay)], [
      cue(dock ? 'Use the open apron. Set the trailer tail where it can enter the mouth before starting the reverse arc.' : isParallel ? 'Set up alongside the lead vehicle. Aim at the open middle of the curbside berth.' : 'Use the apron to point the trailer down the bay. Keep one pull-up available.', approach, 0),
      cue('Back a little at a time. Check the near rear corner and leave room for the cab to sweep outside.', bay, 0, box(bay.x, bay.z + 12.5, 17.5, 15, yaw)),
      cue('Reduce the hitch angle as the trailer seats. Stop when both bodies are inside the rails.', tail, 0, box(bay.x, bay.z + 7.5, 9.6, 11.8, yaw)),
    ])], view: { center: { x: x - 1.1, z: bay.z + 10.2 }, size: 37 + i },
  }
}

function turnaround(art: Site, i: Variant): Layout {
  const pocket = box(2.45 + i * 0.8, 12.7 + i * 0.2, 24.8 - i * 0.2, 22.8)
  const exit = box(-2.4, -9.1, 13.0, 0.28, halfTurn)
  return {
    spawn: pose(-3.75 + i * 0.33, -6.2 - i * 0.25), bounds: box(1.0, 3.9, 39.6, 60.7),
    obstacles: [prop('End retaining wall', 'wall', box(0.7, 27.4 - i * 0.5, 36.8, 0.95), art.accent, 1.3),
      prop('Left approach barrier', 'wall', box(-11.8 + i * 0.35, 1.9, 0.85, 34.8), art.accent, 1.06),
      prop('Recess entry block', 'wall', box(11.95 - i * 0.25, -3.8 + i * 0.33, 7.6, 17.7), art.accent, 0.98),
      neighbor(art, 0, 12.5 + i * 0.5, 20.7 - i * 0.2, 0), neighbor(art, 1, -8.85, 23.7 - i * 0.25, right),
      neighbor(art, 2, -13.5, -13.6, right)],
    phases: [phase('Turn the full rig and return', [visit('Bring both bodies into the turning area', pocket), gate('Exit tractor-first through the entrance', exit)], [
      cue('Pull the complete rig into the turning area. Leave room near the far wall for the nose.', pocket, 0),
      cue('Use the side recess to back the trailer into open space. Pause and pull up if the hitch gets too steep.', box(9.6, 12.5, 10.6, 14.2), 1),
      cue('Aim the tractor back down the entrance and let the trailer straighten before crossing.', exit, 1, box(-2.5, -1.4, 14, 13)),
    ])], view: { center: { x: 0, z: 5.0 }, size: 44 },
  }
}

function dispatch(art: Site, i: Variant): Layout {
  const route = box(-10.75 - i * 0.62, 7.75 + i * 0.35, 8.65 - i * 0.15, 0.25)
  const inspection = box(7.2 + i * 0.5, 26.75 - i * 0.3, 8.55 - i * 0.2, 0.24, right)
  const bay = box(3.65 + i * 0.52, inspection.z - i * 0.18, 7.7 - i * 0.22, 16.55 - i * 0.2, right - (i === 1 ? 0.18 : 0))
  const back = box(...along(bay, -bay.length / 2 + 0.8), bay.width, 1.6, bay.yaw)
  const marks = i === 1 ? [gate('Clear inspection inbound', route), gate('Clear inspection outbound', inspection)]
    : [gate('Round the approach corner', route), gate('Clear the check-in gate', inspection)]
  return {
    spawn: pose(-12.7 - i * 0.48, -7.75 - i * 0.52), bounds: box(0, 5.0, 72.8, 72.7),
    obstacles: [neighbor(art, 0, 15.5 + i * 0.5, inspection.z + 5.4, right),
      neighbor(art, 1, 13.5 - i * 0.4, inspection.z - 6.6, right),
      prop('Inside corner block', i === 1 ? 'crate' : 'barrier', box(0.6 + i, 15.35 + i * 0.52, 12.3 - i * 0.36, 13.3), art.accent, 1.25),
      neighbor(art, 2, -19.75 + i * 0.56, 15.4 - i * 0.42, 0),
      prop('Apron limit', 'wall', box(5.5, 34.35, 33.8, 0.85), art.accent, 0.9)],
    phases: [phase('Follow the route, then back into the assigned dock', [...marks, markedRigPark('Reverse into the loading berth and stop inside its lines', bay)], [
      cue('Follow the marked approach. Wait for the trailer to clear each obstacle before changing steering.', route, 0),
      cue('Continue around the check-in block and bring the whole trailer across the inspection stripe.', inspection, 1),
      cue('Use the open apron to align the trailer with the loading berth before backing.', bay, 2),
      cue('Back along the berth lines, then stop with both bodies inside the marked area.', back, 2, bay),
    ])], view: { center: { x: 0.6, z: 9.4 }, size: 45 },
  }
}

export function makeScenario(meta: ScenarioMeta): Scenario {
  const i = variantOf(meta.id)
  const art = sites[meta.family][i]
  let layout: Layout
  switch (meta.family) {
    case 'T01': layout = straight(art, i, false); break
    case 'T02': layout = forwardCorner(art, i); break
    case 'T03': layout = offsetCourse(art, i); break
    case 'T04': layout = straight(art, i, true); break
    case 'T05': layout = reverseBerth(art, i, 'offset'); break
    case 'T06': layout = reverseBerth(art, i, 'angled'); break
    case 'T07': layout = reverseBerth(art, i, 'dock'); break
    case 'T08': layout = turnaround(art, i); break
    case 'T09': layout = reverseBerth(art, i, 'parallel'); break
    case 'T10': layout = dispatch(art, i); break
    default: throw new Error(`Unknown Truck family ${meta.family}`)
  }
  return assemble(meta, art, layout)
}
