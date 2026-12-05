import type { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'

type FeeInput = { id: string; feeType: string; name: string; amountCents: number; excludeFromCommission?: boolean }

export function isCommissionPlanApplicable(scopes: Array<{ resourceType: string; resourceId: string | null; role?: string | null }>, businessType: string, resourceType?: string, resourceId?: string, participantRoles: string[] = []) {
  if (scopes.length === 0) return true
  return scopes.some(scope =>
    ((scope.resourceType === 'product_line' && scope.resourceId === businessType) ||
      (Boolean(resourceType && resourceId) && scope.resourceType === resourceType && scope.resourceId === resourceId)) &&
    (!scope.role || participantRoles.includes(scope.role))
  )
}

export async function resolveActiveCommissionPlan(tx: Prisma.TransactionClient | PrismaClient, businessType: string, feeItems: FeeInput[], resourceType?: string, resourceId?: string) {
  const now = new Date()
  const activeWhere: Prisma.CommissionPlanWhereInput = {
      businessType,
      status: 'approved',
      OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }],
      AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }]
  }
  const scopes: Prisma.CommissionPlanWhereInput[] = [
    ...(resourceType && resourceId ? [{ scopes: { some: { resourceType, resourceId } } }] : []),
    { scopes: { some: { resourceType: 'product_line', resourceId: businessType } } },
    { scopes: { none: {} } }
  ]
  let plan = null
  for (const scope of scopes) {
    const candidates = await tx.commissionPlan.findMany({
      where: { AND: [activeWhere, scope] },
      include: { scopes: true },
      orderBy: [{ version: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]
    })
    const match = candidates.find(candidate => isCommissionPlanApplicable(candidate.scopes, businessType, resourceType, resourceId, (candidate.participants as Array<{ role?: string }>).map(item => item.role ?? '')))
    if (match) {
      plan = match
      break
    }
  }
  if (!plan) return null
  const excluded = new Set(Array.isArray(plan.excludedFeeTypes) ? plan.excludedFeeTypes.filter((item): item is string => typeof item === 'string') : [])
  if (resourceType && resourceId) {
    const rules = await tx.commissionFeeRule.findMany({ where: { resourceType, resourceId, status: 'active' }, select: { feeType: true, excludeFromCommission: true } })
    for (const rule of rules) {
      if (rule.excludeFromCommission) excluded.add(rule.feeType)
      else excluded.delete(rule.feeType)
    }
  }
  return {
    planId: plan.id,
    planVersion: plan.version,
    refundWindowDays: plan.refundWindowDays,
    feeSnapshot: feeItems.map(item => ({ ...item, excludeFromCommission: item.excludeFromCommission === true || excluded.has(item.feeType) })) as unknown as Prisma.InputJsonValue
  }
}
