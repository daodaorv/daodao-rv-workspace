import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { createProductSupplierSettlements } from '../src/services/supplier-cost-settlement-service.js'

it.each(['campsite', 'tour'] as const)('counts only inserted %s supplier liabilities under concurrent retries', async resourceType => {
  const id = `supplier-retry-${randomUUID()}`
  const input = { resourceType, resourceId: id, sourceType: resourceType, sourceId: id,
    sourceNo: id, createdById: 'contract-test', supplierCostSnapshot: [
      { supplierId: `${id}-a`, feeType: 'site', quotedCents: 10000, ruleVersion: 1 },
      { supplierId: `${id}-b`, feeType: 'guide', quotedCents: 20000, ruleVersion: 2 },
      { supplierId: `${id}-a`, feeType: 'cleaning', quotedCents: 3000, ruleVersion: 1 }
    ] }
  try {
    const results = await Promise.all([1, 2, 3].map(() => prisma.$transaction(tx => createProductSupplierSettlements(tx, input))))
    expect(results.reduce((sum, result) => sum + result.created, 0)).toBe(3)
    expect(results.every(result => result.total === 3)).toBe(true)
    const retry = await prisma.$transaction(tx => createProductSupplierSettlements(tx, {
      ...input, supplierCostSnapshot: input.supplierCostSnapshot.map(row => ({ ...row, quotedCents: 99999 }))
    }))
    expect(retry).toEqual({ created: 0, total: 3 })
    const rows = await prisma.supplierSettlement.findMany({ where: { sourceNo: id } })
    expect(rows).toHaveLength(3)
    expect(rows.reduce((sum, row) => sum + row.approvedCents, 0)).toBe(33000)
    expect(rows.every(row => row.paidCents === 0 && row.status === 'pending')).toBe(true)
    expect(await prisma.$transaction(tx => createProductSupplierSettlements(tx, {
      ...input, sourceId: `${id}-empty`, supplierCostSnapshot: []
    }))).toEqual({ created: 0, total: 0 })
  } finally {
    await prisma.supplierSettlement.deleteMany({ where: { sourceNo: id } })
  }
})
