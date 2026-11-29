import type { Cue, Rectangle, Scenario, ScenarioMeta } from '../scenario-types'
import {
  assemble, box, cue, entry, gate, halfTurn, neighbor, park, phase, pose, prop, right, site, turn, variantOf, visit,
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
  const pillar = prop('Wide column base', 'bollard', box(-2.12 + i * 0.07, 2.9 + i * 0.14, 1.25, 1.0 + i * 0.16), art.accent, 3.1)
  const stop = prop('End of bay', 'curb', box(0, 8.6, 14.8, 0.42), art.accent, 0.19)
  const start = reverse ? pose(5.3 + i, -4.3 - i * 0.4, right) : pose(0.75 + i * 0.53, -6.0 - i, -0.13 - i * 0.08)
  const obstacles = [neighbor(art, 0, 2.84 + (tight ? 0 : 0.42), 5.2 - i * 0.33, i === 2 ? -0.08 : 0),
    tight ? pillar : neighbor(art, 1, -3.24 + i * 0.12, 5.22 + i * 0.35), stop,
    neighbor(art, 2, i === 1 ? -3 : 6.2, i === 1 ? -8.3 : tight && i === 2 ? 5.05 : 5.9, reverse && i === 1 ? right : 0)]
  const mouth = box(0, bay.z - bay.length / 2, bay.width, 0.6)
  const aisle = box(0, -0.15, 6.1, 6.1)
  const yaw = reverse ? halfTurn : 0
  const alignment = { yaw, tolerance: 0.15 }
  const guidance = reverse
    ? [cue('Back slowly from here. Steer the rear toward the opening between the bay lines.', mouth, { preview: 'reverse' }),
      cue('As the rear turns in, watch the front corner that swings into the aisle.', aisle, { near: box(1.6, 0.2, 7.4, 8.4), preview: 'reverse' }),
      cue('Your angle matches the bay. Check both side gaps, then back until both bumpers fit.', bay, { near: box(0, 4.0, 5.1, 8.2), heading: alignment, preview: 'reverse' })]
    : [cue(tight ? 'Line up in the aisle before you reach the column base.' : 'Aim at the painted bay. Use the highlighted space to get straight before you enter.', focus, { preview: 'forward' }),
      cue(tight ? 'Still at an angle? Back into the aisle and line up before the column.' : 'Use the aisle to turn the car until its sides match the bay lines.', mouth, { near: aisle, heading: { ...alignment, aligned: false }, preview: 'off' }),
      cue('If both sides fit between the lines, straighten the wheels and roll in.', mouth, { near: aisle, heading: alignment, preview: 'forward' }),
      cue('Stop between the lines once the rear bumper is inside. Leave room before the curb.', bay, { near: bay, preview: 'off' }),
      cue('The car is still angled. Use the aisle to straighten and try again.', mouth, { recovery: 'heading', preview: 'off' })]
  const hints = reverse
    ? [cue('The car’s nose swings toward the far side of the aisle as you turn in reverse.', aisle, { preview: 'reverse', followUp: 'If the front corner is running out of room, pull forward into the aisle and try a straighter setup.' }),
      cue('Compare both sides of the car with the bay lines before backing farther.', bay, { near: bay, preview: 'reverse' })]
    : [cue(tight ? 'The base of the column is the tight edge. Check the front corner nearest it.' : 'The bay stripes show your angle as well as your position. Compare both sides of the car.', tight ? pillar : mouth, { preview: 'forward', followUp: 'If one side closes up toward the front, use the aisle to line up before driving in.' }),
      cue('Check the rear bumper against the bay opening before you stop.', mouth, { near: bay, preview: 'off' })]
  return {
    spawn: start, bounds: box(0, 0, 21 + i, 23 + i), obstacles,
    phases: [phase('Park in the marked bay', [park(reverse ? 'Park with the nose facing the aisle' : 'Park nose-in', bay, yaw)], guidance, hints)],
    view: { center: { x: 0, z: 0.5 }, size: 17.5 + i },
  }
}

