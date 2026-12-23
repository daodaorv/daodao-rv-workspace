import type { FastifyInstance, FastifyRequest } from 'fastify'
import { customAlphabet } from "nanoid";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { createFinancialPosting } from "../../services/financial-posting-service.js";
import { applyCommissionRefundAdjustment } from "../../services/commission-settlement-service.js";
import { recoverInviteRewardForRefund } from "../../services/invite-reward-recovery-service.js";
import { releaseDailyRentalCoupon } from "../../services/coupon-service.js";
import { applyWalletPaymentRefund, yuanToCents } from "../../services/wallet-service.js";
import { alipayConfig, queryOnlineRefund, queryOnlineRefundForRecovery, submitOnlineRefund, wechatConfig, type PaymentProvider, type RefundNotice } from '../../services/online-payment-gateway.js'
import { isLateReceiptRefund, lateReceiptRecoveryPrefix, lockPaymentBusiness, settleOnlineRefund } from '../../services/online-payment-service.js'
import { syncCancellationRefundStatus } from '../../services/rental-cancellation-refund-status.js'
import { acquireTransactionLock } from '../../lib/transaction-lock.js'
import { buildPagination, centsToYuan, createHttpError, getAdminAuthorizationContext, toIsoString } from '../admin-helpers.js'
import { refundInclude, toRefundPayload, writeFinanceAuditLog, sendError } from './shared.js'
import { readRefundFeeItems } from './refund-fee-items.js'

const refundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const ACTIVE_REFUND_STATUSES = ['pending', 'approved', 'submitting', 'processing', 'succeeded']

const FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT = '确认创建退款单'

const FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT = '确认通过退款审核'

const FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT = '确认驳回退款审核'
const FINANCE_REFUND_RECOVER_SECOND_CONFIRM_TEXT = '确认核查并恢复迟到退款'

async function getMobileRefundCapabilities(app: FastifyInstance, request: FastifyRequest) {
  if (request.user.userType !== 'staff') throw createHttpError(403, '请使用移动管理端员工账号')
  const context = await getAdminAuthorizationContext(app, request)
  const permissions = context.dataScope.type === 'platform' ? context.permissions : []
  const canReview = permissions.includes('finance.refunds.review')
  return {
    canView: canReview || permissions.includes('finance.view'),
    canCreate: permissions.includes('finance.refunds.create'),
    canReview,
    confirmationText: {
      create: FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT,
      approve: FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT,
      reject: FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT
    }
  }
}

async function requireRefundAccess(app: FastifyInstance, request: FastifyRequest, _mobile: boolean, capability: 'canView' | 'canCreate' | 'canReview') {

  const capabilities = await getMobileRefundCapabilities(app, request)
  if (!capabilities[capability]) throw createHttpError(403, '当前账号没有平台退款权限')
}

function toMobileRefundPayload(refund: Parameters<typeof toRefundPayload>[0]) {
  return {
    id: refund.id,
    refundNo: refund.refundNo,
    paymentNo: refund.paymentNo,
    orderNo: refund.orderNo,
    amount: centsToYuan(refund.amount),
    feeItems: readRefundFeeItems(refund.refundFeeSnapshot),
    reason: refund.reason,
    status: refund.status,
    provider: refund.provider,
    channelStatus: refund.channelStatus,
    reviewRemark: refund.reviewRemark,
    createdAt: refund.createdAt.toISOString(),
    reviewedAt: toIsoString(refund.reviewedAt),
    orderStatus: refund.order.status,
    paymentMethod: refund.payment.paymentMethod
  }
}

export function registerMobileFinanceRefundCapabilitiesRoute(app: FastifyInstance) {
  app.get('/v1/finance/refunds/capabilities', { preHandler: [app.authenticate] }, async request => {
    return success(await getMobileRefundCapabilities(app, request))
  })
}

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

function validateRefundFeeItems(items: z.infer<typeof createRefundSchema>['feeItems'], amount: number, originalSnapshot: unknown) {
  if (!items) return { snapshot: [], commissionableCents: null as number | null }
  const source = new Map(readRefundFeeItems(originalSnapshot).map(item => [item.id, item]))
  const ids = new Set<string>()
  let total = 0
  let commissionable = 0
  const snapshot = items.map(item => {
    if (ids.has(item.id)) throw createHttpError(400, '退款收费项重复')
    ids.add(item.id)
    const original = source.get(item.id)
    if (!original || item.amountCents > original.amountCents) throw createHttpError(400, '退款收费项需来自原订单，退款金额不能超过原收费项')
    total += item.amountCents
    if (!original.excludeFromCommission) commissionable += item.amountCents
    return { ...original, amountCents: item.amountCents }
  }).filter(item => item.amountCents > 0)
  if (total !== amount) throw createHttpError(400, '退款收费项金额合计必须等于退款金额')
  return { snapshot, commissionableCents: commissionable }
}

