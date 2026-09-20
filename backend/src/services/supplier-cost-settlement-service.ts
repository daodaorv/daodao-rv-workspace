import type { Prisma } from '@prisma/client'

export async function snapshotSupplierCostRules(
  tx: Prisma.TransactionClient,
  resourceType: 'campsite' | 'tour',
  resourceId: string
) {
  const rules = await tx.supplierCostRule.findMany({ where: { resourceType, resourceId, status: 'active' }, orderBy: [{ supplierId: 'asc' }, { feeType: 'asc' }] })
  return rules.map(rule => ({ supplierId: rule.supplierId, feeType: rule.feeType, quotedCents: rule.quotedCents, ruleVersion: rule.version }))
}

export async function createProductSupplierSettlements(
  tx: Prisma.TransactionClient,
  input: { resourceType: 'campsite' | 'tour'; resourceId: string; sourceType: 'campsite' | 'tour'; sourceId: string; sourceNo: string; createdById: string; supplierCostSnapshot?: unknown }
) {
  const rules = input.supplierCostSnapshot
    ? (input.supplierCostSnapshot as Array<{ supplierId: string; feeType: string; quotedCents: number; ruleVersion: number }>).map(rule => ({ ...rule, id: `${rule.supplierId}:${rule.feeType}`, version: rule.ruleVersion }))
    : await tx.supplierCostRule.findMany({ where: { resourceType: input.resourceType, resourceId: input.resourceId, status: 'active' } })
  let created = 0
  for (const rule of rules) {
    const row = await tx.supplierSettlement.upsert({
      where: { subjectId_sourceType_sourceId: { subjectId: rule.supplierId, sourceType: input.sourceType, sourceId: `${input.sourceId}:${rule.feeType}` } },
      create: { subjectId: rule.supplierId, subjectType: 'supplier', sourceType: input.sourceType, sourceId: `${input.sourceId}:${rule.feeType}`, sourceNo: input.sourceNo, quotedCents: rule.quotedCents, approvedCents: rule.quotedCents, privateCostSnapshot: { resourceType: input.resourceType, resourceId: input.resourceId, feeType: rule.feeType, quotedCents: rule.quotedCents, ruleVersion: rule.version }, createdById: input.createdById },
      update: {}
    })
    if (row.createdAt.getTime() === row.updatedAt.getTime()) created++
  }
  return { created, total: rules.length }
}
