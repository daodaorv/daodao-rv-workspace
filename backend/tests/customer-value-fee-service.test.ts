import { describe, expect, it } from 'vitest'
import { quoteCustomerValueFees, type CustomerValueFeeRecord } from '../src/services/customer-value-fee-service.js'

const fees: CustomerValueFeeRecord[] = [
  { id: 'fee_insurance', version: 2, code: 'new-insurance', name: '安心保障', description: '', businessLine: 'rental', feeType: 'insurance', pricingUnit: 'per_day', priceCents: 5000, scopeType: 'platform', scope: {}, required: false, defaultSelected: false, sort: 1, maxDays: 3, status: 'active', effectiveFrom: null, effectiveTo: null },
  { id: 'fee_service', version: 1, code: 'child-seat', name: '儿童座椅', description: '', businessLine: 'rental', feeType: 'service', pricingUnit: 'fixed', priceCents: 1200, scopeType: 'platform', scope: {}, required: false, defaultSelected: true, sort: 2, maxDays: null, status: 'active', effectiveFrom: null, effectiveTo: null }
]

describe('customer value fee resolver', () => {
  it('quotes selected fees by id and version and freezes display fields', () => {
    const quote = quoteCustomerValueFees({ fees, businessLine: 'rental', scene: 'rental', measures: { days: 5 }, selections: [{ feeId: 'fee_insurance', version: 2 }, { feeId: 'fee_service', version: 1, quantity: 2 }] })
    expect(quote.items).toMatchObject([
      { feeId: 'fee_insurance', name: '安心保障', billableQuantity: 3, amountCents: 15000 },
      { feeId: 'fee_service', name: '儿童座椅', quantity: 2, amountCents: 2400 }
    ])
    expect(quote.totalAmountCents).toBe(17400)
  })

  it('rejects a deleted or stale selected fee and requires current required fees', () => {
    expect(() => quoteCustomerValueFees({ fees: [], businessLine: 'rental', scene: 'rental', measures: { days: 1 }, selections: [{ feeId: 'missing', version: 1 }] })).toThrow(/费用配置已变化/)
    expect(() => quoteCustomerValueFees({ fees: [{ ...fees[0], required: true }], businessLine: 'rental', scene: 'rental', measures: { days: 1 }, selections: [] })).toThrow(/必选费用/)
  })
})
