import { hasOrderDistributionBasis } from './rental-distribution-basis.js'
import type { Prisma } from '@prisma/client'

type Allocation = { orderId: string; partyId: string; partyRole: string; amountCents: number; adjustmentCents: number; attributionSnapshot: unknown; planSnapshot?: unknown }
export interface PlatformCommissionBalance {
  operatingCents: number
  extraCommissionCents: number
  retainedCents: number
}

/** 平台分佣后余额，不含供应商应付、不可分润收费及其他运营成本。 */
export function calculatePlatformCommissionBalance(platform: Allocation, allocations: Allocation[]): PlatformCommissionBalance | null {
  const snapshot = platform.attributionSnapshot as { partners?: Array<{ partnerId: string; relationRole: string; basisPoints: number }>; sourcePartners?: Array<{ partnerId: string; basisPoints: number }> } | null
  const operatingCents = platform.amountCents - platform.adjustmentCents
  if (hasOrderDistributionBasis(platform.planSnapshot)) return { operatingCents, extraCommissionCents: 0, retainedCents: operatingCents }
  if (!snapshot) return null
  if (!Array.isArray(snapshot.partners) && !Array.isArray(snapshot.sourcePartners)) return null
  const extras = (snapshot.partners ?? []).filter(item => ['vehicle_source', 'operator', 'distributor'].includes(item.relationRole) && item.basisPoints > 0)
    .map(item => ({ partyId: item.partnerId, partyRole: item.relationRole }))
    .concat((snapshot.sourcePartners ?? []).filter(item => item.basisPoints > 0).map(item => ({ partyId: item.partnerId, partyRole: 'vehicle_source' })))
  let extraCommissionCents = 0
  const seen = new Set<string>()
  for (const extra of extras) {
    const key = JSON.stringify([extra.partyId, extra.partyRole])
    if (seen.has(key)) continue
    seen.add(key)
    const matching = allocations.filter(item => item.orderId === platform.orderId && item.partyId === extra.partyId && item.partyRole === extra.partyRole)
    if (matching.length !== 1) return null
    extraCommissionCents += matching[0]!.amountCents - matching[0]!.adjustmentCents
  }
  return { operatingCents, extraCommissionCents, retainedCents: operatingCents - extraCommissionCents }
}

export async function loadPlatformCommissionBalances(tx: Prisma.TransactionClient, rows: Array<{ orderId: string; partyId: string; partyRole: string }>) {
  const orderIds = [...new Set(rows.filter(row => row.partyId === 'platform' && row.partyRole === 'platform').map(row => row.orderId))]
  const result = new Map<string, PlatformCommissionBalance | null>()
  if (!orderIds.length) return result
  const allocations = await tx.commissionAllocation.findMany({ where: { orderId: { in: orderIds } },
    select: { orderId: true, partyId: true, partyRole: true, amountCents: true, adjustmentCents: true, attributionSnapshot: true, planSnapshot: true } })
  const grouped = new Map<string, Allocation[]>()
  for (const row of allocations) { const group = grouped.get(row.orderId) ?? []; group.push(row); grouped.set(row.orderId, group) }
  for (const [orderId, group] of grouped) {
    const platform = group.find(row => row.partyId === 'platform' && row.partyRole === 'platform')
    if (platform) result.set(orderId, calculatePlatformCommissionBalance(platform, group))
  }
  return result
}
