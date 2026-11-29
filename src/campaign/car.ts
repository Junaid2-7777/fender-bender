import type { Rectangle, Scenario, ScenarioMeta } from '../scenario-types'
import {
  assemble, box, cue, entry, gate, halfTurn, neighbor, park, phase, pose, prop, right, site, variantOf, visit,
  type Choice, type Layout, type Site, type Variant,
} from './layout'

const sites: Record<string, Choice<Site>> = {
  C01: [site('hatch', '#edca78', ['van:#c7a27e', 'hatch:#5d8eab', 'coupe:#a96552'], '#b97860'),
    site('kei', '#9cad89', ['wagon:#5e8092', 'sedan:#c4a27e', 'van:#d0c5b0'], '#628a91', right, true),
    site('liftback', '#9f5660', ['kei:#499a96', 'coupe:#ede0ce', 'pickup:#a3876b'], '#bd9b76', halfTurn)],
  C02: [site('sedan', '#dfc8a8', ['pickup:#9c9685', 'hatch:#a9504c', 'van:#688780'], '#b58c6c'),
    site('wagon', '#b16f54', ['van:#5d9493', 'sedan:#bdc6c4', 'kei:#b9a96c'], '#73a7a5', right, true),
    site('coupe', '#756687', ['van:#99795f', 'coupe:#e0d6b1', 'sedan:#657c96'], '#665a7f', halfTurn)],
  C03: [site('coupe', '#ac554f', ['kei:#709a8f', 'wagon:#8a9190', 'sedan:#b89b6d'], '#7c9e9d'),
    site('sedan', '#dfae58', ['coupe:#746574', 'van:#b29b66', 'hatch:#7b998a'], '#92608d', right),
    site('kei', '#e3d8c4', ['truck:#9b593d', 'wagon:#9d7899', 'hatch:#7091a2'], '#b8a985', halfTurn, true)],
  C04: [site('hatch', '#798569', ['van:#c9a77d', 'wagon:#656f94', 'coupe:#ba9b8e'], '#8b797a'),
    site('sedan', '#83abc0', ['coupe:#585267', 'van:#9b8ba8', 'kei:#b39670'], '#8a83ae', right, true),
    site('liftback', '#e6d5a6', ['bus:#bb854f', 'kei:#579a97', 'wagon:#877ca5'], '#907465', halfTurn)],
  C05: [site('coupe', '#d99ca9', ['wagon:#8a9c63', 'van:#67899d', 'sedan:#b99366'], '#8d5a81'),
    site('hatch', '#a86054', ['pickup:#697d85', 'van:#dfc9a7', 'kei:#83a976'], '#7d9970', right, true),
    site('liftback', '#62a7a5', ['bus:#d4a651', 'sedan:#586c8d', 'wagon:#ac8f75'], '#83a3a6', halfTurn)],
  C06: [site('sedan', '#dfca64', ['wagon:#627a61', 'van:#a8a2a0', 'coupe:#9a7279'], '#bb7561'),
    site('kei', '#e8dfc8', ['sedan:#ac7657', 'sedan:#5f7590', 'pickup:#94a28d'], '#637eaf', right, true),
    site('hatch', '#63806e', ['van:#bd9451', 'hatch:#80628c', 'truck:#656578'], '#ba7956', halfTurn)],
  C07: [site('hatch', '#b45e4f', ['wagon:#83906b', 'van:#d9c59f', 'kei:#9ca3ad'], '#aa796a'),
    site('sedan', '#82b3a6', ['van:#e0d8cb', 'hatch:#856482', 'wagon:#b99267'], '#8a9a74', right, true),
    site('coupe', '#7192ad', ['kei:#a7ae65', 'wagon:#c0c2bc', 'pickup:#8b7d9e'], '#76868e', halfTurn)],
  C08: [site('wagon', '#e2cd9c', ['van:#c77749', 'coupe:#a65d5b', 'kei:#7ba0a0'], '#b07b61'),
    site('kei', '#9db8d0', ['wagon:#896a87', 'van:#dfd5c7', 'pickup:#7e8985'], '#89a0a8', right, true),
    site('sport', '#9b566a', ['van:#598e91', 'kei:#c1c5c6', 'wagon:#a89168'], '#735570', halfTurn)],
  C09: [site('sedan', '#85b4c9', ['wagon:#d7c39d', 'van:#6f9868', 'kei:#a76c5d'], '#b28c6e'),
    site('wagon', '#a65b80', ['van:#658fb2', 'sedan:#c2a88d', 'pickup:#6c8c79'], '#806a91', right, true),
    site('hatch', '#b28256', ['pickup:#ddd9c9', 'wagon:#657270', 'kei:#9a745b'], '#a49b7d', halfTurn)],
  C10: [site('hatch', '#e1ca80', ['kei:#6f9dba', 'wagon:#656e78', 'van:#985364'], '#b68661'),
    site('coupe', '#a88ab6', ['wagon:#a2a6aa', 'van:#bc7d4f', 'pickup:#797b8f'], '#8b73a1', right),
    site('liftback', '#789071', ['wagon:#ae765e', 'hatch:#e3d2ab', 'van:#6d8fae'], '#8d869d', halfTurn, true)],
}

