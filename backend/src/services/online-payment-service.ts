import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { createFinancialPosting } from './financial-posting-service.js'
import { settleFirstOrderInviteReward } from './invite-reward-service.js'
import { settleOrderCommission } from './commission-settlement-service.js'
import { createProductSupplierSettlements } from './supplier-cost-settlement-service.js'
import { applyCommissionRefundAdjustment } from './commission-settlement-service.js'
import { recoverInviteRewardForRefund } from './invite-reward-recovery-service.js'
import { paymentError, prepareOnlinePayment, queryOnlinePayment, type PaymentNotice, type PaymentProvider, type RefundNotice } from './online-payment-gateway.js'

export type PaymentBusiness = 'order' | 'campsite' | 'tour'
const businessTables = { order: 'Order', campsite: 'CampsiteBooking', tour: 'TourBooking' } as const
type Tx = Prisma.TransactionClient
export async function lockPaymentBusiness(tx: Tx, business: PaymentBusiness, id: string, requirePending = false) {
  const rows = await tx.$queryRawUnsafe<{ id: string; status: string }[]>(`SELECT "id", "status" FROM "${businessTables[business]}" WHERE "id" = $1 FOR UPDATE`, id)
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
  business: PaymentBusiness; businessId: string; accountId: string; provider: PaymentProvider; authCode?: string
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
    const where = { status: { in: ['pending', 'success'] } }
    const existing = input.business === 'order'
      ? await tx.payment.findFirst({ where: { ...where, orderId: business.id }, orderBy: { createdAt: 'desc' } })
      : input.business === 'campsite'
        ? await tx.campsiteBookingPayment.findFirst({ where: { ...where, bookingId: business.id }, orderBy: { createdAt: 'desc' } })
        : await tx.tourBookingPayment.findFirst({ where: { ...where, bookingId: business.id }, orderBy: { createdAt: 'desc' } })
    if (existing) {
      const metadata = existing.paymentParams as Record<string, unknown> | null
      if (existing.paymentMethod !== input.provider || metadata?.mode !== 'online' || metadata?.payerId !== gateway.payerId ||
          metadata?.appId !== gateway.appId || metadata?.merchantId !== gateway.merchantId || existing.amount !== business.actualAmount) {
        throw paymentError('已有支付单处理中，请先确认原支付结果，不可切换渠道重复付款', 409)
      }
      return { ...existing, reused: true }
    }
    const data = {
      paymentNo: `ON${randomBytes(15).toString('hex')}`, orderNo: business.orderNo,
      paymentMethod: input.provider, amount: business.actualAmount, status: 'pending',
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
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`${notice.provider}:${notice.transactionId}`}, 0))`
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
    const reviewRequired = business === 'order'
      ? !['pending', 'confirmed'].includes(target.status) || target.actualAmount !== notice.amount
      : target.status !== 'pending_payment' || target.actualAmount !== notice.amount
    await updatePayment(tx, business, fresh.id, { status: 'success', paidAt: notice.paidAt,
      paymentParams: { ...metadata, transactionId: notice.transactionId, reviewRequired } })
    await createFinancialPosting(tx, {
      postingType: 'online_payment', direction: 'inbound', status: reviewRequired ? 'pending_review' : 'posted',
      amount: notice.amount, accountId: target.accountId, orderId: rental?.orderId, orderNo: target.orderNo,
      relatedType: `${business}_payment`, relatedId: fresh.id, channel: notice.provider, channelTransactionNo: notice.transactionId,
      idempotencyKey: `online_payment:${notice.provider}:${notice.transactionId}`,
      description: reviewRequired ? '订单状态或金额已变化，渠道已收款，需财务核查退款' : '小程序在线支付到账', postedAt: notice.paidAt
    })
    if (reviewRequired) return // Never revive a cancelled/closed order on a late payment.
    if (business === 'order') {
      const nextStatus = target.status === 'confirmed' ? 'confirmed' : 'paid'
      await tx.order.update({ where: { id: businessId }, data: { status: nextStatus } })
      await settleOrderCommission(tx, target, notice.paidAt)
      await tx.orderStatusLog.create({ data: { orderId: businessId, status: nextStatus, message: nextStatus === 'confirmed' ? '在线支付到账，库存已确认' : '在线支付到账，待库存确认' } })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, settledAt: notice.paidAt })
    } else if (business === 'campsite') {
      await tx.campsiteBooking.update({ where: { id: businessId }, data: { status: 'paid' } })
      await settleOrderCommission(tx, target, notice.paidAt)
      await createProductSupplierSettlements(tx, { resourceType: 'campsite', resourceId: (target as { campsiteId: string }).campsiteId, sourceType: 'campsite', sourceId: businessId, sourceNo: target.orderNo, createdById: target.accountId, supplierCostSnapshot: (target as { supplierCostSnapshot?: unknown }).supplierCostSnapshot })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, settledAt: notice.paidAt })
    } else {
      await tx.tourBooking.update({ where: { id: businessId }, data: { status: 'paid' } })
      await settleOrderCommission(tx, target, notice.paidAt)
      await createProductSupplierSettlements(tx, { resourceType: 'tour', resourceId: (target as { tourId: string }).tourId, sourceType: 'tour', sourceId: businessId, sourceNo: target.orderNo, createdById: target.accountId, supplierCostSnapshot: (target as { supplierCostSnapshot?: unknown }).supplierCostSnapshot })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, settledAt: notice.paidAt })
    }
  }, { timeout: 4500, maxWait: 1000 })
}

export async function settleOnlineRefund(notice: RefundNotice) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`refund:${notice.provider}:${notice.refundNo}`}, 0))`
    const refund = await tx.paymentRefund.findUnique({ where: { refundNo: notice.refundNo }, include: { payment: true, order: true } })
    if (!refund) throw paymentError('退款单不存在', 404)
    if (refund.payment.paymentMethod !== notice.provider || refund.paymentNo !== notice.paymentNo || refund.amount !== notice.amount) throw paymentError('退款通知与退款单不匹配', 409)
    if (refund.status === 'succeeded' && refund.channelStatus === 'SUCCESS') return refund
    if (notice.status !== 'SUCCESS') return tx.paymentRefund.update({ where: { id: refund.id }, data: { status: notice.status === 'PROCESSING' ? 'processing' : 'failed', provider: notice.provider, channelRefundNo: notice.channelRefundNo ?? null, channelStatus: notice.status, notifyReceivedAt: new Date() } })
    const refundedAmount = await tx.paymentRefund.aggregate({ where: { paymentId: refund.paymentId, status: { in: ['succeeded', 'processing'] } }, _sum: { amount: true } })
    const fullyRefunded = (refundedAmount._sum.amount ?? 0) >= refund.payment.amount
    await applyCommissionRefundAdjustment(tx, refund.orderId, refund.id, refund.amount, refund.reviewedById || refund.accountId, refund.commissionableAmount ?? refund.amount)
    await recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: refund.orderId, orderNo: refund.orderNo, refundReference: refund.refundNo, refundAmountCents: refund.amount, paidAmountCents: refund.payment.amount, actorId: refund.reviewedById || refund.accountId })
    await tx.order.update({ where: { id: refund.orderId }, data: { status: fullyRefunded ? 'refunded' : 'paid' } })
    await createFinancialPosting(tx, { postingType: 'refund_channel', direction: 'outbound', amount: refund.amount, accountId: refund.accountId, orderId: refund.orderId, orderNo: refund.orderNo, relatedType: 'payment_refund', relatedId: refund.id, channel: notice.provider, channelTransactionNo: notice.channelRefundNo, idempotencyKey: `payment_refund:${refund.id}:posted`, description: `渠道原路退款 ${refund.refundNo}`, postedAt: notice.succeededAt ?? new Date() })
    return tx.paymentRefund.update({ where: { id: refund.id }, data: { status: 'succeeded', provider: notice.provider, channelRefundNo: notice.channelRefundNo ?? null, channelStatus: 'SUCCESS', succeededAt: notice.succeededAt ?? new Date(), notifyReceivedAt: new Date(), commissionReviewStatus: 'applied' } })
  }, { timeout: 4500, maxWait: 1000 })
}
