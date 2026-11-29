import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { scheduledReturnSmsPrefix } from '../../services/rental-return-sms-service.js'
import { success } from '../../lib/response.js'
import { buildPagination, createHttpError, toIsoString } from '../admin-helpers.js'

const visibleNotification = { NOT: { id: { startsWith: scheduledReturnSmsPrefix } } }

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  type: z.string().trim().optional()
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

export async function registerNotificationRoutes(app: FastifyInstance) {
  app.get('/v1/notifications', { preHandler: [app.authenticate] }, async (request) => {
    const query = paginationQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.limit
    const where = {
      recipientAccountId: request.user.sub,
      ...visibleNotification,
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
        recipientAccountId: request.user.sub,
        ...visibleNotification
      }
    })

    if (!existing) {
      throw createHttpError(404, '未找到通知')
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
        readAt: null,
        ...visibleNotification
      }
    })

    return success({
      unreadCount
    })
  })
}
