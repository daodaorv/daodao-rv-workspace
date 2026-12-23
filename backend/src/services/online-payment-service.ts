import { assertRentalPrimaryPaymentAllowed, assertRentalVehicleChangePaymentAllowed, progressRentalPayment } from './rental-payment-progression-service.js'
import { BusinessHttpError } from '../lib/http-error.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { createHash, randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { createFinancialPosting } from './financial-posting-service.js'
import { settleFirstOrderInviteReward } from './invite-reward-service.js'
import { recoverInviteRewardForRefund } from './invite-reward-recovery-service.js'
import { syncCancellationRefundStatus } from './rental-cancellation-refund-status.js'
import { applyCommissionRefundAdjustment } from './commission-settlement-service.js'
import { releaseDailyRentalCoupon } from './coupon-service.js'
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
  if ('walletTransactionId' in params || 'allocations' in params) return null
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
  business: PaymentBusiness; businessId: string; accountId: string; provider: PaymentProvider; authCode?: string; amountCents?: number; vehicleChange?: boolean; retryPaymentNo?: string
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
    const vehicleChange = input.business === 'order' && input.vehicleChange === true
    const allowedOrderStatuses = input.business === 'order' ? (vehicleChange ? ['paid', 'ready'] : ['pending']) : ['pending_payment']
    if (!allowedOrderStatuses.includes(business.status)) throw paymentError('当前订单不可支付', 409)
    if (input.business === 'order' && !vehicleChange && business.paymentDeadline && business.paymentDeadline.getTime() <= Date.now()) {
      throw paymentError('订单支付期限已过，请重新联系运营人员', 409)
    }
    const amount = input.amountCents ?? business.actualAmount
    if (vehicleChange) await assertRentalVehicleChangePaymentAllowed(tx, business.id, input.accountId, amount)
    else if (input.business === 'order') await assertRentalPrimaryPaymentAllowed(tx, input.businessId)
    if (amount <= 0 || amount > business.actualAmount) throw paymentError('在线支付金额无效', 400)
    if (input.business === 'order' && !vehicleChange) {
      const otherPayments = await tx.payment.findMany({ where: { orderId: business.id, status: { in: ['pending', 'success'] }, paymentMethod: { notIn: ['wechat', 'alipay'] } } })
      if (otherPayments.some(item => item.status === 'pending' || item.paymentMethod !== 'balance')) throw paymentError('已有其他支付单处理中，请先确认原支付结果', 409)
      const walletPaid = otherPayments.reduce((sum, item) => sum + item.amount, 0)
      if (amount + walletPaid !== business.actualAmount) throw paymentError('支付金额与订单剩余应付金额不一致', 409)
    }
    const where = { status: { in: ['pending', 'success'] }, paymentMethod: { in: ['wechat', 'alipay'] } }
    const existing = input.business === 'order'
      ? await tx.payment.findFirst({ where: vehicleChange ? { orderId: business.id, status: 'pending' } : { ...where, orderId: business.id }, orderBy: { createdAt: 'desc' } })
      : input.business === 'campsite'
        ? await tx.campsiteBookingPayment.findFirst({ where: { ...where, bookingId: business.id }, orderBy: { createdAt: 'desc' } })
        : await tx.tourBookingPayment.findFirst({ where: { ...where, bookingId: business.id }, orderBy: { createdAt: 'desc' } })
    if (input.retryPaymentNo && existing?.paymentNo !== input.retryPaymentNo) throw paymentError('原支付单已变化，请先确认支付结果', 409)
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

export function lateReceiptRefundNo(paymentId: string) {
  return 'RF' + createHash('sha256').update('late:' + paymentId).digest('hex').slice(0, 30)
}

export function lateReceiptRecoveryPrefix(paymentId: string) {
  return 'RR' + lateReceiptRefundNo(paymentId).slice(2, 26)
}

export function isLateReceiptRefund(refund: { paymentId: string; refundNo: string }) {
  const prefix = lateReceiptRecoveryPrefix(refund.paymentId)
  return refund.refundNo === lateReceiptRefundNo(refund.paymentId) ||
    (refund.refundNo.startsWith(prefix) && /^[0-9a-f]{6}$/.test(refund.refundNo.slice(prefix.length)))
}