const reviewRefundSchema = z.object({
  action: z.enum(['approve', 'reject', 'recover']),
  remark: z.string().trim().max(300).optional(),
  bankRefundReference: z.string().trim().min(1).max(100).optional(),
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
        in: ACTIVE_REFUND_STATUSES
      }
    },
    _sum: {
      amount: true
    }
  })

  return input.paymentAmount - (refunded._sum.amount ?? 0)
}

async function getRefundFeeBalances(tx: Prisma.TransactionClient, orderId: string, originalSnapshot: unknown) {
  const fees = readRefundFeeItems(originalSnapshot)
  if (!fees.length) return []
  const previous = await tx.paymentRefund.findMany({
    where: { orderId, status: { in: ACTIVE_REFUND_STATUSES } }, select: { refundFeeSnapshot: true }
  })
  const allocated = new Map<string, number>()
  for (const refund of previous) {
    for (const item of readRefundFeeItems(refund.refundFeeSnapshot)) {
      allocated.set(item.id, (allocated.get(item.id) ?? 0) + item.amountCents)
    }
  }
  return fees.map(fee => ({ ...fee, remainingCents: Math.max(0, fee.amountCents - (allocated.get(fee.id) ?? 0)) }))
}

async function assertRentalRefundAllowed(tx: Prisma.TransactionClient, refund: {
  id?: string
  paymentId?: string
  refundNo?: string
  orderId: string
  order: { status: string }
  amount: number
  settlementId: string | null
}) {
  const status = refund.order.status
  if (refund.settlementId) {
    if (!['cancelled', 'refunded'].includes(status)) throw createHttpError(409, '取消退款仅可在订单取消后执行')
    return
  }
  if (status === 'cancelled' && refund.paymentId && refund.refundNo && isLateReceiptRefund({ paymentId: refund.paymentId, refundNo: refund.refundNo })) {
    const receipt = await tx.payment.findUniqueOrThrow({ where: { id: refund.paymentId } })
    if (receipt.orderId === refund.orderId && receipt.status === 'success' && receipt.amount === refund.amount &&
        (receipt.paymentParams as Prisma.JsonObject | null)?.closedOrderReceipt === true) return
  }
  if (['cancelled', 'refunded'].includes(status)) throw createHttpError(409, '已取消订单请处理关联的取消退款单')
  if (status === 'completed') return
  if (!['pending', 'paid', 'confirmed', 'ready', 'in_use'].includes(status)) {
    throw createHttpError(409, '当前订单状态不支持此退款操作')
  }
  const [payment, reserved] = await Promise.all([
    tx.payment.aggregate({ where: { orderId: refund.orderId, status: 'success' }, _sum: { amount: true } }),
    tx.paymentRefund.aggregate({
      where: { orderId: refund.orderId, id: refund.id ? { not: refund.id } : undefined, status: { in: ACTIVE_REFUND_STATUSES } },
      _sum: { amount: true }
    })
  ])
  if ((reserved._sum.amount ?? 0) + refund.amount >= (payment._sum.amount ?? 0)) {
    throw createHttpError(409, '履约未完成的订单不能直接全额退款，请在订单中心取消并退款或处理售后结算')
  }
}

