import { assertRentalMembershipPayable, transitionRentalMembershipBenefits } from './rental-membership-benefit-service.js'
import { BusinessHttpError } from '../lib/http-error.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { createFinancialPosting } from './financial-posting-service.js'
import { settleFirstOrderInviteReward } from './invite-reward-service.js'
import { recoverInviteRewardForRefund } from './invite-reward-recovery-service.js'
import { paymentError, prepareOnlinePayment, queryOnlinePayment, type PaymentNotice, type PaymentProvider, type RefundNotice } from './online-payment-gateway.js'

export type PaymentBusiness = 'order' | 'campsite' | 'tour'
const businessTables = { order: 'Order', campsite: 'CampsiteBooking', tour: 'TourBooking' } as const
type Tx = Prisma.TransactionClient
export async function lockPaymentBusiness(tx: Tx, business: PaymentBusiness, id: string, requirePending = false) {
  const rows = await tx.$queryRawUnsafe<{ id: string; status: string }[]>(`SELECT \`id\`, \`status\` FROM \`${businessTables[business]}\` WHERE \`id\` = ? FOR UPDATE`, id)
  if (requirePending && rows[0]?.status !== (business === 'order' ? 'pending' : 'pending_payment')) {
    throw paymentError('当前订单状态不可支付', 409)
  }
}
async function getBusiness(tx: Tx, business: PaymentBusiness, id: string) {
  if (business === 'order') return tx.order.findUniqueOrThrow({ where: { id } })
  if (business === 'campsite') return tx.campsiteBooking.findUniqueOrThrow({ where: { id } })
  return tx.tourBooking.findUniqueOrThrow({ where: { id } })
}
async function updatePayment(tx: Tx, business: PaymentBusiness, id: string, data: Prisma.PaymentUpdateInput) {
  // Only scalar payment fields are shared between the three payment tables.
  const values = { status: data.status, paidAt: data.paidAt, paymentParams: data.paymentParams }
  if (business === 'order') return tx.payment.update({ where: { id }, data: values })
  if (business === 'campsite') return tx.campsiteBookingPayment.update({ where: { id }, data: values })
  return tx.tourBookingPayment.update({ where: { id }, data: values })
}
export function clientPaymentParams(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const params = value as Record<string, unknown>
  return params.mode === 'online' ? (params.client as Record<string, unknown> ?? null) : params
}

