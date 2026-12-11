import { ensurePlatformStaffPermission } from '../admin-helpers.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { createUnifiedBusinessRefundRequest, previewWalletRechargeRefund, reviewUnifiedBusinessRefund } from '../../services/unified-business-payment-service.js'
import { verifyPaymentPassword } from '../../services/payment-password-service.js'

const refundSchema = z.object({ paymentNo: z.string().trim().min(1), amount: z.number().positive().optional(), reason: z.string().trim().min(1).max(300), paymentPassword: z.string() })

export async function registerBusinessPaymentRoutes(app: FastifyInstance) {
  app.get('/v1/business-payments/wallet-recharge-refund-preview/:paymentNo', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const { paymentNo } = z.object({ paymentNo: z.string().trim().min(1) }).parse(request.params)
      return success(await previewWalletRechargeRefund({ paymentNo, accountId: request.user.sub }))
    } catch (error) {
      return reply.status(409).send({ code: 409, message: error instanceof Error ? error.message : '充值退款预览失败', data: null })
    }
  })

  app.post('/v1/business-payments/refunds', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = refundSchema.parse(request.body)
      await verifyPaymentPassword(app.prisma, request.user.sub, body.paymentPassword)
      const idempotencyKey = String(request.headers['idempotency-key'] ?? '').trim()
      if (!idempotencyKey || idempotencyKey.length > 120) return reply.status(400).send({ code: 400, message: '请提供有效的幂等键', data: null })
      const refund = await createUnifiedBusinessRefundRequest({ paymentNo: body.paymentNo, accountId: request.user.sub, amount: body.amount === undefined ? undefined : Math.round(body.amount * 100), reason: body.reason, idempotencyKey })
      return success(refund)
    } catch (error) {
      const message = error instanceof Error ? error.message : '退款申请失败'
      return reply.status(400).send({ code: 400, message, data: null })
    }
  })

  app.patch('/v1/business-payments/refunds/:refundNo/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensurePlatformStaffPermission(app, request, 'finance.refunds.review')
    try {
      const body = z.object({ approved: z.boolean() }).parse(request.body)
      const { refundNo } = z.object({ refundNo: z.string().trim().min(1) }).parse(request.params)
      const refund = await app.prisma.businessOnlineRefund.findUnique({ where: { refundNo }, select: { businessType: true } })
      if (refund?.businessType === 'order_guarantee') {
        return reply.status(409).send({ code: 409, message: '租赁保证金退款请在财务保证金台账审核', data: null })
      }
      return success(await reviewUnifiedBusinessRefund({ refundNo, approved: body.approved, reviewerId: request.user.sub }))
    } catch (error) {
      const message = error instanceof Error ? error.message : '退款审核失败'
      return reply.status(409).send({ code: 409, message, data: null })
    }
  })
}
