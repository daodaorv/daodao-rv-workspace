import { describe, expect, it, vi } from 'vitest'
import type { Prisma } from '@prisma/client'
import { calculateSpecialOfferReturnSettlement, calculateSpecialOfferCancellation, finalizeSpecialOfferReturn } from '../src/services/special-offer-settlement.js'
import { allocateRentalGuaranteeDeduction, calculateRentalCancellationSettlement, canLockRentalInventory, getRentalDeadline, isRentalDeadlineExpired } from '../src/services/rental-order-rules.js'

describe('租赁库存和支付双条件', () => {
  it('押金全退、优惠后费用按比例退款，优惠权益独立返还', () => {
    expect(calculateRentalCancellationSettlement({
      pickupTime: new Date('2026-12-10T12:00:00.000Z'),
      now: new Date('2026-12-04T11:00:00.000Z'),
      feeItems: [
        { id: 'deposit', category: 'deposit', amountCents: 20000 },
        { id: 'rental', category: 'rate_refundable', amountCents: 80000 },
        { id: 'insurance', category: 'rate_refundable', amountCents: 10000 }
      ],
      paidAmountCents: 110000,
      benefits: [{ benefitType: 'coupon', sourceId: 'coupon-1', amountCents: 20000, quantity: 1 }]
    })).toMatchObject({ lossRate: 0.3, refundableRate: 0.7, depositAmountCents: 20000, lossAmountCents: 27000, benefitRefundAmountCents: 20000, cashRefundAmountCents: 83000 })
  })

  it.each([
    [120, 0.3],
    [72, 0.4],
    [24, 0.7],
    [23.999, 1]
  ])('取消时剩余 %s 小时使用包含边界的合同比例', (hours, lossRate) => {
    const now = new Date('2026-12-04T12:00:00.000Z')
    const pickupTime = new Date(now.getTime() + hours * 3_600_000)
    expect(calculateRentalCancellationSettlement({ pickupTime, now, feeItems: [{ id: 'rental', category: 'rate_refundable', amountCents: 100000 }], paidAmountCents: 100000 }).lossRate).toBe(lossRate)
  })

  it.each([
    [120, 0.3],
    [72, 0.4],
    [24, 0.7]
  ])('合同边界 %s 小时按对应阶梯', (hours, lossRate) => {
    const pickupTime = new Date('2026-12-10T12:00:00.000Z')
    const now = new Date(pickupTime.getTime() - hours * 3_600_000)
    expect(calculateRentalCancellationSettlement({ pickupTime, now, feeItems: [{ id: 'rental', category: 'rate_refundable', amountCents: 100000 }], paidAmountCents: 100000 }).lossRate).toBe(lossRate)
  })

  it('必须确认库存、支付成功且足额才锁定', () => {
    for (const inventoryDecisionStatus of ['pending', 'confirmed', 'rejected', 'change_review'] as const) {
      for (const paymentStatus of ['unpaid', 'paid', 'refund_pending', 'refunded'] as const) {
        for (const fullyPaid of [false, true]) {
          expect(canLockRentalInventory({ inventoryDecisionStatus, paymentStatus, fullyPaid }))
            .toBe(inventoryDecisionStatus === 'confirmed' && paymentStatus === 'paid' && fullyPaid)
        }
      }
    }
  })
})

describe('租赁截止时间', () => {
  it.each([
    ['initial_payment', 30 * 60_000],
    ['transfer_review', 4 * 60 * 60_000],
    ['inventory_confirmation', 4 * 60 * 60_000],
    ['handover_addition', 30 * 60_000]
  ] as const)('%s从对应业务起点计算，截止即到期', (kind, duration) => {
    const start = Date.UTC(2026, 10, 2, 10)
    const deadline = getRentalDeadline(kind, start)
    expect(deadline).toBe(start + duration)
    expect(isRentalDeadlineExpired(deadline, deadline - 1)).toBe(false)
    expect(isRentalDeadlineExpired(deadline, deadline)).toBe(true)
    expect(isRentalDeadlineExpired(deadline, deadline + 1)).toBe(true)
  })

  it.each([NaN, Infinity, -1, 0.5, Number.MAX_SAFE_INTEGER])('拒绝无效时间 %s', time => {
    expect(() => getRentalDeadline('initial_payment', time)).toThrow()
    if (time !== Number.MAX_SAFE_INTEGER) {
      expect(() => isRentalDeadlineExpired(time, 0)).toThrow()
      expect(() => isRentalDeadlineExpired(0, time)).toThrow()
    }
  })
})