export async function refreshOnlinePayment(payment: { paymentNo: string; status: string; paymentMethod: string; paymentParams: unknown }) {
  if (payment.status !== 'pending' || (payment.paymentParams as Record<string, unknown> | null)?.mode !== 'online' ||
      !['wechat', 'alipay'].includes(payment.paymentMethod)) return
  try {
    const notice = await queryOnlinePayment(payment.paymentMethod as PaymentProvider, payment.paymentNo)
    if (notice) await settleOnlinePayment(notice)
  } catch {
    // A failed query must not be interpreted as unpaid/failed or expose SDK request secrets.
    // The durable pending payment remains available for channel notification and later polling.
  }
}
export async function createOnlinePayment(input: {
  business: PaymentBusiness; businessId: string; accountId: string; provider: PaymentProvider; authCode?: string; amountCents?: number
}) {
  let gateway: Awaited<ReturnType<typeof prepareOnlinePayment>>
  try { gateway = await prepareOnlinePayment(input.provider, input.authCode) }
  catch (error) {
    if (error instanceof Error && 'statusCode' in error) throw error
    throw paymentError('支付渠道授权失败，请稍后重试', 502)
  }
  const payment = await prisma.$transaction(async (tx) => {
    await lockPaymentBusiness(tx, input.business, input.businessId)
    const business = await getBusiness(tx, input.business, input.businessId)
    if (business.accountId !== input.accountId) throw paymentError('仅订单本人可以发起在线支付', 403)
    const allowedOrderStatuses = input.business === 'order' ? ['pending', 'confirmed'] : ['pending_payment']
    if (!allowedOrderStatuses.includes(business.status)) throw paymentError('当前订单不可支付', 409)
    if (input.business === 'order' && business.paymentDeadline && business.paymentDeadline.getTime() <= Date.now()) {
      throw paymentError('订单支付期限已过，请重新联系运营人员', 409)
    }
    if (input.business === 'order') assertRentalMembershipPayable((business as { pricingSnapshot: Prisma.JsonValue | null }).pricingSnapshot)
    const amount = input.amountCents ?? business.actualAmount
    if (amount <= 0 || amount > business.actualAmount) throw paymentError('在线支付金额无效', 400)
    const where = { status: { in: ['pending', 'success'] }, paymentMethod: { in: ['wechat', 'alipay'] } }
    const existing = input.business === 'order'
      ? await tx.payment.findFirst({ where: { ...where, orderId: business.id }, orderBy: { createdAt: 'desc' } })
      : input.business === 'campsite'
        ? await tx.campsiteBookingPayment.findFirst({ where: { ...where, bookingId: business.id }, orderBy: { createdAt: 'desc' } })
        : await tx.tourBookingPayment.findFirst({ where: { ...where, bookingId: business.id }, orderBy: { createdAt: 'desc' } })
    if (existing) {
      const metadata = existing.paymentParams as Record<string, unknown> | null
      if (existing.paymentMethod !== input.provider || metadata?.mode !== 'online' || metadata?.payerId !== gateway.payerId ||
          metadata?.appId !== gateway.appId || metadata?.merchantId !== gateway.merchantId || existing.amount !== amount) {
        throw paymentError('已有支付单处理中，请先确认原支付结果，不可切换渠道重复付款', 409)
      }
      return { ...existing, reused: true }
    }
    const data = {
      paymentNo: `ON${randomBytes(15).toString('hex')}`, orderNo: business.orderNo,
      paymentMethod: input.provider, amount, status: 'pending',
      paymentParams: { mode: 'online', appId: gateway.appId, merchantId: gateway.merchantId, payerId: gateway.payerId }
    }
    const created = input.business === 'order' ? await tx.payment.create({ data: { ...data, orderId: business.id } })
      : input.business === 'campsite' ? await tx.campsiteBookingPayment.create({ data: { ...data, bookingId: business.id } })
        : await tx.tourBookingPayment.create({ data: { ...data, bookingId: business.id } })
    return { ...created, reused: false }
  })
  if (payment.reused) {
    await refreshOnlinePayment(payment)
    const fresh = input.business === 'order' ? await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
      : input.business === 'campsite' ? await prisma.campsiteBookingPayment.findUniqueOrThrow({ where: { id: payment.id } })
        : await prisma.tourBookingPayment.findUniqueOrThrow({ where: { id: payment.id } })
    if (fresh.status === 'success') return { ...fresh, paymentParams: null }
  }
  if (payment.status === 'success') return { ...payment, paymentParams: null }
  // Keep the same merchant payment number on timeout/retry; a timeout does not mean unpaid.
  let client: Record<string, string>
  try { client = await gateway.create(payment.paymentNo, payment.amount) }
  catch { throw paymentError('支付下单结果待确认，请重试原订单，不要重复创建订单', 502) }
  const latest = await prisma.$transaction(async (tx) => {
    await lockPaymentBusiness(tx, input.business, input.businessId)
    const fresh = input.business === 'order' ? await tx.payment.findUniqueOrThrow({ where: { id: payment.id } })
      : input.business === 'campsite' ? await tx.campsiteBookingPayment.findUniqueOrThrow({ where: { id: payment.id } })
        : await tx.tourBookingPayment.findUniqueOrThrow({ where: { id: payment.id } })
    return updatePayment(tx, input.business, payment.id, { paymentParams: {
      ...(fresh.paymentParams as Prisma.JsonObject), client
    } })
  })
  return { ...latest, paymentParams: client }
}

