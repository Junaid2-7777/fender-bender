import type { FamilyMeta, ScenarioMeta, VehicleClass } from './scenario-types'
import type { SaveData } from './settings'

export function lockReason(item: ScenarioMeta, families: readonly FamilyMeta[], save: SaveData): string {
  const family = families.find(candidate => candidate.id === item.family)
  const variant = family?.variants.findIndex(candidate => candidate.id === item.id) ?? -1
  if (!family || variant < 0) return 'This job is unavailable'
  if (save.done[item.id]) return ''
  if (variant > 0 && !save.done[family.variants[variant - 1]?.id]) {
    return variant === 1 ? 'Finish Guided first' : 'Finish On Demand first'
  }
  return ''
}

export function rememberedFamily(families: readonly FamilyMeta[], mode: VehicleClass, save: SaveData): string {
  const last = save.lastFamily?.[mode]
  return families.find(family => family.id === last)?.id ?? families[0]?.id ?? ''
}

export function nextUnfinished(families: readonly FamilyMeta[], save: SaveData): ScenarioMeta | undefined {
  const available = families.flatMap(family => family.variants)
    .filter(item => !save.done[item.id] && !lockReason(item, families, save))
  const recentFamily = families.find(family => family.variants.some(item => item.id === save.lastLevel))
  return available.find(item => item.id === save.lastLevel)
    ?? available.find(item => item.family === recentFamily?.id)
    ?? available.find(item => item.assistance !== 'solo')
    ?? available[0]
}
