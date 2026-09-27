import { describe, expect, it } from 'vitest'
import { buildValueFeeQuery, normalizeValueFeeDraft, pricingUnitLabel } from '../src/modules/value-fees/value-fee-page-logic'

describe('增值费用中心页面契约', () => {
  it('omits empty filters and preserves structured scope', () => {
    expect(buildValueFeeQuery({ keyword: '', businessLine: 'rental', status: 'all', page: 1, pageSize: 20 })).toBe('?businessLine=rental&page=1&pageSize=20')
    expect(normalizeValueFeeDraft({ name: ' 门店服务费 ', businessLine: 'rental', feeType: 'store_service', pricingUnit: 'per_order', priceYuan: 150, scopeType: 'store', scope: { storeIds: ['s1'] } })).toMatchObject({ name: '门店服务费', priceCents: 15000, scope: { storeIds: ['s1'] } })
  })

  it('uses Chinese labels for every supported pricing unit', () => {
    expect(pricingUnitLabel('per_order')).toBe('每单')
    expect(pricingUnitLabel('per_day')).toBe('每天')
    expect(pricingUnitLabel('per_km')).toBe('每公里')
    expect(pricingUnitLabel('per_person')).toBe('每人')
    expect(pricingUnitLabel('fixed')).toBe('固定金额')
  })
})
