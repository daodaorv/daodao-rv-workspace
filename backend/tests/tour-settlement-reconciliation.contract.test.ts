import { describe, expect, it, vi } from 'vitest'
import { createProductSupplierSettlements } from '../src/services/supplier-cost-settlement-service.js'
import { calculateCommissionAllocations } from '../src/services/commission-calculation.js'

describe('旅游结算台账契约', () => {
  it('keeps supplier cost private while commission uses only commissionable fees', async () => {
    const tx: any = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      supplierSettlement: { createMany: vi.fn().mockResolvedValue({ count: 1 }) }
    }
    const result = calculateCommissionAllocations({ feeItems: [
      { id: 'adult', feeType: 'adult_fee', name: '成人费', amountCents: 10000, excludeFromCommission: false },
      { id: 'insurance', feeType: 'insurance_fee', name: '保险费', amountCents: 2000, excludeFromCommission: true }
    ], participants: [{ partyId: 'partner-1', role: 'partner', basisPoints: 10000 }] })
    expect(result.distributableCents).toBe(10000)
    await createProductSupplierSettlements(tx, { resourceType: 'tour', resourceId: 'tour-1', sourceType: 'tour', sourceId: 'order-1', sourceNo: 'TR-1', createdById: 'admin', supplierCostSnapshot: [{ supplierId: 'supplier-1', feeType: 'guide_cost', quotedCents: 3500, ruleVersion: 2 }] })
    expect(tx.supplierSettlement.createMany).toHaveBeenCalledWith(expect.objectContaining({ data: [expect.objectContaining({ approvedCents: 3500, sourceNo: 'TR-1', privateCostSnapshot: expect.objectContaining({ quotedCents: 3500, ruleVersion: 2 }) })] }))
  })
})
