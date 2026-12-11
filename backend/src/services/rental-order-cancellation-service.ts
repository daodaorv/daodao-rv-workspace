import type { Prisma, PrismaClient } from '@prisma/client'
import { buildRentalCancellationFeeItems, calculateRentalCancellationSettlement } from './rental-order-rules.js'
import { queueCancelledOrderGuaranteeRefunds } from './unified-business-payment-service.js'
import { releaseCouponForCancelledOrder } from './coupon-service.js'
import { restoreMembershipEntitlementForRentalCancellation } from './membership-service.js'
import { cancelOpenPickupTasksForOrder } from './order-fulfillment-service.js'
import { notifyHandoffStore } from './handoff-store-notification.js'
import { customAlphabet } from 'nanoid'
import { createBusinessHttpError } from '../lib/http-error.js'
import { calculateSpecialOfferCancellation, specialOfferOrderSnapshot } from './special-offer-settlement.js'

const refundNo = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 10)
export type RentalCancellationSource = 'customer' | 'admin' | 'timeout' | 'contract_refusal' | 'pickup_refusal' | 'inventory_refusal'
type RentalCancellationInput = { orderId: string; actorId: string; reason: string; source: RentalCancellationSource; allowStatuses?: string[]; adminStoreId?: string | null; now?: Date; authorizeRefund?: () => Promise<void> }
const cancellableStatuses = ['pending', 'paid', 'confirmed', 'ready']
const openRefundStatuses = ['pending', 'approved', 'submitting', 'processing']

export async function requestRentalOrderCancellation(db: PrismaClient, input: { orderId: string; actorId: string; reason: string }) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${input.orderId} FOR UPDATE`
    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: { payments: { where: { status: 'success' }, take: 1, select: { id: true } } }
    })
    if (!order || order.accountId !== input.actorId) throw createBusinessHttpError(404, '订单不存在')
    if (order.status === 'cancelled' || order.cancellationRequestStatus === 'pending') return order
    if (!cancellableStatuses.includes(order.status)) throw createBusinessHttpError(409, '当前订单状态不可取消')
    const paidGuarantee = await tx.orderGuaranteeLedger.findFirst({
      where: { orderId: order.id, status: 'frozen' }, select: { id: true }
    })
    if (!order.payments.length && !paidGuarantee) {
      return (await cancelRentalOrderInTransaction(tx, { ...input, source: 'customer' })).order
    }
    const requestedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        cancellationRequestStatus: 'pending', cancellationRequestedAt: new Date(), cancellationRequestReason: input.reason,
        cancellationReviewedAt: null, cancellationReviewedById: null, cancellationReviewReason: null
      }
    })
    await tx.orderStatusLog.create({ data: { orderId: order.id, status: order.status, message: '客户申请取消订单，等待审核' } })
    return requestedOrder
  })
}

export async function rejectRentalOrderCancellation(
  db: PrismaClient,
  input: { orderId: string; actorId: string; reason: string; adminStoreId?: string | null }
) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${input.orderId} FOR UPDATE`
    const order = await tx.order.findUnique({ where: { id: input.orderId } })
    if (!order || (input.adminStoreId !== undefined && (!input.adminStoreId || ![order.pickupStoreId, order.returnStoreId].includes(input.adminStoreId)))) {
      throw createBusinessHttpError(404, '订单不存在')
    }
    if (order.cancellationRequestStatus !== 'pending' || !cancellableStatuses.includes(order.status)) {
      throw createBusinessHttpError(409, '订单没有待审核的取消申请')
    }
    const rejected = await tx.order.update({
      where: { id: order.id },
      data: {
        cancellationRequestStatus: 'rejected', cancellationReviewedAt: new Date(),
        cancellationReviewedById: input.actorId, cancellationReviewReason: input.reason
      }
    })
    await tx.orderStatusLog.create({ data: { orderId: order.id, status: order.status, message: '取消申请未通过，订单继续履约' } })
    return rejected
  })
}

export async function cancelRentalOrder(
  db: PrismaClient,
  input: RentalCancellationInput
) {
  return db.$transaction(tx => cancelRentalOrderInTransaction(tx, input))
}

