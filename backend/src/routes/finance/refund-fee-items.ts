export function readRefundFeeItems(snapshot: unknown) {
  const entries = Array.isArray(snapshot) ? snapshot
    : snapshot && typeof snapshot === 'object' && 'feeItems' in snapshot && Array.isArray(snapshot.feeItems) ? snapshot.feeItems : []
  const seen = new Set<string>()
  const result = []
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const { id, feeType, name, amountCents, excludeFromCommission } = entry as Record<string, unknown>
    if (typeof id !== 'string' || !id.trim() || typeof feeType !== 'string' || !feeType.trim()
      || typeof name !== 'string' || !name.trim() || typeof amountCents !== 'number' || !Number.isSafeInteger(amountCents) || amountCents <= 0) continue
    if (seen.has(id)) return []
    seen.add(id)
    result.push({ id, feeType, name, amountCents, excludeFromCommission: excludeFromCommission === true })
  }
  return result
}
