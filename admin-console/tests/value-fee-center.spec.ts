import { describe, expect, it } from 'vitest'
import { buildValueFeeQuery, normalizeValueFeeDraft, pricingUnitLabel, feeTypeLabel, valueFeePriceLabel } from '../src/modules/value-fees/value-fee-page-logic'

describe('增值费用中心页面契约', () => {
  it('omits empty filters and preserves structured scope', () => {
    expect(buildValueFeeQuery({ keyword: '', businessLine: 'rental', status: 'all', page: 1, pageSize: 20 })).toBe('?businessLine=rental&page=1&pageSize=20')
    expect(normalizeValueFeeDraft({ name: ' 门店服务费 ', businessLine: 'rental', feeType: 'store_service', pricingUnit: 'per_order', priceYuan: 150, scopeType: 'store', scope: { storeIds: ['s1'] } })).toMatchObject({ name: '门店服务费', priceCents: 15000, scope: { storeIds: ['s1'] } })
  })

  it('uses Chinese labels for every supported pricing unit', () => {
    expect(pricingUnitLabel('per_order')).toBe('元/单')
    expect(pricingUnitLabel('per_day')).toBe('元/日')
    expect(pricingUnitLabel('per_km')).toBe('元/公里')
    expect(pricingUnitLabel('per_person')).toBe('元/人')
    expect(pricingUnitLabel('fixed')).toBe('元/次')
  })

  it('shows Chinese fee categories without rewriting stored codes', () => {
    expect(feeTypeLabel('protection_service')).toBe('保障服务')
    expect(feeTypeLabel('basic_service')).toBe('门店服务')
    expect(feeTypeLabel('unclassified')).toBe('待确认类型（unclassified）')
    expect(normalizeValueFeeDraft({ name: '保障服务', businessLine: 'rental', feeType: 'protection_service', pricingUnit: 'per_order', priceYuan: 50, scopeType: 'platform', scope: {} }).feeType).toBe('protection_service')
  })

  it('summarizes optional daily caps and never applies them to other units', () => {
    expect(valueFeePriceLabel({ priceCents: 5000, pricingUnit: 'per_day', maxDays: 5 })).toBe('50元/日，5日封顶（最高250元）')
    expect(valueFeePriceLabel({ priceCents: 125, pricingUnit: 'per_day', maxDays: null })).toBe('1.25元/日，不封顶')
    expect(valueFeePriceLabel({ priceCents: 5000, pricingUnit: 'per_order', maxDays: 5 })).toBe('50元/单')
    const common = { name: '费用', businessLine: 'rental', feeType: 'service', priceYuan: 50, scopeType: 'platform', scope: {}, maxDays: 5 }
    expect(normalizeValueFeeDraft({ ...common, pricingUnit: 'per_order' }).maxDays).toBeNull()
    expect(normalizeValueFeeDraft({ ...common, pricingUnit: 'per_day' }).maxDays).toBe(5)
  })
})