function parallel(art: Site, i: Variant, mode: 'nose' | 'reverse' | 'departure'): Layout {
  const reverse = mode === 'reverse'
  const depart = mode === 'departure'
  const length = mode === 'nose' ? 12 - i * 0.7 : depart ? 8.25 - i * 0.26 : 8.6 - i * 0.35
  const bay = box(4.93, 0, 2.98, length)
  const mouth = box(bay.x - bay.width / 2, bay.z, length - 0.24, bay.width, right)
  const lead = neighbor(art, 0, 4.91 - i * 0.12, 0, i === 2 ? -0.075 : 0)
  const behind = neighbor(art, 1, 4.98, 0, i === 1 ? 0.065 : 0)
  // Align the physical bumper, including where the same model is used in a wider apron.
  lead.z = length / 2 + lead.length / 2 + (depart ? 0.18 : 0.3)
  behind.z = -length / 2 - behind.length / 2 - (depart ? 0.16 : 0.32)
  const exit = box(0.2, 9.4 + i * 0.5, 5.6 - i * 0.18, 0.27)
  const goals = depart ? [gate('Leave nose-first', exit)] : [entry(reverse ? 'Enter rear-first' : 'Enter nose-first', mouth, reverse ? 'reverse' : 'forward'), park('Park parallel to the curb', bay)]
  const reverseRoom = box(4.7, -0.8, 3.6, 3.5)
  const lane = box(0.8, 6.0, 4.8, 16)
  const setup = box(1.9, length / 2 + 2.3, 3.0, 5.5)
  const farEnd = box(1.5, (reverse ? -1 : 1) * (length / 2 + 1.45), 3.7, 5.2)
  const entryDirection = reverse ? 'rear-first' : 'nose-first'
  const guidance: Cue[] = depart
    ? [cue('Back straight to make room at the front. Keep a gap behind your rear bumper.', behind, { preview: 'reverse' }),
      cue('Stop backing. Turn away from the curb and pull forward past the car ahead.', lead, { near: reverseRoom, preview: 'forward' }),
      cue('Keep moving into the lane until the rear clears the car ahead.', lead, { near: box(4.4, 2.8, 4.9, 10), heading: { yaw: 0, tolerance: 0.15, aligned: false }, preview: 'forward' }),
      cue('Check that your rear corner clears the parked car, then straighten toward the exit.', exit, { near: lane, preview: 'forward' })]
    : reverse
      ? [cue('Start beside the car ahead of the gap. Back with the rear corner turning toward the curb.', setup, { step: 0, preview: 'reverse' }),
        cue('When your front bumper clears the car ahead, steer the other way to bring the nose in.', lead, { step: 0, near: box(3.1, 2, 5, 8), preview: 'reverse' }),
        cue('Use the curb to check your angle. Stop with the whole car inside the box.', bay, { step: 1, preview: 'off' })]
      : i === 0
        ? [
          { text: 'Drive straight. Turn left at the dashed bend.', step: 0, preview: 'off' },
          { text: 'At the end of the curve, release steering and follow the line diagonally into the space.', near: box(3.65, -3.33, 2.3, 4.8), step: 0, preview: 'off' },
          { text: 'When the line bends back, steer right until the car points along the curb.', near: box(4.775, .55, 1.75, 3.4), step: 0, preview: 'off' },
          { text: 'Line up with the curb and brake with the whole car inside the box.', step: 1, preview: 'off' },
        ]
        : [cue('Pass the car behind the gap. Turn the nose through the dashed opening toward the curb.', mouth, { step: 0, preview: 'forward' }),
          cue('Before the nose reaches the car ahead, steer away from the curb so the rear can come in.', lead, { step: 0, near: box(3.2, -0.8, 4.2, 6.6), preview: 'forward' }),
          cue('Straighten beside the curb. Stop once both bumpers fit inside the box.', bay, { step: 1, preview: 'off' })]
  if (!depart) guidance.push(
    cue(reverse ? 'Straighten in the road. Pull alongside the car ahead of the gap before backing again.' : 'Use the road to get behind the gap. Approach the opening nose-first.', reverse ? setup : behind, { step: 0, near: farEnd, preview: 'off' }),
    cue(`Move the whole car back into the road. Try the dashed opening again ${entryDirection}.`, mouth, { recovery: 'wrong-entry', preview: 'off' }),
    cue('Return the whole car to the road. On your next try, cross between both end marks.', mouth, { recovery: 'missed-gate', preview: 'off' }),
    cue('Check which way the arrow points. Use the road to straighten if you need room.', bay, { recovery: 'heading', preview: 'off' }),
  )
  const hints = depart
    ? [cue('If the front gap is smaller, back up to give the nose room to turn.', behind, { preview: 'reverse' }),
      cue('The near corner of the car ahead is the one your nose has to clear.', lead, { near: box(4.3, 2.0, 5.2, 7), heading: { yaw: 0, tolerance: 0.15, aligned: false }, preview: 'forward', followUp: 'Pull into the lane. Wait for your rear corner to clear before turning back.' }),
      cue('If the rear bumper has passed the parked row, stay in the lane toward the exit.', exit, { near: lane, heading: { yaw: 0, tolerance: 0.60 }, preview: 'forward' })]
    : [cue(reverse ? 'The car ahead is your starting reference. Its back bumper is the corner your nose has to clear.' : 'Use the open length behind the car ahead. The rear needs room to follow the nose into the gap.', reverse ? lead : mouth, { step: 0, preview: reverse ? 'reverse' : 'forward', followUp: reverse ? 'Check that the nose has room to swing before you steer the other way.' : 'Try a shallower turn if the nose reaches the curb while the rear is still in the lane.' }),
      cue(reverse ? 'The setup is beside the car ahead of the gap. Pull forward there before backing in.' : 'The setup is behind the gap. Get back there in the road before turning in.', reverse ? setup : behind, { step: 0, near: farEnd, preview: 'off' }),
      cue('Check both sides against the curb. You can make a small correction before stopping.', bay, { step: 1, preview: 'off' }),
      cue(`Move fully back into the lane, then try the opening ${entryDirection}.`, mouth, { recovery: 'wrong-entry', preview: 'off' }),
      cue('The entry is only the length of the dashed line. Return to the road and try between its ends.', mouth, { recovery: 'missed-gate', preview: 'off' }),
      cue('Your car fits inside the box. The arrow shows which way the nose needs to point.', bay, { recovery: 'heading', preview: 'off', followUp: 'Use the lane to line up with the arrow if there’s too little room to correct inside the box.' })]
  return {
    spawn: depart ? pose(4.93, length / 2 - 2.48) : reverse ? pose(1.91 - i * 0.23, length / 2 + 2.45 + i * 0.1) : pose(1.84 - i * 0.15, -length / 2 - 3.9 - i * 0.2),
    bounds: box(0, 0, 17.8 + i * 0.6, 37 + i * 2),
    obstacles: [lead, behind, prop('Raised curb', 'curb', box(6.67, 0, 0.48, 34 + i * 2), art.accent, 0.27),
      neighbor(art, 2, depart && i === 2 ? -2.15 : -5.4 - i * 0.8, i === 2 ? 1.8 : -5.4 + i * 3, i === 0 ? halfTurn : -0.06)],
    phases: [phase(depart ? 'Leave the parallel space' : 'Enter the space and park', goals, guidance, hints)],
    view: { center: { x: 1.5, z: 0 }, size: 19 + i * 0.5 },
  }
}

