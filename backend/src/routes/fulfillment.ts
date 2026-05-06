import { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { success } from '../lib/response.js'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const TASK_TYPE_DEFINITIONS = [
  { code: 'pickup', name: '取车任务' },
  { code: 'return', name: '还车任务' },
  { code: 'hosting_verify', name: '自有车现场核验' }
  ,
  { code: 'incident_followup', name: 'Incident follow-up' },
  { code: 'repair', name: 'Repair work order' },
  { code: 'cleaning', name: 'Cleaning work order' },
  { code: 'maintenance', name: 'Maintenance work order' },
  { code: 'inspection', name: 'Inspection work order' }
] as const

const TASK_STATUS_DEFINITIONS = [
  { code: 'pending', name: '待接单' },
  { code: 'accepted', name: '已接单' },
  { code: 'in_progress', name: '处理中' },
  { code: 'completed', name: '已完成' },
  { code: 'cancelled', name: '已取消' }
] as const

const ORDER_STATUS_DEFINITIONS = [
  { code: 'pending', name: '待支付' },
  { code: 'paid', name: '已支付' },
  { code: 'confirmed', name: '已确认' },
  { code: 'ready', name: '待取车' },
  { code: 'in_use', name: '使用中' },
  { code: 'completed', name: '已完成' },
  { code: 'cancelled', name: '已取消' },
  { code: 'refunded', name: '已退款' }
] as const

const TASK_TYPE_NAMES = new Map<string, string>(TASK_TYPE_DEFINITIONS.map((item) => [item.code, item.name]))
const TASK_STATUS_NAMES = new Map<string, string>(TASK_STATUS_DEFINITIONS.map((item) => [item.code, item.name]))
const ORDER_STATUS_NAMES = new Map<string, string>(ORDER_STATUS_DEFINITIONS.map((item) => [item.code, item.name]))

const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress'] as const
const MOBILE_ADMIN_USER_TYPE = 'mobile_admin'

const createTaskSchema = z.object({
  orderNo: z.string().trim().min(1),
  taskType: z.enum(['pickup', 'return']),
  assigneeId: z.string().trim().min(1).optional(),
  dueAt: z.string().trim().min(1).optional()
})

const assignTaskSchema = z.object({
  assigneeId: z.string().trim().min(1),
  dueAt: z.string().trim().min(1).optional()
})

const listTasksSchema = z.object({
  status: z.string().trim().min(1).optional(),
  taskType: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const updateTaskStatusSchema = z.object({
  status: z.enum(['accepted', 'in_progress', 'completed', 'cancelled']),
  note: z.string().trim().max(200).optional()
})

const taskInclude = {
  order: {
    include: {
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  },
  hostingOwnerCarApplication: {
    include: {
      city: true,
      store: true
    }
  },
  assignee: true
} satisfies Prisma.FulfillmentTaskInclude

type TaskWithRelations = Prisma.FulfillmentTaskGetPayload<{
  include: typeof taskInclude
}>

type OrderBackedTask = TaskWithRelations & {
  order: NonNullable<TaskWithRelations['order']>
}

type OwnerCarVerificationTask = TaskWithRelations & {
  hostingOwnerCarApplication: NonNullable<TaskWithRelations['hostingOwnerCarApplication']>
}

function isOwnerCarVerificationTask(task: TaskWithRelations): task is OwnerCarVerificationTask {
  return task.taskType === 'hosting_verify' && Boolean(task.hostingOwnerCarApplication)
}

function requireOrderBackedTask(task: TaskWithRelations): OrderBackedTask {
  if (!task.order) {
    throw createHttpError(500, 'order-backed task is missing order')
  }

  return task as OrderBackedTask
}

function generateTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

function createHttpError(statusCode: number, message: string) {
  const error = new Error(message) as Error & { statusCode: number }
  error.statusCode = statusCode
  return error
}

function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw createHttpError(403, 'pc admin permission required')
  }
}

function ensureOpsUser(request: { user: { userType: string } }) {
  if (!['mobile_admin', 'pc_admin'].includes(request.user.userType)) {
    throw createHttpError(403, 'ops permission required')
  }
}

function buildOrderStatusPayload(status: string) {
  return {
    code: status,
    name: ORDER_STATUS_NAMES.get(status) ?? status
  }
}

function buildTaskStatusPayload(status: string) {
  return {
    code: status,
    name: TASK_STATUS_NAMES.get(status) ?? status
  }
}

function parseDateTime(value?: string | null) {
  if (!value) {
    return null
  }

  const normalized = value.replace(' ', 'T')
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function normalizeTaskStatus(status?: string) {
  if (!status) {
    return undefined
  }

  return TASK_STATUS_NAMES.has(status) ? status : undefined
}

function normalizeTaskType(taskType?: string) {
  if (!taskType) {
    return undefined
  }

  return TASK_TYPE_NAMES.has(taskType) ? taskType : undefined
}

function getTaskStore(task: OrderBackedTask) {
  return task.taskType === 'return' ? task.order.returnStore : task.order.pickupStore
}

function toTaskPayload(task: TaskWithRelations) {
  if (task.taskType === 'hosting_verify') {
    if (!isOwnerCarVerificationTask(task)) {
      throw createHttpError(500, 'hosting verification task is missing owner-car application')
    }

    const application = task.hostingOwnerCarApplication
    const photos = Array.isArray(application.photos)
      ? application.photos.filter((item): item is string => typeof item === 'string')
      : []

    return {
      id: task.id,
      taskNo: task.taskNo,
      taskType: task.taskType,
      taskTypeName: TASK_TYPE_NAMES.get(task.taskType) ?? task.taskType,
      status: buildTaskStatusPayload(task.status),
      orderId: null,
      orderNo: null,
      orderStatus: null,
      vehicleId: null,
      vehicleName: null,
      storeId: application.storeId,
      storeName: application.store.name,
      pickupTime: null,
      returnTime: null,
      dueAt: task.dueAt?.toISOString() ?? null,
      assigneeId: task.assigneeId,
      assigneeName: task.assignee?.nickname ?? null,
      assigneePhone: task.assignee?.phone ?? null,
      applicationId: application.id,
      applicationNo: application.applicationNo,
      applicationType: 'hosting_owner_car',
      contactName: application.ownerName,
      contactPhone: application.phone,
      cityId: application.cityId,
      cityName: application.city.name,
      licenseImage: application.licenseImage,
      photos,
      remarks: `hosting-owner-car:${application.applicationNo}`,
      note: task.lastNote,
      acceptedAt: task.acceptedAt?.toISOString() ?? null,
      startedAt: task.startedAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      cancelledAt: task.cancelledAt?.toISOString() ?? null,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString()
    }
  }

  const orderTask = requireOrderBackedTask(task)
  const store = getTaskStore(orderTask)

  return {
    id: orderTask.id,
    taskNo: orderTask.taskNo,
    taskType: orderTask.taskType,
    taskTypeName: TASK_TYPE_NAMES.get(orderTask.taskType) ?? orderTask.taskType,
    status: buildTaskStatusPayload(orderTask.status),
    orderId: orderTask.orderId,
    orderNo: orderTask.order.orderNo,
    orderStatus: buildOrderStatusPayload(orderTask.order.status),
    vehicleId: orderTask.order.vehicleId,
    vehicleName: orderTask.order.vehicle.name,
    storeId: store.id,
    storeName: store.name,
    pickupTime: orderTask.order.pickupTime.toISOString(),
    returnTime: orderTask.order.returnTime.toISOString(),
    dueAt: orderTask.dueAt?.toISOString() ?? null,
    assigneeId: orderTask.assigneeId,
    assigneeName: orderTask.assignee?.nickname ?? null,
    assigneePhone: orderTask.assignee?.phone ?? null,
    applicationId: null,
    applicationNo: null,
    applicationType: null,
    contactName: orderTask.order.contactName,
    contactPhone: orderTask.order.contactPhone,
    remarks: orderTask.order.remarks,
    note: orderTask.lastNote,
    acceptedAt: orderTask.acceptedAt?.toISOString() ?? null,
    startedAt: orderTask.startedAt?.toISOString() ?? null,
    completedAt: orderTask.completedAt?.toISOString() ?? null,
    cancelledAt: orderTask.cancelledAt?.toISOString() ?? null,
    createdAt: orderTask.createdAt.toISOString(),
    updatedAt: orderTask.updatedAt.toISOString()
  }
}

function buildTaskWhere(
  query: z.infer<typeof listTasksSchema>,
  baseWhere: Prisma.FulfillmentTaskWhereInput = {}
): Prisma.FulfillmentTaskWhereInput {
  const where: Prisma.FulfillmentTaskWhereInput = {
    ...baseWhere
  }

  const normalizedStatus = normalizeTaskStatus(query.status)
  if (query.status && !normalizedStatus) {
    where.id = '__not_exists__'
    return where
  }

  const normalizedTaskType = normalizeTaskType(query.taskType)
  if (query.taskType && !normalizedTaskType) {
    where.id = '__not_exists__'
    return where
  }

  if (normalizedStatus) {
    where.status = normalizedStatus
  }

  if (normalizedTaskType) {
    where.taskType = normalizedTaskType
  }

  return where
}

async function findMobileAdminAssignee(assigneeId?: string) {
  if (!assigneeId) {
    return null
  }

  const assignee = await prisma.account.findUnique({
    where: { id: assigneeId }
  })

  if (!assignee || assignee.userType !== MOBILE_ADMIN_USER_TYPE) {
    throw createHttpError(404, 'mobile admin assignee not found')
  }

  return assignee
}

async function findOrderForTaskCreation(orderNo: string) {
  const order = await prisma.order.findUnique({
    where: { orderNo },
    include: {
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  })

  if (!order) {
    throw createHttpError(404, 'order not found')
  }

  return order
}

function assertTaskTypeMatchesOrder(orderStatus: string, taskType: 'pickup' | 'return') {
  if (taskType === 'pickup' && !['paid', 'confirmed', 'ready'].includes(orderStatus)) {
    throw createHttpError(409, 'pickup task can only be created for paid, confirmed, or ready orders')
  }

  if (taskType === 'return' && orderStatus !== 'in_use') {
    throw createHttpError(409, 'return task can only be created for in-use orders')
  }
}

async function findTaskOrThrow(taskId: string) {
  const task = await prisma.fulfillmentTask.findUnique({
    where: { id: taskId },
    include: taskInclude
  })

  if (!task) {
    throw createHttpError(404, 'task not found')
  }

  return task
}

async function createOrderStatusLog(
  tx: Prisma.TransactionClient,
  orderId: string,
  status: string,
  message: string
) {
  await tx.orderStatusLog.create({
    data: {
      orderId,
      status,
      message
    }
  })
}

async function syncOrderAfterTaskCompletion(
  tx: Prisma.TransactionClient,
  task: TaskWithRelations,
  note?: string
) {
  if (task.taskType === 'hosting_verify') {
    if (task.hostingOwnerCarApplicationId) {
      await tx.hostingOwnerCarApplication.update({
        where: { id: task.hostingOwnerCarApplicationId },
        data: {
          status: 'verified'
        }
      })
    }

    return
  }

  const orderTask = requireOrderBackedTask(task)

  if (orderTask.taskType === 'pickup' && orderTask.order.status !== 'in_use') {
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'in_use'
      }
    })

    await createOrderStatusLog(tx, orderTask.order.id, 'in_use', note || 'pickup task completed')
    return
  }

  if (orderTask.taskType === 'return' && orderTask.order.status !== 'completed') {
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'completed'
      }
    })

    await createOrderStatusLog(tx, orderTask.order.id, 'completed', note || 'return task completed')
    await tx.vehicleLock.updateMany({
      where: {
        orderNo: orderTask.order.orderNo,
        releasedAt: null
      },
      data: {
        releasedAt: new Date()
      }
    })
  }
}