export async function settleOnlinePayment(notice: PaymentNotice) {
  return prisma.$transaction(async (tx) => {
    // Serialize reuse of a channel transaction across every business table.
    await acquireTransactionLock(tx, `${notice.provider}:${notice.transactionId}`)
    const rental = await tx.payment.findUnique({ where: { paymentNo: notice.paymentNo } })
    const campsite = rental ? null : await tx.campsiteBookingPayment.findUnique({ where: { paymentNo: notice.paymentNo } })
    const tour = rental || campsite ? null : await tx.tourBookingPayment.findUnique({ where: { paymentNo: notice.paymentNo } })
    const payment = rental || campsite || tour
    if (!payment) throw paymentError('支付单不存在', 404)
    const business: PaymentBusiness = rental ? 'order' : campsite ? 'campsite' : 'tour'
    const businessId = rental?.orderId || campsite?.bookingId || tour!.bookingId
    await lockPaymentBusiness(tx, business, businessId)
    const fresh = business === 'order' ? await tx.payment.findUniqueOrThrow({ where: { paymentNo: notice.paymentNo } })
      : business === 'campsite' ? await tx.campsiteBookingPayment.findUniqueOrThrow({ where: { paymentNo: notice.paymentNo } })
        : await tx.tourBookingPayment.findUniqueOrThrow({ where: { paymentNo: notice.paymentNo } })
    const metadata = fresh.paymentParams as Prisma.JsonObject | null
    if (metadata?.mode !== 'online' || fresh.paymentMethod !== notice.provider || fresh.amount !== notice.amount ||
        metadata.appId !== notice.appId || metadata.merchantId !== notice.merchantId || metadata.payerId !== notice.payerId) {
      throw paymentError('支付通知与原支付单不匹配')
    }
    if (fresh.status === 'success') {
      if (metadata.transactionId !== notice.transactionId) throw paymentError('支付渠道交易号冲突', 409)
      return
    }
    if (fresh.status !== 'pending') throw paymentError('支付单状态不可入账', 409)
    const duplicate = await tx.financialPostingLedger.findUnique({ where: { idempotencyKey: `online_payment:${notice.provider}:${notice.transactionId}` } })
    if (duplicate) throw paymentError('渠道交易已用于其他支付单', 409)
    const target = await getBusiness(tx, business, businessId)
    await updatePayment(tx, business, fresh.id, { status: 'success', paidAt: notice.paidAt,
      paymentParams: { ...metadata, transactionId: notice.transactionId } })
    let reviewRequired: boolean
    if (business === 'order') {
      const successfulPayments = await tx.payment.findMany({ where: { orderId: businessId, status: 'success' }, select: { id: true, amount: true } })
      const refunds = await tx.paymentRefund.findMany({
        where: { paymentId: { in: successfulPayments.map(item => item.id) }, status: { in: ['pending', 'approved', 'processing', 'succeeded'] } },
        select: { amount: true, status: true }
      })
      const netPaid = successfulPayments.reduce((sum, item) => sum + item.amount, 0) -
        refunds.filter(item => item.status === 'succeeded').reduce((sum, item) => sum + item.amount, 0)
      reviewRequired = !['pending', 'confirmed'].includes(target.status) || netPaid !== target.actualAmount ||
        refunds.some(item => item.status !== 'succeeded')
    } else {
      reviewRequired = target.status !== 'pending_payment' || target.actualAmount !== notice.amount
    }
    if (business === 'order' && !reviewRequired) {
      try {
        await transitionRentalMembershipBenefits(tx, businessId, 'consume')
      } catch (error) {
        if (!(error instanceof BusinessHttpError)) throw error
        reviewRequired = true
      }
    }
    await updatePayment(tx, business, fresh.id, { paymentParams: { ...metadata, transactionId: notice.transactionId, reviewRequired } })
    await createFinancialPosting(tx, {
      postingType: 'online_payment', direction: 'inbound', status: reviewRequired ? 'pending_review' : 'posted',
      amount: notice.amount, accountId: target.accountId, orderId: rental?.orderId, orderNo: target.orderNo,
      relatedType: `${business}_payment`, relatedId: fresh.id, channel: notice.provider, channelTransactionNo: notice.transactionId,
      idempotencyKey: `online_payment:${notice.provider}:${notice.transactionId}`,
      description: reviewRequired ? '订单状态或金额已变化，渠道已收款，需财务核查退款' : '小程序在线支付到账', postedAt: notice.paidAt
    })
    if (reviewRequired) return // Never revive a cancelled/closed order on a late payment.
    if (business === 'order') {
      const nextStatus = (target as { inventoryDecisionStatus?: string }).inventoryDecisionStatus === 'confirmed' ? 'ready' : 'paid'
      await tx.order.update({ where: { id: businessId }, data: { status: nextStatus } })
      if (nextStatus === 'ready') {
        const rentalTarget = target as { vehicleId: string; pickupTime: Date; returnTime: Date; accountId: string; orderNo: string }
        const existingLock = await tx.vehicleLock.findFirst({ where: { orderNo: rentalTarget.orderNo, vehicleId: rentalTarget.vehicleId, releasedAt: null } })
        if (!existingLock) await tx.vehicleLock.create({ data: { vehicleId: rentalTarget.vehicleId, accountId: rentalTarget.accountId, orderNo: rentalTarget.orderNo, startDate: rentalTarget.pickupTime, endDate: rentalTarget.returnTime, expiresAt: rentalTarget.returnTime, lockType: 'customer_order', reason: '支付成功且库存已确认锁定' } })
      }
      await tx.orderStatusLog.create({ data: { orderId: businessId, status: nextStatus, message: nextStatus === 'ready' ? '在线支付到账，库存已确认并锁定' : '在线支付到账，待库存确认' } })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, settledAt: notice.paidAt })
    } else if (business === 'campsite') {
      await tx.campsiteBooking.update({ where: { id: businessId }, data: { status: 'paid' } })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, settledAt: notice.paidAt })
    } else {
      await tx.tourBooking.update({ where: { id: businessId }, data: { status: 'paid' } })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, settledAt: notice.paidAt })
    }
  }, { timeout: 4500, maxWait: 1000 })
}