export function registerFinanceGetV1FinanceRefundsRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/refunds', { preHandler: [app.authenticate] }, async (request) => {
    await requireRefundAccess(app, request, mobile, 'canView')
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
      refunds: mobile ? refunds.map(toMobileRefundPayload) : refunds.map(toRefundPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerFinancePostV1FinanceRefundsRoute(app: FastifyInstance, mobile = false) {
  if (mobile) app.get('/v1/finance/refunds/preview', { preHandler: [app.authenticate] }, async request => {
    await requireRefundAccess(app, request, true, 'canCreate')
    const { paymentNo } = z.object({ paymentNo: z.string().trim().min(1).max(120) }).parse(request.query)
    const payment = await app.prisma.payment.findUnique({
      where: { paymentNo }, select: { id: true, status: true, amount: true, orderId: true, order: { select: { orderNo: true, commissionFeeSnapshot: true } } }
    })
    if (!payment) throw createHttpError(404, '未找到订单支付单')
    if (payment.status !== 'success') throw createHttpError(409, '只有已支付成功的支付单才能退款')
    const [remaining, feeItems] = await Promise.all([
      getRemainingRefundableAmount(app.prisma, { paymentId: payment.id, paymentAmount: payment.amount }),
      getRefundFeeBalances(app.prisma, payment.orderId, payment.order.commissionFeeSnapshot)
    ])
    return success({ paymentNo, orderNo: payment.order.orderNo, remainingCents: Math.max(0, remaining), feeItems })
  })


  app.post('/v1/finance/refunds', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireRefundAccess(app, request, mobile, 'canCreate')
      const body = createRefundSchema.parse(request.body)
      if (body.secondConfirmText !== FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT) {
        throw createHttpError(400, '退款二次确认信息不一致，请重新核对')
      }
      const amount = yuanToCents(body.amount)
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
        throw createHttpError(404, '未找到订单支付单')
      }
      if (payment.status !== 'success') {
        throw createHttpError(409, '只有已支付成功的支付单才能退款')
      }

      const refund = await app.prisma.$transaction(async (tx) => {
        await lockPaymentBusiness(tx, 'order', payment.orderId)
        const lockedPayment = await tx.payment.findUniqueOrThrow({ where: { id: payment.id }, include: { order: true } })
        if (lockedPayment.status !== 'success') throw createHttpError(409, '只有已支付成功的支付单才能退款')
        if (amount <= 0) throw createHttpError(400, '退款金额须大于零分')
        const refundFee = validateRefundFeeItems(body.feeItems, amount, lockedPayment.order.commissionFeeSnapshot)
        const existing = await tx.paymentRefund.findFirst({
          where: { paymentId: payment.id, settlementId: null, amount, reason: body.reason, status: { in: ['pending', 'approved', 'submitting', 'processing'] } },
          include: refundInclude
        })
        if (existing) {
          if (body.feeItems) {
            const recorded = new Map(readRefundFeeItems(existing.refundFeeSnapshot).map(item => [item.id, item.amountCents]))
            if (recorded.size !== refundFee.snapshot.length || refundFee.snapshot.some(item => recorded.get(item.id) !== item.amountCents)) {
              throw createHttpError(409, '相同退款金额及原因已有退款单，请先核对原单收费项')
            }
          }
          await assertRentalRefundAllowed(tx, existing)
          return existing
        }
        if (refundFee.snapshot.length) {
          const balances = await getRefundFeeBalances(tx, payment.orderId, lockedPayment.order.commissionFeeSnapshot)
          const byId = new Map(balances.map(item => [item.id, item.remainingCents]))
          if (refundFee.snapshot.some(item => item.amountCents > (byId.get(item.id) ?? 0))) throw createHttpError(409, '退款金额超过收费项剩余金额，请重新核对支付单')
        }
        const remainingUnderLock = await getRemainingRefundableAmount(tx, {
          paymentId: payment.id,
          paymentAmount: lockedPayment.amount
        })
        if (amount > remainingUnderLock) {
          const lockedExisting = await tx.paymentRefund.findFirst({ where: { paymentId: payment.id, status: { in: ['pending', 'approved', 'submitting', 'processing'] } }, orderBy: { createdAt: 'desc' }, select: { refundNo: true } })
          throw createHttpError(409, lockedExisting
            ? `该支付单已有退款单 ${lockedExisting.refundNo} 处理中，请勿重复创建`
            : '退款金额超过该支付单剩余可退款金额，请勿重复提交退款')
        }
        await assertRentalRefundAllowed(tx, { order: lockedPayment.order, orderId: payment.orderId, amount, settlementId: null })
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
      }, { isolationLevel: 'ReadCommitted' })

      return success(mobile ? toMobileRefundPayload(refund) : toRefundPayload(refund))
    } catch (error) {
      return sendError(reply, error, 'create refund failed')
    }
  })
}

type FinanceRefundActor = { id: string; phone?: string | null }
type FinanceRefund = Prisma.PaymentRefundGetPayload<{ include: typeof refundInclude }>
const REFUND_SUBMISSION_GRACE_MS = 60_000

