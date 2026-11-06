import { describe, expect, it } from 'vitest'
import { isAdminValueFeeApplicable } from '../src/services/value-fee-service.js'

describe('费用目录管理范围', () => {
  const base = { status: 'active', businessLine: 'rental', scopeType: 'store', scope: { storeIds: ['store-a'] } } as any
  it('allows platform administrators and matching store only', () => {
    expect(isAdminValueFeeApplicable(base, { scopeType: 'platform', storeId: null })).toBe(true)
    expect(isAdminValueFeeApplicable(base, { scopeType: 'store', storeId: 'store-a' })).toBe(true)
    expect(isAdminValueFeeApplicable(base, { scopeType: 'store', storeId: 'store-b' })).toBe(false)
  })
  it('matches resource scopes by type and id', () => {
    const fee = { ...base, scopeType: 'resource', scope: { resourceType: 'vehicle', resourceIds: ['vehicle-a'] } }
    expect(isAdminValueFeeApplicable(fee, { scopeType: 'store', storeId: 'store-a', resourceType: 'vehicle', resourceId: 'vehicle-a' })).toBe(true)
    expect(isAdminValueFeeApplicable(fee, { scopeType: 'store', storeId: 'store-a', resourceType: 'vehicle', resourceId: 'vehicle-b' })).toBe(false)
  })
})
