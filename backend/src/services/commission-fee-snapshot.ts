/** 只返回收费项白名单，兼容原始收费项与结算计算结果快照。 */
export function readExcludedCommissionFees(snapshot: unknown) {
  const object = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
    ? snapshot as { excludedItems?: unknown; feeItems?: unknown } : null
  const summarized = Array.isArray(object?.excludedItems)
  const items: unknown[] = summarized ? object!.excludedItems as unknown[]
    : Array.isArray(snapshot) ? snapshot : Array.isArray(object?.feeItems) ? object!.feeItems as unknown[] : []
  return items.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const fee = item as Record<string, unknown>
    if (!summarized && fee.excludeFromCommission !== true) return []
    if (!Number.isSafeInteger(fee.amountCents) || (fee.amountCents as number) < 0) return []
    return [{ id: String(fee.id ?? ''), feeType: String(fee.feeType ?? ''),
      name: String(fee.name ?? ''), amountCents: fee.amountCents as number }]
  })
}
