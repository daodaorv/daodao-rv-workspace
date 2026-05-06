export function ensureArray(value, label = 'unknown-array') {
  if (Array.isArray(value)) {
    return value
  }

  console.warn(`[mobile-admin] ${label} expected array but received ${value === null ? 'null' : typeof value}`)
  return []
}
