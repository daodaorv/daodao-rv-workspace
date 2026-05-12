import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser, toIsoString } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { createNotificationMessage, normalizeNotificationMetadata, renderNotificationText } from '../services/notification-service.js'
import { retryNotificationMessage } from '../services/notification-delivery-service.js'

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listMessagesQuerySchema = paginationSchema.extend({
  type: z.string().trim().optional(),
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  failureReason: z.string().trim().optional()
})

const createTemplateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  code: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(40),
  channel: z.string().trim().min(1).max(40).default('in_app'),
  title: z.string().trim().min(1).max(120),
  content: z.string().trim().min(1).max(1000),
  active: z.boolean().default(true),
  sort: z.coerce.number().int().min(0).max(100000).default(0),
  reason: z.string().trim().min(1).max(200)
})

const updateTemplateSchema = z
  .object({
    code: z.string().trim().min(1).max(80).optional(),
    name: z.string().trim().min(1).max(80).optional(),
    type: z.string().trim().min(1).max(40).optional(),
    channel: z.string().trim().min(1).max(40).optional(),
    title: z.string().trim().min(1).max(120).optional(),
    content: z.string().trim().min(1).max(1000).optional(),
    active: z.boolean().optional(),
    sort: z.coerce.number().int().min(0).max(100000).optional(),
    reason: z.string().trim().min(1).max(200)
  })
  .refine((data) => Object.keys(data).some((key) => key !== 'reason'), {
    message: 'at least one notification template field is required'
  })

const validateTemplateVariablesSchema = z.object({
  title: z.string().trim().max(120).optional().default(''),
  content: z.string().trim().max(1000).optional().default(''),
  metadata: z.unknown().optional()
}).refine((data) => Boolean(data.title || data.content), {
  path: ['title'],
  message: 'title or content is required'
})

const retryMessageSchema = z.object({
  metadata: z.unknown().optional(),
  reason: z.string().trim().min(1).max(200)
})

const sendMessageSchema = z
  .object({
    templateId: z.string().trim().min(1).optional(),
    recipientAccountId: z.string().trim().min(1).optional(),
    storeId: z.string().trim().min(1).optional(),
    type: z.string().trim().min(1).max(40).optional(),
    channel: z.string().trim().min(1).max(40).default('in_app'),
    title: z.string().trim().min(1).max(120).optional(),
    content: z.string().trim().min(1).max(1000).optional(),
    metadata: z.unknown().optional(),
    reason: z.string().trim().min(1).max(200)
  })
  .refine((data) => Boolean(data.recipientAccountId || data.storeId), {
    path: ['recipientAccountId'],
    message: 'recipientAccountId or storeId is required'
  })
  .refine((data) => Boolean(data.templateId || (data.type && data.title && data.content)), {
    path: ['templateId'],
    message: 'templateId or custom type/title/content is required'
  })

function toTemplatePayload(template: {
  id: string
  code: string
  name: string
  type: string
  channel: string
  title: string
  content: string
  active: boolean
  sort: number
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: template.id,
    code: template.code,
    name: template.name,
    type: template.type,
    channel: template.channel,
    title: template.title,
    content: template.content,
    active: template.active,
    sort: template.sort,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString()
  }
}

function toMessagePayload(message: {
  id: string
  templateId?: string | null
  recipientAccountId?: string | null
  storeId?: string | null
  type: string
  channel: string
  title: string
  content: string
  status: string
  failureReason?: string | null
  retryCount: number
  lastRetriedAt?: Date | null
  readAt?: Date | null
  sentAt?: Date | null
  metadata?: unknown
  createdAt: Date
  updatedAt: Date
  template?: {
    id: string
    code: string
    name: string
  } | null
  recipient?: {
    id: string
    phone: string
    nickname: string
    avatar: string
  } | null
  store?: {
    id: string
    name: string
    phone: string
  } | null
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
    failureReason: message.failureReason ?? null,
    retryCount: message.retryCount,
    lastRetriedAt: toIsoString(message.lastRetriedAt),
    readAt: toIsoString(message.readAt),
    sentAt: toIsoString(message.sentAt),
    metadata: message.metadata ?? {},
    createdAt: message.createdAt.toISOString(),
    updatedAt: message.updatedAt.toISOString(),
    template: message.template ?? null,
    recipient: message.recipient ?? null,
    store: message.store ?? null
  }
}

function extractTemplateVariables(...texts: string[]) {
  const variables: string[] = []
  const seen = new Set<string>()
  const pattern = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g

  texts.forEach((text) => {
    pattern.lastIndex = 0
    let match = pattern.exec(text)
    while (match) {
      const key = match[1]
      if (!seen.has(key)) {
        seen.add(key)
        variables.push(key)
      }
      match = pattern.exec(text)
    }
  })

  return variables
}

