import type { Prisma, PrismaClient, CampsiteBookingPayment } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { createHttpError } from '../routes/admin-helpers.js'
import { createAdminAuditLog } from '../routes/admin-system.js'
import { queryOnlineRefund, submitOnlineRefund, type RefundNotice } from './online-payment-gateway.js'
import { recoverInviteRewardForRefund } from './invite-reward-recovery-service.js'
import { createFinancialPosting } from './financial-posting-service.js'
import { createWalletTransaction } from './wallet-service.js'

type Actor = { actorId: string; actorPhone: string; actorName: string }
const walletReceipt = z.object({ walletTransactionId: z.string().min(1), allocations: z.array(z.object({ lotId: z.string().min(1), amount: z.number().int().positive(), refundable: z.number().int().nonnegative(), withdrawable: z.number().int().nonnegative() })).min(1) })
const included = { payment: true, booking: true } as const
type Refund = Prisma.CampsiteBookingRefundGetPayload<{ include: typeof included }>
const reserved = ['pending', 'processing', 'succeeded', 'needs_review', 'legacy_review']

export async function requestCampsiteRefund(db: PrismaClient, input: { orderNo: string; requestKey: string; refundNo: string; amount: number; reason: string }, actor: Actor) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM CampsiteBooking WHERE orderNo = ${input.orderNo} FOR UPDATE`
    const booking = await tx.campsiteBooking.findUnique({ where: { orderNo: input.orderNo }, include: { payments: { where: { status: 'success' } } } })
    if (!booking) throw createHttpError(404, '营地预订不存在')
    const previous = await tx.campsiteBookingRefund.findUnique({ where: { bookingId_requestKey: { bookingId: booking.id, requestKey: input.requestKey } } })
    if (previous) {
      if (previous.amount !== input.amount || previous.reason !== input.reason) throw createHttpError(409, '同一退款申请编号的内容不一致')
      return previous
    }
    if (booking.status !== 'paid' || booking.payments.length !== 1) throw createHttpError(409, '仅可对有唯一成功付款记录的已支付营地订单申请退款')
    const payment = booking.payments[0]
    const total = await tx.campsiteBookingRefund.aggregate({ where: { paymentId: payment.id, status: { in: reserved } }, _sum: { amount: true } })
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > payment.amount - (total._sum.amount || 0)) throw createHttpError(400, '退款金额超出原支付可退余额')
    const refund = await tx.campsiteBookingRefund.create({ data: { requestKey: input.requestKey, refundNo: input.refundNo, bookingId: booking.id, orderNo: booking.orderNo, paymentId: payment.id, paymentNo: payment.paymentNo, accountId: booking.accountId, amount: input.amount, reason: input.reason } })
    await createAdminAuditLog({ prisma: tx }, { ...actor, module: 'campsite', action: 'campsite.refund.create', targetType: 'campsite_refund', targetId: refund.refundNo, reason: input.reason, after: { orderNo: booking.orderNo, amount: input.amount / 100, paymentNo: payment.paymentNo, status: refund.status } })
    return refund
  }, { isolationLevel: 'ReadCommitted' })
}

async function refundWallet(tx: Prisma.TransactionClient, refund: Refund) {
  const receipt = walletReceipt.safeParse(refund.payment.paymentParams)
  if (!receipt.success) throw createHttpError(409, '原钱包扣款缺少可核验的资金批次凭证')
  const { walletTransactionId, allocations } = receipt.data
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${refund.accountId} FOR UPDATE`
  const historical = await tx.campsiteBookingRefund.count({ where: { paymentId: refund.paymentId, status: 'legacy_review' } })
  if (historical) throw createHttpError(409, '同一钱包付款有历史退款待核对')
  const expense = await tx.walletTransaction.findFirst({ where: { id: walletTransactionId, accountId: refund.accountId, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', relatedType: 'campsite_booking', relatedId: refund.bookingId, amount: refund.payment.amount } })
  if (!expense || new Set(allocations.map(a => a.lotId)).size !== allocations.length || allocations.reduce((sum, a) => sum + a.amount, 0) !== refund.payment.amount) throw createHttpError(409, '原钱包支出凭证与付款不一致')
  const movements = await tx.walletFundingMovement.findMany({ where: { accountId: refund.accountId, movementType: 'consume', relatedType: 'campsite_booking', relatedId: refund.bookingId } })
  const originalAmounts = new Map(movements.map(row => [row.lotId, -row.amount]))
  if (movements.length !== allocations.length || allocations.some(row => originalAmounts.get(row.lotId) !== row.amount || row.refundable > row.amount || row.withdrawable > row.amount)) throw createHttpError(409, '原资金批次扣款凭证不一致')
  const earlier = await tx.campsiteBookingRefund.aggregate({ where: { paymentId: refund.paymentId, status: 'succeeded' }, _sum: { amount: true } })
  let skip = earlier._sum.amount || 0, remaining = refund.amount
  for (const row of allocations) {
    const offset = Math.min(skip, row.amount)
    skip -= offset
    const amount = Math.min(remaining, row.amount - offset)
    if (!amount) continue
    const updated = await tx.walletFundingLot.updateMany({ where: { id: row.lotId, accountId: refund.accountId, status: { in: ['active', 'depleted'] }, consumedAmount: { gte: amount } }, data: { remainingAmount: { increment: amount }, consumedAmount: { decrement: amount }, refundableAmount: { increment: Math.min(amount, Math.max(0, row.refundable - offset)) }, withdrawableAmount: { increment: Math.min(amount, Math.max(0, row.withdrawable - offset)) }, status: 'active' } })
    if (updated.count !== 1) throw createHttpError(409, '原资金批次暂时无法办理退款')
    await tx.walletFundingMovement.create({ data: { accountId: refund.accountId, lotId: row.lotId, amount, movementType: 'refund', relatedType: 'campsite_refund', relatedId: refund.id, description: '营地退款原资金批次退回' } })
    remaining -= amount
  }
  if (remaining) throw createHttpError(409, '可核验的原支付资金不足')
  const account = await tx.account.update({ where: { id: refund.accountId }, data: { balance: { increment: refund.amount } } })
  await createWalletTransaction(tx, { type: 'INCOME', source: 'REFUND', status: 'success', accountId: account.id, amount: refund.amount, balanceAfter: account.balance, relatedType: 'campsite_refund', relatedId: refund.id, description: `营地订单 ${refund.orderNo} 退款` })
}

async function complete(tx: Prisma.TransactionClient, refund: Refund, channelRefundNo?: string) {
  await recoverInviteRewardForRefund(tx, { orderType: 'campsite', orderId: refund.bookingId, orderNo: refund.orderNo, refundReference: refund.refundNo, refundAmountCents: refund.amount, paidAmountCents: refund.payment.amount, actorId: refund.reviewedById ?? undefined })
  await createFinancialPosting(tx, { postingType: refund.payment.paymentMethod === 'balance' ? 'refund_wallet' : 'refund_channel', direction: 'outbound', amount: refund.amount, accountId: refund.accountId, orderNo: refund.orderNo, relatedType: 'campsite_refund', relatedId: refund.id, channel: refund.payment.paymentMethod, channelTransactionNo: channelRefundNo, idempotencyKey: 'campsite_refund:' + refund.id + ':posted', description: '营地原路退款', postedAt: new Date(), metadata: { paymentNo: refund.paymentNo, refundNo: refund.refundNo } })
  return tx.campsiteBookingRefund.update({ where: { id: refund.id }, data: { status: 'succeeded', settledAt: new Date(), channelRefundNo } })
}

async function verifyOnlineReceipt(tx: Prisma.TransactionClient, payment: CampsiteBookingPayment, accountId: string) {
  const meta = payment.paymentParams as Prisma.JsonObject | null
  const entry = typeof meta?.transactionId === 'string' && await tx.financialPostingLedger.findFirst({ where: { accountId, amount: payment.amount, status: 'posted', relatedType: 'campsite_payment', relatedId: payment.id, channel: payment.paymentMethod, channelTransactionNo: meta.transactionId } })
  if (!entry || !['wechat', 'alipay'].includes(payment.paymentMethod)) throw createHttpError(409, '缺少可核验的原渠道成功收款凭证')
}

export async function settleCampsiteRefund(notice: RefundNotice, db = prisma) {
  if (!notice.refundNo.startsWith('CR')) return null
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM CampsiteBookingRefund WHERE refundNo = ${notice.refundNo} FOR UPDATE`
    const refund = await tx.campsiteBookingRefund.findUnique({ where: { refundNo: notice.refundNo }, include: included })
    if (!refund) return null
    if (refund.payment.paymentMethod !== notice.provider || refund.paymentNo !== notice.paymentNo || refund.amount !== notice.amount || (notice.totalAmount !== undefined && notice.totalAmount !== refund.payment.amount) || (refund.channelRefundNo && notice.channelRefundNo && refund.channelRefundNo !== notice.channelRefundNo)) throw createHttpError(409, '营地退款渠道凭证不匹配')
    if (refund.status === 'succeeded') return refund
    if (!['processing', 'needs_review'].includes(refund.status)) throw createHttpError(409, '营地退款尚未获批')
    if (notice.status === 'SUCCESS') {
      if (!notice.channelRefundNo) throw createHttpError(409, '渠道退款交易号缺失')
      return complete(tx, refund, notice.channelRefundNo)
    }
    return tx.campsiteBookingRefund.update({ where: { id: refund.id }, data: { channelRefundNo: notice.channelRefundNo, status: notice.status === 'CLOSED' ? 'failed' : notice.status === 'ABNORMAL' ? 'needs_review' : 'processing' } })
  }, { isolationLevel: 'ReadCommitted' })
}

export async function reviewCampsiteRefund(db: PrismaClient, refundNo: string, action: 'approve' | 'reject', remark: string | undefined, actor: Actor) {
  const claim = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM CampsiteBookingRefund WHERE refundNo = ${refundNo} FOR UPDATE`
    const refund = await tx.campsiteBookingRefund.findUnique({ where: { refundNo }, include: included })
    if (!refund) throw createHttpError(404, '退款申请不存在')
    if (refund.status !== 'pending') {
      if ((action === 'reject' && refund.status === 'rejected') || (action === 'approve' && ['succeeded', 'processing', 'needs_review'].includes(refund.status))) return { refund, dispatch: false }
      throw createHttpError(409, '退款申请已审核，不能重复处理')
    }
    await tx.$queryRaw`SELECT id FROM CampsiteBooking WHERE id = ${refund.bookingId} FOR UPDATE`
    if (action === 'approve') {
      const total = await tx.campsiteBookingRefund.aggregate({ where: { paymentId: refund.paymentId, status: { in: reserved } }, _sum: { amount: true } })
      if (refund.payment.status !== 'success' || refund.paymentNo !== refund.payment.paymentNo || refund.payment.bookingId !== refund.bookingId || refund.accountId !== refund.booking.accountId || refund.amount <= 0 || (total._sum.amount || 0) > refund.payment.amount) throw createHttpError(409, '退款额度或原始支付凭证不一致')
      if (refund.payment.paymentMethod === 'balance') await refundWallet(tx, refund)
      else await verifyOnlineReceipt(tx, refund.payment, refund.accountId)
    }
    const reviewed = await tx.campsiteBookingRefund.update({ where: { id: refund.id }, data: { status: action === 'approve' ? 'processing' : 'rejected', reviewedAt: new Date(), reviewedById: actor.actorId, reviewRemark: remark }, include: included })
    const wallet = action === 'approve' && refund.payment.paymentMethod === 'balance'
    const updated = wallet ? await complete(tx, reviewed) : reviewed
    await createAdminAuditLog({ prisma: tx }, { ...actor, module: 'campsite', action: 'campsite.refund.review', targetType: 'campsite_refund', targetId: refundNo, reason: remark, before: { status: refund.status }, after: { action, status: updated.status } })
    return { refund: { ...reviewed, ...updated }, dispatch: action === 'approve' && !wallet }
  }, { isolationLevel: 'ReadCommitted' })
  if (!claim.dispatch) return claim.refund
  return dispatchCampsiteRefund(db, claim.refund)
}

