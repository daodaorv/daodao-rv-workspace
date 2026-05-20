import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { cancelOpenPickupTasksForOrder, createOrReusePickupTaskForOrder } from '../services/order-fulfillment-service.js'
import { yuanToCents } from '../services/wallet-service.js'
import { centsToYuan, createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

const adjustOrderAmountSchema = z.object({
  actualAmount: z.coerce.number().positive(),
  reason: z.string().trim().min(1).max(300)
})

const orderDecisionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(1).max(300).optional()
})

export async function registerAdminOrderRoutes(app: FastifyInstance) {
  app.put('/v1/orders/:id/status', { preHandler: [app.authenticate] }, async () => {
    throw createHttpError(410, 'order status must be changed through order decision or fulfillment task flow')
  })

  app.patch('/v1/orders/:id/amount', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = adjustOrderAmountSchema.parse(request.body)
    const nextActualAmount = yuanToCents(body.actualAmount)

    const order = await app.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNo: id }]
      }
    })
    if (!order) {
      throw createHttpError(404, 'order not found')
    }
    if (!['pending_payment', 'pending'].includes(order.status)) {
      throw createHttpError(409, 'order amount can only be adjusted before payment')
    }
    if (order.actualAmount === nextActualAmount) {
      throw createHttpError(409, 'order amount is unchanged')
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      const result = await tx.order.update({
        where: { id: order.id },
        data: { actualAmount: nextActualAmount }
      })
      await tx.payment.updateMany({
        where: {
          orderId: order.id,
          status: {
            in: ['pending', 'unpaid']
          }
        },
        data: { amount: nextActualAmount }
      })
      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: result.status,
          message: `订单金额调整：${body.reason}`
        }
      })
      return result
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.amount.adjust',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'order',
      targetId: order.id,
      reason: body.reason,
      before: {
        orderNo: order.orderNo,
        totalAmount: centsToYuan(order.totalAmount),
        actualAmount: centsToYuan(order.actualAmount)
      },
      after: {
        orderNo: updated.orderNo,
        totalAmount: centsToYuan(updated.totalAmount),
        actualAmount: centsToYuan(updated.actualAmount)
      }
    })

    return success({
      id: updated.id,
      orderNo: updated.orderNo,
      status: updated.status,
      totalAmount: centsToYuan(updated.totalAmount),
      actualAmount: centsToYuan(updated.actualAmount),
      reason: body.reason,
      updatedAt: updated.updatedAt.toISOString()
    })
  })

  app.post('/v1/orders/:id/decision', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = orderDecisionSchema.parse(request.body)

    const order = await app.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNo: id }]
      }
    })

    if (!order) {
      throw createHttpError(404, 'order not found')
    }

    if (order.status !== 'paid') {
      throw createHttpError(409, 'only paid orders can be confirmed or rejected')
    }

    if (body.action === 'reject' && !body.reason) {
      throw createHttpError(400, 'reject reason is required')
    }

    if (body.action === 'approve') {
      const successfulPayment = await app.prisma.payment.findFirst({
        where: {
          orderId: order.id,
          status: 'success'
        },
        orderBy: {
          updatedAt: 'desc'
        }
      })

      if (!successfulPayment) {
        throw createHttpError(409, 'order payment must be confirmed before order approval')
      }
    }

    const nextStatus = body.action === 'approve' ? 'confirmed' : 'cancelled'
    const decisionResult = await app.prisma.$transaction(async (tx) => {
      const result = await tx.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus
        }
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: nextStatus,
          message:
            body.action === 'approve'
              ? '订单已确认，待安排车辆与交付任务'
              : `订单已拒绝${body.reason ? `：${body.reason}` : ''}`
        }
      })

      let pickupTask: { id: string; taskNo: string } | null = null
      let pickupTaskCreated = false
      let cancelledPickupTaskCount = 0

      if (nextStatus === 'confirmed') {
        const pickupTaskResult = await createOrReusePickupTaskForOrder(tx, {
          orderId: order.id,
          pickupTime: order.pickupTime,
          operatorId: request.user.sub,
          note: 'pickup task created after order confirmation'
        })
        pickupTask = {
          id: pickupTaskResult.task.id,
          taskNo: pickupTaskResult.task.taskNo
        }
        pickupTaskCreated = pickupTaskResult.created
      }

      if (nextStatus === 'cancelled') {
        await tx.vehicleLock.updateMany({
          where: {
            orderNo: order.orderNo,
            releasedAt: null
          },
          data: {
            releasedAt: new Date()
          }
        })

        const cancelledPickupTasks = await cancelOpenPickupTasksForOrder(tx, {
          orderId: order.id,
          operatorId: request.user.sub,
          note: body.reason ?? 'order rejected by operations'
        })
        cancelledPickupTaskCount = cancelledPickupTasks.count
      }

      return {
        order: result,
        pickupTask,
        pickupTaskCreated,
        cancelledPickupTaskCount
      }
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.decision.review',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'order',
      targetId: order.id,
      reason: body.reason ?? null,
      before: {
        orderNo: order.orderNo,
        status: order.status
      },
      after: {
        orderNo: decisionResult.order.orderNo,
        status: decisionResult.order.status,
        action: body.action,
        fulfillmentTaskId: decisionResult.pickupTask?.id ?? null,
        fulfillmentTaskCreated: decisionResult.pickupTaskCreated,
        cancelledFulfillmentTaskCount: decisionResult.cancelledPickupTaskCount
      }
    })

    return success({
      id: decisionResult.order.id,
      orderNo: decisionResult.order.orderNo,
      action: body.action,
      status: decisionResult.order.status,
      reason: body.reason ?? null,
      updatedAt: decisionResult.order.updatedAt.toISOString(),
      fulfillmentTaskCreated: decisionResult.pickupTaskCreated,
      fulfillmentTaskId: decisionResult.pickupTask?.id ?? null,
      fulfillmentTaskNo: decisionResult.pickupTask?.taskNo ?? null,
      cancelledFulfillmentTaskCount: decisionResult.cancelledPickupTaskCount
    })
  })
}