function baySide(zone: Rectangle, amount: number): [number, number] {
  return [zone.x + amount * Math.cos(zone.yaw ?? 0), zone.z - amount * Math.sin(zone.yaw ?? 0)]
}

function angled(art: Site, i: Variant): Layout {
  const yaw = [0.56, 0.73, 0.93][i]
  const bay = box(0.3, 4.7, 3.34 - i * 0.13, 5.58, yaw)
  const a = baySide(bay, -3.27 + i * 0.11)
  const b = baySide(bay, 3.45 - i * 0.07)
  const setup = box(-3.24 - i * 0.2, -2.4, 5, 4.4, yaw)
  return {
    spawn: pose(-7.6 - i * 0.4, -3.0 - i * 0.55, right - i * 0.1), bounds: box(0, 1.2, 24, 24),
    obstacles: [neighbor(art, 0, ...a, yaw), neighbor(art, 1, ...b, yaw), neighbor(art, 2, 7.8 - i * 0.7, 4.5 + i, yaw)],
    scenery: [{ ...prop('Aisle datum', 'island', box(0, -7.9, 16, 0.5), art.accent), solid: false }],
    phases: [phase('Park in the angled bay', [park('Park nose-in along the bay lines', bay)], [
      cue('Drive down the aisle until the nose has room to turn into the empty bay.', setup, { preview: 'forward' }),
      cue('Turn into the opening. Watch the rear corner nearest the bay stripe.', bay, { near: box(0, 0.8, 8, 5.5), preview: 'forward' }),
      cue('Match the diagonal lines, straighten the wheels, and stop after the rear bumper is inside.', bay, { near: bay, preview: 'off' }),
    ], [
      cue('The two bay lines give you the angle. Compare them with the sides of your car.', bay, { preview: 'forward', followUp: 'Check the rear corner nearest the opening before making the last part of the turn.' }),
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
      neighbor(art, 2, 10.3, -15.65, right)],
    phases: [phase('Clear the bend', [gate('Cross the marked exit', exit)], [
      cue('Stay on the open side. Keep straight until the rear wheels reach the end of the wall.', box(-6.8, -2.3, 3, 5.5), { preview: 'forward' }),
      cue('When the rear wheels are past the wall’s end, turn into the exit lane.', apex, { near: box(-0.7, 1.6, 11, 13.8), preview: 'forward' }),
      cue('Straighten in the exit lane. Keep going until the rear bumper crosses.', exit, { near: box(10.8, 5.4, 13, 10), preview: 'forward' }),
    ], [
      cue('The low stone wall is the inside edge. The rear corner can catch it even after the nose is past.', apex, { preview: 'forward', followUp: 'If the turn closes up, straighten and use the space on the outside before trying again.' }),
      cue('Bring the car in line with the exit before crossing its stripe.', exit, { near: box(7, 5.3, 8, 8), preview: 'forward' }),
    ])], view: { center: { x: 1.5, z: 0 }, size: 23.5 },
  }
}

function turnAround(art: Site, i: Variant): Layout {
  const breadth = 8.8 - i * 0.38
  const pocket = box(0.3, -0.45 - i * 0.1, 9.4 - i * 0.525, 14.1 - i * 0.35)
  const exitHeading = { yaw: halfTurn, tolerance: 0.75 - i * 0.13 }
  const backWallZ = 7.65 - i * 0.2
  const curbStart = -7.3
  const curbEnd = backWallZ - 0.42
  const exit = box(0, -7.7, 6.5 - i * 0.15, 0.26, halfTurn)
  return {
    spawn: pose(-0.8 + i * 0.45, -10.2 - i * 0.2, 0.04 * i), bounds: box(0, -1.25, 16, 26.8),
    obstacles: [prop('Back wall', 'wall', box(0, backWallZ, 11.7, 0.68), art.accent, 0.95),
      prop('Long boundary', 'curb', box(-breadth / 2 - 0.35, (curbStart + curbEnd) / 2, 0.62, curbEnd - curbStart), art.accent, 0.28),
      prop('Corner post', 'bollard', box(breadth / 2 + 0.25, 2.6 - i * 0.45, 0.7, 0.7), art.accent, 0.99),
      neighbor(art, 0, breadth / 2 + 1.15, -0.9 - i * 0.7, 0), neighbor(art, 1, -6.05, -6.6, 0),
      neighbor(art, 2, 5.5, 5.35, right)],
    phases: [phase('Turn around and drive out', [
      visit('Bring the whole car into the turning area', pocket),
      turn('Face the exit inside the turning area', pocket, exitHeading.yaw, exitHeading.tolerance),
      gate('Drive out nose-first', exit),
    ], [
      cue('Bring the whole car into the marked area. Leave space at the end wall.', pocket, { step: 0, preview: 'forward' }),
      cue('Follow the dashed line to turn inside the outline. Keep the nose clear of the end wall.', box(-0.5, 3.7, 7.2, 5), { step: 1, preview: 'off' }),
      cue('Straighten and drive the whole car across the exit line.', exit, { step: 2, preview: 'forward' }),
    ], [
      cue('The paved recess gives the rear more room. Get the whole car into the marked area first.', pocket, { step: 0, preview: 'forward' }),
      cue('Look for space beside the rear corner inside the outline. A short reverse can make room for the front to turn.', pocket, { step: 1, preview: 'reverse', followUp: 'Point the nose toward the exit to release the boundary.' }),
      cue('Line up with the exit stripe and keep going until the rear bumper clears it.', exit, { step: 2, preview: 'forward' }),
    ])], view: { size: 18.8 + i * 0.5 },
  }
}

function returnTrip(art: Site, i: Variant): Layout {
  const base = i === 2 ? parallel(art, 0, 'reverse') : perpendicular(art, i, i === 0 ? 'reverse' : 'nose')
  const exitWidth = 9.1 - i * 0.65
  const exit = i === 2 ? box(-5.9, -9.15, exitWidth, 0.22, halfTurn) : box(9.15 + i * 0.28, -3.5 - i, exitWidth, 0.25, right)
  const blocker = i === 2 ? neighbor(art, 2, 1.52, 8.2, right, 'New service van') : neighbor(art, 2, -0.9, -8.4 - i * 0.35, right, 'New delivery van')
  const pocket = i === 2 ? box(1.3, -5.6, 5.5, 5.4) : box(3.9, -4.1, 6.45, 5.6)
  const arrival = base.phases[0]
  const departure = phase('Leave through the side exit', [gate('Clear the new exit', exit)], [
    cue('The delivery van blocks the old aisle. Pull toward the empty bay to make room to turn.', blocker, { preview: 'forward' }),
    cue('Use the free space to turn the nose toward the exit.', pocket, { near: pocket, preview: 'forward' }),
    cue('Straighten across the exit. Keep going until the rear bumper clears it.', exit, { heading: { yaw: exit.yaw ?? 0, tolerance: 0.36 }, preview: 'forward' }),
  ], [
    cue('The way out is beside the open turning space. The van marks the old route.', blocker, { preview: 'off', followUp: 'If you’re still parked, back toward the free space before turning toward the exit.' }),
    cue('Keep the nose pointed toward the exit until the rear bumper is over the line.', exit, { heading: { yaw: exit.yaw ?? 0, tolerance: 0.42 }, preview: 'forward' }),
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
