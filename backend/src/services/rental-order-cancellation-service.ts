import type { Prisma, PrismaClient } from '@prisma/client'
import { buildRentalCancellationFeeItems, calculateRentalCancellationSettlement } from './rental-order-rules.js'
import { queueCancelledOrderGuaranteeRefunds } from './unified-business-payment-service.js'
import { releaseCouponForCancelledOrder } from './coupon-service.js'
import { restoreMembershipEntitlementForRentalCancellation } from './membership-service.js'
import { cancelOpenPickupTasksForOrder } from './order-fulfillment-service.js'
import { customAlphabet } from 'nanoid'
import { createBusinessHttpError } from '../lib/http-error.js'

const refundNo = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 10)
export type RentalCancellationSource = 'customer' | 'admin' | 'timeout' | 'contract_refusal' | 'pickup_refusal' | 'inventory_refusal'
type RentalCancellationInput = { orderId: string; actorId: string; reason: string; source: RentalCancellationSource; allowStatuses?: string[]; adminStoreId?: string | null; now?: Date }

export async function cancelRentalOrder(
  db: PrismaClient,
  input: RentalCancellationInput
) {
  return db.$transaction(tx => cancelRentalOrderInTransaction(tx, input))
}

export async function cancelRentalOrderInTransaction(tx: Prisma.TransactionClient, input: RentalCancellationInput) {
  const allowStatuses = input.allowStatuses ?? ['pending', 'paid', 'confirmed', 'ready']
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${input.orderId} FOR UPDATE`
    const order = await tx.order.findUnique({ where: { id: input.orderId }, include: { payments: { where: { status: 'success' }, include: { refunds: true } } } })
    if (!order) throw createBusinessHttpError(404, '订单不存在')
    if (input.adminStoreId !== undefined && (!input.adminStoreId || ![order.pickupStoreId, order.returnStoreId].includes(input.adminStoreId))) {
      throw createBusinessHttpError(404, '订单不存在')
    }
    const existing = await tx.orderCancellationSettlement.findUnique({ where: { orderId: order.id }, include: { benefitRefunds: true, paymentRefunds: true } })
    if (existing) return { order, settlement: existing, created: false }
    if (order.status === 'cancelled') return { order, settlement: null, created: false }
    if (!allowStatuses.includes(order.status)) throw createBusinessHttpError(409, '当前订单状态不可取消')
    const now = input.now ?? new Date()
    const snapshot = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot) ? order.pricingSnapshot as { couponDiscount?: number; couponDiscountCents?: number; dailyRentalRedeemedDays?: number; membershipBenefits?: Array<{ entitlementId?: string; quantity?: number; amountCents?: number; state?: 'reserved'|'consumed'|'released' }> } : null
    const membershipBenefits = (snapshot?.membershipBenefits ?? []).filter(benefit => benefit.entitlementId && benefit.quantity && benefit.state !== 'released')
    const refundable = await Promise.all(order.payments.map(async payment => {
      const reserved = await tx.paymentRefund.aggregate({ where: { paymentId: payment.id, status: { in: ['pending', 'approved', 'processing', 'succeeded'] } }, _sum: { amount: true } })
      return { payment, amount: Math.max(0, payment.amount - (reserved._sum.amount ?? 0)) }
    }))
    const paidAmountCents = refundable.reduce((sum, item) => sum + item.amount, 0)
    const calculated = paidAmountCents || order.couponId || membershipBenefits.length
      ? calculateRentalCancellationSettlement({ pickupTime: order.pickupTime, now, paidAmountCents, feeItems: buildRentalCancellationFeeItems({ commissionFeeSnapshot: order.commissionFeeSnapshot, depositAmountCents: 0, couponDiscountCents: snapshot?.couponDiscountCents ?? snapshot?.couponDiscount }) })
      : null
    const settlementCalc = calculated && input.source === 'inventory_refusal'
      ? { ...calculated, lossRate: 0, lossAmountCents: 0, cashRefundAmountCents: paidAmountCents }
      : calculated
    const settlement = settlementCalc ? await tx.orderCancellationSettlement.create({ data: {
      orderId: order.id, cancelledAt: now, actorId: input.actorId, reason: input.reason,
      depositAmount: settlementCalc.depositAmountCents, rateRefundableFeeAmount: settlementCalc.rateRefundableFeeAmountCents,
      discountAmount: snapshot?.couponDiscountCents ?? snapshot?.couponDiscount ?? 0, cashPaidAmount: paidAmountCents,
      lossBasisPoints: Math.round(settlementCalc.lossRate * 10000), lossAmount: settlementCalc.lossAmountCents, netPaidAmount: paidAmountCents,
      reservedRefundAmount: settlementCalc.cashRefundAmountCents, initialRefundAmount: settlementCalc.cashRefundAmountCents, cashRefundAmount: settlementCalc.cashRefundAmountCents,
      benefitRefundAmount: settlementCalc.benefitRefundAmountCents, benefitRefundStatus: order.couponId || membershipBenefits.length ? 'completed' : 'none',
      cashRefundStatus: settlementCalc.cashRefundAmountCents > 0 ? 'pending' : 'completed', settlementStatus: settlementCalc.cashRefundAmountCents > 0 ? 'pending' : 'completed',
      idempotencyKey: `rental-cancel:${order.id}`
    } }) : null
    const cancelledOrder = await tx.order.update({ where: { id: order.id }, data: { status: 'cancelled', inventoryDecisionStatus: 'rejected', inventoryDecisionReason: input.reason,
      ...(input.source === 'inventory_refusal' ? { inventoryDecisionAt: now, inventoryDecisionById: input.actorId } : {}) } })
    await tx.vehicleLock.updateMany({ where: { orderNo: order.orderNo, releasedAt: null }, data: { releasedAt: now } })
    const cancelledPickupTasks = await cancelOpenPickupTasksForOrder(tx, { orderId: order.id, operatorId: input.actorId, note: input.reason })
    await queueCancelledOrderGuaranteeRefunds(tx, order.id)
    if (order.couponId) {
      await releaseCouponForCancelledOrder(tx, { orderId: order.id, couponId: order.couponId, days: snapshot?.dailyRentalRedeemedDays ?? 0 })
      if (settlement) await tx.rentalBenefitRefund.create({ data: { settlementId: settlement.id, orderId: order.id, accountId: order.accountId, benefitType: 'coupon', sourceId: order.couponId, amount: settlementCalc?.benefitRefundAmountCents ?? 0, quantity: snapshot?.dailyRentalRedeemedDays ?? 0, status: 'completed', idempotencyKey: `rental-benefit-refund:${order.id}:coupon`, completedAt: now } })
    }
    for (const benefit of membershipBenefits) {
      if (!settlement || !benefit.entitlementId || !benefit.quantity || benefit.state === 'released') continue
      await restoreMembershipEntitlementForRentalCancellation(tx, { entitlementId: benefit.entitlementId, accountId: order.accountId, quantity: benefit.quantity, state: benefit.state, reason: '租赁订单取消返还会员权益', operatorId: input.actorId, orderId: order.id })
      await tx.rentalBenefitRefund.create({ data: { settlementId: settlement.id, orderId: order.id, accountId: order.accountId, benefitType: 'membership_entitlement', sourceId: benefit.entitlementId, amount: benefit.amountCents ?? 0, quantity: benefit.quantity, status: 'completed', idempotencyKey: `rental-benefit-refund:${order.id}:membership:${benefit.entitlementId}`, completedAt: now } })
    }
    if (settlementCalc && settlementCalc.cashRefundAmountCents > 0) {
      let remaining = settlementCalc.cashRefundAmountCents
      for (const item of refundable) {
        const amount = Math.min(remaining, item.amount); if (!amount) continue
        await tx.paymentRefund.create({ data: { refundNo: `RF${Date.now()}${refundNo()}`, paymentId: item.payment.id, paymentNo: item.payment.paymentNo, orderId: order.id, orderNo: order.orderNo, accountId: order.accountId, amount, settlementId: settlement?.id, reason: input.reason, status: 'pending' } })
        remaining -= amount
      }
    }
    await tx.orderStatusLog.create({ data: { orderId: order.id, status: 'cancelled', message: input.reason } })
    return { order: { ...order, ...cancelledOrder }, settlement, created: true, cancelledPickupTaskCount: cancelledPickupTasks.count }
}