function auditLateReceiptRecovery(refund: FinanceRefund, actor: FinanceRefundActor, notice: RefundNotice, unknownSubmission = false) {
  return async (tx: Prisma.TransactionClient, after: { status: string; channelStatus: string | null }, replacementRefundNo?: string) => {
    const submissionVersion = unknownSubmission && after.status !== 'succeeded' ? refund.submittedAt?.toISOString() ?? null : undefined
    if ((unknownSubmission || after.status === 'succeeded') && await tx.adminAuditLog.findFirst({ where: { module: 'finance', action: 'finance.refund.recover',
      targetType: 'payment_refund', targetId: refund.id,
      AND: [{ after: { path: '$.status', equals: after.status } }, { after: { path: '$.channelStatus', equals: after.channelStatus ?? Prisma.JsonNull } }],
      ...(submissionVersion !== undefined ? { metadata: { path: '$.submissionVersion', equals: submissionVersion ?? Prisma.JsonNull } } : {})
    }, select: { id: true } })) return
    await writeFinanceAuditLog(tx, { action: 'finance.refund.recover', actorId: actor.id, actorPhone: actor.phone,
      targetType: 'payment_refund', targetId: refund.id, before: { status: refund.status, channelStatus: refund.channelStatus },
      after: { status: after.status, channelStatus: after.channelStatus },
      metadata: { refundNo: refund.refundNo, provider: notice.provider, channelStatus: notice.status, ...(replacementRefundNo ? { replacementRefundNo } : {}),
        ...(submissionVersion !== undefined ? { submissionVersion } : {}),
        highRiskSecondConfirm: true, secondConfirmText: FINANCE_REFUND_RECOVER_SECOND_CONFIRM_TEXT } })
  }
}

async function submitClaimedOnlineRefund(app: FastifyInstance, claim: FinanceRefund, provider: PaymentProvider, expectedMerchantId?: string) {
  const { id, paymentNo, refundNo, amount, reason, submittedAt } = claim
  const claimWhere = { id, status: 'processing', channelStatus: 'SUBMITTING', submittedAt }
  let result: Awaited<ReturnType<typeof submitOnlineRefund>>
  try {
    const request = { provider, paymentNo, refundNo, amount, totalAmount: claim.payment.amount, reason }
    result = expectedMerchantId === undefined ? await submitOnlineRefund(request) : await submitOnlineRefund(request, expectedMerchantId)
  } catch {
    app.log.warn({ refundId: id }, 'refund submission outcome unknown')
    await app.prisma.paymentRefund.updateMany({ where: claimWhere, data: { channelStatus: 'SUBMISSION_UNKNOWN' } })
    const current = await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
    if (current.status === 'succeeded' || current.status === 'failed') return current
    throw createHttpError(502, '退款提交结果待核查，请查询渠道状态，勿重复审核')
  }
  if (result.status === 'SUCCESS') {
    await settleOnlineRefund({ ...result, refundNo, paymentNo, amount }, 'submission')
    return app.prisma.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
  }
  return app.prisma.$transaction(async tx => {
    await lockPaymentBusiness(tx, 'order', claim.orderId)
    const change = await tx.paymentRefund.updateMany({ where: claimWhere, data: {
      status: result.status === 'PROCESSING' ? 'processing' : 'failed', provider: result.provider,
      channelRefundNo: result.channelRefundNo ?? null, channelStatus: result.status
    } })
    const current = await tx.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
    if (change.count) await syncCancellationRefundStatus(tx, current.settlementId)
    return current
  }, { isolationLevel: 'ReadCommitted' })
}

