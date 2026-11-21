import type { FastifyInstance } from 'fastify'
import { customAlphabet } from "nanoid";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { createFinancialPosting } from "../../services/financial-posting-service.js";
import { applyCommissionRefundAdjustment } from "../../services/commission-settlement-service.js";
import { recoverInviteRewardForRefund } from "../../services/invite-reward-recovery-service.js";
import { releaseDailyRentalCoupon } from "../../services/coupon-service.js";
import { applyWalletPaymentRefund, yuanToCents } from "../../services/wallet-service.js";
import { queryOnlineRefund, submitOnlineRefund } from '../../services/online-payment-gateway.js'
import { lockPaymentBusiness, settleOnlineRefund } from '../../services/online-payment-service.js'
import { syncCancellationRefundStatus } from '../../services/rental-cancellation-refund-status.js'
import { buildPagination, createHttpError, ensurePcAdminUser } from ".././admin-helpers.js";
import { refundInclude, toRefundPayload, writeFinanceAuditLog, sendError } from './shared.js'

const refundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const ACTIVE_REFUND_STATUSES = ['pending', 'approved', 'processing', 'succeeded'] as const

const FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT = '确认创建退款单'

const FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT = '确认通过退款审核'

const FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT = '确认驳回退款审核'

const listRefundsQuerySchema = z.object({
  status: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  paymentNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createRefundSchema = z.object({
  paymentNo: z.string().trim().min(1),
  amount: z.number().positive(),
  reason: z.string().trim().min(1).max(300),
  feeItems: z.array(z.object({ id: z.string().trim().min(1), feeType: z.string().trim().min(1), name: z.string().trim().min(1), amountCents: z.number().int().nonnegative(), excludeFromCommission: z.boolean() }).strict()).max(200).optional(),
  secondConfirmText: z.string().trim().min(1).max(80)
})

function validateRefundFeeItems(items: Array<{ id: string; feeType: string; name: string; amountCents: number; excludeFromCommission: boolean }> | undefined, amount: number) {
  if (!items) return { snapshot: [], commissionableCents: null as number | null }
  const ids = new Set<string>()
  let total = 0
  let commissionable = 0
  for (const item of items) {
    if (ids.has(item.id)) throw createHttpError(400, '退款收费项重复')
    ids.add(item.id)
    total += item.amountCents
    if (!item.excludeFromCommission) commissionable += item.amountCents
  }
  if (total !== amount) throw createHttpError(400, '退款收费项金额合计必须等于退款金额')
  return { snapshot: items, commissionableCents: commissionable }
}

const reviewRefundSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional(),
  secondConfirmText: z.string().trim().min(1).max(80)
})

function generateRefundNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `RF${y}${m}${d}${refundNoAlphabet()}`
}