function renderTemplatePreviewText(text: string, metadata: Record<string, unknown>) {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (token, key: string) => {
    const value = metadata[key]
    if (value === undefined || value === null || value === '') {
      return token
    }
    return String(value)
  })
}

function buildVariableValidation(title: string, content: string, metadata: Record<string, unknown>) {
  const variables = extractTemplateVariables(title, content)
  const metadataKeys = Object.keys(metadata)
  const missingVariables = variables.filter((key) => {
    const value = metadata[key]
    return value === undefined || value === null || value === ''
  })
  const unusedMetadataKeys = metadataKeys.filter((key) => !variables.includes(key))

  return {
    status: missingVariables.length > 0 ? 'invalid' : 'valid',
    variables,
    missingVariables,
    unusedMetadataKeys,
    preview: {
      title: renderTemplatePreviewText(title, metadata),
      content: renderTemplatePreviewText(content, metadata)
    }
  }
}
function buildTemplateUpdateData(body: z.infer<typeof updateTemplateSchema>) {
  const data: Prisma.NotificationTemplateUncheckedUpdateInput = {}

  if (typeof body.code === 'string') data.code = body.code
  if (typeof body.name === 'string') data.name = body.name
  if (typeof body.type === 'string') data.type = body.type
  if (typeof body.channel === 'string') data.channel = body.channel
  if (typeof body.title === 'string') data.title = body.title
  if (typeof body.content === 'string') data.content = body.content
  if (typeof body.active === 'boolean') data.active = body.active
  if (typeof body.sort === 'number') data.sort = body.sort

  return data
}

function buildMessageWhere(query: z.infer<typeof listMessagesQuerySchema>) {
  const where: Prisma.NotificationMessageWhereInput = {}
  const andConditions: Prisma.NotificationMessageWhereInput[] = []

  if (query.type && query.type !== 'all') {
    where.type = query.type
  }
  if (query.status && query.status !== 'all') {
    where.status = query.status
  }
  if (query.failureReason) {
    andConditions.push({
      OR: [
        { failureReason: { contains: query.failureReason } },
        {
          metadata: {
            path: ['failureReason'],
            string_contains: query.failureReason
          } as Prisma.JsonFilter
        }
      ]
    })
  }
  if (query.keyword) {
    andConditions.push({
      OR: [
        { id: { contains: query.keyword } },
        { title: { contains: query.keyword } },
        { content: { contains: query.keyword } },
        {
          recipient: {
            is: {
              OR: [{ phone: { contains: query.keyword } }, { nickname: { contains: query.keyword } }]
            }
        }
      },
      {
        store: {
          is: {
            OR: [{ id: { contains: query.keyword } }, { name: { contains: query.keyword } }, { phone: { contains: query.keyword } }]
          }
        }
      }
    ]
    })
  }

  if (andConditions.length > 0) {
    where.AND = andConditions
  }

  return where
}

function toRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