async function recoverUnknownLateReceiptRefund(app: FastifyInstance, refund: FinanceRefund, actor: FinanceRefundActor, provider: PaymentProvider) {
  if (refund.channelStatus === 'SUBMITTING' && (!refund.submittedAt || Date.now() - refund.submittedAt.getTime() < REFUND_SUBMISSION_GRACE_MS)) {
    throw createHttpError(409, '退款正在提交，请稍后核查')
  }
  const payment = await app.prisma.payment.findUniqueOrThrow({ where: { id: refund.paymentId }, select: { paymentParams: true } })
  const paymentParams = payment.paymentParams as Prisma.JsonObject | null
  const merchantId = typeof paymentParams?.merchantId === 'string' ? paymentParams.merchantId : undefined
  let result: Awaited<ReturnType<typeof queryOnlineRefundForRecovery>>
  try {
    const channel = provider === 'wechat' ? { provider, config: await wechatConfig() } : { provider, config: await alipayConfig() }
    result = await queryOnlineRefundForRecovery(channel, refund.refundNo, refund.paymentNo, merchantId)
  }
  catch { throw createHttpError(502, '渠道退款状态暂不可查询') }
  if (!result || (provider === 'alipay' && (result === 'absent' || result.status !== 'SUCCESS'))) {
    throw createHttpError(502, '渠道暂无法确认该退款单状态，请继续核查')
  }
  if (result !== 'absent') {
    // 支付宝未返回最终状态时，只有能核对原退款身份的结果才可入库。
    await settleOnlineRefund(result, 'submission', {
      unknownSubmission: { submittedAt: refund.submittedAt, channelStatus: refund.channelStatus },
      auditResult: auditLateReceiptRecovery(refund, actor, result, true)
    })
    return app.prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id }, include: refundInclude })
  }
  const claim = await app.prisma.$transaction(async tx => {
    await lockPaymentBusiness(tx, 'order', refund.orderId)
    const current = await tx.paymentRefund.findUniqueOrThrow({ where: { id: refund.id }, include: refundInclude })
    if (current.status !== 'processing' || current.channelStatus !== refund.channelStatus ||
        current.submittedAt?.getTime() !== refund.submittedAt?.getTime()) {
      throw createHttpError(409, '退款单状态已变化，请刷新后核对')
    }
    await assertRentalRefundAllowed(tx, current)
    if (await tx.paymentRefund.findFirst({ where: { paymentId: current.paymentId, id: { not: current.id },
      status: { in: ACTIVE_REFUND_STATUSES } }, select: { id: true } })) throw createHttpError(409, '已存在退款单，请核对该退款单')
    const claimed = await tx.paymentRefund.update({ where: { id: current.id }, data: {
      channelStatus: 'SUBMITTING', submittedAt: new Date(Math.max(Date.now(), (current.submittedAt?.getTime() ?? 0) + 1))
    }, include: refundInclude })
    await writeFinanceAuditLog(tx, { action: 'finance.refund.resubmit_channel', actorId: actor.id, actorPhone: actor.phone,
      targetType: 'payment_refund', targetId: current.id, before: { status: current.status, channelStatus: current.channelStatus },
      after: { status: claimed.status, channelStatus: claimed.channelStatus }, metadata: { refundNo: current.refundNo,
        provider, lookupResult: 'RESOURCE_NOT_EXISTS', highRiskSecondConfirm: true, secondConfirmText: FINANCE_REFUND_RECOVER_SECOND_CONFIRM_TEXT } })
    return claimed
  }, { isolationLevel: 'ReadCommitted' })
  return submitClaimedOnlineRefund(app, claim, provider, merchantId)
}

