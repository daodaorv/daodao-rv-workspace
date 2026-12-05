import { expect, it } from 'vitest'
import { calculateCommissionAllocations } from '../src/services/commission-calculation.js'
import { readExcludedCommissionFees } from '../src/services/commission-fee-snapshot.js'
import { buildRentalCommissionFees } from '../src/services/rental-commission.js'

it('reads excluded fees from the real settlement result and legacy fee snapshots', () => {
  const excluded = { id: 'cleaning', feeType: 'cleaning', name: '整理服务费', amountCents: 5000 }
  const fees = [{ id: 'site', feeType: 'site', name: '营位费', amountCents: 15000 }, { ...excluded, excludeFromCommission: true }]
  const result = calculateCommissionAllocations({ feeItems: fees, participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }] })
  for (const snapshot of [fees, { feeItems: fees }, result]) expect(readExcludedCommissionFees(snapshot)).toEqual([excluded])
  expect(result.distributableCents).toBe(15000)
})

it('does not expose private fields or accept invalid amounts', () => {
  expect(readExcludedCommissionFees({ excludedItems: [null, { amountCents: -1 },
    { id: 'fee', name: '服务', feeType: 'service', amountCents: 100, supplierCostCents: 50 }], privateCostSnapshot: { cost: 50 } }))
    .toEqual([{ id: 'fee', name: '服务', feeType: 'service', amountCents: 100 }])
  expect(readExcludedCommissionFees(null)).toEqual([])
})

it('uses each fee item marker when building rental snapshots', () => {
  for (const [rentId, insuranceId] of [['rental_fee', 'insurance_fee'], ['special_offer_package', 'special_offer_insurance']]) {
    const fees = buildRentalCommissionFees([
      { id: rentId!, feeType: 'rental_fee', name: '租赁费', amountCents: 10000 },
      { id: insuranceId!, feeType: 'insurance_fee', name: '保险费', amountCents: 2000, excludeFromCommission: true },
      { id: 'store_service_fee', feeType: 'basic_service', name: '门店服务费', amountCents: 1000, excludeFromCommission: false }
    ], 11000)
    const result = calculateCommissionAllocations({ feeItems: fees, participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }] })
    expect(result.orderTotalCents).toBe(11000)
    expect(result.distributableCents).toBe(9000)
    expect(readExcludedCommissionFees(fees).map(fee => fee.feeType)).toEqual(['insurance_fee'])
  }
})