export async function settleOnlinePayment(notice: PaymentNotice) {
  const receipt = await prisma.$transaction(async (tx) => {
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
    const target = await getBusiness(tx, business, businessId)
    const lateRental = business === 'order' && target.status === 'cancelled'
    async function queueRefund() {
      const refundNo = lateReceiptRefundNo(fresh.id)
      await tx.paymentRefund.upsert({
        where: { refundNo }, update: {},
        create: {
          refundNo, paymentId: fresh.id, paymentNo: fresh.paymentNo, orderId: businessId,
          orderNo: target.orderNo, accountId: target.accountId, amount: fresh.amount, provider: notice.provider,
          reason: '订单已取消后渠道到账，系统申请原路退款', commissionableAmount: 0
        }
      })
    }
    if (fresh.status === 'success') {
      if (metadata.transactionId !== notice.transactionId) throw paymentError('支付渠道交易号冲突', 409)
      if (lateRental && metadata.closedOrderReceipt === true) {
        await queueRefund()
        return
      }
      if (business === 'order' && metadata.closedOrderReceipt !== true) {
        return { orderId: businessId }
      }
      return
    }
    if (fresh.status !== 'pending' && !(lateRental && fresh.status === 'failed')) throw paymentError('支付单状态不可入账', 409)
    const duplicate = await tx.financialPostingLedger.findUnique({ where: { idempotencyKey: `online_payment:${notice.provider}:${notice.transactionId}` } })
    if (duplicate) throw paymentError('渠道交易已用于其他支付单', 409)
    await updatePayment(tx, business, fresh.id, { status: 'success', paidAt: notice.paidAt,
      paymentParams: { ...metadata, transactionId: notice.transactionId } })
    let reviewRequired: boolean
    if (business === 'order') {
      // Commit authenticated channel receipt before attempting rental fulfillment.
      // Until a separate atomic progression succeeds, finance must review it.
      reviewRequired = true
    } else {
      reviewRequired = target.status !== 'pending_payment' || target.actualAmount !== notice.amount
    }
    await updatePayment(tx, business, fresh.id, { paymentParams: { ...metadata, transactionId: notice.transactionId, reviewRequired, ...(lateRental ? { closedOrderReceipt: true } : {}) } })
    await createFinancialPosting(tx, {
      postingType: 'online_payment', direction: 'inbound', status: reviewRequired ? 'pending_review' : 'posted',
      amount: notice.amount, accountId: target.accountId, orderId: rental?.orderId, orderNo: target.orderNo,
      relatedType: `${business}_payment`, relatedId: fresh.id, channel: notice.provider, channelTransactionNo: notice.transactionId,
      idempotencyKey: `online_payment:${notice.provider}:${notice.transactionId}`,
      description: reviewRequired ? '订单状态或金额已变化，渠道已收款，需财务核查退款' : '小程序在线支付到账', postedAt: notice.paidAt
    })
    if (lateRental) return queueRefund()
    if (business === 'order') return { orderId: businessId }
    if (reviewRequired) return // Never revive a cancelled/closed order on a late payment.
    if (business === 'campsite') {
      await tx.campsiteBooking.update({ where: { id: businessId }, data: { status: 'paid' } })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, orderAmountCents: notice.amount, settledAt: notice.paidAt })
    } else {
      await tx.tourBooking.update({ where: { id: businessId }, data: { status: 'paid' } })
      await settleFirstOrderInviteReward(tx, { invitedAccountId: target.accountId, orderId: businessId, orderNo: target.orderNo, orderAmountCents: notice.amount, settledAt: notice.paidAt })
    }
  }, { isolationLevel: 'ReadCommitted', timeout: 4500, maxWait: 1000 })
  if (receipt) await reconcileRentalReceipt(receipt.orderId)
}

async function reconcileRentalReceipt(orderId: string) {
  // A failure rolls back all status/lock/task/benefit changes. The preceding
  // receipt transaction stays durable with reviewRequired and pending_review.
  try {
    return await prisma.$transaction(async tx => {
      const result = await progressRentalPayment(tx, orderId)
      return result.eligible
    }, { timeout: 4500, maxWait: 1000 })
  } catch (error) {
    if (!(error instanceof BusinessHttpError)) throw error
    return false
  }
}

