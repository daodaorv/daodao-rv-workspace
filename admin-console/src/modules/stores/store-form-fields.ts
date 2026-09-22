export function parseBusinessHours(value: string): [string, string] | null {
  const match = value.trim().match(/^(\d{1,2}):([0-5]\d)\s*[-–—至]\s*(\d{1,2}):([0-5]\d)$/)
  if (!match || Number(match[1]) > 23 || Number(match[3]) > 23) return null
  return [`${match[1]!.padStart(2, '0')}:${match[2]}`, `${match[3]!.padStart(2, '0')}:${match[4]}`]
}

export function normalizeStoreTags(value: string): string[] {
  return [...new Set(value.split(/[\n,，;；]/).map(item => item.trim()).filter(Boolean))]
}

export function visibleStoreProfile<T extends { serviceAreaRadiusKm: number; serviceAreaDescription: string }>(form: T) {
  const { serviceAreaRadiusKm: _radius, serviceAreaDescription: _description, ...visible } = form
  return visible
}

