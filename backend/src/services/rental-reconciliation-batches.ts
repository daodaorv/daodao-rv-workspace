import type { Prisma, PrismaClient } from '@prisma/client'

// 只读总表按完整批次判断可见性，不能先筛掉其他业务分录再核算或展示局部批次。
export async function readRentalUserBatches(db: PrismaClient, where: Prisma.CommissionSettlementBatchWhereInput) {
  const batches = await db.commissionSettlementBatch.findMany({
    where: { ...where, partyRole: 'user', settlementAccountId: null, allocations: { some: {} } },
    select: {
      id: true, statementNo: true, partyId: true, partyRole: true, status: true, totalCents: true,
      settlementDueAt: true, createdAt: true, paidAt: true,
      allocations: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, orderId: true, orderNo: true, partyId: true, partyRole: true, planId: true,
          amountCents: true, adjustmentCents: true, status: true }
      }
    }
  })
  if (!batches.length) return []
  const rows = batches.flatMap(batch => batch.allocations)
  const [orders, plans] = await Promise.all([
    db.order.findMany({
      where: { id: { in: [...new Set(rows.map(row => row.orderId))] }, status: { in: ['completed', 'settled'] } },
      select: { id: true, attributionSnapshot: true, commissionPlanId: true }
    }),
    db.commissionPlan.findMany({ where: { id: { in: [...new Set(rows.map(row => row.planId))] }, businessType: 'vehicle_rental' }, select: { id: true } })
  ])
  const rentalPlans = new Set(plans.map(plan => plan.id))
  const posted = new Map(orders.flatMap(order => {
    const marker = (order.attributionSnapshot as { rentalCommissionPostedAt?: unknown } | null)?.rentalCommissionPostedAt
    return typeof marker === 'string' && marker.trim() ? [[order.id, order.commissionPlanId] as const] : []
  }))
  return batches.filter(batch => batch.partyId && batch.allocations.every(row =>
    row.partyRole === 'user' && row.partyId === batch.partyId && rentalPlans.has(row.planId) && posted.get(row.orderId) === row.planId &&
    ['pending_review', 'approved', 'settled', 'adjusted'].includes(row.status)
  )).map(batch => ({ ...batch, allocations: batch.allocations.map(({ planId: _planId, ...row }) => row) }))
}