type RefundOutcome = { status: string; channelStatus: string | null }
type RefundSettlementHooks = {
  auditResult: (tx: Tx, outcome: RefundOutcome) => Promise<void>
  unknownSubmission?: { submittedAt: Date | null; channelStatus: string | null }
}

export async function settleOnlineRefund(notice: RefundNotice, source: 'notice' | 'submission' = 'notice', hooks?: RefundSettlementHooks) {
  return prisma.$transaction(async tx => {
    await acquireTransactionLock(tx, `refund:${notice.provider}:${notice.refundNo}`)
    const reference = await tx.paymentRefund.findUnique({ where: { refundNo: notice.refundNo }, select: { orderId: true, paymentId: true } })
    if (!reference) throw paymentError('退款单不存在', 404)
    await lockPaymentBusiness(tx, 'order', reference.orderId)
    await tx.$queryRawUnsafe('SELECT id FROM Payment WHERE id = ? FOR UPDATE', reference.paymentId)
    const refund = await tx.paymentRefund.findUniqueOrThrow({ where: { refundNo: notice.refundNo }, include: { payment: true, order: true } })
    if (refund.payment.paymentMethod !== notice.provider || refund.paymentNo !== notice.paymentNo || refund.amount !== notice.amount) throw paymentError('退款通知与退款单不匹配', 409)
    if (refund.status === 'succeeded') {
      if (notice.status === 'SUCCESS' && refund.channelRefundNo && notice.channelRefundNo && refund.channelRefundNo !== notice.channelRefundNo) {
        throw paymentError('退款渠道流水号冲突', 409)
      }
      await syncCancellationRefundStatus(tx, refund.settlementId)
      await hooks?.auditResult(tx, refund)
      return refund
    }
    if (refund.status === 'rejected') throw paymentError('已驳回的退款单不能入账', 409)
    const lateReceipt = isLateReceiptRefund(refund)
    const recovery = hooks?.unknownSubmission
    if (recovery && notice.status !== 'SUCCESS') {
      if (!lateReceipt || refund.submittedAt?.getTime() !== recovery.submittedAt?.getTime() ||
          (refund.channelStatus !== recovery.channelStatus && refund.channelStatus !== notice.status)) {
        throw paymentError('退款单状态已变化，请刷新后核对', 409)
      }
      if (notice.status === 'ABNORMAL') {
        await hooks.auditResult(tx, { status: 'processing', channelStatus: 'ABNORMAL' })
        return tx.paymentRefund.update({ where: { id: refund.id }, data: { status: 'processing', channelStatus: 'ABNORMAL',
          channelRefundNo: notice.channelRefundNo || refund.channelRefundNo, notifyReceivedAt: new Date() }, include: { payment: true, order: true } })
      }
    }
    if (refund.status === 'failed' && notice.status === 'PROCESSING') return refund
    if (lateReceipt && notice.status === 'ABNORMAL') {
      if (refund.channelStatus === 'CLOSED') return refund
      if (refund.status === 'processing') {
        if (refund.channelStatus === 'ABNORMAL') return refund
        // 渠道查单可能更改 channelStatus，已提交的恢复记录仍保留轮询资格。
        const resumed = await tx.adminAuditLog.findFirst({ where: { module: 'finance', action: 'finance.refund.recover',
          targetType: 'payment_refund', targetId: refund.id, after: { path: '$.status', equals: 'processing' } }, select: { id: true } })
        if (resumed) {
          return tx.paymentRefund.update({ where: { id: refund.id }, data: { channelStatus: 'ABNORMAL',
            channelRefundNo: notice.channelRefundNo || refund.channelRefundNo, notifyReceivedAt: new Date() }, include: { payment: true, order: true } })
        }
      }
    }
    if (notice.status !== 'SUCCESS') {
      const updated = await tx.paymentRefund.update({ where: { id: refund.id }, data: { status: notice.status === 'PROCESSING' ? 'processing' : 'failed', provider: notice.provider, channelRefundNo: notice.channelRefundNo ?? null, channelStatus: notice.status, notifyReceivedAt: new Date() } })
      await syncCancellationRefundStatus(tx, updated.settlementId)
      await hooks?.auditResult(tx, updated)
      return updated
    }
    const approval = refund.reviewedById ? await tx.adminAuditLog.findFirst({
      where: { module: 'finance', action: 'finance.refund.submit_channel', targetType: 'payment_refund', targetId: refund.id },
      orderBy: { createdAt: 'desc' }
    }) : null
    if (refund.reviewedById && !lateReceipt) {
      const allocations = await tx.commissionAllocation.count({ where: { orderId: refund.orderId } })
      if (allocations > 0 && (!Array.isArray(refund.refundFeeSnapshot) || refund.refundFeeSnapshot.length === 0)) {
        throw paymentError('退款缺少收费项明细，需财务补录后才能冲减分润', 409)
      }
      if (refund.order.status === 'cancelled' && refund.order.couponId) {
        const coupon = await tx.coupon.findUnique({ where: { id: refund.order.couponId }, select: { couponKind: true, unit: true } })
        const snapshot = refund.order.pricingSnapshot
        const days = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? snapshot.dailyRentalRedeemedDays : null
        if (coupon?.couponKind === 'daily_rental_day' && coupon.unit === 'day' && typeof days === 'number' && days > 0) {
          await releaseDailyRentalCoupon(tx, { orderId: refund.orderId, days })
        }
      }
      await applyCommissionRefundAdjustment(tx, refund.orderId, refund.id, refund.amount, refund.reviewedById, refund.commissionableAmount ?? refund.amount, { rentalRefundNo: refund.refundNo })
      await tx.orderStatusLog.create({ data: { orderId: refund.orderId, status: refund.order.status, message: `退款 ${refund.refundNo} 已审核完成，订单履约状态不变` } })
      await tx.paymentRefund.update({ where: { id: refund.id }, data: { commissionReviewStatus: 'applied' } })
    }
    if (!lateReceipt) await recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: refund.orderId, orderNo: refund.orderNo, refundReference: refund.refundNo, refundAmountCents: refund.amount, paidAmountCents: refund.payment.amount, actorId: refund.reviewedById || refund.accountId })
    const approvalMetadata = approval?.metadata && typeof approval.metadata === 'object' && !Array.isArray(approval.metadata) ? approval.metadata : null
    const postingMetadata = { refundNo: refund.refundNo, paymentNo: refund.paymentNo, channelRefundNo: notice.channelRefundNo ?? null,
      ...(approvalMetadata?.highRiskSecondConfirm === true && typeof approvalMetadata.secondConfirmText === 'string'
        ? { highRiskSecondConfirm: true, secondConfirmText: approvalMetadata.secondConfirmText } : {}) }
    await createFinancialPosting(tx, { postingType: 'refund_channel', direction: 'outbound', amount: refund.amount, accountId: refund.accountId, orderId: refund.orderId, orderNo: refund.orderNo, relatedType: 'payment_refund', relatedId: refund.id, channel: notice.provider, channelTransactionNo: notice.channelRefundNo, idempotencyKey: `payment_refund:${refund.id}:posted`, description: `渠道原路退款 ${refund.refundNo}`, postedAt: notice.succeededAt ?? new Date(), metadata: postingMetadata })
    const updated = await tx.paymentRefund.update({ where: { id: refund.id }, data: { status: 'succeeded', provider: notice.provider, channelRefundNo: notice.channelRefundNo || refund.channelRefundNo, channelStatus: 'SUCCESS', succeededAt: notice.succeededAt ?? new Date(), ...(source === 'notice' ? { notifyReceivedAt: new Date() } : {}) } })
    if (approval) {
      await tx.adminAuditLog.create({ data: { module: 'finance', action: 'finance.refund.approve', actorId: approval.actorId,
        actorName: approval.actorName, actorPhone: approval.actorPhone, targetType: 'payment_refund', targetId: refund.id, reason: approval.reason,
        before: { status: refund.status, channelStatus: refund.channelStatus }, after: { status: updated.status, channelStatus: updated.channelStatus },
        metadata: { ...postingMetadata, orderNo: refund.orderNo, provider: notice.provider } } })
    }
    await syncCancellationRefundStatus(tx, updated.settlementId)
    await hooks?.auditResult(tx, updated)
    return updated
  }, { timeout: 4500, maxWait: 1000, isolationLevel: 'ReadCommitted' })
}