export async function cancelRentalOrderInTransaction(tx: Prisma.TransactionClient, input: RentalCancellationInput) {
  const allowStatuses = input.allowStatuses ?? cancellableStatuses
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${input.orderId} FOR UPDATE`
    const order = await tx.order.findUnique({ where: { id: input.orderId }, include: { payments: { where: { status: 'success' }, include: { refunds: true } } } })
    if (!order) throw createBusinessHttpError(404, '订单不存在')
    if (input.adminStoreId !== undefined && (!input.adminStoreId || ![order.pickupStoreId, order.returnStoreId].includes(input.adminStoreId))) {
      throw createBusinessHttpError(404, '订单不存在')
    }
    const existing = await tx.orderCancellationSettlement.findUnique({ where: { orderId: order.id }, include: { benefitRefunds: true, paymentRefunds: true } })
    if (existing) {
      if (existing.cashRefundAmount > 0) await input.authorizeRefund?.()
      return { order, settlement: existing, created: false }
    }
    if (order.status === 'cancelled') return { order, settlement: null, created: false }
    if (!allowStatuses.includes(order.status)) throw createBusinessHttpError(409, '当前订单状态不可取消')
    const now = input.now ?? new Date()
    if (input.authorizeRefund && (order.payments.length || await tx.orderGuaranteeLedger.findFirst({
      where: { orderId: order.id, status: 'frozen' }, select: { id: true }
    }))) {
      await input.authorizeRefund()
    }
    const openStandaloneRefund = order.payments.some(payment => payment.refunds.some(refund =>
      refund.settlementId === null && openRefundStatuses.includes(refund.status)))
    if (openStandaloneRefund) throw createBusinessHttpError(409, '订单存在尚未完成的独立退款，请先核对原退款')
    const snapshot = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot) ? order.pricingSnapshot as { couponDiscount?: number; couponDiscountCents?: number; dailyRentalRedeemedDays?: number; membershipBenefits?: Array<{ entitlementId?: string; quantity?: number; amountCents?: number; state?: 'reserved'|'consumed'|'released' }> } : null
    const membershipBenefits = (snapshot?.membershipBenefits ?? []).filter(benefit => benefit.entitlementId && benefit.quantity && benefit.state !== 'released')
    const refundable = await Promise.all(order.payments.map(async payment => {
      const reserved = await tx.paymentRefund.aggregate({ where: { paymentId: payment.id, status: { in: [...openRefundStatuses, 'succeeded'] } }, _sum: { amount: true } })
      return { payment, amount: Math.max(0, payment.amount - (reserved._sum.amount ?? 0)) }
    }))
    const paidAmountCents = refundable.reduce((sum, item) => sum + item.amount, 0)
    const calculated = paidAmountCents || order.couponId || membershipBenefits.length
      ? calculateRentalCancellationSettlement({ pickupTime: order.pickupTime, now, paidAmountCents, feeItems: buildRentalCancellationFeeItems({ commissionFeeSnapshot: order.commissionFeeSnapshot, depositAmountCents: 0, couponDiscountCents: snapshot?.couponDiscountCents ?? snapshot?.couponDiscount }) })
      : null
    const packagePaidCents = specialOfferOrderSnapshot(order.pricingSnapshot).specialOffer?.packagePaidCents ??
      buildRentalCancellationFeeItems({ commissionFeeSnapshot: order.commissionFeeSnapshot, depositAmountCents: 0 }).find(item => item.id === 'special_offer_package')?.amountCents
    const specialCancellation = packagePaidCents !== undefined && calculateSpecialOfferCancellation(packagePaidCents, paidAmountCents,
      input.source === 'customer' || input.source === 'admin' && order.cancellationRequestStatus === 'pending')
    const settlementCalc = calculated && specialCancellation
      ? { ...calculated, lossRate: specialCancellation.retainedCents > 0 ? 1 : 0, lossAmountCents: specialCancellation.retainedCents, cashRefundAmountCents: specialCancellation.refundCents }
      : calculated && input.source === 'inventory_refusal'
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
      ...(order.cancellationRequestStatus === 'pending' ? {
        cancellationRequestStatus: 'approved', cancellationReviewedAt: now,
        cancellationReviewedById: input.actorId, cancellationReviewReason: input.reason
      } : {}),
      ...(input.source === 'inventory_refusal' ? { inventoryDecisionAt: now, inventoryDecisionById: input.actorId } : {}) } })
    await tx.vehicleLock.updateMany({ where: { orderNo: order.orderNo, releasedAt: null }, data: { releasedAt: now } })
    await tx.$executeRaw`
      UPDATE \`Vehicle\` AS vehicle
      SET vehicle.status = 'available', vehicle.updatedAt = ${now}
      WHERE vehicle.id = ${order.vehicleId} AND vehicle.status = 'rented'
        AND NOT EXISTS (
          SELECT 1 FROM \`Order\` AS rental
          WHERE rental.vehicleId = vehicle.id AND rental.status NOT IN ('cancelled', 'refunded', 'completed')
        )
        AND NOT EXISTS (
          SELECT 1 FROM \`VehicleLock\` AS occupancy
          WHERE occupancy.vehicleId = vehicle.id AND occupancy.releasedAt IS NULL
        )
    `
    const cancelledPickupTasks = await cancelOpenPickupTasksForOrder(tx, { orderId: order.id, operatorId: input.actorId, note: input.reason })
    const openHandoff = { serviceOrder: { platformOrderId: order.id }, status: { in: ['pending', 'scheduled'] } }
    const sites = await tx.handoffServiceLine.findMany({where:openHandoff, distinct:['storeId'], select:{storeId:true,serviceOrderId:true}})
    for (const site of sites) {
      const cancelled = await tx.handoffServiceLine.updateMany({where:{...openHandoff,storeId:site.storeId},data:{status:'cancelled',version:{increment:1}}})
      if (cancelled.count) await notifyHandoffStore(tx,site.storeId,{
        type:'handoff_order_cancelled',title:'平台订单已取消',content:'本店尚未开始的取还车任务已取消，已完成记录保留。',sentAt:now,
        metadata:{orderId:site.serviceOrderId,storeId:site.storeId}
      })
    }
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
