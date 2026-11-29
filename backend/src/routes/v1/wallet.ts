import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import {
  createWalletWithdrawalRequest,
  getWalletTransactions,
  centsToYuan,
  yuanToCents
} from '../../services/wallet-service.js'
import { createUnifiedBusinessPayment, refreshUnifiedWalletPayment } from '../../services/unified-business-payment-service.js'
import { refreshWalletWechatTransfer } from '../../services/wechat-transfer-service.js'
import { wechatConfig } from '../../services/online-payment-gateway.js'
import { verifyPaymentPassword } from '../../services/payment-password-service.js'
import { listCustomerRentalTransactions } from '../../services/customer-rental-transactions.js'

const listWalletTransactionsQuerySchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})
const listWalletRechargesQuerySchema = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) })
const listOrderTransactionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(512).optional()
})

const createWalletWithdrawSchema = z.object({
  amount: z.number().positive(),
  accountType: z.enum(['wechat', 'alipay', 'bank']),
  accountInfo: z.string().trim().min(1).max(100),
  paymentPassword: z.string()
})

const createWalletRechargeSchema = z.object({
  amount: z.number().positive().min(1).max(50000),
  paymentMethod: z.enum(['wechat', 'alipay']),
  authCode: z.string().trim().optional()
})

export async function registerWalletRoutes(app: FastifyInstance) {
  app.get('/v1/wallet/recharges', { preHandler: [app.authenticate] }, async (request) => {
    const query = listWalletRechargesQuerySchema.parse(request.query)
    const where = { accountId: request.user.sub, businessType: 'wallet' }
    const [total, payments] = await Promise.all([
      app.prisma.businessOnlinePayment.count({ where }),
      app.prisma.businessOnlinePayment.findMany({ where, include: { refunds: { orderBy: { createdAt: 'desc' } }, rechargeCampaignClaim: true }, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize })
    ])
    const items = await Promise.all(payments.map(async (payment) => {
      const lots = await app.prisma.walletFundingLot.findMany({ where: { accountId: request.user.sub, sourceType: 'wallet_recharge', sourceId: payment.id } })
      const principal = lots.filter((lot) => lot.fundingType === 'recharge_principal')
      const bonus = lots.filter((lot) => lot.fundingType === 'recharge_bonus')
      const refund = payment.refunds[0]
      return { paymentNo: payment.paymentNo, status: payment.status, amount: centsToYuan(payment.amount), principalAmount: centsToYuan(payment.amount), bonusAmount: centsToYuan(payment.rechargeCampaignClaim?.bonusAmount ?? bonus.reduce((sum, lot) => sum + lot.originalAmount, 0)), consumedPrincipal: centsToYuan(principal.reduce((sum, lot) => sum + lot.consumedAmount, 0)), refundablePrincipal: centsToYuan(principal.reduce((sum, lot) => sum + lot.refundableAmount, 0)), refundStatus: refund?.status ?? null, refundNo: refund?.refundNo ?? null, paidAt: payment.paidAt?.toISOString() ?? null, createdAt: payment.createdAt.toISOString() }
    }))
    return success({ items, total, page: query.page, pageSize: query.pageSize, hasMore: query.page * query.pageSize < total })
  })

  app.get('/v1/wallet/transactions', { preHandler: [app.authenticate] }, async (request) => {
    const query = listWalletTransactionsQuerySchema.parse(request.query)
    const payload = await getWalletTransactions({
      accountId: request.user.sub,
      type: query.type,
      page: query.page,
      pageSize: query.pageSize
    })

    return success(payload)
  })

  app.get('/v1/wallet/order-transactions', { preHandler: [app.authenticate] }, async (request) => {
    const query = listOrderTransactionsQuerySchema.parse(request.query)
    return success(await listCustomerRentalTransactions(app.prisma, { accountId: request.user.sub, ...query }))
  })

  app.post('/v1/wallet/recharge', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = createWalletRechargeSchema.parse(request.body)
    const amountCents = yuanToCents(body.amount)
    const idempotencyKey = String(request.headers['idempotency-key'] ?? '').trim()
    if (!idempotencyKey || idempotencyKey.length > 120) return reply.status(400).send({ code: 400, message: '请提供有效的幂等键', data: null })

    try {
      const payment = await createUnifiedBusinessPayment({ businessType: 'wallet', businessId: `wallet-recharge-${request.user.sub}-${idempotencyKey}`, accountId: request.user.sub, provider: body.paymentMethod, amount: amountCents, authCode: body.authCode ?? '' })
      const stored = await app.prisma.businessOnlinePayment.findUnique({ where: { id: payment.id }, select: { paymentParams: true } })
      const params = stored?.paymentParams && typeof stored.paymentParams === 'object' && !Array.isArray(stored.paymentParams) ? stored.paymentParams as Record<string, unknown> : {}
      const campaign = params.rechargeCampaignSnapshot && typeof params.rechargeCampaignSnapshot === 'object' ? params.rechargeCampaignSnapshot as Record<string, unknown> : null
      const bonusCents = campaign && typeof campaign.rewardCents === 'number' ? campaign.rewardCents : 0
      return success({ paymentNo: payment.paymentNo, amount: centsToYuan(amountCents), principalAmount: centsToYuan(amountCents), bonusAmount: centsToYuan(bonusCents), creditedAmount: centsToYuan(amountCents + bonusCents), rechargeCampaign: campaign, paymentMethod: body.paymentMethod, paymentParams: payment.paymentParams })
    } catch (error) {
      const message = error instanceof Error ? error.message : '充值支付下单失败'
      return reply.status(400).send({ code: 400, message, data: null })
    }

  })

  app.get('/v1/wallet/recharge/:paymentNo/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { paymentNo } = request.params as { paymentNo: string }
    const payment = await app.prisma.businessOnlinePayment.findUnique({ where: { paymentNo } })
    if (!payment || payment.accountId !== request.user.sub || payment.businessType !== 'wallet') {
      return reply.status(404).send({ code: 404, message: '充值支付单不存在', data: null })
    }
    try {
      await refreshUnifiedWalletPayment(payment)
      const latest = await app.prisma.businessOnlinePayment.findUniqueOrThrow({ where: { id: payment.id } })
      const wallet = await app.prisma.account.findUniqueOrThrow({ where: { id: payment.accountId }, select: { balance: true } })
      return success({ paymentNo: latest.paymentNo, status: latest.status, amount: centsToYuan(latest.amount), balance: centsToYuan(wallet.balance), paidAt: latest.paidAt?.toISOString() ?? null })
    } catch (error) {
      return reply.status(409).send({ code: 409, message: error instanceof Error ? error.message : '充值状态查询失败', data: null })
    }
  })

  app.post('/v1/wallet/withdraw', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = createWalletWithdrawSchema.parse(request.body)
    const amountCents = yuanToCents(body.amount)

    try {
      await verifyPaymentPassword(app.prisma, request.user.sub, body.paymentPassword)
      const withdrawal = await app.prisma.$transaction((tx) =>
        createWalletWithdrawalRequest(tx, {
          accountId: request.user.sub,
          amount: amountCents,
          accountType: body.accountType,
          accountInfo: body.accountInfo
        })
      )

      return success({
        id: withdrawal.id,
        withdrawalNo: withdrawal.withdrawalNo,
        amount: centsToYuan(withdrawal.amount),
        accountType: withdrawal.accountType,
        accountInfo: withdrawal.accountInfo,
        status: withdrawal.status,
        estimatedArrival: '请以实际到账为准',
        createdAt: withdrawal.createdAt.toISOString()
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '提现申请失败'
      const statusCode = ['单次提现金额不能低于 100 元', '可提现余额不足'].includes(message) ? 400 : 404
      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })

  app.get('/v1/wallet/withdrawals/:withdrawalNo/transfer', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const { withdrawalNo } = request.params as { withdrawalNo: string }
      const withdrawal = await app.prisma.walletWithdrawal.findUnique({ where: { withdrawalNo } })
      if (!withdrawal || withdrawal.accountId !== request.user.sub) return reply.status(404).send({ code: 404, message: '提现单不存在', data: null })
      const transfer = await app.prisma.walletTransfer.findUnique({ where: { withdrawalId: withdrawal.id } })
      if (!transfer) return reply.status(409).send({ code: 409, message: '提现尚未提交微信转账', data: null })
      const fresh = transfer.status === 'SUCCESS' || transfer.status === 'CLOSED' || transfer.status === 'ABNORMAL' ? transfer : await refreshWalletWechatTransfer(transfer.transferNo)
      const config = await wechatConfig()
      return success({ transferNo: fresh?.transferNo, status: fresh?.status, packageInfo: fresh?.packageInfo ?? null, appId: config.appId, mchId: config.mchId })
    } catch (error) { return reply.status(409).send({ code: 409, message: error instanceof Error ? error.message : '提现转账查询失败', data: null }) }
  })
}
