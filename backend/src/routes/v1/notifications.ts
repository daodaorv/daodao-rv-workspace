import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { buildPagination, createHttpError, toIsoString } from '../admin-helpers.js'
import { createNotificationMessage, normalizeNotificationMetadata } from '../../services/notification-service.js'

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  type: z.string().trim().optional()
})

const sendNotificationSchema = z.object({
  type: z.string().trim().min(1).max(40),
  orderNo: z.string().trim().min(1).max(80).optional(),
  userId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(120).optional(),
  content: z.string().trim().min(1).max(1000).optional(),
  metadata: z.unknown().optional()
})

const notifyStoreSchema = z.object({
  storeId: z.string().trim().min(1),
  orderNo: z.string().trim().min(1).max(80),
  type: z.enum(['new_order', 'payment_success'])
})

function toNotificationPayload(message: {
  id: string
  templateId?: string | null
  recipientAccountId?: string | null
  storeId?: string | null
  type: string
  channel: string
  title: string
  content: string
  status: string
  readAt?: Date | null
  sentAt?: Date | null
  metadata?: unknown
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: message.id,
    templateId: message.templateId ?? null,
    recipientAccountId: message.recipientAccountId ?? null,
    storeId: message.storeId ?? null,
    type: message.type,
    channel: message.channel,
    title: message.title,
    content: message.content,
    status: message.status,
    readAt: toIsoString(message.readAt),
    sentAt: toIsoString(message.sentAt),
    metadata: message.metadata ?? {},
    createdAt: message.createdAt.toISOString(),
    updatedAt: message.updatedAt.toISOString()
  }
}

function createOrderFallback(type: string, orderNo?: string) {
  const suffix = orderNo ? ` ${orderNo}` : ''
  return {
    title: `Order${suffix} notification`,
    content: `Order${suffix} status was updated.`
  }
}

export async function registerNotificationRoutes(app: FastifyInstance) {
  app.post('/v1/notifications/send', { preHandler: [app.authenticate] }, async (request) => {
    const body = sendNotificationSchema.parse(request.body)
    if (body.userId !== request.user.sub && request.user.userType !== 'pc_admin') {
      throw createHttpError(403, 'cannot send notification for another user')
    }

    const recipient = await app.prisma.account.findUnique({ where: { id: body.userId } })
    if (!recipient) {
      throw createHttpError(404, 'recipient account not found')
    }

    const fallback = createOrderFallback(body.type, body.orderNo)
    const metadata = normalizeNotificationMetadata({
      ...(body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata) ? body.metadata : {}),
      ...(body.orderNo ? { orderNo: body.orderNo } : {})
    })
    const message = await createNotificationMessage(app.prisma, {
      recipientAccountId: body.userId,
      type: body.type,
      channel: 'in_app',
      title: body.title ?? fallback.title,
      content: body.content ?? fallback.content,
      metadata
    })

    return success(toNotificationPayload(message))
  })

  app.post('/v1/notifications/notify-store', { preHandler: [app.authenticate] }, async (request) => {
    const body = notifyStoreSchema.parse(request.body)
    const store = await app.prisma.store.findUnique({ where: { id: body.storeId } })
    if (!store) {
      throw createHttpError(404, 'store not found')
    }

    const actionText = body.type === 'payment_success' ? 'payment success' : 'new order'
    const message = await createNotificationMessage(app.prisma, {
      storeId: body.storeId,
      type: body.type,
      channel: 'in_app',
      title: `Store ${actionText}: ${body.orderNo}`,
      content: `Store ${store.name} received ${actionText} notification for order ${body.orderNo}.`,
      metadata: normalizeNotificationMetadata({
        orderNo: body.orderNo,
        storeId: body.storeId
      })
    })

    return success(toNotificationPayload(message))
  })

  app.get('/v1/notifications', { preHandler: [app.authenticate] }, async (request) => {
    const query = paginationQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.limit
    const where = {
      recipientAccountId: request.user.sub,
      ...(query.type ? { type: query.type } : {})
    }

    const [total, notifications] = await Promise.all([
      app.prisma.notificationMessage.count({ where }),
      app.prisma.notificationMessage.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit
      })
    ])

    return success({
      notifications: notifications.map(toNotificationPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.limit,
        total
      })
    })
  })

  app.put('/v1/notifications/:id/read', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const existing = await app.prisma.notificationMessage.findFirst({
      where: {
        id,
        recipientAccountId: request.user.sub
      }
    })

    if (!existing) {
      throw createHttpError(404, 'notification not found')
    }

    const updated = await app.prisma.notificationMessage.update({
      where: { id },
      data: {
        readAt: existing.readAt ?? new Date()
      }
    })

    return success(toNotificationPayload(updated))
  })

  app.get('/v1/notifications/unread-count', { preHandler: [app.authenticate] }, async (request) => {
    const unreadCount = await app.prisma.notificationMessage.count({
      where: {
        recipientAccountId: request.user.sub,
        readAt: null
      }
    })

    return success({
      unreadCount
    })
  })
}
