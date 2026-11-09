import { transitionRentalMembershipBenefits } from '../services/rental-membership-benefit-service.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { success } from '../lib/response.js'
import { settleFirstOrderInviteReward } from '../services/invite-reward-service.js'
import { cancelOpenPickupTasksForOrder } from '../services/order-fulfillment-service.js'

const reviewPaymentSchema = z.object({
  orderNo: z.string().trim().min(1),
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

export async function registerAdminPaymentReviewRoutes(app: FastifyInstance) {
  app.post('/v1/payments/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const body = reviewPaymentSchema.parse(request.body)

    const order = await prisma.order.findUnique({
      where: { orderNo: body.orderNo }
    })

    if (!order) {
      return reply.status(404).send({ code: 404, message: '订单不存在', data: null })
    }

    const latestTransferPayment = await prisma.payment.findFirst({
      where: {
        orderId: order.id,
        paymentMethod: 'bank_transfer'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })

    if (!latestTransferPayment || latestTransferPayment.status !== 'pending') {
      return reply.status(409).send({ code: 409, message: 'no pending transfer proof review found', data: null })
    }

    const pendingProofs = await prisma.transferProof.findMany({
      where: {
        paymentId: latestTransferPayment.id,
        reviewStatus: 'pending'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })

    if (pendingProofs.length === 0) {
      return reply.status(409).send({ code: 409, message: 'no pending transfer proof review found', data: null })
    }

    if (body.action === 'approve' && !['pending', 'paid', 'confirmed', 'ready'].includes(order.status)) {
      return reply.status(409).send({ code: 409, message: 'order status does not allow payment proof approval', data: null })
    }

    if (body.action === 'reject' && !['pending', 'paid'].includes(order.status)) {
      return reply.status(409).send({ code: 409, message: 'order status does not allow payment proof rejection', data: null })
    }

    const reviewedAt = new Date()
    const nextOrderStatus = body.action === 'approve'
      ? (order.status === 'pending' ? 'paid' : order.status)
      : 'pending'
    const nextPaymentStatus = body.action === 'approve' ? 'success' : 'failed'
    const nextProofStatus = body.action === 'approve' ? 'approved' : 'rejected'

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.update({
        where: { id: latestTransferPayment.id },
        data: {
          status: nextPaymentStatus,
          paidAt: body.action === 'approve' ? reviewedAt : null
        }
      })

      await tx.transferProof.updateMany({
        where: {
          paymentId: latestTransferPayment.id,
          reviewStatus: 'pending'
        },
        data: {
          reviewStatus: nextProofStatus,
          reviewRemark: body.remark ?? null,
          reviewedAt,
          reviewedById: request.user.sub
        }
      })

      const cancelledPickupTasks =
        body.action === 'reject'
          ? await cancelOpenPickupTasksForOrder(tx, {
              orderId: order.id,
              operatorId: request.user.sub,
              note: body.remark ?? 'transfer proof rejected'
            })
          : { count: 0 }
      if (nextOrderStatus !== order.status) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: nextOrderStatus
          }
        })
      }

      await transitionRentalMembershipBenefits(tx, order.id, body.action === 'approve' ? 'consume' : 'release')
      if (body.action === 'approve') {
        await settleFirstOrderInviteReward(tx, {
          invitedAccountId: order.accountId,
          orderId: order.id,
          orderNo: order.orderNo,
          settledAt: reviewedAt
        })
      }

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: nextOrderStatus,
          message:
            body.action === 'approve'
              ? '转账凭证审核通过，资金已确认，待运营确认订单'
              : `transfer proof rejected${body.remark ? `: ${body.remark}` : ''}${cancelledPickupTasks.count > 0 ? ', open pickup records cancelled' : ''}`
        }
      })

      return {
        payment,
        cancelledPickupTaskCount: cancelledPickupTasks.count
      }
    })

    return success({
      orderNo: order.orderNo,
      action: body.action,
      paymentNo: result.payment.paymentNo,
      paymentStatus: result.payment.status,
      orderStatus: nextOrderStatus,
      reviewedAt: reviewedAt.toISOString(),
      reviewedProofCount: pendingProofs.length,
      fulfillmentTaskCreated: false,
      fulfillmentTaskId: null,
      fulfillmentTaskNo: null,
      cancelledFulfillmentTaskCount: result.cancelledPickupTaskCount
    })
  })
}