async function recoverLateReceiptRefund(app: FastifyInstance, refund: FinanceRefund, actor: FinanceRefundActor) {
  const provider = refund.payment.paymentMethod
  if (isLateReceiptRefund(refund) && refund.status === 'processing' &&
      ['SUBMITTING', 'SUBMISSION_UNKNOWN'].includes(refund.channelStatus ?? '') && (provider === 'wechat' || provider === 'alipay')) {
    return recoverUnknownLateReceiptRefund(app, refund, actor, provider)
  }
  if (!isLateReceiptRefund(refund) || !['failed', 'processing'].includes(refund.status) ||
      !['CLOSED', 'ABNORMAL'].includes(refund.channelStatus ?? '') || (provider !== 'wechat' && provider !== 'alipay')) {
    throw createHttpError(409, '该退款单不在迟到退款核查状态')
  }
  const notice = await queryOnlineRefund(provider, refund.refundNo, refund.paymentNo)
  if (!notice) throw createHttpError(502, '渠道退款状态暂不可查询')
  if (notice.provider !== provider || notice.refundNo !== refund.refundNo || notice.paymentNo !== refund.paymentNo || notice.amount !== refund.amount) {
    throw createHttpError(409, '渠道查询结果与原退款单不匹配')
  }
  const audit = auditLateReceiptRecovery(refund, actor, notice)
  if (notice.status === 'SUCCESS') {
    await settleOnlineRefund(notice, 'submission', { auditResult: audit })
    return app.prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id }, include: refundInclude })
  }
  return app.prisma.$transaction(async tx => {
    await lockPaymentBusiness(tx, 'order', refund.orderId)
    const current = await tx.paymentRefund.findUniqueOrThrow({ where: { id: refund.id }, include: refundInclude })
    if (current.status === 'succeeded') {
      await audit(tx, current)
      return current
    }
    if (current.status !== refund.status || current.channelStatus !== refund.channelStatus) {
      throw createHttpError(409, '退款单状态已变化，请刷新后核对')
    }
    await assertRentalRefundAllowed(tx, current)
    const siblings = await tx.paymentRefund.findMany({ where: { paymentId: current.paymentId, id: { not: current.id } },
      select: { refundNo: true, paymentId: true, status: true, channelStatus: true } })
    const recoveries = siblings.filter(row => isLateReceiptRefund(row) && row.refundNo.startsWith(lateReceiptRecoveryPrefix(current.paymentId)))
    if (recoveries.some(row => !current.refundNo.startsWith('RR') || row.refundNo > current.refundNo)) {
      throw createHttpError(409, '已有后续退款单，请核对最新退款单')
    }
    if (siblings.some(row => ACTIVE_REFUND_STATUSES.includes(row.status) ||
      (isLateReceiptRefund(row) && row.status === 'failed' && row.channelStatus !== 'CLOSED'))) {
      throw createHttpError(409, '已存在退款单，请核对该退款单')
    }
    if (notice.status !== 'CLOSED') {
      if (current.status === 'processing' && current.channelStatus === notice.status) return current
      const updated = await tx.paymentRefund.update({ where: { id: current.id },
        data: { status: 'processing', channelStatus: notice.status, lastQueriedAt: new Date() }, include: refundInclude })
      await audit(tx, updated)
      return updated
    }
    const sequence = siblings.filter(isLateReceiptRefund).length + 1
    const refundNo = lateReceiptRecoveryPrefix(current.paymentId) + sequence.toString(16).padStart(6, '0')
    await tx.paymentRefund.update({ where: { id: current.id }, data: { status: 'failed', channelStatus: 'CLOSED', lastQueriedAt: new Date() } })
    const replacement = await tx.paymentRefund.create({ data: { refundNo, paymentId: current.paymentId, paymentNo: current.paymentNo,
      orderId: current.orderId, orderNo: current.orderNo, accountId: current.accountId, amount: current.amount, provider,
      reason: '迟到退款渠道已关闭，财务重新申请原路退款', commissionableAmount: 0 }, include: refundInclude })
    await audit(tx, { status: 'failed', channelStatus: 'CLOSED' }, refundNo)
    return replacement
  }, { isolationLevel: 'ReadCommitted' })
}