function buildRefundsWhere(query: z.infer<typeof listRefundsQuerySchema>) {
  const where: Prisma.PaymentRefundWhereInput = {}

  if (query.status) {
    where.status = query.status
  }
  if (query.orderNo) {
    where.orderNo = {
      contains: query.orderNo
    }
  }
  if (query.paymentNo) {
    where.paymentNo = {
      contains: query.paymentNo
    }
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

async function getRemainingRefundableAmount(
  tx: Prisma.TransactionClient | typeof import('../../lib/prisma.js').prisma,
  input: {
    paymentId: string
    paymentAmount: number
  }
) {
  const refunded = await tx.paymentRefund.aggregate({
    where: {
      paymentId: input.paymentId,
      status: {
        in: ACTIVE_REFUND_STATUSES as unknown as string[]
      }
    },
    _sum: {
      amount: true
    }
  })

  return input.paymentAmount - (refunded._sum.amount ?? 0)
}

export function registerFinanceGetV1FinanceRefundsRoute(app: FastifyInstance) {


  app.get('/v1/finance/refunds', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listRefundsQuerySchema.parse(request.query)
    const where = buildRefundsWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, refunds] = await Promise.all([
      app.prisma.paymentRefund.count({ where }),
      app.prisma.paymentRefund.findMany({
        where,
        include: refundInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      refunds: refunds.map(toRefundPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerFinancePostV1FinanceRefundsRoute(app: FastifyInstance) {


  app.post('/v1/finance/refunds', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const body = createRefundSchema.parse(request.body)
      if (body.secondConfirmText !== FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT) {
        throw createHttpError(400, 'finance refund second confirmation mismatch')
      }
      const amount = yuanToCents(body.amount)
      const refundFee = validateRefundFeeItems(body.feeItems, amount)
      const payment = await app.prisma.payment.findUnique({
        where: { paymentNo: body.paymentNo },
        include: {
          order: true
        }
      })

      const unifiedPayment = await app.prisma.businessOnlinePayment.findUnique({ where: { paymentNo: body.paymentNo }, select: { businessType: true } })
      if (unifiedPayment?.businessType === 'wallet') {
        throw createHttpError(409, '该笔是钱包充值退款，请在用户中心审核，审核通过后系统会自动提交原路退款；无需在财务中心重复创建退款单')
      }

      if (!payment) {
        throw createHttpError(404, 'payment not found')
      }
      if (payment.status !== 'success') {
        throw createHttpError(409, '只有已支付成功的支付单才能退款')
      }

      const existingOpenRefund = await app.prisma.paymentRefund.findFirst({
        where: { paymentId: payment.id, status: { in: ['pending', 'approved', 'submitting', 'processing'] } },
        include: refundInclude,
        orderBy: { createdAt: 'desc' }
      })
      if (existingOpenRefund && existingOpenRefund.amount === amount) {
        return success(toRefundPayload(existingOpenRefund))
      }

      const remainingAmount = await getRemainingRefundableAmount(app.prisma, {
        paymentId: payment.id,
        paymentAmount: payment.amount
      })

      if (amount > remainingAmount) {
        throw createHttpError(409, existingOpenRefund
          ? `该支付单已有退款单 ${existingOpenRefund.refundNo} 处理中，请勿重复创建`
          : '退款金额超过该支付单剩余可退款金额，请勿重复提交退款')
      }

      const refund = await app.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT \`id\` FROM \`Payment\` WHERE \`id\` = ${payment.id} FOR UPDATE`
        const remainingUnderLock = await getRemainingRefundableAmount(tx, {
          paymentId: payment.id,
          paymentAmount: payment.amount
        })
        if (amount > remainingUnderLock) {
          const lockedExisting = await tx.paymentRefund.findFirst({ where: { paymentId: payment.id, status: { in: ['pending', 'approved', 'submitting', 'processing'] } }, orderBy: { createdAt: 'desc' }, select: { refundNo: true } })
          throw createHttpError(409, lockedExisting
            ? `该支付单已有退款单 ${lockedExisting.refundNo} 处理中，请勿重复创建`
            : '退款金额超过该支付单剩余可退款金额，请勿重复提交退款')
        }
        const created = await tx.paymentRefund.create({
          data: {
            refundNo: generateRefundNo(),
            paymentId: payment.id,
            paymentNo: payment.paymentNo,
            orderId: payment.orderId,
            orderNo: payment.orderNo,
            accountId: payment.order.accountId,
            amount,
            refundFeeSnapshot: refundFee.snapshot as Prisma.InputJsonValue,
            commissionableAmount: refundFee.commissionableCents,
            commissionReviewStatus: refundFee.commissionableCents === null ? 'needs_finance_review' : 'ready',
            reason: body.reason,
            status: 'pending'
          },
          include: refundInclude
        })

        await writeFinanceAuditLog(tx, {
          action: 'finance.refund.create',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'payment_refund',
          targetId: created.id,
          reason: body.reason,
          after: toRefundPayload(created) as Prisma.InputJsonValue,
          metadata: {
            refundNo: created.refundNo,
            paymentNo: payment.paymentNo,
            orderNo: payment.orderNo,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        return created
      })

      return success(toRefundPayload(refund))
    } catch (error) {
      return sendError(reply, error, 'create refund failed')
    }
  })
}

export function registerFinancePatchV1FinanceRefundsByIdReviewRoute(app: FastifyInstance) {


  app.patch('/v1/finance/refunds/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = reviewRefundSchema.parse(request.body)
      const expectedSecondConfirmText =
        body.action === 'approve'
          ? FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT
          : FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT
      if (body.secondConfirmText !== expectedSecondConfirmText) {
        throw createHttpError(400, 'finance refund second confirmation mismatch')
      }
      const reviewedAt = new Date()

      const refund = await app.prisma.paymentRefund.findUnique({
        where: { id },
        include: refundInclude
      })

      if (!refund) {
        throw createHttpError(404, 'refund not found')
      }
      if (refund.status !== 'pending') {
        throw createHttpError(409, 'refund is not pending')
      }
      let channelResult: { provider: 'wechat' | 'alipay'; channelRefundNo?: string; status: 'PROCESSING' | 'SUCCESS' | 'CLOSED' | 'ABNORMAL' } | null = null
      const onlineProvider = refund.payment.paymentMethod === 'wechat' || refund.payment.paymentMethod === 'alipay' ? refund.payment.paymentMethod : null
      const channelClaim = body.action === 'approve' && onlineProvider ? await app.prisma.$transaction(async tx => {
        await lockPaymentBusiness(tx, 'order', refund.orderId)
        const locked = await tx.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
        if (locked.status !== 'pending') throw createHttpError(409, 'refund is not pending')
        const allocations = await tx.commissionAllocation.count({ where: { orderId: locked.orderId } })
        if (allocations > 0 && (!Array.isArray(locked.refundFeeSnapshot) || locked.refundFeeSnapshot.length === 0)) {
          throw createHttpError(409, '退款缺少收费项明细，需财务补录后才能冲减分润')
        }
        const claimed = await tx.paymentRefund.update({ where: { id }, data: {
          status: 'processing', provider: onlineProvider, channelStatus: 'SUBMITTING', submittedAt: reviewedAt,
          reviewRemark: body.remark ?? null, reviewedAt, reviewedById: request.user.sub
        }, include: refundInclude })
        await syncCancellationRefundStatus(tx, claimed.settlementId)
        await writeFinanceAuditLog(tx, { action: 'finance.refund.submit_channel', actorId: request.user.sub, actorPhone: request.user.phone,
          targetType: 'payment_refund', targetId: id, reason: body.remark, before: toRefundPayload(locked) as Prisma.InputJsonValue,
          after: toRefundPayload(claimed) as Prisma.InputJsonValue, metadata: { refundNo: locked.refundNo, provider: onlineProvider,
            channelStatus: 'SUBMITTING', highRiskSecondConfirm: true, secondConfirmText: body.secondConfirmText } })
        return claimed
      }, { isolationLevel: 'ReadCommitted' }) : null
      if (channelClaim && onlineProvider) {
        try {
          channelResult = await submitOnlineRefund({ provider: onlineProvider, paymentNo: channelClaim.paymentNo, refundNo: channelClaim.refundNo, amount: channelClaim.amount, totalAmount: channelClaim.payment.amount, reason: channelClaim.reason })
        } catch {
          request.log.warn({ refundId: id }, 'refund submission outcome unknown')
          await app.prisma.paymentRefund.updateMany({ where: { id, status: 'processing', channelStatus: 'SUBMITTING' }, data: { channelStatus: 'SUBMISSION_UNKNOWN' } })
          const current = await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
          if (current.status === 'succeeded' || current.status === 'failed') return success({ ...toRefundPayload(current), action: body.action, orderStatus: current.order.status })
          throw createHttpError(502, '退款提交结果待核查，请查询渠道状态，勿重复审核')
        }
      }

      if (channelClaim && channelResult?.status === 'SUCCESS') {
        await settleOnlineRefund({ ...channelResult, refundNo: channelClaim.refundNo, paymentNo: channelClaim.paymentNo, amount: channelClaim.amount }, 'submission')
        const settled = await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
        return success({ ...toRefundPayload(settled), action: body.action, orderStatus: settled.order.status })
      }

      const updatedRefund = await app.prisma.$transaction(async (tx) => {
        await lockPaymentBusiness(tx, 'order', refund.orderId)
        const lockedRefund = await tx.paymentRefund.findUnique({
          where: { id },
          include: {
            payment: true,
            order: true
          }
        })

        if (!lockedRefund) {
          throw createHttpError(404, 'refund not found')
        }
        if (channelClaim && (lockedRefund.status !== 'processing' || lockedRefund.channelStatus !== 'SUBMITTING')) {
          return tx.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
        }
        if (!channelClaim && lockedRefund.status !== 'pending') {
          throw createHttpError(409, 'refund is not pending')
        }

        if (body.action === 'approve' && channelResult && channelResult.status !== 'SUCCESS') {
          const processing = await tx.paymentRefund.update({ where: { id }, data: { status: channelResult.status === 'PROCESSING' ? 'processing' : 'failed', provider: channelResult.provider, channelRefundNo: channelResult.channelRefundNo ?? null, channelStatus: channelResult.status }, include: refundInclude })
          await syncCancellationRefundStatus(tx, processing.settlementId)
          return processing
        }

        if (body.action === 'reject') {
          const rejected = await tx.paymentRefund.update({
            where: { id },
            data: {
              status: 'rejected',
              reviewRemark: body.remark ?? null,
              reviewedAt,
              reviewedById: request.user.sub
            },
            include: refundInclude
          })

          await syncCancellationRefundStatus(tx, rejected.settlementId)
          await writeFinanceAuditLog(tx, {
            action: 'finance.refund.reject',
            actorId: request.user.sub,
            actorPhone: request.user.phone,
            targetType: 'payment_refund',
            targetId: lockedRefund.id,
            reason: body.remark,
            before: toRefundPayload(refund) as Prisma.InputJsonValue,
            after: toRefundPayload(rejected) as Prisma.InputJsonValue,
            metadata: {
              refundNo: lockedRefund.refundNo,
              paymentNo: lockedRefund.paymentNo,
              orderNo: lockedRefund.orderNo,
              highRiskSecondConfirm: true,
              secondConfirmText: body.secondConfirmText
            } as Prisma.InputJsonValue
          })

          return rejected
        }

        const walletResult = await applyWalletPaymentRefund(tx, {
          accountId: lockedRefund.accountId,
          refundId: lockedRefund.id,
          refundNo: lockedRefund.refundNo,
          orderNo: lockedRefund.orderNo,
          amount: lockedRefund.amount
        })

        if (lockedRefund.order.status === 'cancelled') {
          const dailyCoupon = lockedRefund.order.couponId
            ? await tx.coupon.findUnique({ where: { id: lockedRefund.order.couponId }, select: { couponKind: true, unit: true } })
            : null
          const pricing = lockedRefund.order.pricingSnapshot && typeof lockedRefund.order.pricingSnapshot === 'object' && !Array.isArray(lockedRefund.order.pricingSnapshot)
            ? lockedRefund.order.pricingSnapshot as { dailyRentalRedeemedDays?: number }
            : null
          if (dailyCoupon?.couponKind === 'daily_rental_day' && dailyCoupon.unit === 'day' && (pricing?.dailyRentalRedeemedDays ?? 0) > 0) {
            await releaseDailyRentalCoupon(tx, { orderId: lockedRefund.orderId, days: pricing?.dailyRentalRedeemedDays ?? 0 })
          }
        }

        const allocations = await tx.commissionAllocation.count({ where: { orderId: lockedRefund.orderId } })
        const feeSnapshot = Array.isArray(lockedRefund.refundFeeSnapshot) ? lockedRefund.refundFeeSnapshot : []
        if (allocations > 0 && feeSnapshot.length === 0) {
          throw createHttpError(409, '退款缺少收费项明细，需财务补录后才能冲减分润')
        }
        const commissionableRefundCents = lockedRefund.commissionableAmount ?? lockedRefund.amount
        await applyCommissionRefundAdjustment(tx, lockedRefund.orderId, lockedRefund.id, lockedRefund.amount, request.user.sub, commissionableRefundCents)
        await recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: lockedRefund.orderId, orderNo: lockedRefund.orderNo, refundReference: lockedRefund.refundNo, refundAmountCents: lockedRefund.amount, paidAmountCents: lockedRefund.payment.amount, actorId: request.user.sub })
        await tx.paymentRefund.update({ where: { id: lockedRefund.id }, data: { commissionReviewStatus: 'applied' } })

        await tx.orderStatusLog.create({
          data: {
            orderId: lockedRefund.orderId,
            status: lockedRefund.order.status,
            message: `退款 ${lockedRefund.refundNo} 已审核完成，订单履约状态不变`
          }
        })

        await createFinancialPosting(tx, {
          postingType: 'refund_wallet',
          direction: 'outbound',
          amount: lockedRefund.amount,
          accountId: lockedRefund.accountId,
          orderId: lockedRefund.orderId,
          orderNo: lockedRefund.orderNo,
          relatedType: 'payment_refund',
          relatedId: lockedRefund.id,
          channel: 'wallet',
          channelTransactionNo: walletResult.transaction.id,
          idempotencyKey: `payment_refund:${lockedRefund.id}:posted`,
          description: `Payment refund ${lockedRefund.refundNo} wallet posting`,
          metadata: {
            refundNo: lockedRefund.refundNo,
            paymentNo: lockedRefund.paymentNo,
            walletTransactionId: walletResult?.transaction.id ?? null,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        const approved = await tx.paymentRefund.update({
          where: { id },
          data: {
            status: 'succeeded',
            reviewRemark: body.remark ?? null,
            reviewedAt,
            reviewedById: request.user.sub,
            walletTransactionId: walletResult?.transaction.id ?? null
          },
          include: refundInclude
        })

        await writeFinanceAuditLog(tx, {
          action: 'finance.refund.approve',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'payment_refund',
          targetId: lockedRefund.id,
          reason: body.remark,
          before: toRefundPayload(refund) as Prisma.InputJsonValue,
          after: toRefundPayload(approved) as Prisma.InputJsonValue,
          metadata: {
            refundNo: lockedRefund.refundNo,
            paymentNo: lockedRefund.paymentNo,
            orderNo: lockedRefund.orderNo,
            walletTransactionId: walletResult?.transaction.id ?? null,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        await syncCancellationRefundStatus(tx, approved.settlementId)
        return approved
      }, { isolationLevel: 'ReadCommitted' })

      return success({
        ...toRefundPayload(updatedRefund),
        action: body.action,
        orderStatus: updatedRefund.order.status
      })
    } catch (error) {
      return sendError(reply, error, 'review refund failed')
    }
  })
}

export function registerFinancePostV1FinanceRefundsByIdQueryRoute(app: FastifyInstance) {
  app.post('/v1/finance/refunds/:id/query', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const refund = await app.prisma.paymentRefund.findUnique({ where: { id }, include: { payment: true } })
      if (!refund) throw createHttpError(404, 'refund not found')
      if (!refund.provider || !['wechat', 'alipay'].includes(refund.provider)) throw createHttpError(409, '该退款单不是渠道退款')
      const notice = await queryOnlineRefund(refund.provider as 'wechat' | 'alipay', refund.refundNo, refund.paymentNo)
      if (!notice) throw createHttpError(502, '渠道退款状态暂不可查询')
      const updated = await settleOnlineRefund(notice)
      return success(toRefundPayload(await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id: updated.id }, include: refundInclude })))
    } catch (error) {
      return sendError(reply, error, 'query refund failed')
    }
  })
}
