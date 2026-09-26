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
  if (rules.length > 0) {
    if (!await hasActiveSupplierBinding(tx, resourceType, resourceId, [...new Set(rules.map(rule => rule.supplierId))])) {
      throw new Error('产品合作配置已失效，请联系平台确认后预订')
    }
    return rules.map(rule => ({ supplierId: rule.supplierId, feeType: rule.feeType, quotedCents: rule.quotedCents, ruleVersion: rule.version }))
  }

  // 旅游产品的新供应关系直接引用合作方供应产品目录。旧的 SupplierCostRule
  // 仍优先读取，保证历史线路和存量订单不会因目录迁移而改变结算结果。
  if (resourceType !== 'tour') return []
  const now = new Date()
  const lines = await tx.tourSupplierLine.findMany({
    where: {
      tourId: resourceId,
      status: 'active',
      AND: [
        { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
        { OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }
      ],
      supplierProduct: {
        status: 'active',
        partner: { status: 'active', roles: { some: { role: 'supplier', status: 'active' } } },
        AND: [
          { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
          { OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }
        ]
      }
    },
    include: { supplierProduct: { select: { partnerId: true, serviceType: true, pricingUnit: true, adultCostCents: true, childCostCents: true, fixedCostCents: true } } },
    orderBy: [{ supplierProductId: 'asc' }, { role: 'asc' }]
  })

  if (!lines.length) return []
  return lines.flatMap(line => {
    const rule = line.costRule && typeof line.costRule === 'object' && !Array.isArray(line.costRule)
      ? line.costRule as Record<string, unknown>
      : {}
    const quotedCents = Number.isFinite(Number(rule.quotedCents))
      ? Math.max(0, Math.round(Number(rule.quotedCents)))
      : line.supplierProduct.pricingUnit === 'per_person'
        ? Math.max(0, line.supplierProduct.adultCostCents)
        : Math.max(0, line.supplierProduct.fixedCostCents || line.supplierProduct.adultCostCents)
    const feeType = typeof rule.feeType === 'string' && rule.feeType.trim()
      ? rule.feeType.trim()
      : `supplier_${line.role}`
    return [{ supplierId: line.supplierProduct.partnerId, feeType, quotedCents, ruleVersion: 1 }]
  })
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
