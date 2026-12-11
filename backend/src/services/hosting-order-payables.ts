import { hasOrderDistributionBasis } from './rental-distribution-basis.js'
import type { Prisma } from '@prisma/client'

type Reader = Pick<Prisma.TransactionClient, 'commissionPlan' | 'commissionAllocation'>

/** New-plan owner amounts come from the booked split, including cumulative refund adjustments. */
export async function readHostingOrderPayables(tx: Reader, orders: Array<{ id: string; commissionPlanId: string | null }>, ownerId?: string) {
  const planIds = [...new Set(orders.flatMap(order => order.commissionPlanId ? [order.commissionPlanId] : []))]
  const payables = new Map<string, { ownerId: string; basisCents: number; amountCents: number; adjustmentCents: number; allocationId: string } | null>()
  if (!planIds.length) return payables
  const plans = await tx.commissionPlan.findMany({ where: { id: { in: planIds } }, select: { id: true, snapshot: true } })
  const newPlans = new Set(plans.filter(plan => hasOrderDistributionBasis(plan.snapshot)).map(plan => plan.id))
  for (const order of orders) if (order.commissionPlanId && newPlans.has(order.commissionPlanId)) payables.set(order.id, null)
  if (!payables.size) return payables
  const rows = await tx.commissionAllocation.findMany({ where: { orderId: { in: [...payables.keys()] }, partyRole: 'hosting_owner', ...(ownerId ? { partyId: ownerId } : {}) },
    select: { id: true, orderId: true, partyId: true, basisCents: true, amountCents: true, adjustmentCents: true } })
  const visited = new Set<string>()
  for (const row of rows) {
    if (visited.has(row.orderId)) {
      payables.set(row.orderId, null)
      continue
    }
    visited.add(row.orderId)
    payables.set(row.orderId, { ownerId: row.partyId, basisCents: row.basisCents, amountCents: row.amountCents, adjustmentCents: row.adjustmentCents, allocationId: row.id })
  }
  return payables
}
