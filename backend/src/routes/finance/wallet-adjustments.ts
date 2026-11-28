import { requireFinanceAccess } from './mobile-access.js'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { success } from '../../lib/response.js'
import { ensureAdminActionPermission } from '../admin-helpers.js'
import { adminWalletRecharge, adminWalletRechargeReversal, toWalletTransactionPayload } from '../../services/wallet-service.js'

const rechargeSchema = z.object({ accountId: z.string().trim().min(1), amount: z.number().positive(), reason: z.string().trim().min(1).max(300), idempotencyKey: z.string().trim().min(8).max(120) }).strict()
const reversalSchema = z.object({ transactionId: z.string().trim().min(1), reason: z.string().trim().min(1).max(300), idempotencyKey: z.string().trim().min(8).max(120) }).strict()
function sendError(reply: FastifyReply, error: unknown) {
  const message = error instanceof Error ? error.message : '钱包调整失败'
  const status = message === '用户不存在' ? 404 : message.includes('幂等') || message.includes('余额') || message.includes('重复') || message.includes('不可冲正') ? 409 : 400
  return reply.status(status).send({ code: status, message, data: null })
}
export function registerFinanceWalletAdjustmentRoutes(app: FastifyInstance, mobile = false) {
  app.post('/v1/finance/wallet/recharges', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (mobile) await requireFinanceAccess(app, request, true, 'finance.wallet.adjust')
    else await ensureAdminActionPermission(app, request, 'finance.wallet.adjust')
    try {
      const body = rechargeSchema.parse(request.body)
      const transaction = await app.prisma.$transaction(async tx => {
        const { transaction, created } = await adminWalletRecharge(tx, { ...body, amount: Math.round(body.amount * 100), operatorId: request.user.sub })
        if (created) await tx.adminAuditLog.create({ data: { module: 'wallet', action: 'wallet.recharge.create', actorId: request.user.sub, targetType: 'wallet_transaction', targetId: transaction.id, reason: body.reason, after: toWalletTransactionPayload(transaction) as Prisma.InputJsonValue, metadata: { accountId: body.accountId, idempotencyKey: body.idempotencyKey } as Prisma.InputJsonValue } })
        return transaction
      })
      return success(toWalletTransactionPayload(transaction))
    } catch (error) { return sendError(reply, error) }
  })
  app.post('/v1/finance/wallet/reversals', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (mobile) await requireFinanceAccess(app, request, true, 'finance.wallet.adjust')
    else await ensureAdminActionPermission(app, request, 'finance.wallet.adjust')
    try {
      const body = reversalSchema.parse(request.body)
      const transaction = await app.prisma.$transaction(async tx => {
        const { transaction, created } = await adminWalletRechargeReversal(tx, { ...body, operatorId: request.user.sub })
        if (created) await tx.adminAuditLog.create({ data: { module: 'wallet', action: 'wallet.recharge.reverse', actorId: request.user.sub, targetType: 'wallet_transaction', targetId: transaction.id, reason: body.reason, after: toWalletTransactionPayload(transaction) as Prisma.InputJsonValue, metadata: { originalTransactionId: body.transactionId, idempotencyKey: body.idempotencyKey } as Prisma.InputJsonValue } })
        return transaction
      })
      return success(toWalletTransactionPayload(transaction))
    } catch (error) { return sendError(reply, error) }
  })
}
