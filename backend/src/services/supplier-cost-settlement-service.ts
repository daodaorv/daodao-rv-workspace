import type { Prisma } from '@prisma/client'

export async function hasActiveSupplierBinding(tx: Prisma.TransactionClient, resourceType: 'campsite' | 'tour', resourceId: string, supplierIds: string[]) {
  if (!supplierIds.length) return true
  const now = new Date()
  const bindings = await tx.cooperationResourceBinding.findMany({ where: {
    resourceType, resourceId, relationRole: 'supplier', status: 'active', partnerId: { in: supplierIds },
    partner: { status: 'active', roles: { some: { role: 'supplier', status: 'active' } } },
    AND: [ { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
      { OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] } ]
  }, select: { partnerId: true } })
  const active = new Set(bindings.map(binding => binding.partnerId))
  return supplierIds.every(id => active.has(id))
}

export async function snapshotSupplierCostRules(
  tx: Prisma.TransactionClient,
  resourceType: 'campsite' | 'tour',
  resourceId: string
) {
  const rules = await tx.supplierCostRule.findMany({ where: { resourceType, resourceId, status: 'active' }, orderBy: [{ supplierId: 'asc' }, { feeType: 'asc' }] })
  if (!await hasActiveSupplierBinding(tx, resourceType, resourceId, [...new Set(rules.map(rule => rule.supplierId))])) {
    throw new Error('产品合作配置已失效，请联系平台确认后预订')
  }
  return rules.map(rule => ({ supplierId: rule.supplierId, feeType: rule.feeType, quotedCents: rule.quotedCents, ruleVersion: rule.version }))
}

export async function createProductSupplierSettlements(
  tx: Prisma.TransactionClient,
  input: { resourceType: 'campsite' | 'tour'; resourceId: string; sourceType: 'campsite' | 'tour'; sourceId: string; sourceNo: string; createdById: string; supplierCostSnapshot?: unknown }
) {
  const rules = input.supplierCostSnapshot
    ? (input.supplierCostSnapshot as Array<{ supplierId: string; feeType: string; quotedCents: number; ruleVersion: number }>).map(rule => ({ ...rule, id: `${rule.supplierId}:${rule.feeType}`, version: rule.ruleVersion }))
    : await tx.supplierCostRule.findMany({ where: { resourceType: input.resourceType, resourceId: input.resourceId, status: 'active' } })
  const inserted = await tx.supplierSettlement.createMany({
    skipDuplicates: true,
    data: rules.map(rule => ({
      subjectId: rule.supplierId, subjectType: 'supplier', sourceType: input.sourceType,
      sourceId: `${input.sourceId}:${rule.feeType}`, sourceNo: input.sourceNo,
      quotedCents: rule.quotedCents, approvedCents: rule.quotedCents,
      privateCostSnapshot: { resourceType: input.resourceType, resourceId: input.resourceId,
        feeType: rule.feeType, quotedCents: rule.quotedCents, ruleVersion: rule.version },
      createdById: input.createdById
    }))
  })
  return { created: inserted.count, total: rules.length }
}