function perpendicular(art: Site, i: Variant, mode: 'nose' | 'reverse' | 'tight'): Layout {
  const reverse = mode === 'reverse'
  const tight = mode === 'tight'
  const bay = box(0, 5.1, (tight ? 2.78 : 3.45) - i * 0.13, 5.55 - i * 0.12)
  const focus = box(0, -2.1 - i * 0.4, 4.4, 4.5)
  const pillar = prop('Wide column base', 'bollard', box(-2.12, 2.9 + i * 0.14, 1.25, 1.0 + i * 0.16), art.accent, 3.1)
  const stop = prop('End of bay', 'curb', box(0, 8.6, 14.8, 0.42), art.accent, 0.19)
  const start = reverse ? pose(5.3 + i, -4.3 - i * 0.4, right) : pose(0.75 + i * 0.53, -6.0 - i, -0.13 - i * 0.08)
  const obstacles = [neighbor(art, 0, 2.84 + (tight ? 0 : 0.42), 5.2 - i * 0.33, i === 2 ? -0.08 : 0),
    tight ? pillar : neighbor(art, 1, -3.24 + i * 0.12, 5.22 + i * 0.35), stop,
    neighbor(art, 2, i === 1 ? -3 : 6.2, i === 1 ? -8.3 : 5.9, reverse && i === 1 ? right : 0)]
  const instructions = reverse
    ? [cue('Pull past the mouth. Set up with the rear axle beside the opening.', focus, 0, box(5, -4, 10, 5.5)),
      cue('Back toward the bay. Watch the rear corner at the stripe and the nose as it swings across the aisle.', bay, 0, box(2.5, -1.5, 5, 5)),
      cue('When both sides run parallel to the bay lines, straighten the wheels and stop inside.', bay, 0, box(0, 4.8, 3.6, 5.2))]
    : [cue(tight ? 'Square up before the upright. Compare both front corners with the opening.' : 'Steer into line from the aisle. Compare both sides of the car with the bay lines.', focus, 0, box(0, -5.5, 7, 6)),
      cue('Once the body is centered and parallel to the stripes, straighten the wheels.', bay, 0, box(0, 0, 5, 4.5)),
      cue('Creep forward and stop with the whole car inside.', bay, 0, box(0, 4.5, 4, 5.5))]
  return {
    spawn: start, bounds: box(0, 0, 21 + i, 23 + i), obstacles,
    phases: [phase('Park in the marked bay', [park(reverse ? 'Park nose toward the aisle' : 'Park nose-in', bay, reverse ? halfTurn : 0)], instructions)],
    view: { center: { x: 0, z: 0.5 }, size: 17.5 + i },
  }
}

