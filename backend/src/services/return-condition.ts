// Historical damage records without a comparison still require investigation.
export function hasUnresolvedReturnDamage(damages: unknown): boolean {
  if (!Array.isArray(damages)) return false
  return damages.some(item => !item || typeof item !== 'object' || item.comparison !== 'existing')
}

export function needsReturnRepair(damages: unknown): boolean {
  if (!Array.isArray(damages)) return false
  return damages.some(item => item && typeof item === 'object' && item.comparison !== 'existing' && item.disposition === 'repair')
}