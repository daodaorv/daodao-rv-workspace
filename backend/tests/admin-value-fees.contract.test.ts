import { describe, expect, it } from 'vitest'
import { calculateValueFeeAmount, valueFeeCreateSchema, normalizeValueFeeCode, toValueFeePayload } from '../src/services/value-fee-service.js'

describe('统一增值费用目录契约', () => {
  it('normalizes a structured fee and generates a stable code when missing', () => {
    const parsed = valueFeeCreateSchema.parse({
      name: '门店服务费',
      businessLine: 'rental',
      feeType: 'basic_service',
      quantityUnit: null,
      pricingUnit: 'per_order',
      priceCents: 15000,
      maxQuantity: null,
      excludeFromCommission: true,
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

  it('accepts every rental fee group while keeping required selection independent', () => {
    const groups = ['basic_service', 'protection_service', 'value_added_service', 'other_service', 'accessory_package'] as const
    for (const group of groups) {
      const parsed = valueFeeCreateSchema.parse({
        name: `${group}费用`, businessLine: 'rental', feeType: group,
        quantityUnit: group === 'accessory_package' ? 'set' : null, pricingUnit: group === 'accessory_package' ? 'per_day' : 'per_order',
        priceCents: 100, maxQuantity: group === 'accessory_package' ? 3 : null,
        excludeFromCommission: true,
        scopeType: 'platform', scope: {}, required: group === 'protection_service', defaultSelected: false,
        maxDays: null, description: ''
      })
      expect(parsed.feeType).toBe(group)
      expect(parsed.required).toBe(group === 'protection_service')
    }
  })

  it('accepts commission exclusion without a separate reason and rejects removed fields', () => {
    const base = {
      name: '门店服务费', businessLine: 'rental', feeType: 'basic_service',
      quantityUnit: null, pricingUnit: 'per_order', priceCents: 100, maxQuantity: null,
      excludeFromCommission: false, scopeType: 'platform', scope: {}, required: false,
      defaultSelected: false, maxDays: null, description: ''
    }
    expect(valueFeeCreateSchema.parse(base).excludeFromCommission).toBe(false)
    expect(() => valueFeeCreateSchema.parse({ ...base, __REMOVED__: '旧属性' })).toThrow()
  })

  it('requires item/set when a rental quantity cap is configured and leaves non-rental classification optional', () => {
    const rental = {
      name: '露营座椅', businessLine: 'rental', feeType: 'accessory_package',
      pricingUnit: 'per_day', priceCents: 500, maxQuantity: 2, excludeFromCommission: true,
      scopeType: 'platform', scope: {}, required: false, defaultSelected: false, maxDays: null, description: ''
    }
    expect(() => valueFeeCreateSchema.parse(rental)).toThrow(/件或套/)
    expect(valueFeeCreateSchema.parse({ ...rental, quantityUnit: 'item' }).quantityUnit).toBe('item')
    expect(valueFeeCreateSchema.parse({ ...rental, businessLine: 'tour', quantityUnit: null, maxQuantity: null, excludeFromCommission: null }).businessLine).toBe('tour')
  })
})