async function reviewFinanceRefund(
  app: FastifyInstance,
  id: string,
  body: z.infer<typeof reviewRefundSchema>,
  actor: FinanceRefundActor
) {
  const reviewedAt = new Date()

  const refund = await app.prisma.paymentRefund.findUnique({
    where: { id },
    include: refundInclude
  })

  if (!refund) {
    throw createHttpError(404, '未找到退款单')
  }
  if (body.action === 'recover') return recoverLateReceiptRefund(app, refund, actor)
  if (refund.status !== 'pending') {
    throw createHttpError(409, '退款单已不在待审核状态，请刷新后核对')
  }
  const onlineProvider = refund.payment.paymentMethod === 'wechat' || refund.payment.paymentMethod === 'alipay' ? refund.payment.paymentMethod : null
  const channelClaim = body.action === 'approve' && onlineProvider ? await app.prisma.$transaction(async tx => {
    await lockPaymentBusiness(tx, 'order', refund.orderId)
    const locked = await tx.paymentRefund.findUniqueOrThrow({ where: { id }, include: refundInclude })
    if (locked.status !== 'pending') throw createHttpError(409, '退款单已不在待审核状态，请刷新后核对')
    await assertRentalRefundAllowed(tx, locked)
    const allocations = await tx.commissionAllocation.count({ where: { orderId: locked.orderId } })
    if (isLateReceiptRefund(locked)) {
      const alreadyRefunded = await tx.paymentRefund.findFirst({ where: { paymentId: locked.paymentId, id: { not: locked.id },
        status: { in: ACTIVE_REFUND_STATUSES } } })
      if (alreadyRefunded) throw createHttpError(409, '已存在退款单，请核对该退款单')
    } else if (allocations > 0 && (!Array.isArray(locked.refundFeeSnapshot) || locked.refundFeeSnapshot.length === 0)) {
      throw createHttpError(409, '退款缺少收费项明细，需财务补录后才能冲减分润')
    }
    const claimed = await tx.paymentRefund.update({ where: { id }, data: {
      status: 'processing', provider: onlineProvider, channelStatus: 'SUBMITTING', submittedAt: reviewedAt,
      reviewRemark: body.remark ?? null, reviewedAt, reviewedById: actor.id
    }, include: refundInclude })
    await syncCancellationRefundStatus(tx, claimed.settlementId)
    await writeFinanceAuditLog(tx, { action: 'finance.refund.submit_channel', actorId: actor.id, actorPhone: actor.phone,
      targetType: 'payment_refund', targetId: id, reason: body.remark, before: toRefundPayload(locked) as Prisma.InputJsonValue,
      after: toRefundPayload(claimed) as Prisma.InputJsonValue, metadata: { refundNo: locked.refundNo, provider: onlineProvider,
        channelStatus: 'SUBMITTING', highRiskSecondConfirm: true, secondConfirmText: body.secondConfirmText } })
    return claimed
  }, { isolationLevel: 'ReadCommitted' }) : null
  if (channelClaim && onlineProvider) return submitClaimedOnlineRefund(app, channelClaim, onlineProvider)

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
      throw createHttpError(404, '未找到退款单')
    }
    if (lockedRefund.status !== 'pending') {
      throw createHttpError(409, '退款单已不在待审核状态，请刷新后核对')
    }

    if (body.action === 'reject') {
      const rejected = await tx.paymentRefund.update({
        where: { id },
        data: {
          status: 'rejected',
          reviewRemark: body.remark ?? null,
          reviewedAt,
          reviewedById: actor.id
        },
        include: refundInclude
      })

      await syncCancellationRefundStatus(tx, rejected.settlementId)
      await writeFinanceAuditLog(tx, {
        action: 'finance.refund.reject',
        actorId: actor.id,
        actorPhone: actor.phone,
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

    await assertRentalRefundAllowed(tx, lockedRefund)
    const method = lockedRefund.payment.paymentMethod
    const bankReference = body.bankRefundReference
    if (method === 'bank_transfer') {
      if (!bankReference) throw createHttpError(409, '请先完成原账户退款并填写银行退款流水号')
      await acquireTransactionLock(tx, `rental-bank-refund:${bankReference.toLowerCase()}`)
      const existing = await tx.financialPostingLedger.findFirst({
        where: { channel: 'bank_transfer', channelTransactionNo: bankReference }
      })
      if (existing) throw createHttpError(409, '银行退款流水号已登记')
    } else if (method !== 'balance') {
      throw createHttpError(409, '原支付方式不支持自动退款')
    }

    const walletResult = method === 'balance' ? await applyWalletPaymentRefund(tx, {
      accountId: lockedRefund.accountId,
      refundId: lockedRefund.id,
      refundNo: lockedRefund.refundNo,
      paymentId: lockedRefund.paymentId,
      orderNo: lockedRefund.orderNo,
      amount: lockedRefund.amount
    }) : null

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
    await applyCommissionRefundAdjustment(tx, lockedRefund.orderId, lockedRefund.id, lockedRefund.amount, actor.id, commissionableRefundCents, { rentalRefundNo: lockedRefund.refundNo })
    await recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: lockedRefund.orderId, orderNo: lockedRefund.orderNo, refundReference: lockedRefund.refundNo, refundAmountCents: lockedRefund.amount, paidAmountCents: lockedRefund.payment.amount, actorId: actor.id })
    await tx.paymentRefund.update({ where: { id: lockedRefund.id }, data: { commissionReviewStatus: 'applied' } })

    await tx.orderStatusLog.create({
      data: {
        orderId: lockedRefund.orderId,
        status: lockedRefund.order.status,
        message: `退款 ${lockedRefund.refundNo} 已审核完成，订单履约状态不变`
      }
    })

    await createFinancialPosting(tx, {
      postingType: walletResult ? 'refund_wallet' : 'refund_channel',
      direction: 'outbound',
      amount: lockedRefund.amount,
      accountId: lockedRefund.accountId,
      orderId: lockedRefund.orderId,
      orderNo: lockedRefund.orderNo,
      relatedType: 'payment_refund',
      relatedId: lockedRefund.id,
      channel: walletResult ? 'wallet' : 'bank_transfer',
      channelTransactionNo: walletResult?.transaction.id ?? bankReference,
      idempotencyKey: `payment_refund:${lockedRefund.id}:posted`,
      description: `退款 ${lockedRefund.refundNo} 入账`,
      metadata: {
        refundNo: lockedRefund.refundNo,
        paymentNo: lockedRefund.paymentNo,
        walletTransactionId: walletResult?.transaction.id ?? null,
        bankRefundReference: bankReference ?? null,
        highRiskSecondConfirm: true,
        secondConfirmText: body.secondConfirmText
      } as Prisma.InputJsonValue
    })

    const approved = await tx.paymentRefund.update({
      where: { id },
      data: {
        status: 'succeeded',
        succeededAt: reviewedAt,
        channelRefundNo: walletResult ? null : bankReference,
        reviewRemark: body.remark ?? null,
        reviewedAt,
        reviewedById: actor.id,
        walletTransactionId: walletResult?.transaction.id ?? null
      },
      include: refundInclude
    })

    await writeFinanceAuditLog(tx, {
      action: 'finance.refund.approve',
      actorId: actor.id,
      actorPhone: actor.phone,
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

  return updatedRefund
}

export async function dispatchRentalCancellationRefunds(app: FastifyInstance, settlementId: string, actor: FinanceRefundActor) {
  const rows = await app.prisma.paymentRefund.findMany({
    where: { settlementId },
    include: refundInclude,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
  })
  const refunds: Array<{ id: string; refundNo: string; status: string; paymentMethod: string; message?: string }> = []
  for (const row of rows) {
    const paymentMethod = row.payment.paymentMethod
    const identity = { id: row.id, refundNo: row.refundNo, paymentMethod }
    if (row.status !== 'pending' || paymentMethod === 'bank_transfer') {
      refunds.push({ ...identity, status: row.status })
      continue
    }
    try {
      const updated = await reviewFinanceRefund(app, row.id, {
        action: 'approve',
        remark: '订单中心确认取消并退款',
        secondConfirmText: FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT
      }, actor)
      refunds.push({ ...identity, status: updated.status })
    } catch {
      app.log.warn({ refundId: row.id }, '订单取消退款提交未完成')
      const current = await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id: row.id }, select: { status: true } })
      refunds.push({ ...identity, status: current.status, message: current.status === 'pending'
        ? '退款暂未提交，请在订单中心重试或联系财务核查'
        : '请查询退款渠道状态' })
    }
  }
  return { refunds }
}