export async function registerAdminNotificationRoutes(app: FastifyInstance) {
  app.get('/v1/notifications/templates', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const templates = await app.prisma.notificationTemplate.findMany({
      orderBy: [{ type: 'asc' }, { sort: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }]
    })

    return success({
      templates: templates.map(toTemplatePayload)
    })
  })

  app.post('/v1/notifications/templates/validate', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = validateTemplateVariablesSchema.parse(request.body)
    return success(buildVariableValidation(body.title, body.content, toRecord(body.metadata)))
  })
  app.post('/v1/notifications/templates', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const body = createTemplateSchema.parse(request.body)
    const id = body.id ?? `notification-template-${body.code.replace(/[^a-zA-Z0-9_-]/g, '-')}`
    const existing = await app.prisma.notificationTemplate.findFirst({
      where: {
        OR: [{ id }, { code: body.code }]
      }
    })

    if (existing) {
      return reply.status(409).send({ code: 409, message: 'notification template already exists', data: null })
    }

    const created = await app.prisma.notificationTemplate.create({
      data: {
        id,
        code: body.code,
        name: body.name,
        type: body.type,
        channel: body.channel,
        title: body.title,
        content: body.content,
        active: body.active,
        sort: body.sort
      }
    })
    const payload = toTemplatePayload(created)

    await createAdminAuditLog(app, {
      module: 'notifications',
      action: 'notifications.template.create',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'notification_template',
      targetId: created.id,
      reason: body.reason,
      after: payload as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.patch('/v1/notifications/templates/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateTemplateSchema.parse(request.body)
    const existing = await app.prisma.notificationTemplate.findUnique({ where: { id } })

    if (!existing) {
      throw createHttpError(404, 'notification template not found')
    }

    if (body.code && body.code !== existing.code) {
      const duplicate = await app.prisma.notificationTemplate.findUnique({ where: { code: body.code } })
      if (duplicate) {
        return reply.status(409).send({ code: 409, message: 'notification template code already exists', data: null })
      }
    }

    const updated = await app.prisma.notificationTemplate.update({
      where: { id },
      data: buildTemplateUpdateData(body)
    })
    const payload = toTemplatePayload(updated)

    await createAdminAuditLog(app, {
      module: 'notifications',
      action: 'notifications.template.update',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'notification_template',
      targetId: id,
      reason: body.reason,
      before: toTemplatePayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        fields: Object.keys(body).filter((key) => key !== 'reason')
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.get('/v1/notifications/messages', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listMessagesQuerySchema.parse(request.query)
    const where = buildMessageWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, messages] = await Promise.all([
      app.prisma.notificationMessage.count({ where }),
      app.prisma.notificationMessage.findMany({
        where,
        include: {
          template: {
            select: {
              id: true,
              code: true,
              name: true
            }
          },
          recipient: {
            select: {
              id: true,
              phone: true,
              nickname: true,
              avatar: true
            }
          },
          store: {
            select: {
              id: true,
              name: true,
              phone: true
            }
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      messages: messages.map(toMessagePayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/notifications/messages/:id/retry', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = retryMessageSchema.parse(request.body)
    const existing = await app.prisma.notificationMessage.findUnique({
      where: { id },
      include: {
        template: true,
        recipient: {
          select: {
            id: true,
            phone: true,
            nickname: true,
            avatar: true
          }
        },
        store: {
          select: {
            id: true,
            name: true,
            phone: true
          }
        }
      }
    })

    if (!existing) {
      throw createHttpError(404, 'notification message not found')
    }
    if (existing.status !== 'failed') {
      throw createHttpError(400, 'only failed notification messages can be retried')
    }

    const beforePayload = toMessagePayload(existing)

    const titleTemplate = existing.template?.title ?? existing.title
    const contentTemplate = existing.template?.content ?? existing.content

    const { message: updated } = await retryNotificationMessage(app.prisma, id, {
      metadata: toRecord(body.metadata) as Record<string, unknown>,
      titleTemplate,
      contentTemplate
    })

    const persisted = await app.prisma.notificationMessage.findUniqueOrThrow({
      where: { id },
      include: {
        template: {
          select: {
            id: true,
            code: true,
            name: true
          }
        },
        recipient: {
          select: {
            id: true,
            phone: true,
            nickname: true,
            avatar: true
          }
        },
        store: {
          select: {
            id: true,
            name: true,
            phone: true
          }
        }
      }
    })
    const payload = toMessagePayload(persisted)

    await createAdminAuditLog(app, {
      module: 'notifications',
      action: 'notifications.message.retry',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'notification_message',
      targetId: id,
      reason: body.reason,
      before: beforePayload as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        templateId: existing.templateId ?? null,
        recipientAccountId: existing.recipientAccountId ?? null,
        storeId: existing.storeId ?? null,
        retryCount: persisted.retryCount
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })
  app.post('/v1/notifications/messages/send', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = sendMessageSchema.parse(request.body)

    const [template, recipient, store] = await Promise.all([
      body.templateId ? app.prisma.notificationTemplate.findUnique({ where: { id: body.templateId } }) : null,
      body.recipientAccountId ? app.prisma.account.findUnique({ where: { id: body.recipientAccountId } }) : null,
      body.storeId ? app.prisma.store.findUnique({ where: { id: body.storeId } }) : null
    ])

    if (body.templateId && !template) {
      throw createHttpError(404, 'notification template not found')
    }
    if (template && !template.active) {
      throw createHttpError(400, 'notification template is inactive')
    }
    if (body.recipientAccountId && !recipient) {
      throw createHttpError(404, 'recipient account not found')
    }
    if (body.storeId && !store) {
      throw createHttpError(404, 'store not found')
    }

    const message = await createNotificationMessage(app.prisma, {
      template,
      recipientAccountId: body.recipientAccountId,
      storeId: body.storeId,
      type: body.type ?? template?.type ?? 'general',
      channel: body.channel,
      title: body.title ?? template?.title ?? '',
      content: body.content ?? template?.content ?? '',
      metadata: normalizeNotificationMetadata(toRecord(body.metadata))
    })
    const persisted = await app.prisma.notificationMessage.findUniqueOrThrow({
      where: { id: message.id },
      include: {
        template: {
          select: {
            id: true,
            code: true,
            name: true
          }
        },
        recipient: {
          select: {
            id: true,
            phone: true,
            nickname: true,
            avatar: true
          }
        },
        store: {
          select: {
            id: true,
            name: true,
            phone: true
          }
        }
      }
    })
    const payload = toMessagePayload(persisted)

    await createAdminAuditLog(app, {
      module: 'notifications',
      action: 'notifications.message.send',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'notification_message',
      targetId: message.id,
      reason: body.reason,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        templateId: body.templateId ?? null,
        recipientAccountId: body.recipientAccountId ?? null,
        storeId: body.storeId ?? null
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })
}
