import { customAlphabet } from 'nanoid'
import { notifyRentalTaskCreated } from './rental-task-notifications.js'
import type { Prisma } from '@prisma/client'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const OPEN_PICKUP_TASK_STATUSES = ['pending', 'accepted', 'in_progress'] as const

function generatePickupTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

export async function createOrReusePickupTaskForOrder(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string
    pickupTime: Date
    operatorId: string
    note?: string
  }
) {
  const existingTask = await tx.fulfillmentTask.findFirst({
    where: {
      orderId: input.orderId,
      taskType: 'pickup',
      status: {
        in: OPEN_PICKUP_TASK_STATUSES as unknown as string[]
      }
    },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }]
  })

  if (existingTask) {
    return {
      task: existingTask,
      created: false
    } as const
  }

  const task = await tx.fulfillmentTask.create({
    data: {
      taskNo: generatePickupTaskNo(),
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
      note: input.note ?? 'pickup handoff record auto-created after order confirmation',
      operatorId: input.operatorId
    }
  })

  await notifyRentalTaskCreated(tx, { id: task.id, orderId: input.orderId, taskType: 'pickup' })
  return {
    task,
    created: true
  } as const
}

export async function cancelOpenPickupTasksForOrder(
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
        in: OPEN_PICKUP_TASK_STATUSES as unknown as string[]
      }
    },
    select: {
      id: true,
      lastNote: true
    }
  })

  if (tasks.length === 0) {
    return {
      count: 0
    } as const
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
        note: input.note ?? 'pickup handoff record cancelled',
        operatorId: input.operatorId
      }
    })
  }

  return {
    count: tasks.length
  } as const
}