export function registerFinancePatchV1FinanceRefundsByIdReviewRoute(app: FastifyInstance, mobile = false) {


  app.patch('/v1/finance/refunds/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireRefundAccess(app, request, mobile, 'canReview')
      const { id } = request.params as { id: string }
      const body = reviewRefundSchema.parse(request.body)
      const expectedSecondConfirmText =
        body.action === 'approve'
          ? FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT
          : body.action === 'recover' ? FINANCE_REFUND_RECOVER_SECOND_CONFIRM_TEXT : FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT
      if (body.secondConfirmText !== expectedSecondConfirmText) {
        throw createHttpError(400, '退款二次确认信息不一致，请重新核对')
      }
      const updatedRefund = await reviewFinanceRefund(app, id, body, { id: request.user.sub, phone: request.user.phone })

      return success({
        ...(mobile ? toMobileRefundPayload(updatedRefund) : toRefundPayload(updatedRefund)),
        action: body.action,
        orderStatus: updatedRefund.order.status
      })
    } catch (error) {
      return sendError(reply, error, 'review refund failed')
    }
  })
}

export function registerFinancePostV1FinanceRefundsByIdQueryRoute(app: FastifyInstance, mobile = false) {
  app.post('/v1/finance/refunds/:id/query', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireRefundAccess(app, request, mobile, 'canReview')
      const { id } = request.params as { id: string }
      const refund = await app.prisma.paymentRefund.findUnique({ where: { id }, include: { payment: true } })
      if (!refund) throw createHttpError(404, '未找到退款单')
      if (!refund.provider || !['wechat', 'alipay'].includes(refund.provider)) throw createHttpError(409, '该退款单不是渠道退款')
      const notice = await queryOnlineRefund(refund.provider as 'wechat' | 'alipay', refund.refundNo, refund.paymentNo)
      if (!notice) throw createHttpError(502, '渠道退款状态暂不可查询')
      const updated = await settleOnlineRefund(notice)
      const refreshed = await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id: updated.id }, include: refundInclude })
      return success(mobile ? toMobileRefundPayload(refreshed) : toRefundPayload(refreshed))
    } catch (error) {
      return sendError(reply, error, 'query refund failed')
    }
  })
}
