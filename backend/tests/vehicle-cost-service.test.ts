import { describe, expect, it } from 'vitest'
import { costPeriodsOverlap, vehicleCostSchema } from '../src/services/vehicle-cost-service.js'

const date = (day: number) => new Date(Date.UTC(2026, 8, day))
describe('车辆成本有效期与金额', () => {
  it('允许连续版本但拒绝重叠及无限有效期内的重复成本', () => {
    const initial = { effectiveFrom: date(1), effectiveTo: date(10) }
    expect(costPeriodsOverlap(initial, { effectiveFrom: date(10), effectiveTo: null })).toBe(false)
    expect(costPeriodsOverlap(initial, { effectiveFrom: date(9), effectiveTo: date(11) })).toBe(true)
    expect(costPeriodsOverlap({ ...initial, effectiveTo: null }, { effectiveFrom: date(20), effectiveTo: null })).toBe(true)
  })
  it('区分待补录与明确零成本，拒绝负数、小数分及逆序区间', () => {
    const input = { costType: 'rental_daily', amountCents: 0, effectiveFrom: date(1).toISOString(), source: '财务核算', remark: '批准零成本' }
    expect(vehicleCostSchema.parse(input).amountCents).toBe(0)
    for (const amountCents of [undefined, -1, 0.5, 2147483648]) {
      expect(vehicleCostSchema.safeParse({ ...input, amountCents }).success).toBe(false)
    }
    expect(vehicleCostSchema.safeParse({ ...input, effectiveTo: date(1).toISOString() }).success).toBe(false)
    expect(vehicleCostSchema.safeParse({ ...input, costType: 'consignment' }).success).toBe(false)
    expect(vehicleCostSchema.parse({ ...input, costType: 'consignment_settlement' }).costType).toBe('consignment_settlement')
  })
})
