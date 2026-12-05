import { describe, expect, it } from 'vitest'
import {
  calculateCommissionAllocations,
  calculateExcludedFeeSummary,
  type CommissionFeeItem
} from '../src/services/commission-calculation.js'
import { isCommissionPlanApplicable } from '../src/services/commission-plan-service.js'
import { calculateRentalServiceAllocations } from '../src/services/rental-commission.js'

const fees: CommissionFeeItem[] = [
  { id: 'rent', feeType: 'rent', name: '租金', amountCents: 10000 },
  { id: 'cleaning', feeType: 'special_cleaning', name: '特殊整备费', amountCents: 2000, excludeFromCommission: true }
]

describe('commission calculation', () => {
  it('matches global, product-line, and resource scopes without crossing product lines', () => {
    expect(isCommissionPlanApplicable([], 'vehicle_rental', 'vehicle', 'v1')).toBe(true)
    expect(isCommissionPlanApplicable([{ resourceType: 'product_line', resourceId: 'vehicle_rental' }], 'vehicle_rental', 'vehicle', 'v1')).toBe(true)
    expect(isCommissionPlanApplicable([{ resourceType: 'product_line', resourceId: 'vehicle_rental' }], 'campsite', 'campsite', 'c1')).toBe(false)
    expect(isCommissionPlanApplicable([{ resourceType: 'vehicle', resourceId: 'v1' }], 'vehicle_rental', 'vehicle', 'v1')).toBe(true)
    expect(isCommissionPlanApplicable([{ resourceType: 'vehicle', resourceId: 'v1' }], 'vehicle_rental', 'vehicle', 'v2')).toBe(false)
    expect(isCommissionPlanApplicable([{ resourceType: 'vehicle', resourceId: 'v1', role: 'supplier' }], 'vehicle_rental', 'vehicle', 'v1', ['supplier'])).toBe(true)
    expect(isCommissionPlanApplicable([{ resourceType: 'vehicle', resourceId: 'v1', role: 'supplier' }], 'vehicle_rental', 'vehicle', 'v1', ['distributor'])).toBe(false)
  })
  it('defaults fee items to participating unless explicitly excluded', () => {
    expect(calculateExcludedFeeSummary(fees)).toEqual({
      orderTotalCents: 12000,
      excludedCents: 2000,
      distributableCents: 10000,
      excludedItems: [{ id: 'cleaning', feeType: 'special_cleaning', name: '特殊整备费', amountCents: 2000 }]
    })
  })

  it('allocates extra vehicle-source share outside the operating partner share', () => {
    const result = calculateCommissionAllocations({
      feeItems: [{ id: 'rent', feeType: 'rent', name: '租金', amountCents: 10000 }],
      participants: [
        { partyId: 'platform', role: 'platform', basisPoints: 2000 },
        { partyId: 'partner', role: 'operation_partner', basisPoints: 7000 },
        { partyId: 'source', role: 'vehicle_source', basisPoints: 1000 }
      ]
    })
    expect(result.distributableCents).toBe(10000)
    expect(result.allocations).toEqual(expect.arrayContaining([
      expect.objectContaining({ partyId: 'partner', amountCents: 7000 }),
      expect.objectContaining({ partyId: 'source', amountCents: 1000 }),
      expect.objectContaining({ partyId: 'platform', amountCents: 2000 })
    ]))
  })

  it('rejects allocations whose percentages exceed the distributable amount', () => {
    expect(() => calculateCommissionAllocations({
      feeItems: [{ id: 'rent', feeType: 'rent', name: '租金', amountCents: 10000 }],
      participants: [
        { partyId: 'platform', role: 'platform', basisPoints: 3000 },
        { partyId: 'partner', role: 'operation_partner', basisPoints: 7000 },
        { partyId: 'source', role: 'vehicle_source', basisPoints: 1000 }
      ]
    })).toThrow('分润比例合计必须为100%')
  })

  it('uses stable cent remainder allocation and keeps the total exact', () => {
    const result = calculateCommissionAllocations({
      feeItems: [{ id: 'rent', feeType: 'rent', name: '租金', amountCents: 101 }],
      participants: [
        { partyId: 'b', role: 'channel', basisPoints: 3333 },
        { partyId: 'a', role: 'channel', basisPoints: 3333 },
        { partyId: 'c', role: 'platform', basisPoints: 3334 }
      ]
    })
    expect(result.allocations.reduce((sum, item) => sum + item.amountCents, 0)).toBe(101)
    expect(result.allocations.find(item => item.partyId === 'a')?.amountCents).toBe(34)
  })

  it('splits service-party share by configurable cross-store return ratios', () => {
    const result = calculateRentalServiceAllocations({
      distributableCents: 100000,
      serviceRules: { franchiseBps: 1500, departureBps: 7000, returnBps: 3000 },
      serviceParty: { partyId: 'pickup', role: 'franchise_store' },
      returnServiceParty: { partyId: 'return', role: 'franchise_store' }
    })
    expect(result).toEqual([
      { partyId: 'pickup', role: 'store', amountCents: 10500, basisPoints: 1050 },
      { partyId: 'return', role: 'store', amountCents: 4500, basisPoints: 450 }
    ])
  })
})
