import { describe, expect, it } from 'vitest'
import { calculateValueFeeAmount, valueFeeCreateSchema, normalizeValueFeeCode, toValueFeePayload } from '../src/services/value-fee-service.js'

describe('统一增值费用目录契约', () => {
  it('normalizes a structured fee and generates a stable code when missing', () => {
    const parsed = valueFeeCreateSchema.parse({
      name: '门店服务费',
      businessLine: 'rental',
      feeType: 'store_service',
      pricingUnit: 'per_order',
      priceCents: 15000,
      scopeType: 'platform',
      scope: {},
      required: false,
      defaultSelected: false,
      maxDays: null,
      description: '全国门店统一服务费'
    })

    expect(normalizeValueFeeCode(undefined, parsed.name, parsed.businessLine)).toBe('rental-store-service')
    expect(parsed.priceCents).toBe(15000)
    expect(toValueFeePayload({
      id: 'fee_1', code: 'rental-store-service', ...parsed, version: 1, status: 'active',
      sourceType: null, sourceId: null, createdAt: new Date('2026-09-28T00:00:00.000Z'), updatedAt: new Date('2026-09-28T00:00:00.000Z')
    } as never)).toMatchObject({ id: 'fee_1', priceCents: 15000, pricingUnit: 'per_order', status: 'active' })
  })

  it('rejects an invalid unit and a negative customer charge', () => {
    expect(() => valueFeeCreateSchema.parse({
      name: '错误费用', businessLine: 'rental', feeType: 'other', pricingUnit: 'per_month', priceCents: -1,
      scopeType: 'platform', scope: {}, required: false, defaultSelected: false, maxDays: null, description: ''
    })).toThrow()
  })

  it('calculates quantity-based fees from the shared catalog unit', () => {
    expect(calculateValueFeeAmount({ priceCents: 5000, pricingUnit: 'per_day' }, 3)).toBe(15000)
    expect(calculateValueFeeAmount({ priceCents: 8000, pricingUnit: 'per_order' }, 3)).toBe(8000)
  })

  it('caps daily charges at the configured maximum number of days', () => {
    expect(calculateValueFeeAmount({ priceCents: 5000, pricingUnit: 'per_day', maxDays: 5 }, 3)).toBe(15000)
    expect(calculateValueFeeAmount({ priceCents: 5000, pricingUnit: 'per_day', maxDays: 5 }, 5)).toBe(25000)
    expect(calculateValueFeeAmount({ priceCents: 5000, pricingUnit: 'per_day', maxDays: 5 }, 9)).toBe(25000)
    expect(calculateValueFeeAmount({ priceCents: 5000, pricingUnit: 'per_day', maxDays: null }, 9)).toBe(45000)
    expect(calculateValueFeeAmount({ priceCents: 5000, pricingUnit: 'per_person', maxDays: 5 }, 9)).toBe(45000)
  })
})
