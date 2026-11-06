import { describe, expect, it } from 'vitest'
import type { RentalFeeSnapshot } from '../src/lib/rental-contract.js'
import { calculateRentalDailyFeeExtension, isRentalFeeDiscountEligible } from '../src/services/rental-value-fee-pricing.js'

const frozen: RentalFeeSnapshot = {
  feeId: 'chair', code: 'chair', name: '露营座椅', feeType: 'additional_service',
  version: 1, pricingUnit: 'per_day', quantityUnit: 'item', priceCents: 2000, quantity: 2, maxQuantity: 4,
  maxDays: 5, billableQuantity: 6, amountCents: 12000, excludeFromCommission: true, 
}

describe('已冻结费用续租', () => {
  it('累计上限跨续租保留，达到上限后不再收费', () => {
    expect(calculateRentalDailyFeeExtension(frozen, 3, 6)).toEqual({ additionalBillableDays: 2, amountCents: 8000 })
    expect(calculateRentalDailyFeeExtension(frozen, 6, 8)).toEqual({ additionalBillableDays: 0, amountCents: 0 })
    expect(calculateRentalDailyFeeExtension({ ...frozen, maxDays: null }, 3, 6)).toEqual({ additionalBillableDays: 3, amountCents: 12000 })
    expect(calculateRentalDailyFeeExtension(frozen, 3, 3).amountCents).toBe(0)
    expect(frozen.priceCents).toBe(2000)
  })

  it('不是按日项目时续租不重复收取', () => {
    expect(calculateRentalDailyFeeExtension({ ...frozen, pricingUnit: 'per_order' }, 3, 6).amountCents).toBe(0)
  })

  it('拒绝倒退租期、非整数天数、非法单价数量和金额溢出', () => {
    expect(() => calculateRentalDailyFeeExtension(frozen, 6, 3)).toThrow(/无效/)
    for (const days of [-1, NaN, Infinity, 1.5]) expect(() => calculateRentalDailyFeeExtension(frozen, 3, days)).toThrow(/无效/)
    for (const priceCents of [-1, NaN, 1.2, Number.MAX_SAFE_INTEGER]) expect(() => calculateRentalDailyFeeExtension({ ...frozen, priceCents }, 3, 6)).toThrow(/无效/)
    for (const quantity of [0, -1, 1.5, NaN]) expect(() => calculateRentalDailyFeeExtension({ ...frozen, quantity }, 3, 6)).toThrow(/无效/)
    expect(() => calculateRentalDailyFeeExtension({ ...frozen, maxDays: 0 }, 3, 6)).toThrow(/无效/)
  })
})

describe('分润派生优惠资格', () => {
  it('普通参与才允许，特惠全部禁止', () => {
    expect(isRentalFeeDiscountEligible(false, 'ordinary')).toBe(true)
    expect(isRentalFeeDiscountEligible(true, 'ordinary')).toBe(false)
    expect(isRentalFeeDiscountEligible(true, 'special')).toBe(false)
    expect(isRentalFeeDiscountEligible(false, 'special')).toBe(false)
  })
})