describe('异常费用保证金分配', () => {
  it('车辆保证金优先，违章保证金其次，不足部分生成补款', () => {
    expect(allocateRentalGuaranteeDeduction(8000, [
      { guaranteeType: 'violation_deposit', availableAmount: 5000 },
      { guaranteeType: 'rental_deposit', availableAmount: 3000 }
    ])).toEqual({
      allocations: [
        { guaranteeType: 'rental_deposit', amount: 3000 },
        { guaranteeType: 'violation_deposit', amount: 5000 }
      ],
      topUpAmount: 0
    })
    expect(allocateRentalGuaranteeDeduction(10000, [
      { guaranteeType: 'rental_deposit', availableAmount: 3000 },
      { guaranteeType: 'violation_deposit', availableAmount: 5000 }
    ]).topUpAmount).toBe(2000)
  })
})

describe('特惠租赁结算', () => {
  it('错还只抵扣租金，两程异地费与运输单列', () => {
    expect(calculateSpecialOfferReturnSettlement({ rentalCents: 180000, paidPackageCents: 120000, scheduledRouteCents: 30000, wrongRouteCents: 40000, transportCents: 50000 })).toMatchObject({ rentalCreditCents: 120000, amountDueCents: 180000 })
    expect(calculateSpecialOfferReturnSettlement({ rentalCents: 10000, paidPackageCents: 120000, scheduledRouteCents: 30000, wrongRouteCents: 0, transportCents: 0 })).toMatchObject({ rentalCreditCents: 10000, amountDueCents: 30000 })
  })
  it('四天套餐券后取消只留实付部分，错还兼逾期只抵扣一次', () => {
    const paid = 188000 - 8000
    expect(calculateSpecialOfferCancellation(paid, paid + 15000, true)).toEqual({ retainedCents: 180000, refundCents: 15000 })
    expect(calculateSpecialOfferCancellation(paid, 50000, true)).toEqual({ retainedCents: 50000, refundCents: 0 })
    expect(calculateSpecialOfferReturnSettlement({ rentalCents: 250000, paidPackageCents: paid, scheduledRouteCents: 12000,
      wrongRouteCents: 15000, transportCents: 6000 })).toMatchObject({ rentalCreditCents: 180000, amountDueCents: 103000 })
  })
  it('区分客户取消、平台取消和未支付', () => {
    expect(calculateSpecialOfferCancellation(120000, 135000, true)).toEqual({ retainedCents: 120000, refundCents: 15000 })
    expect(calculateSpecialOfferCancellation(120000, 135000, false)).toEqual({ retainedCents: 0, refundCents: 135000 })
    expect(calculateSpecialOfferCancellation(120000, 0, true)).toEqual({ retainedCents: 0, refundCents: 0 })
  })
  it('仅逾期全程重算，使用冻结的分段日租规则并保留逐日明细', async () => {
    const pickupTime = new Date('2026-12-01T10:00:00+08:00')
    const returnTime = new Date('2026-12-04T10:00:00+08:00')
    const rentalRules = [
      { id: 'vehicle-adjustment', version: 3, kind: 'vehicle_add', amountCents: 0, vehicleId: 'vehicle' },
      { id: 'ordinary-price', version: 2, kind: 'replacement', amountCents: 60000, storeId: 'pickup', brandModelProfileId: 'model', endDate: '2026-12-03' },
      { id: 'holiday-price', version: 4, kind: 'replacement', amountCents: 80000, storeId: 'pickup', brandModelProfileId: 'model', startDate: '2026-12-04' }
    ]
    const order: { pickupTime: Date; returnTime: Date; returnStoreId: string; specialOfferId: string; pricingSnapshot: unknown } = {
      pickupTime, returnTime, returnStoreId: 'return', specialOfferId: 'offer',
      pricingSnapshot: { specialOffer: { packageFeeCents: 120000, packagePaidCents: 120000, originalRouteFeeCents: 30000,
        ordinaryPricingBasis: { vehicleId: 'vehicle', brandModelProfileId: 'model', cityId: 'city', cityName: '北京', storeId: 'pickup', basePriceCents: 60000, rules: rentalRules } } }
    }
    const update = vi.fn()
    const create = vi.fn(async () => ({ id: 'charge' }))
    const tx = {
      $queryRaw: vi.fn(async () => [order]),
      order: { update },
      fulfillmentTask: { findFirst: vi.fn(async () => ({ completedAt: pickupTime })) },
      payment: { aggregate: vi.fn(async () => ({ _sum: { amount: 120000 } })) },
      paymentRefund: { aggregate: vi.fn(async () => ({ _sum: { amount: null } })) },
      rentalAdditionalCharge: { create }
    } as unknown as Prisma.TransactionClient
    await expect(finalizeSpecialOfferReturn(tx, 'order', returnTime)).resolves.toBeUndefined()
    expect(create).not.toHaveBeenCalled()
    const overdue = new Date('2026-12-04T15:00:00+08:00')
    await expect(finalizeSpecialOfferReturn(tx, 'order', overdue)).resolves.toBe('charge')
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ amount: 170000 }) })
    const repriced = update.mock.calls[0]![0].data.pricingSnapshot
    expect(repriced.specialOfferReturnSettlement).toMatchObject({ reason: 'overdue', actualReturnStoreId: 'return', rentalCents: 260000, rentalCreditCents: 120000,
      rentalQuote: { days: [
        { date: '2026-12-01', finalDailyPriceCents: 60000 },
        { date: '2026-12-02', finalDailyPriceCents: 60000 },
        { date: '2026-12-03', finalDailyPriceCents: 60000 },
        { date: '2026-12-04', finalDailyPriceCents: 80000, ruleSnapshots: [{ id: 'holiday-price', version: 4 }, { id: 'vehicle-adjustment', version: 3 }] }
      ] } })
    order.pricingSnapshot = repriced
    await expect(finalizeSpecialOfferReturn(tx, 'order', overdue)).resolves.toBe('charge')
    expect(create).toHaveBeenCalledTimes(1)

    const wrongReturn = { actualReturnStoreId: 'wrong', actualReturnedAt: returnTime.toISOString(), wrongRouteCents: 40000, transportCents: 50000 }
    order.pricingSnapshot = { specialOffer: repriced.specialOffer, specialOfferWrongReturn: wrongReturn }
    await expect(finalizeSpecialOfferReturn(tx, 'order', overdue)).rejects.toThrow('错还车辆尚未调回指定还车门店')
    order.pricingSnapshot = { specialOffer: repriced.specialOffer, specialOfferWrongReturn: { ...wrongReturn, transferCompletedAt: overdue.toISOString() } }
    await expect(finalizeSpecialOfferReturn(tx, 'order', overdue)).resolves.toBe('charge')
    expect(update.mock.calls[1]![0].data.pricingSnapshot.specialOfferReturnSettlement).toMatchObject({
      reason: 'wrong_store', rentalCents: 180000, scheduledRouteCents: 30000, wrongRouteCents: 40000,
      transportCents: 50000, amountDueCents: 180000, actualReturnedAt: returnTime.toISOString(), actualReturnStoreId: 'wrong'
    })
  })
})
