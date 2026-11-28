import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { applyAdminStoreScopeToWhere, buildPagination, createHttpError, ensurePcAdminUser, getAdminDataScope, toIsoString } from './admin-helpers.js'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import { createAdminAuditLog } from './admin-system.js'
import {
  buildNotificationTemplatePreview,
  createNotificationMessage,
  normalizeNotificationMetadata,
  processNotificationMessage
} from '../services/notification-service.js'

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listMessagesQuerySchema = paginationSchema.extend({
  type: z.string().trim().optional(),
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional()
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

const updateTemplateStatusSchema = z.object({
  active: z.boolean(),
  reason: z.string().trim().min(1).max(200)
})

const previewTemplateSchema = z.object({
  variables: z.record(z.unknown()).default({})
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

const testSendMessageSchema = z
  .object({
    templateId: z.string().trim().min(1),
    recipientAccountId: z.string().trim().min(1).optional(),
    storeId: z.string().trim().min(1).optional(),
    variables: z.record(z.unknown()).default({}),
    reason: z.string().trim().min(1).max(200)
  })
  .refine((data) => Boolean(data.recipientAccountId || data.storeId), {
    path: ['recipientAccountId'],
    message: 'recipientAccountId or storeId is required'
  })

const retryMessageSchema = z.object({
  reason: z.string().trim().min(1).max(200)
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
    avatarAsset?: { url: string } | null
  } | null
  store?: {
    id: string
    name: string
    phone: string
  } | null
}) {
  const metadata = toRecord(message.metadata)
  const attemptedRecipientAccountId =
    typeof metadata.attemptedRecipientAccountId === 'string' ? metadata.attemptedRecipientAccountId : null
  const attemptedStoreId = typeof metadata.attemptedStoreId === 'string' ? metadata.attemptedStoreId : null

  return {
    id: message.id,
    templateId: message.templateId ?? null,
    recipientAccountId: message.recipientAccountId ?? attemptedRecipientAccountId,
    storeId: message.storeId ?? attemptedStoreId,
    type: message.type,
    channel: message.channel,
    title: message.title,
    content: message.content,
    status: message.status,
    readAt: toIsoString(message.readAt),
    sentAt: toIsoString(message.sentAt),
    metadata,
    failureReason: normalizeFailureReason(metadata),
    retryCount: normalizeRetryCount(metadata),
    createdAt: message.createdAt.toISOString(),
    updatedAt: message.updatedAt.toISOString(),
    template: message.template ?? null,
    recipient: message.recipient ?? null,
    store: message.store ?? null
  }
}

function normalizeFailureReason(metadata: Record<string, unknown>) {
  const value = metadata.failureReason
  return typeof value === 'string' ? value : null
}

function normalizeRetryCount(metadata: Record<string, unknown>) {
  const value = metadata.retryCount
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : 0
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

  if (query.type && query.type !== 'all') {
    where.type = query.type
  }
  if (query.status && query.status !== 'all') {
    where.status = query.status
  }
  if (query.keyword) {
    where.OR = [
      { id: { contains: query.keyword } },
      { title: { contains: query.keyword } },
      { content: { contains: query.keyword } },
      { metadata: { path: "$.failureReason", string_contains: query.keyword } },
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
  }

  return where
}

async function resolveTemplateVersion(app: FastifyInstance, templateId: string) {
  const auditCount = await app.prisma.adminAuditLog.count({
    where: {
      module: 'notifications',
      targetType: 'notification_template',
      targetId: templateId,
      action: {
        in: ['notifications.template.create', 'notifications.template.update', 'notifications.template.status.update']
      }
    }
  })

  return Math.max(1, auditCount)
}

async function findNotificationMessageWithRelations(app: FastifyInstance, id: string) {
  return app.prisma.notificationMessage.findUniqueOrThrow({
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
          avatarAsset: { select: { url: true } }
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
}

function buildTestSendFailureReason(input: {
  template: { active: boolean } | null
  recipient: unknown | null
  store: unknown | null
  recipientAccountId?: string
  storeId?: string
}) {
  if (!input.template) return 'notification template not found'
  if (!input.template.active) return 'notification template is inactive'
  if (input.recipientAccountId && !input.recipient) return 'recipient account not found'
  if (input.storeId && !input.store) return 'store not found'
  return null
}

function buildRetriedMetadata(metadata: Record<string, unknown>, failureReason: string | null) {
  return normalizeNotificationMetadata({
    ...metadata,
    failureReason,
    retryCount: normalizeRetryCount(metadata) + 1,
    lastRetriedAt: new Date().toISOString()
  })
}

function toRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

export async function registerAdminNotificationRoutes(app: FastifyInstance) {
  registerNotificationManagement(app, ensurePcAdminUser, request => getAdminDataScope(app, request))
}

export function registerOpsNotificationRoutes(app: FastifyInstance) {
  registerNotificationManagement(app, async request => {
    if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
    const staff = await app.prisma.account.findFirst({ where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' }, select: { roles: true } })
    const roles = normalizeRoleValues(staff?.roles)
    if (!roles.some(role => role.code === 'pc_admin') || !(await resolveRolePermissions(app.prisma, roles)).includes('notifications.manage')) {
      throw createHttpError(403, '无平台通知管理权限')
    }
  }, async () => ({ type: 'platform', storeId: null, organizationId: null }))
}

function registerNotificationManagement(app: FastifyInstance, authorize: (request: FastifyRequest) => void | Promise<void>, scope: (request: FastifyRequest) => ReturnType<typeof getAdminDataScope>) {
  app.get('/v1/notifications/templates', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)

    const templates = await app.prisma.notificationTemplate.findMany({
      orderBy: [{ type: 'asc' }, { sort: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }]
    })

    return success({
      templates: templates.map(toTemplatePayload)
    })
  })

  app.post('/v1/notifications/templates', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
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
    await authorize(request)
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

  app.patch('/v1/notifications/templates/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = updateTemplateStatusSchema.parse(request.body)

    const existing = await app.prisma.notificationTemplate.findUnique({ where: { id } })
    if (!existing) {
      throw createHttpError(404, 'notification template not found')
    }

    const updated = await app.prisma.notificationTemplate.update({
      where: { id },
      data: { active: body.active }
    })
    const payload = toTemplatePayload(updated)

    await createAdminAuditLog(app, {
      module: 'notifications',
      action: 'notifications.template.status.update',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'notification_template',
      targetId: id,
      reason: body.reason,
      before: toTemplatePayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        active: body.active
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.post('/v1/notifications/templates/:id/preview', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = previewTemplateSchema.parse(request.body)

    const template = await app.prisma.notificationTemplate.findUnique({ where: { id } })
    if (!template) {
      throw createHttpError(404, 'notification template not found')
    }

    const variables = normalizeNotificationMetadata(body.variables)
    const payload = buildNotificationTemplatePreview(
      template,
      variables,
      await resolveTemplateVersion(app, template.id)
    )

    await createAdminAuditLog(app, {
      module: 'notifications',
      action: 'notifications.template.preview',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'notification_template',
      targetId: id,
      reason: 'notification template variable preview',
      after: payload as Prisma.InputJsonValue,
      metadata: {
        variableKeys: payload.variables.map((variable) => variable.key),
        missingKeys: payload.variables.filter((variable) => variable.missing).map((variable) => variable.key)
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.get('/v1/notifications/messages', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const query = listMessagesQuerySchema.parse(request.query)
    const where = applyAdminStoreScopeToWhere(buildMessageWhere(query), await scope(request))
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
              avatarAsset: { select: { url: true } }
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

  app.post('/v1/notifications/messages/send', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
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
    const persisted = await findNotificationMessageWithRelations(app, message.id)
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

  app.post('/v1/notifications/messages/test-send', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const body = testSendMessageSchema.parse(request.body)

    const [template, recipient, store] = await Promise.all([
      app.prisma.notificationTemplate.findUnique({ where: { id: body.templateId } }),
      body.recipientAccountId ? app.prisma.account.findUnique({ where: { id: body.recipientAccountId } }) : null,
      body.storeId ? app.prisma.store.findUnique({ where: { id: body.storeId } }) : null
    ])

    const failureReason = buildTestSendFailureReason({
      template,
      recipient,
      store,
      recipientAccountId: body.recipientAccountId,
      storeId: body.storeId
    })
    const variables = normalizeNotificationMetadata(body.variables)
    const metadata = normalizeNotificationMetadata({
      testSend: true,
      variables,
      failureReason: failureReason ?? null,
      retryCount: 0,
      attemptedTemplateId: body.templateId,
      attemptedRecipientAccountId: body.recipientAccountId ?? null,
      attemptedStoreId: body.storeId ?? null
    })
    const message = await createNotificationMessage(app.prisma, {
      template,
      templateId: template ? body.templateId : null,
      recipientAccountId: recipient ? body.recipientAccountId : null,
      storeId: store ? body.storeId : null,
      type: template?.type ?? 'test_send',
      channel: template?.channel ?? 'in_app',
      title: template?.title ?? 'Notification template test send',
      content: template?.content ?? 'Notification template test send failed before dispatch.',
      metadata,
      status: failureReason ? 'failed' : (template?.channel && template.channel !== 'in_app' ? 'pending' : 'sent')
    })
    if (!failureReason && template?.channel && template.channel !== 'in_app') {
      await processNotificationMessage(app.prisma, message.id)
    }
    const persisted = await findNotificationMessageWithRelations(app, message.id)
    const payload = toMessagePayload(persisted)

    await createAdminAuditLog(app, {
      module: 'notifications',
      action: 'notifications.message.test_send',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'notification_message',
      targetId: message.id,
      reason: body.reason,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        templateId: body.templateId,
        recipientAccountId: body.recipientAccountId ?? null,
        storeId: body.storeId ?? null,
        failureReason: failureReason ?? null
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.post('/v1/notifications/messages/:id/retry', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = retryMessageSchema.parse(request.body)

    const existing = await app.prisma.notificationMessage.findUnique({ where: { id } })
    if (!existing) {
      throw createHttpError(404, 'notification message not found')
    }

    const metadata = toRecord(existing.metadata)
    const attemptedRecipientAccountId =
      existing.recipientAccountId ?? (typeof metadata.attemptedRecipientAccountId === 'string' ? metadata.attemptedRecipientAccountId : null)
    const attemptedStoreId =
      existing.storeId ?? (typeof metadata.attemptedStoreId === 'string' ? metadata.attemptedStoreId : null)
    const [template, recipient, store] = await Promise.all([
      existing.templateId ? app.prisma.notificationTemplate.findUnique({ where: { id: existing.templateId } }) : null,
      attemptedRecipientAccountId ? app.prisma.account.findUnique({ where: { id: attemptedRecipientAccountId } }) : null,
      attemptedStoreId ? app.prisma.store.findUnique({ where: { id: attemptedStoreId } }) : null
    ])
    const failureReason = buildTestSendFailureReason({
      template,
      recipient,
      store,
      recipientAccountId: attemptedRecipientAccountId ?? undefined,
      storeId: attemptedStoreId ?? undefined
    })
    const updated = await app.prisma.notificationMessage.updateMany({
      where: { id, status: 'failed', updatedAt: existing.updatedAt },
      data: {
        status: failureReason ? 'failed' : (existing.channel === 'in_app' ? 'sent' : 'pending'),
        sentAt: failureReason || existing.channel !== 'in_app' ? null : new Date(),
        metadata: buildRetriedMetadata(metadata, failureReason)
      }
    })
    if (!updated.count) throw createHttpError(409, '仅可重试仍处于失败状态的通知，请刷新后核对')
    if (!failureReason && existing.channel !== 'in_app') {
      await processNotificationMessage(app.prisma, id)
    }
    const persisted = await findNotificationMessageWithRelations(app, id)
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
      before: toMessagePayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        failureReason: failureReason ?? null,
        retryCount: payload.retryCount ?? 0
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })
}
