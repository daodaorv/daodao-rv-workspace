import type { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { success } from '../lib/response.js'
import { settleFirstOrderInviteReward } from '../services/invite-reward-service.js'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress'] as const

const reviewPaymentSchema = z.object({
  orderNo: z.string().trim().min(1),
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

function generateTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

async function ensurePickupTask(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string
    pickupTime: Date
    operatorId: string
  }
) {
  const existingTask = await tx.fulfillmentTask.findFirst({
    where: {
      orderId: input.orderId,
      taskType: 'pickup',
      status: {
        in: OPEN_TASK_STATUSES as unknown as string[]
      }
    },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }]
  })

  if (existingTask) {
    return {
      task: existingTask,
      created: false as const
    }
  }

  const task = await tx.fulfillmentTask.create({
    data: {
      taskNo: generateTaskNo(),
      orderId: input.orderId,
      taskType: 'pickup',
      status: 'pending',
      dueAt: input.pickupTime,
      createdById: input.operatorId
    }
  })

  await tx.fulfillmentTaskLog.create({
    data: {
      taskId: task.id,
      action: 'created',
      status: 'pending',
      note: 'auto created after transfer proof approval',
      operatorId: input.operatorId
    }
  })

  return {
    task,
    created: true as const
  }
}

async function cancelOpenPickupTasks(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string
    operatorId: string
    note?: string
  }
) {
  const tasks = await tx.fulfillmentTask.findMany({
    where: {
      orderId: input.orderId,
      taskType: 'pickup',
      status: {
        in: OPEN_TASK_STATUSES as unknown as string[]
      }
    },
    select: {
      id: true,
      lastNote: true
    }
  })

  if (tasks.length === 0) {
    return 0
  }

  const cancelledAt = new Date()

  for (const task of tasks) {
    await tx.fulfillmentTask.update({
      where: { id: task.id },
      data: {
        status: 'cancelled',
        cancelledAt,
        lastNote: input.note ?? task.lastNote
      }
    })

    await tx.fulfillmentTaskLog.create({
      data: {
        taskId: task.id,
        action: 'status_changed',
        status: 'cancelled',
        note: input.note ?? 'cancelled after transfer proof rejection',
        operatorId: input.operatorId
      }
    })
  }

  return tasks.length
}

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
      return reply.status(409).send({ code: 409, message: '当前订单没有待审核的转账凭证', data: null })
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
      return reply.status(409).send({ code: 409, message: '当前订单没有待审核的转账凭证', data: null })
    }

    if (body.action === 'approve' && !['pending', 'paid', 'confirmed', 'ready'].includes(order.status)) {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可执行支付审核通过', data: null })
    }

    if (body.action === 'reject' && order.status !== 'paid') {
      return reply.status(409).send({ code: 409, message: '仅已提交凭证的待确认订单可执行驳回', data: null })
    }

    const reviewedAt = new Date()
    const nextOrderStatus = body.action === 'approve' ? 'ready' : 'pending'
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

      const pickupTaskResult =
        body.action === 'approve'
          ? await ensurePickupTask(tx, {
              orderId: order.id,
              pickupTime: order.pickupTime,
              operatorId: request.user.sub
            })
          : null

      const cancelledPickupTaskCount =
        body.action === 'reject'
          ? await cancelOpenPickupTasks(tx, {
              orderId: order.id,
              operatorId: request.user.sub,
              note: body.remark
            })
          : 0

      if (nextOrderStatus !== order.status) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: nextOrderStatus
          }
        })
      }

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
              ? (pickupTaskResult?.created
                  ? '线下转账凭证审核通过，已生成取车任务'
                  : '线下转账凭证审核通过，已进入待取车阶段')
              : `线下转账凭证审核驳回${body.remark ? `，${body.remark}` : ''}${cancelledPickupTaskCount > 0 ? '，已取消取车任务' : ''}`
        }
      })

      return {
        payment,
        pickupTaskResult,
        cancelledPickupTaskCount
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
      fulfillmentTaskCreated: Boolean(result.pickupTaskResult?.created),
      fulfillmentTaskId: result.pickupTaskResult?.task.id ?? null,
      fulfillmentTaskNo: result.pickupTaskResult?.task.taskNo ?? null,
      cancelledFulfillmentTaskCount: result.cancelledPickupTaskCount
    })
  })
}