export async function registerAdminFulfillmentRoutes(app: FastifyInstance) {
  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const [total, pending, accepted, inProgress, completed, unassigned, recentTasks] = await Promise.all([
      prisma.fulfillmentTask.count(),
      prisma.fulfillmentTask.count({ where: { status: 'pending' } }),
      prisma.fulfillmentTask.count({ where: { status: 'accepted' } }),
      prisma.fulfillmentTask.count({ where: { status: 'in_progress' } }),
      prisma.fulfillmentTask.count({ where: { status: 'completed' } }),
      prisma.fulfillmentTask.count({ where: { assigneeId: null, status: { in: OPEN_TASK_STATUSES as unknown as string[] } } }),
      prisma.fulfillmentTask.findMany({
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 5
      })
    ])

    return success({
      summary: {
        total,
        pending,
        accepted,
        inProgress,
        completed,
        unassigned
      },
      recentTasks: recentTasks.map(toTaskPayload)
    })
  })

  app.get('/v1/fulfillment/assignees', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const assignees = await prisma.account.findMany({
      where: {
        userType: MOBILE_ADMIN_USER_TYPE,
        status: 'active'
      },
      orderBy: [{ nickname: 'asc' }, { createdAt: 'asc' }]
    })

    return success(
      assignees.map((item) => ({
        id: item.id,
        nickname: item.nickname,
        phone: item.phone
      }))
    )
  })

  app.get('/v1/fulfillment/tasks', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listTasksSchema.parse(request.query)
    const pageSize = query.pageSize
    const skip = (query.page - 1) * pageSize
    const where = buildTaskWhere(query)

    const [total, tasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where }),
      prisma.fulfillmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize
      })
    ])

    return success({
      tasks: tasks.map(toTaskPayload),
      pagination: {
        current: query.page,
        pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / pageSize)
      }
    })
  })

  app.post('/v1/fulfillment/tasks', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createTaskSchema.parse(request.body)
    const dueAt = parseDateTime(body.dueAt)

    if (body.dueAt && !dueAt) {
      throw createHttpError(400, 'invalid dueAt')
    }

    const [order, assignee] = await Promise.all([
      findOrderForTaskCreation(body.orderNo),
      findMobileAdminAssignee(body.assigneeId)
    ])

    assertTaskTypeMatchesOrder(order.status, body.taskType)

    const existingTask = await prisma.fulfillmentTask.findFirst({
      where: {
        orderId: order.id,
        taskType: body.taskType,
        status: {
          in: OPEN_TASK_STATUSES as unknown as string[]
        }
      }
    })

    if (existingTask) {
      throw createHttpError(409, 'open task already exists for the order and task type')
    }

    const createdTask = await prisma.$transaction(async (tx) => {
      const task = await tx.fulfillmentTask.create({
        data: {
          taskNo: generateTaskNo(),
          orderId: order.id,
          taskType: body.taskType,
          status: 'pending',
          dueAt,
          assigneeId: assignee?.id ?? null,
          createdById: request.user.sub
        },
        include: taskInclude
      })

      await tx.fulfillmentTaskLog.create({
        data: {
          taskId: task.id,
          action: 'created',
          status: 'pending',
          note: body.assigneeId ? `assigned to ${body.assigneeId}` : null,
          operatorId: request.user.sub
        }
      })

      return task
    })

    return success(toTaskPayload(createdTask))
  })

  app.put('/v1/fulfillment/tasks/:id/assign', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const { id } = request.params as { id: string }
    const body = assignTaskSchema.parse(request.body)
    const dueAt = parseDateTime(body.dueAt)

    if (body.dueAt && !dueAt) {
      throw createHttpError(400, 'invalid dueAt')
    }

    const [task, assignee] = await Promise.all([
      findTaskOrThrow(id),
      findMobileAdminAssignee(body.assigneeId)
    ])

    if (!OPEN_TASK_STATUSES.includes(task.status as (typeof OPEN_TASK_STATUSES)[number])) {
      throw createHttpError(409, 'task can only be assigned while open')
    }

    const updatedTask = await prisma.$transaction(async (tx) => {
      const nextTask = await tx.fulfillmentTask.update({
        where: { id: task.id },
        data: {
          assigneeId: assignee?.id ?? null,
          dueAt: dueAt ?? task.dueAt
        },
        include: taskInclude
      })

      await tx.fulfillmentTaskLog.create({
        data: {
          taskId: nextTask.id,
          action: 'assigned',
          status: nextTask.status,
          note: `assigned to ${assignee?.id ?? body.assigneeId}`,
          operatorId: request.user.sub
        }
      })

      return nextTask
    })

    return success(toTaskPayload(updatedTask))
  })
}