export async function settleOnlineRefund(notice: RefundNotice) {
  return prisma.$transaction(async tx => {
    await acquireTransactionLock(tx, `refund:${notice.provider}:${notice.refundNo}`)
    const refund = await tx.paymentRefund.findUnique({ where: { refundNo: notice.refundNo }, include: { payment: true, order: true } })
    if (!refund) throw paymentError('退款单不存在', 404)
    if (refund.payment.paymentMethod !== notice.provider || refund.paymentNo !== notice.paymentNo || refund.amount !== notice.amount) throw paymentError('退款通知与退款单不匹配', 409)
    if (refund.status === 'succeeded') {
      if (notice.status === 'SUCCESS' && refund.channelRefundNo && notice.channelRefundNo && refund.channelRefundNo !== notice.channelRefundNo) {
        throw paymentError('退款渠道流水号冲突', 409)
      }
      return refund
    }
    if (notice.status !== 'SUCCESS') return tx.paymentRefund.update({ where: { id: refund.id }, data: { status: notice.status === 'PROCESSING' ? 'processing' : 'failed', provider: notice.provider, channelRefundNo: notice.channelRefundNo ?? null, channelStatus: notice.status, notifyReceivedAt: new Date() } })
    await recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: refund.orderId, orderNo: refund.orderNo, refundReference: refund.refundNo, refundAmountCents: refund.amount, paidAmountCents: refund.payment.amount, actorId: refund.reviewedById || refund.accountId })
    await createFinancialPosting(tx, { postingType: 'refund_channel', direction: 'outbound', amount: refund.amount, accountId: refund.accountId, orderId: refund.orderId, orderNo: refund.orderNo, relatedType: 'payment_refund', relatedId: refund.id, channel: notice.provider, channelTransactionNo: notice.channelRefundNo, idempotencyKey: `payment_refund:${refund.id}:posted`, description: `渠道原路退款 ${refund.refundNo}`, postedAt: notice.succeededAt ?? new Date() })
    return tx.paymentRefund.update({ where: { id: refund.id }, data: { status: 'succeeded', provider: notice.provider, channelRefundNo: notice.channelRefundNo ?? null, channelStatus: 'SUCCESS', succeededAt: notice.succeededAt ?? new Date(), notifyReceivedAt: new Date() } })
  }, { timeout: 4500, maxWait: 1000 })
}
