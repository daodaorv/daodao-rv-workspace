type HostingCommissionBasis = { actualAmount: number; commissionFeeSnapshot: unknown }

export function calculateHostingNetIncome(order: HostingCommissionBasis) {
  const snapshot: unknown = order.commissionFeeSnapshot
  if (!Array.isArray(snapshot) || snapshot.length === 0) return order.actualAmount
  const excluded = snapshot.reduce<number>((sum, item: unknown) => {
    if (!item || typeof item !== 'object') return sum
    const row = item as { amountCents?: unknown; excludeFromCommission?: unknown }
    return row.excludeFromCommission === true && typeof row.amountCents === 'number' ? sum + row.amountCents : sum
  }, 0)
  return Math.max(0, order.actualAmount - excluded)
}

export function calculateHostingOwnerShare(
  order: HostingCommissionBasis,
  percent: number | null
) {
  return percent !== null && Number.isInteger(percent) && percent >= 0 && percent <= 100
    ? Math.round(calculateHostingNetIncome(order) * percent / 100)
    : null
}
