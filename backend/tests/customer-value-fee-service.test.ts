import { describe, expect, it } from 'vitest'
import { isRentalInsuranceFee, quoteCustomerValueFees, type CustomerValueFeeRecord } from '../src/services/customer-value-fee-service.js'

const fees: CustomerValueFeeRecord[] = [
  { id: 'fee_insurance', version: 2, code: 'rental-insurance-basic', name: '安心保障', description: '', businessLine: 'rental', feeType: 'protection_service', excludeFromCommission: false, pricingUnit: 'per_day', priceCents: 5000, scopeType: 'platform', scope: {}, required: false, defaultSelected: false, sort: 1, maxDays: 3, status: 'active', effectiveFrom: null, effectiveTo: null },
  { id: 'fee_service', version: 1, code: 'child-seat', name: '儿童座椅', description: '', businessLine: 'rental', feeType: 'other_service', excludeFromCommission: true, pricingUnit: 'fixed', priceCents: 1200, scopeType: 'platform', scope: {}, required: false, defaultSelected: true, sort: 2, maxDays: null, status: 'active', effectiveFrom: null, effectiveTo: null }
]

describe('customer value fee resolver', () => {
  it('quotes selected fees by id and version and freezes display fields', () => {
    const quote = quoteCustomerValueFees({ fees, businessLine: 'rental', scene: 'rental', measures: { days: 5 }, selections: [{ feeId: 'fee_insurance', version: 2 }, { feeId: 'fee_service', version: 1, quantity: 2 }] })
    expect(quote.items).toMatchObject([
      { feeId: 'fee_insurance', name: '安心保障', billableQuantity: 3, amountCents: 15000, excludeFromCommission: false },
      { feeId: 'fee_service', name: '儿童座椅', quantity: 2, amountCents: 2400 }
    ])
    expect(quote.totalAmountCents).toBe(17400)
  })

  it('rejects a deleted or stale selected fee and requires current required fees', () => {
    expect(() => quoteCustomerValueFees({ fees: [], businessLine: 'rental', scene: 'rental', measures: { days: 1 }, selections: [{ feeId: 'missing', version: 1 }] })).toThrow(/费用配置已变化/)
    expect(() => quoteCustomerValueFees({ fees: [{ ...fees[0], required: true }], businessLine: 'rental', scene: 'rental', measures: { days: 1 }, selections: [] })).toThrow(/必选费用/)
  })

  it('identifies insurance by stable code instead of the display fee type and enforces single selection', () => {
    expect(isRentalInsuranceFee({ code: 'rental-insurance-basic', feeType: 'protection_service' })).toBe(true)
    expect(isRentalInsuranceFee({ code: 'insurance_fee', feeType: 'protection_service' })).toBe(false)
    expect(isRentalInsuranceFee({ code: 'rental-roadside-protection', feeType: 'protection_service' })).toBe(false)
    const secondInsurance = { ...fees[0], id: 'fee_insurance_2', version: 1, code: 'rental-insurance-plus', name: '升级保障' }
    expect(() => quoteCustomerValueFees({ fees: [...fees, secondInsurance], businessLine: 'rental', scene: 'rental', measures: { days: 1 }, selections: [{ feeId: fees[0].id, version: 2 }, { feeId: secondInsurance.id, version: 1 }] })).toThrow(/只能选择一项/)
  })

  it('filters fees outside their configured scene or effective window', () => {
    const scoped = { ...fees[1], id: 'fee-scoped', scopeType: 'resource' as const, scope: { scenes: ['other'], resourceType: 'vehicle', resourceIds: ['v1'] }, effectiveFrom: new Date('2027-01-01T00:00:00.000Z') }
    expect(() => quoteCustomerValueFees({ fees: [scoped], businessLine: 'rental', scene: 'rental', resourceType: 'vehicle', resourceId: 'v1', at: new Date('2026-12-01T00:00:00.000Z'), measures: { days: 1 }, selections: [{ feeId: scoped.id, version: 1 }] })).toThrow(/费用配置已变化/)
  })
})
