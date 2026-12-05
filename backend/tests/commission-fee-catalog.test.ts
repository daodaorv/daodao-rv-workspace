import { describe, expect, it } from 'vitest'
import { isCommissionFeeTypeAllowed, listCommissionFeeCatalog } from '../src/services/commission-fee-catalog.js'

describe('commission fee catalog', () => {
  it('provides a stable standard catalog for every supported product line', () => {
    for (const resourceType of ['vehicle', 'campsite', 'tour', 'service'] as const) {
      const items = listCommissionFeeCatalog(resourceType)
      expect(items.length).toBeGreaterThan(0)
      expect(new Set(items.map(item => item.feeType)).size).toBe(items.length)
      expect(items.every(item => item.name.length > 0 && item.description.length > 0)).toBe(true)
    }
  })

  it('keeps the allow-list isolated by product line', () => {
    expect(isCommissionFeeTypeAllowed('vehicle', 'rental_fee')).toBe(true)
    expect(isCommissionFeeTypeAllowed('campsite', 'site_fee')).toBe(true)
    expect(isCommissionFeeTypeAllowed('tour', 'adult_fee')).toBe(true)
    expect(isCommissionFeeTypeAllowed('service', 'executor_fee')).toBe(true)
    expect(isCommissionFeeTypeAllowed('vehicle', 'site_fee')).toBe(false)
    expect(isCommissionFeeTypeAllowed('service', 'private_cost')).toBe(false)
  })
})

it('publishes configurable rental fee markers', () => {
  const items = listCommissionFeeCatalog('vehicle')
  expect(items.find(item => item.feeType === 'rental_fee')).toMatchObject({ locked: false, excludeFromCommission: false })
  for (const feeType of ['insurance_fee', 'store_service_fee', 'cross_store_return_fee', 'handover_fee', 'parking_fee']) {
    expect(items.find(item => item.feeType === feeType)).toMatchObject({ locked: false, excludeFromCommission: false })
  }
})