async function settleQueriedRefund(db: PrismaClient, refund: Refund, receipt: RefundNotice) {
  if (receipt.refundNo !== refund.refundNo || receipt.paymentNo !== refund.paymentNo) throw createHttpError(409, '渠道查单与原营地退款单不匹配')
  return await settleCampsiteRefund(receipt, db) || refund
}

async function dispatchCampsiteRefund(db: PrismaClient, refund: Refund) {
  const provider = refund.payment.paymentMethod
  if (provider !== 'wechat' && provider !== 'alipay') throw createHttpError(409, '不支持的营地退款渠道')
  const response = await submitOnlineRefund({ provider, paymentNo: refund.paymentNo, refundNo: refund.refundNo, amount: refund.amount, totalAmount: refund.payment.amount, reason: refund.reason })
  const acknowledged = await settleCampsiteRefund({ ...response, status: 'PROCESSING', refundNo: refund.refundNo, paymentNo: refund.paymentNo, amount: refund.amount }, db)
  if (response.status !== 'PROCESSING') {
    const receipt = await queryOnlineRefund(provider, refund.refundNo, refund.paymentNo)
    if (receipt && receipt.status !== 'PROCESSING') return settleQueriedRefund(db, refund, receipt)
  }
  return acknowledged || refund
}

export async function refreshCampsiteRefund(db: PrismaClient, refundNo: string) {
  const refund = await db.campsiteBookingRefund.findUnique({ where: { refundNo }, include: included })
  if (!refund) throw createHttpError(404, '营地退款不存在')
  const provider = refund.payment.paymentMethod
  if (!['processing', 'needs_review'].includes(refund.status) || (provider !== 'wechat' && provider !== 'alipay')) return refund
  let notice: RefundNotice | null
  try { notice = await queryOnlineRefund(provider, refundNo, refund.paymentNo) }
  catch (error) {
    // A crash before submission leaves an approved merchant refund number with no channel receipt.
    // Resubmission must retain that number, including after an ambiguous network failure.
    if (!refund.channelRefundNo && refund.status === 'processing') return dispatchCampsiteRefund(db, refund)
    throw error
  }
  if (notice && notice.status !== 'PROCESSING') return settleQueriedRefund(db, refund, notice)
  if (!notice && refund.status === 'processing') return dispatchCampsiteRefund(db, refund)
  return refund
}