export async function registerOpsFulfillmentRoutes(app: FastifyInstance) {
  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const where: Prisma.FulfillmentTaskWhereInput = {
      assigneeId: request.user.sub
    }

    const [total, pending, accepted, inProgress, completed, recentTasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'pending' } }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'accepted' } }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'in_progress' } }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'completed' } }),
      prisma.fulfillmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 5
      })
    ])

    return success({
      summary: {
        total,
        pending,
        accepted,
        inProgress,
        completed
      },
      recentTasks: recentTasks.map(toTaskPayload)
    })
  })

  app.get('/v1/tasks', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)
    const query = listTasksSchema.parse(request.query)
    const pageSize = query.pageSize
    const skip = (query.page - 1) * pageSize
    const where = buildTaskWhere(query, {
      assigneeId: request.user.sub
    })

    const [total, tasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where }),
      prisma.fulfillmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize
      })
    ])

    return success({
      tasks: tasks.map(toTaskPayload),
      pagination: {
        current: query.page,
        pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / pageSize)
      }
    })
  })

  app.put('/v1/tasks/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const { id } = request.params as { id: string }
    const body = updateTaskStatusSchema.parse(request.body)
    const task = await findTaskOrThrow(id)

    if (task.assigneeId !== request.user.sub && request.user.userType !== 'pc_admin') {
      throw createHttpError(404, 'task not found')
    }

    const allowedPreviousStatuses: Record<z.infer<typeof updateTaskStatusSchema>['status'], string[]> = {
      accepted: ['pending', 'accepted'],
      in_progress: ['pending', 'accepted', 'in_progress'],
      completed: ['pending', 'accepted', 'in_progress'],
      cancelled: ['pending', 'accepted', 'in_progress']
    }

    if (!allowedPreviousStatuses[body.status].includes(task.status)) {
      throw createHttpError(409, 'task status transition is invalid')
    }

    const now = new Date()

    const updatedTask = await prisma.$transaction(async (tx) => {
      const nextTask = await tx.fulfillmentTask.update({
        where: { id: task.id },
        data: {
          status: body.status,
          lastNote: body.note ?? task.lastNote,
          acceptedAt: body.status === 'accepted' || body.status === 'in_progress' || body.status === 'completed'
            ? task.acceptedAt ?? now
            : task.acceptedAt,
          startedAt: body.status === 'in_progress' || body.status === 'completed'
            ? task.startedAt ?? now
            : task.startedAt,
          completedAt: body.status === 'completed' ? now : task.completedAt,
          cancelledAt: body.status === 'cancelled' ? now : task.cancelledAt
        },
        include: taskInclude
      })

      await tx.fulfillmentTaskLog.create({
        data: {
          taskId: nextTask.id,
          action: 'status_changed',
          status: body.status,
          note: body.note ?? null,
          operatorId: request.user.sub
        }
      })

      if (body.status === 'completed') {
        await syncOrderAfterTaskCompletion(tx, nextTask, body.note)
      }

      return nextTask
    })

    return success(toTaskPayload(updatedTask))
  })
}
