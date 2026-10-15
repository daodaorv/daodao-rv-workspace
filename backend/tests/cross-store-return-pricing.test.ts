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
      scope: { baseFeeCents: 2000, freeDistanceKm: 10, perKmFeeCents: 300, roundingKm: 1 }
    })

    expect(calculateCrossStoreReturnFee(rule, 12.4)).toEqual({
      amountCents: 2900,
      billableDistanceKm: 3,
      distanceKm: 12.4
    })
  })

  it('rejects malformed rules and uses a stable great-circle distance', () => {
    expect(() => parseCrossStoreReturnRule({ priceCents: 100, version: 1, scope: {} })).toThrow('异地还车费用规则不完整')
    expect(haversineDistanceKm({ latitude: 30, longitude: 120 }, { latitude: 30, longitude: 120 })).toBe(0)
  })
})