function parallel(art: Site, i: Variant, mode: 'nose' | 'reverse' | 'departure'): Layout {
  const reverse = mode === 'reverse'
  const depart = mode === 'departure'
  const length = mode === 'nose' ? 12 - i * 0.7 : depart ? 8.25 - i * 0.26 : 8.6 - i * 0.35
  const bay = box(4.93, 0, 2.98, length)
  const mouth = box(bay.x - bay.width / 2, bay.z, length - 0.24, bay.width, right)
  const lead = neighbor(art, 0, 4.91 - i * 0.12, length / 2 + 3.43, i === 2 ? -0.075 : 0)
  const behind = neighbor(art, 1, 4.98, -length / 2 - 2.95 - V(i, [0.2, 0.31, 0]), i === 1 ? 0.065 : 0)
  // Align the physical bumper, including where the same model is used in a wider apron.
  lead.z = length / 2 + lead.length / 2 + (depart ? 0.18 : 0.3)
  behind.z = -length / 2 - behind.length / 2 - (depart ? 0.16 : 0.32)
  const exit = box(0.2, 9.4 + i * 0.5, 5.6, 0.27)
  const goals = depart ? [gate('Leave nose-first', exit)] : [entry(reverse ? 'Enter rear-first' : 'Enter nose-first', mouth, reverse ? 'reverse' : 'forward'), park('Park parallel to the curb', bay)]
  const instructions = depart
    ? [cue('Back slowly to make room at the front. Stop before the rear bumper reaches the parked car.', box(4.8, -2.7, 3.2, 3.3)),
      cue('Swing into the lane only once the nose can clear the leading bumper.', box(3.7, length / 2 + 0.5, 2.6, 2.4), 0, box(4.7, -0.8, 3.6, 3.5)),
      cue('Check the rear corner has cleared the parked row. Straighten toward the exit.', exit, 0, box(0.8, 1.5, 3.8, 6))]
    : reverse
      ? [cue('Set up alongside the lead car. Leave room between the two sides.', box(1.9, length / 2 + 2.3, 3.0, 5.5), 0),
        cue('Reverse toward the curb and watch the rear corner as it crosses the dashed mouth.', mouth, 0, box(3.1, 2, 5, 8)),
        cue('Once the nose can sweep past the lead bumper, steer the other way and settle inside the box.', bay, 1)]
      : [cue('Pass the rear parked vehicle, then steer the nose in through the open stretch.', mouth, 0),
        cue('Check how much room remains ahead. Straighten early enough to bring the tail toward the curb.', bay, 1),
        cue('Stop with both sides inside the marked parking region.', bay, 1, box(4.4, 1.1, 3.6, 4))]
  return {
    spawn: depart ? pose(4.93, length / 2 - 2.48) : reverse ? pose(1.91 - i * 0.23, length / 2 + 2.45 + i * 0.1) : pose(1.84 - i * 0.15, -length / 2 - 3.9 - i * 0.2),
    bounds: box(0, 0, 17.8 + i * 0.6, 37 + i * 2),
    obstacles: [lead, behind, prop('Raised curb', 'curb', box(6.67, 0, 0.48, 34 + i * 2), art.accent, 0.27),
      neighbor(art, 2, depart && i === 2 ? -2.15 : -5.4 - i * 0.8, i === 2 ? 1.8 : -5.4 + i * 3, i === 0 ? halfTurn : -0.06)],
    phases: [phase(depart ? 'Clear the departure lane' : 'Use the marked entry and park', goals, instructions)],
    view: { center: { x: 1.5, z: 0 }, size: 19 + i * 0.5 },
  }
}

function V<T>(i: Variant, choices: Choice<T>): T {
  return choices[i]
}

function baySide(zone: Rectangle, amount: number): [number, number] {
  return [zone.x + amount * Math.cos(zone.yaw ?? 0), zone.z - amount * Math.sin(zone.yaw ?? 0)]
}

function angled(art: Site, i: Variant): Layout {
  const yaw = V(i, [0.56, 0.73, 0.93])
  const bay = box(0.3, 4.7, 3.34 - i * 0.13, 5.58, yaw)
  const a = baySide(bay, -3.27 + i * 0.11)
  const b = baySide(bay, 3.45 - i * 0.07)
  const setup = box(-3.24 - i * 0.2, -2.4, 5, 4.4, yaw)
  return {
    spawn: pose(-7.6 - i * 0.4, -3.0 - i * 0.55, right - i * 0.1), bounds: box(0, 1.2, 24, 24),
    obstacles: [neighbor(art, 0, ...a, yaw), neighbor(art, 1, ...b, yaw), neighbor(art, 2, 7.8 - i * 0.7, 4.5 + i, yaw)],
    scenery: [{ ...prop('Aisle datum', 'island', box(0, -7.9, 16, 0.5), art.accent), solid: false }],
    phases: [phase('Park along the diagonal', [park('Park along the diagonal', bay)], [
      cue('Approach along the aisle. Turn toward the opening when the leading corner has room.', setup),
      cue('Watch the inside rear corner at the mouth. Match the painted diagonal before straightening the wheels.', bay, 0, box(0, 0.8, 8, 5.5)),
      cue('Stop after the rear bumper has cleared the mouth.', bay, 0, bay),
    ])], view: { size: 18.5 },
  }
}

function corner(art: Site, i: Variant): Layout {
  const top = 10.4 - i * 0.55
  const inside = -0.3 + i * 0.3
  const apex = box(0, inside, 3.6, 4.2)
  const exit = box(10.3 + i * 0.7, (top + inside) / 2, top - inside - 1.25, 0.22, right)
  return {
    spawn: pose(-5.6 - i * 0.38, -10.4 - i * 0.8, 0.04 + i * 0.055), bounds: box(2.2, -2.5, 31, 31),
    obstacles: [prop('Inside return', i === 1 ? 'curb' : 'wall', box(7.7 + i * 0.3, inside - 7, 14.8, 14), art.accent, i === 1 ? 0.42 : 1.3),
      prop('Outer edge', 'wall', box(2, top + 0.42, 24.8, 0.84, i === 2 ? -0.05 : 0), art.accent, 0.86),
      neighbor(art, 0, -8.8, -4.5 + i, 0), neighbor(art, 1, 15.6, 7.2 - i, right),
      neighbor(art, 2, 14.8, -5.75, right)],
    phases: [phase('Clear the bend', [gate('Cross the marked exit', exit)], [
      cue('Use the outside of the approach before turning.', box(-6.8, -2.3, 3, 5.5), 0),
      cue('Check the curb-side rear corner at the return. Keep the nose clear of the far wall.', apex, 0, box(-2.3, 0, 7.5, 8)),
      cue('Straighten in the exit lane. Keep going until the rear bumper crosses the line.', exit, 0, box(7, 5.3, 8, 8)),
    ])], view: { center: { x: 1.5, z: 0 }, size: 23.5 },
  }
}

