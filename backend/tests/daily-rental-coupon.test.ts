import { describe, expect, it } from 'vitest'
import { calculateDailyRentalRedemption } from '../src/services/daily-rental-coupon.js'

describe('日租抵用券计价', () => {
  it('每张抵扣一个计费日，按租期先后抵扣当日租金', () => {
    expect(calculateDailyRentalRedemption([30000, 50000, 40000], 2)).toEqual({ redeemedDays: 2, discountCents: 80000, remainingRentalCents: 40000 })
  })
  it('多余券不消耗，无券不减免', () => {
    expect(calculateDailyRentalRedemption([30000], 3).redeemedDays).toBe(1)
    expect(calculateDailyRentalRedemption([30000], 0).discountCents).toBe(0)
  })
  it('拒绝小数天数和非法金额', () => {
    expect(() => calculateDailyRentalRedemption([30000], 1.5)).toThrow()
    expect(() => calculateDailyRentalRedemption([-1], 1)).toThrow()
  })
})
