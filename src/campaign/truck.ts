import type { Goal, Obstacle, Rectangle, Scenario, ScenarioMeta } from '../scenario-types'
import {
  assemble, box, cue, gate, halfTurn, neighbor, park, phase, pose, prop, right, site, turn, variantOf, visit,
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

function stagingPad(art: Site, i: Variant, reverse: boolean): Layout {
  const bay = reverse ? box(0, -8.05 - i * 0.45, 5.35 - i * 0.42, 15.55 - i * 0.24)
    : box(0, 5.8 + i * 0.75, 5.85 - i * 0.48, 17.1 - i * 0.4)
  const back = box(0, bay.z - bay.length / 2 + 0.75, bay.width, 1.5)
  const end = box(0, bay.z + bay.length / 2 - 0.75, bay.width, 1.5)
  const spawnX = reverse ? -2.11 : -4.84
  const parked = neighbor(art, 1, reverse ? 3.65 - i * 0.24 : [-5.04, -5.0, -4.48][i],
    reverse ? bay.z + 4.2 : [-3.2, 0.35, -0.50][i], 0, 'Parked across the approach')
  const approach = box(-1.55, reverse ? 6 : -9.3, 7.1, 10.8)
  const obstacles = [neighbor(art, 0, reverse ? -5.2 + i * 0.18 : 5.4 - i * 0.37, reverse ? bay.z + 10.8 : 2.6), parked,
    neighbor(art, 2, -9.25 - i * 0.25, reverse ? 3.5 + i : -11 + i),
    prop(reverse ? 'Tail stop' : 'Staging border', 'curb', box(0, (reverse ? back.z - 1.4 : end.z + 1.45), 11.4 + i, 0.45), art.accent, 0.24)]
  if (i > 0) obstacles.push(prop('Lane-side fixture', i === 1 ? 'crate' : 'bollard', box(-4.25, reverse ? -12.7 : 5.3, 0.85, 0.95), art.accent, 0.94))
  return {
    spawn: reverse ? pose(spawnX, bay.z + 21.41, 0, -0.09) : pose(spawnX, bay.z - 18.52),
    bounds: box(0, reverse ? 0.5 : -5.0, 34, reverse ? 54.4 : 49), obstacles,
    phases: [phase(reverse ? 'Back between the parked vehicles' : 'Steer around the parked vehicle',
      [markedRigPark('Stop with cab and trailer inside the lines', bay)], reverse
        ? [cue('Back slowly until the dashed line bends.', approach, { preview: 'reverse' }),
          cue('Steer left briefly, then release the steering. Watch the trailer pass the parked pickup.', bay, {
            near: box(-1.55, bay.z + 12.8, 6.3, 8.1), preview: 'reverse',
          }),
          cue('Steer right to line up the cab with the trailer, then straighten the wheels.', bay, {
            near: box(0, bay.z + 7.5, 5.4, 2.5), preview: 'reverse',
          }),
          cue('Brake once the cab and trailer are straight and inside the bay.', back, { near: box(0, bay.z + 3.7, 5, 5.1), preview: 'reverse' })]
        : [cue('Bend around the parked vehicle toward the open pad. Leave room for the trailer to follow the turn.', approach, { preview: 'forward' }),
          cue('Straighten the cab once it faces down the pad. Keep going until the trailer clears the first stripe.', back, { near: box(0, -1.8, 7.4, 8.5), preview: 'forward' }),
          cue('Once the trailer fits, brake before the cab reaches the far line.', end, { near: box(0, 8.5, 7.2, 7), preview: 'off' })], reverse
        ? [cue('The parked vehicle leaves a gap on one side. Bring the trailer’s tail toward that gap before bringing the cab in line.', bay, { preview: 'reverse', followUp: 'If the trailer is pointed at a parked vehicle, pull into the open apron and reset the approach.' }),
          cue('The hitch is at its turning limit. Pull forward to straighten the rig.', bay, { recovery: 'articulation', preview: 'forward' })]
        : [cue('The cab clears the parked vehicle before the trailer. Give the rear room before you straighten.', parked, { preview: 'forward', followUp: 'Check the last trailer corner against the pad stripe before you brake.' })])],
    view: { center: { x: -0.8, z: reverse ? 0.5 : -4.3 }, size: 35 },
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
    phases: [phase('Round the wall and drive out', [gate('Clear the exit with the whole rig', exit)], [
      cue('Stay on the open side of the lane. Give the trailer room to follow around the wall.', box(-10, -4.8, 6.5, 9.6), { preview: 'forward' }),
      cue('Turn past the wall’s end. Watch the inside trailer wheels cut across the cab’s path.', box(1, innerZ, 6.4, 5.45), { near: box(-0.15, 5.8, 18.2, 17), preview: 'forward' }),
      cue('Straighten in the exit lane. Keep going until the back of the trailer crosses.', exit, { near: box(20.8, 9.6, 29, 12), preview: 'forward' }),
    ], [
      cue('The trailer wheels cut closer to the inside edge than the cab does. Check their path beside the low curb.', box(1, innerZ, 6.4, 5.45), { preview: 'forward', followUp: 'Use more of the open side of the turn if the trailer is closing in on that edge.' }),
      cue('Straighten the cab early so the trailer fits between the ends of the stripe.', exit, { near: box(20.8, 9.6, 29, 12), preview: 'forward' }),
      cue('Bring the whole rig back to the approach side of the stripe, then cross between its end marks.', exit, { recovery: 'missed-gate', preview: 'off' }),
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
    phases: [phase('Clear both gates in order', [gate('Clear gate 1 with the whole rig', a), gate('Clear gate 2 with the whole rig', b)], [
      cue('Drive straight through gate 1. The trailer must pass the barrier before you steer across.', a, { step: 0, preview: 'forward' }),
      cue('Use the space between the barriers to change lanes. Ease the steering once the cab faces gate 2.', box(0, 12.8, 14.5, 13.8), { step: 1, preview: 'forward' }),
      cue('Once the cab points through gate 2, hold that line so the trailer follows.', b, {
        step: 1, near: box(b.x, 28, 8.4, 24), heading: { yaw: b.yaw ?? 0, tolerance: 0.30 }, preview: 'forward',
      }),
    ], [
      cue('Watch the trailer’s rear corner at the first stone barrier. It may still be beside the opening after the cab is through.', a, { step: 0, preview: 'forward' }),
      cue('The second opening is across the yard. Leave enough distance after moving over for the trailer to straighten.', b, { step: 1, preview: 'forward', followUp: 'Make the lane change before you get too close to the second barrier.' }),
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
  const approach = box(...along(bay, bay.length / 2 + 11.4, isParallel ? -6.3 : -1.3), 10.2, 13.8, yaw)
  const apron = box([7.2, 9.2, 4.2][i], 16.8 + i, 7.4, 9.0)
  const railExtension = box(...along(bay, bay.length / 2 + 4.4), bay.width, 8.8, yaw)
  const start = isParallel ? pose(x - 4.6 - i * 0.22, 16.4 - i * 0.7, 0, 0)
    : dock ? pose(15.2 + i * 0.46, 6.8 + i * 0.76, right, right)
      : kind === 'angled' ? pose(...along(bay, 20.05, 0.22), yaw + 0.258, yaw + 0.085)
      : pose(...along(bay, (isOffset ? 28.7 : 25.9) - i * 0.35, isOffset ? -5.0 - i * 0.54 : -0.74 - i * 0.68), yaw - 0.015 * i, yaw - 0.015 * i)
  const obstacles = isParallel
    ? [neighbor(art, 0, x + 0.32, bay.z + bay.length / 2 + 3.45, -0.023 * i),
      neighbor(art, 1, x - 0.14, bay.z - bay.length / 2 - 3.65, 0.03 * i),
      prop('Freight curb', 'curb', box(x + 3.12, -1.8, 0.62, 46.4), art.accent, 0.32),
      neighbor(art, 2, -10.2 + i * 0.4, 2.8 - i * 3.6)]
    : [prop(dock ? 'Loading face' : 'Berth back edge', dock ? 'building' : 'curb', box(...along(bay, -bay.length / 2 - 1.7), dock ? 22.2 : 14.5, dock ? 2.75 : 0.6, yaw), art.accent, dock ? 2.9 : 0.4),
      neighbor(art, 0, ...along(bay, -0.8 + i * 0.65, bay.width / 2 + 1.75), yaw),
      neighbor(art, 1, ...along(bay, -1.65 - i * 0.25, -bay.width / 2 - 1.86), yaw),
      neighbor(art, 2, ...along(bay, kind === 'angled' ? 6.8 - i * 0.25 : 18.8 - i * 0.65,
        dock ? -9.9 + i * 0.4 : kind === 'angled' ? 4.18 - i * 0.24 : -10.1), kind === 'angled' ? yaw : right + yaw,
        kind === 'angled' ? 'Parked beside the diagonal approach' : undefined)]
  if (dock && i > 0) obstacles.push(prop('Dock mouth protection', 'bollard', box(-bay.width / 2 - 0.65 + x, bay.z + bay.length / 2 - 0.35, 0.7, 0.7), art.accent, 1.1))
  const mouth = box(...along(bay, bay.length / 2), bay.width, 0.8, yaw)
  const sideways = isOffset || isParallel
  const turning = box(bay.x, bay.z + (isParallel ? 5.8 : isOffset ? 9.5 : 12.5), 17.5, sideways ? 21 : 15, yaw)
  const settleNear = sideways ? box(...along(bay, 2.6), bay.width - 1.2, bay.length + 5.2, yaw)
    : box(bay.x, bay.z + 7.5, 9.6, 16, yaw)
  const dockHeading = { yaw, tolerance: 0.72 }
  const approachText = dock ? 'Back into the open yard to make room. Then pull forward into the marked apron, away from the dock.'
    : isParallel ? 'Back beside the truck ahead. Use its rear bumper to check that the trailer’s back corner has room to swing into the gap.'
      : isOffset ? 'Back beside the bay. As the trailer tail reaches the opening, aim it between the parked vehicles.'
        : 'Ease back, then steer to keep the trailer clear of the parked vehicle. Match the angle of the bay stripes as you enter.'
  const entryText = isParallel ? 'Bring the trailer’s curb-side corner toward the open middle of the gap. Leave the cab room in the lane.'
    : isOffset ? 'Watch the trailer tail move across the near bay stripe. Leave room for the cab to swing in the aisle.'
      : dock ? 'Back through the gap and watch the trailer corner. Pull forward to straighten if the trailer drifts toward a rail.'
        : 'Back a little at a time. Watch the trailer corner at the opening and leave room for the cab to swing.'
  const settleText = sideways ? 'Once both trailer sides follow the bay lines, straighten the cab and stop with both inside.'
    : dock ? 'Straighten the cab to match the trailer. Stop with both inside the box and the trailer short of the loading face.'
      : 'As the trailer lines up, straighten the cab to match. Stop with both inside the box.'
  const hintText = isParallel ? 'Aim the back of the trailer into the open length between the parked vehicles. Leave room at the front for the cab to straighten.'
    : isOffset ? 'The bay is beside the trailer’s straight path. There’s room to make a shallow sideways move before the trailer reaches the rear line.'
      : 'Use the diagonal stripes as your straight line. Check both sides of the trailer as you back.'
  const settleCue = cue(settleText, tail, {
    near: settleNear,
    heading: sideways || dock ? { yaw, tolerance: 0.25, part: dock || isParallel ? 'trailer' : 'body' } : undefined,
    preview: 'off',
  })
  return {
    spawn: start, bounds: box(0.8, 1, 53, 61), obstacles,
    phases: [phase('Back into the marked bay', [markedRigPark('Stop with the cab and trailer aligned inside the bay', bay)], [
      cue(approachText, dock ? apron : isParallel ? obstacles[0] : approach, { preview: dock ? 'off' : 'reverse' }),
      ...(dock ? [cue('Aim the trailer tail through the gap. Pause before the mouth and compare the trailer’s long sides with the marked rails.', railExtension, {
        near: apron, heading: dockHeading, preview: 'off',
      })] : []),
      cue(entryText, mouth, { near: turning, heading: dock ? dockHeading : undefined, preview: 'reverse' }),
      settleCue,
    ], [
      ...(dock ? [
        cue('Pull forward into the open apron so you can aim the back of the trailer at the gap.', apron, {
          preview: 'off', followUp: 'Pause before the mouth. Compare the trailer’s long sides with the rails and pull up again if the angle is too steep.',
        }),
        cue('Check both trailer corners against the rails before backing between the parked vehicles.', railExtension, {
          near: turning, heading: dockHeading, preview: 'off',
          followUp: 'If one gap is closing quickly, stop and pull forward into the apron to line up before backing again.',
        }),
      ] : [cue(hintText, mouth, {
        preview: 'reverse',
        followUp: 'If the trailer has space but the cab is still angled, use a little forward room to straighten before backing again.',
      })]),
      ...(isParallel ? [{ ...settleCue, followUp: 'Check that the front corner of the cab and both rear trailer corners are inside the bay.' }] : []),
      cue('The hitch is at its turning limit. Pull forward to bring cab and trailer closer to one line.', dock ? apron : approach, { recovery: 'articulation', preview: 'forward' }),
    ])], view: { center: { x: x - 1.1, z: bay.z + 10.2 }, size: 37 + i },
  }
}

function turnaround(art: Site, i: Variant): Layout {
  const yardLeft = -11.8 + i * 0.35
  const pocketLeft = yardLeft + 0.5
  const pocketRight = 16.4 - i * 0.3
  const pocket = box((pocketLeft + pocketRight) / 2, 9.55, pocketRight - pocketLeft, 32.1 - i * 0.9)
  const recess = box(9.2, 11.7, 10.2, 11.2)
  const exit = box(-2.4, -9.1, 13.6 - i * 0.3, 0.28, halfTurn)
  const exitLane = box(exit.x, exit.z - 1, exit.width + 3, 23, halfTurn)
  const exitHeading = { yaw: halfTurn, tolerance: 0.85 }
  const recovery = [
    cue('Straighten the wheels and pull forward a little to open the hitch angle before you turn again.', recess, {
      recovery: 'articulation', preview: 'forward',
    }),
    cue('Back the whole rig to the yard side of the stripe. Center the cab between the end marks, then drive out until the trailer clears.', exit, {
      step: 2, recovery: 'missed-gate', preview: 'reverse',
    }),
  ]
  return {
    spawn: pose(-3.75 + i * 0.33, -6.2 - i * 0.25), bounds: box(1.0, 3.9, 39.6, 60.7),
    obstacles: [prop('End retaining wall', 'wall', box(0.7, 27.4 - i * 0.5, 36.8, 0.95), art.accent, 1.3),
      prop('Left approach barrier', 'wall', box(yardLeft, 1.9, 0.85, 34.8), art.accent, 1.06),
      prop('Recess entry block', 'wall', box(11.95 - i * 0.25, -3.8 + i * 0.33, 7.6, 17.7), art.accent, 0.98),
      neighbor(art, 0, 12.5 + i * 0.5, 20.7 - i * 0.2, 0), neighbor(art, 1, -8.85, 23.7 - i * 0.25, right),
      neighbor(art, 2, -15.65, -13.6, right)],
    phases: [phase('Turn around and bring the rig out', [
      visit('Bring the whole rig into the turning area', pocket),
      turn('Face the cab and trailer toward the exit', pocket, halfTurn, 0.76 - i * 0.075, 0.87 - i * 0.085),
      gate('Drive out cab-first', exit),
    ], [
      cue('Bring the whole trailer into the painted area. Leave room for the cab to turn before the far wall.', pocket, { step: 0, preview: 'forward' }),
      cue('Make a wide forward loop inside the marked yard. If the turn gets tight, back into the recess beyond the short block and pull forward again.', recess, { step: 1, preview: 'forward' }),
      cue('Aim the cab between the ends of the stripe beside the long wall. Keep going until the trailer tail clears it.', exit, { step: 2, near: exitLane, heading: exitHeading, preview: 'forward' }),
      ...recovery,
    ], [
      cue('The trailer must be all the way into the marked area first. Leave a gap between the cab and the far wall.', pocket, { step: 0, preview: 'forward' }),
      cue('Use the open side beyond the short block for a wide forward loop inside the marked yard.', recess, {
        step: 1, preview: 'forward', followUp: 'If the turn gets tight, back into the recess to make room and pull forward again.',
      }),
      cue('Aim between the end marks and keep going until the trailer tail clears the stripe.', exit, {
        step: 2, near: exitLane, heading: exitHeading, preview: 'forward',
      }),
      ...recovery,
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
    phases: [phase('Clear both gates, then back into the bay', [...marks, markedRigPark('Stop with both cab and trailer inside the bay', bay)], [
      cue('Cross the first stripe before rounding the block. Wait for the trailer to clear the opening.', route, { step: 0, preview: 'forward' }),
      cue('Go around the block and bring the whole trailer across stripe 2. Keep going when you pass the bay outline.', inspection, { step: 1, preview: 'forward' }),
      cue('The bay runs back across stripe 2. Use the open yard to line the trailer up with its rails.', bay, { step: 2, preview: 'off' }),
      cue('Back along the lines and stop when both cab and trailer are inside.', back, { step: 2, near: bay, preview: 'reverse' }),
    ], [
      cue('The numbered stripes show which gate to cross first. Keep the inside trailer wheels clear of the stacked crates.', route, { step: 0, preview: 'forward' }),
      cue('Go past the far end of the crates before turning toward stripe 2. Keep going until the trailer tail clears it.', inspection, { step: 1, preview: 'forward' }),
      cue('The bay runs back across stripe 2. Line up the trailer with the slanted rails before you reverse.', bay, { step: 2, preview: 'off', followUp: 'Check both trailer sides against the painted rails. Stop when the cab and trailer fit inside the outline.' }),
    ])], view: { center: { x: 0.6, z: 9.4 }, size: 45 },
  }
}

export function makeScenario(meta: ScenarioMeta): Scenario {
  const i = variantOf(meta.id)
  const art = sites[meta.family][i]
  let layout: Layout
  switch (meta.family) {
    case 'T01': layout = stagingPad(art, i, false); break
    case 'T02': layout = forwardCorner(art, i); break
    case 'T03': layout = offsetCourse(art, i); break
    case 'T04': layout = stagingPad(art, i, true); break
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
