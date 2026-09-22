import { expect, it } from 'vitest'
import { calculateCommissionAllocations } from '../src/services/commission-calculation.js'
import { readExcludedCommissionFees } from '../src/services/commission-fee-snapshot.js'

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
