import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignScenarios, loadScenario } from '../src/campaign'
import { DrivingSimulation } from '../src/simulation'

const driveTimes = [2.6, 1.32, 0.76] as const

// F and R hold a direction. Letters a-c keep steering centered, d-f hold right,
// and g-i hold left. Each group uses the three durations above.
const witnesses: Record<string, string> = {
  'T01-A': 'Fa Fa Fa Fa Fa Fa Fa Fa',
  'T01-B': 'Fa Fa Fa Fa Fa Fa Fa Fa',
  'T01-C': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa',
  'T02-A': 'Fg Fg Fa Fb Fe Fb Fe Fe Fa Fg Fe Fh Fb Fh Re Rh Fb Fg Fa Fa Fa Fb Fe Fa Fa Fa Fa Fa Fa',
  'T02-B': 'Fd Fd Fa Fb Fh Fh Fb Fh Fa Fa Fd Fe Rh Re Fh Fe Fh Fe Rh Fe Fa Fa Fa Fa Fh Fa Fa Fa Fa Fa Fd',
  'T02-C': 'Fg Fg Fa Fb Fe Fe Fb Fe Fe Fa Fg Fa Fh Re Rh Fe Fa Fg Fg Fa Fa Fa Fe Fa Fa Fa Fa Fa Fa Fa',
  'T03-A': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fb Fg Fh Fh Fh Fa Fd Fa Fd Rh Re Fa Fe Fa Fa Fa',
  'T03-B': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fd Fb Fe Fd Fa Fa Fg Fg Fg Fa Fe Fa Fa',
  'T03-C': 'Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fa Fg Fg Fb Fh Fa Fa Fd Fe Rh Re Fh Fa Fd Fe Fa Fa Fa',
  'T04-A': 'Ra Ra Ra Ra Ra Rb',
  'T04-B': 'Ra Ra Ra Ra Ra Rb',
  'T04-C': 'Ra Ra Ra Ra Ra Rb',
  'T05-A': 'Ra Ra Ra Ra Ra Re Rb Rh Re Rh Rh Ra Rb Fh Fh Fe Rh Ra Rb Rh Rd Fb Fi Fb Fc Ff Ri Rb Rc Rf',
  'T05-B': 'Ra Ra Ra Ra Rb Rh Rb Re Rh Rd Rb Rb Re Ra Ra Rg Fa Ff Fb Fc Fi Rf Rb Rb Rc Ri Ff Fb Fi',
  'T05-C': 'Ra Ra Ra Rb Re Rb Rh Ra Rh Ra Ra Rh Ra Re Rb Re Fb Fi Fb Fb Fc Rh Rb Rc Rf Fi Fc Ff',
  'T06-A': 'Ra Ra Ra Ra Ra Ra Ra Ra Ra',
  'T06-B': 'Ra Ra Ra Ra Ra Ra Ra Ra Ra',
  'T06-C': 'Ra Ra Ra Ra Ra Ra Ra Ra Ra',
  'T07-A': 'Rg Fd Fb Fd Fb Fe Fb Fh Re Ra Ra Ra Rb Rh Fe Fa Fh Re Ra Rh Rb Rb Re Ra Rb Re Ra Rh Fe Fb Fh Re Ra Re Ra Rg Fe Fb Ff Fb Fh Ra Rf Rb Rh Fa Rf',
  'T07-B': 'Rd Fg Fb Fg Fb Fh Fe Fb Rh Ra Ra Rb Re Fh Fa Fe Rh Ra Re Rb Rh Rb Ra Rh Ra Ra Rb Rb Rb Fg Fb Fb Fb Rh Rb Rh Ra Ra Rh Rd Fh Fi Fc Fe Ri Ra Rf Fh Fc Ff Ri',
  'T07-C': 'Rg Fd Fb Fd Fb Fe Fb Fh Re Ra Ra Ra Rb Rh Fe Fb Fh Re Ra Ra Rb Rh Fe Fb Fh Re Ra Rb Re Ra Rh Rh Fe Fb Fh Re Ra Re Ra Rb Fd Fb Fb Re Ra Rb Rh Ff Fb Fi Fc Rf Ra Ri Fa',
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

const trucks = campaignScenarios.filter(scenario => scenario.mode === 'truck')

test('every truck scenario has a driving witness', () => {
  assert.deepEqual(Object.keys(witnesses).sort(), trucks.map(scenario => scenario.id).sort())
})

for (const { id } of trucks) {
  test(`${id} completes without contact using digital steering`, async () => {
    const sim = new DrivingSimulation(await loadScenario(id))
    for (const move of witnesses[id].split(' ')) {
      const maneuver = move.charCodeAt(1) - 'a'.charCodeAt(0)
      const right = maneuver >= 3 && maneuver < 6
      const left = maneuver >= 6
      if (sim.needsPhaseResume) sim.resumePhase()
      sim.step({ right, left }, 0.65)
      sim.step({ right, left, forward: move[0] === 'F', reverse: move[0] === 'R', precision: true }, driveTimes[maneuver % 3])
      sim.step({ right, left, brake: true }, 0.12)
      assert.equal(sim.contactCount, 0, `${id} touched ${sim.lastContact?.obstacleId ?? 'an obstacle'}`)
    }
    sim.step({ brake: true }, 0.42)
    assert.equal(sim.clean, true, `${id} stopped at objective ${sim.stepIndex + 1}: ${sim.feedback?.message ?? 'unfinished'}`)
  })
}
