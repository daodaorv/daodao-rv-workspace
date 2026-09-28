import { describe, expect, it, vi } from 'vitest'
import { snapshotSupplierCostRules } from '../src/services/supplier-cost-settlement-service.js'

function txFixture(lines: unknown[], configuredLineCount = lines.length) {
  return {
    cooperationResourceBinding: { findMany: vi.fn().mockResolvedValue([]) },
    tourSupplierLine: {
      count: vi.fn().mockResolvedValue(configuredLineCount),
      findMany: vi.fn().mockResolvedValue(lines)
    }
  } as never
}

describe('tour supplier catalog snapshot', () => {
  it('freezes every active supplier product line with its configured cost', async () => {
    const tx = txFixture([
      { role: 'service', costRule: { feeType: 'service_cost', quotedCents: 12000 }, supplierProduct: { partnerId: 'p-service', pricingUnit: 'fixed', adultCostCents: 0, fixedCostCents: 9000 } },
      { role: 'camp', costRule: {}, supplierProduct: { partnerId: 'p-camp', pricingUnit: 'per_person', adultCostCents: 8000, fixedCostCents: 0 } }
    ])
    await expect(snapshotSupplierCostRules(tx, 'tour', 'tour-1')).resolves.toEqual([
      { supplierId: 'p-service', feeType: 'service_cost', quotedCents: 12000, ruleVersion: 1 },
      { supplierId: 'p-camp', feeType: 'supplier_camp', quotedCents: 8000, ruleVersion: 1 }
    ])
  })

  it('rejects a tour whose configured supplier lines are all inactive', async () => {
    const tx = txFixture([], 1)
    await expect(snapshotSupplierCostRules(tx, 'tour', 'tour-1')).rejects.toThrow('产品供应关系已停用')
  })
})
