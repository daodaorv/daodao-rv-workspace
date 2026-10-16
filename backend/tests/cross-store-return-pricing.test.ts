import { describe, expect, it } from 'vitest'
import {
  calculateCrossStoreReturnFee,
  haversineDistanceKm,
  parseCrossStoreReturnRule
} from '../src/services/cross-store-return-pricing.js'

describe('cross-store return pricing', () => {
  it('parses structured platform rule and charges only distance beyond the free distance', () => {
    const rule = parseCrossStoreReturnRule({
      priceCents: 5000,
      version: 3,
      pricingUnit: 'per_km',
      scope: { baseFeeCents: 2000, freeDistanceKm: 10, perKmFeeCents: 300, roundingKm: 1 }
    })

    expect(calculateCrossStoreReturnFee(rule, 12.4)).toEqual({
      amountCents: 2900,
      billableDistanceKm: 3,
      distanceKm: 12.4
    })
  })

  it('does not add distance charges for fixed per-order rules', () => {
    const rule = parseCrossStoreReturnRule({
      priceCents: 5000,
      version: 3,
      pricingUnit: 'per_order',
      scope: { baseFeeCents: 5000, freeDistanceKm: 0, perKmFeeCents: 700, roundingKm: 1 }
    })

    expect(calculateCrossStoreReturnFee(rule, 12)).toEqual({
      amountCents: 5000,
      billableDistanceKm: 0,
      distanceKm: 12
    })
  })

  it('rejects malformed rules and uses a stable great-circle distance', () => {
    expect(() => parseCrossStoreReturnRule({ priceCents: 100, version: 1, pricingUnit: 'per_km', scope: {} })).toThrow('异地还车费用规则不完整')
    expect(haversineDistanceKm({ latitude: 30, longitude: 120 }, { latitude: 30, longitude: 120 })).toBe(0)
  })
})
