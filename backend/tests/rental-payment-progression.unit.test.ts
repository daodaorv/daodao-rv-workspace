import { describe, expect, it } from 'vitest'
import { assertRentalPrimaryPaymentAllowed, rentalPaymentProgressionDecision } from '../src/services/rental-payment-progression-service.js'
import type { Prisma } from '@prisma/client'

const paid = { status: 'pending', inventoryDecisionStatus: 'confirmed', actualAmount: 100, payments: [{ amount: 40 }, { amount: 60 }], refunds: [] }
describe('付款推进资金与状态边界', () => {
  it.each(['confirmed', 'paid', 'ready', 'in_use', 'suspended', 'cancelled', 'unknown'])('不为 %s 创建新主付款', async status => {
    const tx = {
      $queryRaw: async () => [],
      order: { findUniqueOrThrow: async () => ({ status, inventoryDecisionStatus: 'confirmed' }) }
    } as unknown as Prisma.TransactionClient
    await expect(assertRentalPrimaryPaymentAllowed(tx, 'order-guard')).rejects.toThrow('当前订单状态不可支付')
  })
  it('组合支付按合计成功金额推进到待取车', () => {
    expect(rentalPaymentProgressionDecision(paid)).toMatchObject({ eligible: true, fullyPaid: true, nextStatus: 'ready' })
  })
  it('付款先于库存确认时保持待确认', () => {
    expect(rentalPaymentProgressionDecision({ ...paid, inventoryDecisionStatus: 'pending' })).toMatchObject({ eligible: true, nextStatus: 'paid' })
  })
  it.each(['cancelled', 'completed', 'refunded', 'suspended', 'in_use', 'unknown'])('不恢复 %s 订单', status => {
    expect(rentalPaymentProgressionDecision({ ...paid, status }).eligible).toBe(false)
  })
  it.each(['pending', 'approved', 'submitting', 'processing'])('退款 %s 占用时拒绝推进', status => {
    expect(rentalPaymentProgressionDecision({ ...paid, refunds: [{ status, amount: 1 }] }).eligible).toBe(false)
  })
  it('成功退款从实付中扣除，不能用退款前金额确认库存', () => {
    expect(rentalPaymentProgressionDecision({ ...paid, refunds: [{ status: 'succeeded', amount: 1 }] })).toMatchObject({ eligible: false, fullyPaid: false })
  })
  it('补足成功退款后的净款可以推进，失败退款不占用', () => {
    expect(rentalPaymentProgressionDecision({ ...paid, payments: [{ amount: 150 }], refunds: [{ status: 'succeeded', amount: 50 }, { status: 'failed', amount: 50 }] }).eligible).toBe(true)
  })
  it('合法零应付订单无需伪造支付记录，在库存确认后可履约', () => {
    expect(rentalPaymentProgressionDecision({ ...paid, actualAmount: 0, payments: [], pricingSnapshot: { couponDiscountCents: 100, dailyRentalRedeemedDays: 0 } })).toMatchObject({ eligible: true, fullyPaid: true, nextStatus: 'ready' })
  })
  it('缺失定价快照的零金额订单失败关闭', () => {
    expect(rentalPaymentProgressionDecision({ ...paid, actualAmount: 0, payments: [] }).eligible).toBe(false)
  })
})