function turnAround(art: Site, i: Variant): Layout {
  const breadth = 8.8 - i * 0.38
  const pocket = box(0.35 + i * 0.5, 3.1 + i * 0.4, breadth - 0.5, 6.75)
  const exit = box(0, -7.7, 6.5, 0.26, halfTurn)
  return {
    spawn: pose(-0.8 + i * 0.45, -10.2 - i * 0.2, 0.04 * i), bounds: box(0, -1.25, 16, 26.8),
    obstacles: [prop('Back wall', 'wall', box(0, 7.65 - i * 0.2, 11.7, 0.68), art.accent, 0.95),
      prop('Long boundary', 'curb', box(-breadth / 2 - 0.35, 0.7, 0.62, 16), art.accent, 0.28),
      prop('Corner post', 'bollard', box(breadth / 2 + 0.25, 2.6 - i * 0.45, 0.7, 0.7), art.accent, 0.99),
      neighbor(art, 0, breadth / 2 + 1.15, -0.9 - i * 0.7, 0), neighbor(art, 1, -6.05, -6.6, 0),
      neighbor(art, 2, 5.5, 5.35, right)],
    phases: [phase('Turn and return', [visit('Visit the turning area', pocket), gate('Return through the entry nose-first', exit)], [
      cue('Drive fully into the marked turning area. Start the turn on the wide side.', pocket, 0),
      cue('Stop before the nose reaches the wall. Reverse into the open diagonal beside you.', box(-0.5, 3.7, 7.2, 5), 1),
      cue('When the nose faces back down the lane, straighten and clear the exit.', exit, 1, box(0, -3.4, 6.7, 6.6)),
    ])], view: { size: 18.8 + i * 0.5 },
  }
}

function returnTrip(art: Site, i: Variant): Layout {
  const base = i === 2 ? parallel(art, 0, 'reverse') : perpendicular(art, i, i === 0 ? 'reverse' : 'nose')
  const exit = i === 2 ? box(-5.9, -9.15, 6.0, 0.22, halfTurn) : box(9.15 + i * 0.28, -3.5 - i, 7.1, 0.25, right)
  const blocker = i === 2 ? neighbor(art, 2, 1.7, 8.2, right, 'New service van') : neighbor(art, 2, -0.9, -8.4 - i * 0.35, right, 'New delivery van')
  const pocket = i === 2 ? box(1.3, -5.6, 5.5, 5.4) : box(3.9, -4.1, 6.45, 5.6)
  const arrival = base.phases[0]
  const departure = phase('Later: use the open route', [gate('Clear the new exit', exit)], [
    cue('The van is now in the old route. Check the open space alongside the exit.', blocker),
    cue('Use the clear pocket to finish the adjustment before heading for the gate.', pocket),
    cue('Bring the whole car across the new exit line.', exit, 0, exit),
  ])
  departure.remove = i === 2 ? ['Rear parked vehicle', 'Across the lane'] : [i === 0 ? 'Lead parked vehicle' : 'Rear parked vehicle', 'Across the lane']
  departure.add = [blocker]
  return { ...base, bounds: box(0.5, 0.0, 29, i === 2 ? 37 : 26), phases: [{ ...arrival, label: 'Arrive and park' }, departure] }
}

export function makeScenario(meta: ScenarioMeta): Scenario {
  const i = variantOf(meta.id)
  const art = sites[meta.family][i]
  let layout: Layout
  switch (meta.family) {
    case 'C01': layout = perpendicular(art, i, 'nose'); break
    case 'C02': layout = perpendicular(art, i, 'reverse'); break
    case 'C03': layout = parallel(art, i, 'nose'); break
    case 'C04': layout = parallel(art, i, 'reverse'); break
    case 'C05': layout = angled(art, i); break
    case 'C06': layout = perpendicular(art, i, 'tight'); break
    case 'C07': layout = corner(art, i); break
    case 'C08': layout = parallel(art, i, 'departure'); break
    case 'C09': layout = turnAround(art, i); break
    case 'C10': layout = returnTrip(art, i); break
    default: throw new Error(`Unknown Car family ${meta.family}`)
  }
  return assemble(meta, art, layout)
}
