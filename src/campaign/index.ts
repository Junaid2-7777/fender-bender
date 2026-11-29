import type { Scenario, VehicleClass } from '../scenario-types'
import { findScenarioMeta } from './manifest'

export { campaignFamilies, campaignScenarios, findScenarioMeta, scenarioMetadata } from './manifest'

const loaders = {
  car: () => import('./car'),
  suv: () => import('./suv'),
  truck: () => import('./truck'),
} satisfies Record<VehicleClass, () => Promise<unknown>>

export async function loadScenario(id: string): Promise<Scenario> {
  const meta = findScenarioMeta(id)
  if (!meta) throw new Error(`Unknown campaign scenario ${id}`)
  const { makeScenario } = await loaders[meta.mode]()
  return makeScenario(meta)
}
