import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

const listCategoriesQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  status: z.string().trim().optional()
})

const listArticlesQuerySchema = z.object({
  categoryId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  sort: z.coerce.number().int().min(0).optional(),
  active: z.boolean().optional()
}).refine((data) => Object.keys(data).length > 0, {
  message: 'at least one help category field is required'
})

const createArticleSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  categoryId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(180),
  content: z.string().trim().min(1).max(5000),
  isHot: z.boolean().default(false),
  status: z.enum(['published', 'hidden']).default('published'),
  sort: z.coerce.number().int().min(0).default(0)
})

const updateArticleSchema = z.object({
  categoryId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(80).optional(),
  summary: z.string().trim().min(1).max(180).optional(),
  content: z.string().trim().min(1).max(5000).optional(),
  isHot: z.boolean().optional(),
  status: z.enum(['published', 'hidden']).optional(),
  sort: z.coerce.number().int().min(0).optional()
}).refine((data) => Object.keys(data).length > 0, {
  message: 'at least one help article field is required'
})

const listAgreementsQuerySchema = z.object({
  type: z.string().trim().optional(),
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createAgreementSchema = z.object({
  type: z.string().trim().min(1).max(60),
  version: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(200).optional(),
  content: z.string().trim().min(1).max(10000),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
  effectiveAt: z.string().datetime().optional()
})

const updateAgreementSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  summary: z.string().trim().max(200).optional(),
  content: z.string().trim().min(1).max(10000).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  effectiveAt: z.string().datetime().nullable().optional()
}).refine((data) => Object.keys(data).length > 0, {
  message: 'at least one agreement version field is required'
})

const listFeedbackQuerySchema = z.object({
  status: z.string().trim().optional(),
  priority: z.string().trim().optional(),
  category: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const updateFeedbackSchema = z.object({
  status: z.enum(['pending', 'processing', 'waiting_user', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  assigneeId: z.string().trim().min(1).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  linkedOrderId: z.string().trim().min(1).nullable().optional(),
  linkedVehicleId: z.string().trim().min(1).nullable().optional(),
  linkedAftersaleId: z.string().trim().min(1).nullable().optional(),
  quickReplyId: z.string().trim().min(1).max(80).nullable().optional(),
  handleRemark: z.string().trim().max(500).optional()
}).refine((data) => Object.keys(data).length > 0, {
  message: 'at least one feedback ticket field is required'
})

function toCategoryPayload(category: {
  id: string
  name: string
  icon: string
  sort: number
  active: boolean
  createdAt: Date
  updatedAt: Date
  _count?: {
    articles: number
  }
}) {
  return {
    id: category.id,
    name: category.name,
    icon: category.icon,
    articleCount: category._count?.articles ?? 0,
    sort: category.sort,
    active: category.active,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString()
  }
}

function toArticlePayload(article: {
  id: string
  categoryId: string
  category: { name: string }
  title: string
  summary: string
  content: string
  views: number
  helpful: number
  isHot: boolean
  status: string
  sort: number
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: article.id,
    categoryId: article.categoryId,
    categoryName: article.category.name,
    title: article.title,
    summary: article.summary,
    content: article.content,
    views: article.views,
    helpful: article.helpful,
    isHot: article.isHot,
    status: article.status,
    sort: article.sort,
    createdAt: article.createdAt.toISOString(),
    updatedAt: article.updatedAt.toISOString()
  }
}

function toStringArray(value: unknown) {
  return Array.isArray(value) ? value.map((item) => typeof item === 'string' ? item.trim() : '').filter(Boolean) : []
}

function addHours(value: Date, hours: number) {
  return new Date(value.getTime() + hours * 60 * 60 * 1000)
}

function getFeedbackStatusText(status: string) {
  return ({
    pending: '待处理',
    processing: '处理中',
    waiting_user: '待用户回复',
    resolved: '已解决',
    closed: '已关闭'
  } as Record<string, string>)[status] ?? status
}

function getFeedbackAction(input: { existing: { status: string; assigneeId: string | null }; body: { status?: string; assigneeId?: string | null } }) {
  if (input.body.status === 'closed') return 'content.customer_service.close'
  if (input.body.assigneeId !== undefined && input.body.assigneeId !== input.existing.assigneeId) return 'content.customer_service.assign'
  if (input.body.status && input.body.status !== input.existing.status) return 'content.customer_service.status_change'
  return 'content.customer_service.update'
}

const feedbackQuickReplies = [
  { id: 'deposit_explained', title: '押金说明', content: '您好，押金会按订单规则冻结/退回；如订单已完结且无异常，将按支付渠道时效释放。' },
  { id: 'pickup_return_notice', title: '取还车提醒', content: '您好，请按订单约定门店和时间取还车，携带驾驶证并提前检查车辆外观。' },
  { id: 'aftersale_following', title: '售后跟进', content: '您好，售后记录已创建，客服会持续跟进处理进度并同步结果。' }
]

function toOptionalDate(value: string | null | undefined) {
  if (value === null) {
    return null
  }
  return value ? new Date(value) : undefined
}

function toAgreementPayload(agreement: {
  id: string
  type: string
  version: string
  title: string
  summary: string | null
  content: string
  status: string
  effectiveAt: Date | null
  publishedAt: Date | null
  createdById: string | null
  updatedById: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: agreement.id,
    type: agreement.type,
    version: agreement.version,
    title: agreement.title,
    summary: agreement.summary ?? '',
    content: agreement.content,
    status: agreement.status,
    effectiveAt: agreement.effectiveAt?.toISOString() ?? null,
    publishedAt: agreement.publishedAt?.toISOString() ?? null,
    createdById: agreement.createdById ?? null,
    updatedById: agreement.updatedById ?? null,
    createdAt: agreement.createdAt.toISOString(),
    updatedAt: agreement.updatedAt.toISOString()
  }
}

function toFeedbackPayload(
  ticket: {
    id: string
    accountId: string | null
    source: string
    category: string
    title: string
    content: string
    contactPhone: string | null
    images: unknown
    status: string
    priority: string
    assigneeId: string | null
    tags?: unknown
    linkedOrderId?: string | null
    linkedVehicleId?: string | null
    linkedAftersaleId?: string | null
    firstResponseDueAt?: Date | null
    firstRespondedAt?: Date | null
    quickReplyId?: string | null
    handledById: string | null
    handledAt: Date | null
    handleRemark: string | null
    createdAt: Date
    updatedAt: Date
  },
  account?: {
    id: string
    phone: string
    nickname: string
    avatar: string
  } | null,
  links?: {
    order?: { id: string; orderNo: string; status: string; contactPhone: string } | null
    vehicle?: { id: string; name: string; licensePlate: string | null; storeId: string } | null
    aftersale?: { id: string; reportNo: string; incidentNo?: string; reportType: string; status: string } | null
  },
  records: unknown[] = []
) {
  const firstResponseDueAt = ticket.firstResponseDueAt ?? addHours(ticket.createdAt, 4)
  const now = new Date()
  return {
    id: ticket.id,
    accountId: ticket.accountId ?? null,
    source: ticket.source,
    category: ticket.category,
    title: ticket.title,
    content: ticket.content,
    contactPhone: ticket.contactPhone ?? '',
    images: toStringArray(ticket.images),
    status: ticket.status,
    statusText: getFeedbackStatusText(ticket.status),
    priority: ticket.priority,
    assigneeId: ticket.assigneeId ?? null,
    tags: toStringArray(ticket.tags),
    linkedOrderId: ticket.linkedOrderId ?? null,
    linkedVehicleId: ticket.linkedVehicleId ?? null,
    linkedAftersaleId: ticket.linkedAftersaleId ?? null,
    linkedOrder: links?.order ?? null,
    linkedVehicle: links?.vehicle ?? null,
    linkedAftersale: links?.aftersale ?? null,
    sla: {
      firstResponseDueAt: firstResponseDueAt.toISOString(),
      firstRespondedAt: ticket.firstRespondedAt?.toISOString() ?? null,
      overdue: !ticket.firstRespondedAt && !['resolved', 'closed'].includes(ticket.status) && firstResponseDueAt.getTime() < now.getTime()
    },
    records,
    quickReplies: feedbackQuickReplies,
    quickReplyId: ticket.quickReplyId ?? null,
    handledById: ticket.handledById ?? null,
    handledAt: ticket.handledAt?.toISOString() ?? null,
    handleRemark: ticket.handleRemark ?? '',
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    account: account
      ? {
          id: account.id,
          phone: account.phone,
          nickname: account.nickname,
          avatar: account.avatar
        }
      : null
  }
}

async function buildFeedbackAccountMap(app: FastifyInstance, accountIds: Array<string | null>) {
  const ids = [...new Set(accountIds.filter((id): id is string => Boolean(id)))]
  if (ids.length === 0) {
    return new Map<string, { id: string; phone: string; nickname: string; avatar: string }>()
  }

  const accounts = await app.prisma.account.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      phone: true,
      nickname: true,
      avatar: true
    }
  })

  return new Map(accounts.map((account) => [account.id, account]))
}


async function buildFeedbackLinks(app: FastifyInstance, ticket: {
  linkedOrderId?: string | null
  linkedVehicleId?: string | null
  linkedAftersaleId?: string | null
}) {
  const [order, vehicle, aftersale] = await Promise.all([
    ticket.linkedOrderId
      ? app.prisma.order.findUnique({
          where: { id: ticket.linkedOrderId },
          select: { id: true, orderNo: true, status: true, contactPhone: true }
        })
      : null,
    ticket.linkedVehicleId
      ? app.prisma.vehicle.findUnique({
          where: { id: ticket.linkedVehicleId },
          select: { id: true, name: true, licensePlate: true, storeId: true }
        })
      : null,
    ticket.linkedAftersaleId
      ? app.prisma.orderIncidentReport.findUnique({
          where: { id: ticket.linkedAftersaleId },
          select: { id: true, reportNo: true, reportType: true, status: true }
        })
      : null
  ])

  return { order, vehicle, aftersale: aftersale ? { ...aftersale, incidentNo: aftersale.reportNo } : null }
}

async function buildFeedbackRecords(app: FastifyInstance, ticketId: string) {
  const logs = await app.prisma.adminAuditLog.findMany({
    where: {
      targetType: 'user_feedback_ticket',
      targetId: ticketId,
      action: { startsWith: 'content.customer_service.' }
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
  })

  return logs.map((log) => ({
    id: log.id,
    action: log.action,
    actorId: log.actorId ?? null,
    actorPhone: log.actorPhone ?? null,
    remark: log.reason ?? '',
    before: log.before ?? null,
    after: log.after ?? null,
    metadata: log.metadata ?? null,
    createdAt: log.createdAt.toISOString()
  }))
}

function getHelpActor(request: { user: { sub: string; phone?: string | null } }) {
  return {
    actorId: request.user.sub,
    actorPhone: request.user.phone ?? null,
    actorName: request.user.phone ?? null
  }
}

async function writeHelpAuditLog(
  app: FastifyInstance,
  request: { user: { sub: string; phone?: string | null } },
  input: {
    action: string
    targetType: string
    targetId: string
    reason?: string | null
    before?: unknown
    after?: unknown
    metadata?: unknown
  }
) {
  await createAdminAuditLog(app, {
    ...getHelpActor(request),
    module: 'content',
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason ?? null,
    before: input.before === undefined ? undefined : input.before as Prisma.InputJsonValue,
    after: input.after === undefined ? undefined : input.after as Prisma.InputJsonValue,
    metadata: input.metadata === undefined ? undefined : input.metadata as Prisma.InputJsonValue
  })
}
export async function registerAdminHelpRoutes(app: FastifyInstance) {
  app.get('/v1/help/categories', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listCategoriesQuerySchema.parse(request.query)
    const where = {
      ...(query.status === 'active' ? { active: true } : {}),
      ...(query.status === 'inactive' ? { active: false } : {}),
      ...(query.keyword
        ? {
            OR: [
              { id: { contains: query.keyword } },
              { name: { contains: query.keyword } }
            ]
          }
        : {})
    }

    const categories = await app.prisma.helpCategory.findMany({
      where,
      include: {
        _count: {
          select: {
            articles: true
          }
        }
      },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }]
    })

    return success({
      categories: categories.map(toCategoryPayload)
    })
  })

  app.patch('/v1/help/categories/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateCategorySchema.parse(request.body)
    const existing = await app.prisma.helpCategory.findUnique({ where: { id } })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'help category not found', data: null })
    }

    const updated = await app.prisma.helpCategory.update({
      where: { id },
      data: body,
      include: {
        _count: {
          select: {
            articles: true
          }
        }
      }
    })
    await writeHelpAuditLog(app, request, {
      action: 'content.help_category.update',
      targetType: 'help_category',
      targetId: updated.id,
      before: toCategoryPayload({ ...existing, _count: { articles: 0 } }),
      after: toCategoryPayload(updated)
    })

    return success(toCategoryPayload(updated))
  })

  app.post('/v1/help/articles', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const body = createArticleSchema.parse(request.body)
    const existingCategory = await app.prisma.helpCategory.findUnique({
      where: { id: body.categoryId },
      select: { id: true }
    })
    if (!existingCategory) {
      throw createHttpError(400, 'help category not found')
    }

    const id = body.id ?? `help_${Date.now()}`
    const existing = await app.prisma.helpArticle.findUnique({ where: { id }, select: { id: true } })
    if (existing) {
      return reply.status(409).send({ code: 409, message: 'help article already exists', data: null })
    }

    const article = await app.prisma.helpArticle.create({
      data: {
        id,
        categoryId: body.categoryId,
        title: body.title,
        summary: body.summary,
        content: body.content,
        isHot: body.isHot,
        status: body.status,
        sort: body.sort
      },
      include: { category: true }
    })
    await writeHelpAuditLog(app, request, {
      action: 'content.help_article.create',
      targetType: 'help_article',
      targetId: article.id,
      after: toArticlePayload(article)
    })

    return success(toArticlePayload(article))
  })
  app.get('/v1/help/articles', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listArticlesQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.categoryId && query.categoryId !== 'all' ? { categoryId: query.categoryId } : {}),
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      ...(query.keyword
        ? {
            OR: [
              { title: { contains: query.keyword } },
              { summary: { contains: query.keyword } },
              { content: { contains: query.keyword } },
              { category: { name: { contains: query.keyword } } }
            ]
          }
        : {})
    }

    const [total, articles] = await Promise.all([
      app.prisma.helpArticle.count({ where }),
      app.prisma.helpArticle.findMany({
        where,
        include: { category: true },
        orderBy: [{ status: 'asc' }, { sort: 'asc' }, { updatedAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      articles: articles.map(toArticlePayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/help/articles/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const article = await app.prisma.helpArticle.findUnique({
      where: { id },
      include: { category: true }
    })

    if (!article) {
      return reply.status(404).send({ code: 404, message: 'help article not found', data: null })
    }

    return success(toArticlePayload(article))
  })

  app.patch('/v1/help/articles/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateArticleSchema.parse(request.body)
    const existing = await app.prisma.helpArticle.findUnique({
      where: { id },
      include: { category: true }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'help article not found', data: null })
    }

    if (body.categoryId) {
      const category = await app.prisma.helpCategory.findUnique({
        where: { id: body.categoryId },
        select: { id: true }
      })
      if (!category) {
        throw createHttpError(400, 'help category not found')
      }
    }

    const updated = await app.prisma.helpArticle.update({
      where: { id },
      data: body,
      include: { category: true }
    })
    await writeHelpAuditLog(app, request, {
      action: 'content.help_article.update',
      targetType: 'help_article',
      targetId: updated.id,
      before: toArticlePayload(existing),
      after: toArticlePayload(updated)
    })

    return success(toArticlePayload(updated))
  })

  app.delete('/v1/help/articles/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const existing = await app.prisma.helpArticle.findUnique({ where: { id }, include: { category: true } })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'help article not found', data: null })
    }

    await app.prisma.helpArticle.delete({ where: { id } })
    await writeHelpAuditLog(app, request, {
      action: 'content.help_article.delete',
      targetType: 'help_article',
      targetId: id,
      before: toArticlePayload(existing)
    })

    return success({ id, deleted: true })
  })

  app.get('/v1/help/agreements', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listAgreementsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.type && query.type !== 'all' ? { type: query.type } : {}),
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      ...(query.keyword
        ? {
            OR: [
              { title: { contains: query.keyword } },
              { summary: { contains: query.keyword } },
              { content: { contains: query.keyword } },
              { version: { contains: query.keyword } }
            ]
          }
        : {})
    }

    const [total, agreements] = await Promise.all([
      app.prisma.agreementVersion.count({ where }),
      app.prisma.agreementVersion.findMany({
        where,
        orderBy: [{ type: 'asc' }, { effectiveAt: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      agreements: agreements.map(toAgreementPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/help/agreements', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const body = createAgreementSchema.parse(request.body)
    const existing = await app.prisma.agreementVersion.findUnique({
      where: {
        type_version: {
          type: body.type,
          version: body.version
        }
      },
      select: { id: true }
    })
    if (existing) {
      return reply.status(409).send({ code: 409, message: 'agreement version already exists', data: null })
    }

    const agreement = await app.prisma.agreementVersion.create({
      data: {
        type: body.type,
        version: body.version,
        title: body.title,
        summary: body.summary ?? null,
        content: body.content,
        status: body.status,
        effectiveAt: toOptionalDate(body.effectiveAt),
        publishedAt: body.status === 'published' ? new Date() : null,
        createdById: request.user.sub,
        updatedById: request.user.sub
      }
    })
    await writeHelpAuditLog(app, request, {
      action: 'content.agreement.create',
      targetType: 'agreement_version',
      targetId: agreement.id,
      reason: body.summary,
      after: toAgreementPayload(agreement)
    })

    return success(toAgreementPayload(agreement))
  })

  app.patch('/v1/help/agreements/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateAgreementSchema.parse(request.body)
    const existing = await app.prisma.agreementVersion.findUnique({ where: { id } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'agreement version not found', data: null })
    }

    const agreement = await app.prisma.agreementVersion.update({
      where: { id },
      data: {
        ...(body.title ? { title: body.title } : {}),
        ...(body.summary !== undefined ? { summary: body.summary || null } : {}),
        ...(body.content ? { content: body.content } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.status === 'published' && !existing.publishedAt ? { publishedAt: new Date() } : {}),
        ...(body.effectiveAt !== undefined ? { effectiveAt: toOptionalDate(body.effectiveAt) } : {}),
        updatedById: request.user.sub
      }
    })
    await writeHelpAuditLog(app, request, {
      action: 'content.agreement.update',
      targetType: 'agreement_version',
      targetId: agreement.id,
      before: toAgreementPayload(existing),
      after: toAgreementPayload(agreement)
    })

    return success(toAgreementPayload(agreement))
  })

  app.get('/v1/help/feedback', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listFeedbackQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      ...(query.priority && query.priority !== 'all' ? { priority: query.priority } : {}),
      ...(query.category && query.category !== 'all' ? { category: query.category } : {}),
      ...(query.keyword
        ? {
            OR: [
              { title: { contains: query.keyword } },
              { content: { contains: query.keyword } },
              { contactPhone: { contains: query.keyword } }
            ]
          }
        : {})
    }

    const [total, tickets] = await Promise.all([
      app.prisma.userFeedbackTicket.count({ where }),
      app.prisma.userFeedbackTicket.findMany({
        where,
        orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])
    const accountMap = await buildFeedbackAccountMap(app, tickets.map((ticket) => ticket.accountId))

    return success({
      tickets: tickets.map((ticket) => toFeedbackPayload(ticket, accountMap.get(ticket.accountId ?? ''))),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/help/feedback/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const ticket = await app.prisma.userFeedbackTicket.findUnique({ where: { id } })
    if (!ticket) {
      return reply.status(404).send({ code: 404, message: 'feedback ticket not found', data: null })
    }

    const [accountMap, links, records] = await Promise.all([
      buildFeedbackAccountMap(app, [ticket.accountId]),
      buildFeedbackLinks(app, ticket),
      buildFeedbackRecords(app, ticket.id)
    ])

    return success(toFeedbackPayload(ticket, accountMap.get(ticket.accountId ?? ''), links, records))
  })

  app.patch('/v1/help/feedback/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateFeedbackSchema.parse(request.body)
    const existing = await app.prisma.userFeedbackTicket.findUnique({ where: { id } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'feedback ticket not found', data: null })
    }

    if (body.linkedOrderId) {
      const order = await app.prisma.order.findUnique({ where: { id: body.linkedOrderId }, select: { id: true } })
      if (!order) throw createHttpError(400, 'linked order not found')
    }
    if (body.linkedVehicleId) {
      const vehicle = await app.prisma.vehicle.findUnique({ where: { id: body.linkedVehicleId }, select: { id: true } })
      if (!vehicle) throw createHttpError(400, 'linked vehicle not found')
    }
    if (body.linkedAftersaleId) {
      const aftersale = await app.prisma.orderIncidentReport.findUnique({ where: { id: body.linkedAftersaleId }, select: { id: true } })
      if (!aftersale) throw createHttpError(400, 'linked aftersale record not found')
    }

    const shouldMarkHandled = body.status === 'resolved' || body.status === 'closed'
    const shouldMarkFirstResponded = !existing.firstRespondedAt && Boolean(body.handleRemark || body.status === 'processing' || body.status === 'waiting_user')
    const ticket = await app.prisma.userFeedbackTicket.update({
      where: { id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.priority ? { priority: body.priority } : {}),
        ...(body.assigneeId !== undefined ? { assigneeId: body.assigneeId } : {}),
        ...(body.tags !== undefined ? { tags: body.tags } : {}),
        ...(body.linkedOrderId !== undefined ? { linkedOrderId: body.linkedOrderId } : {}),
        ...(body.linkedVehicleId !== undefined ? { linkedVehicleId: body.linkedVehicleId } : {}),
        ...(body.linkedAftersaleId !== undefined ? { linkedAftersaleId: body.linkedAftersaleId } : {}),
        ...(body.quickReplyId !== undefined ? { quickReplyId: body.quickReplyId } : {}),
        ...(body.handleRemark !== undefined ? { handleRemark: body.handleRemark } : {}),
        ...(shouldMarkFirstResponded ? { firstRespondedAt: new Date() } : {}),
        ...(existing.firstResponseDueAt ? {} : { firstResponseDueAt: addHours(existing.createdAt, 4) }),
        ...(shouldMarkHandled
          ? {
              handledById: request.user.sub,
              handledAt: new Date()
            }
          : {})
      }
    })
    const [accountMap, links] = await Promise.all([
      buildFeedbackAccountMap(app, [ticket.accountId]),
      buildFeedbackLinks(app, ticket)
    ])
    const action = getFeedbackAction({ existing, body })
    await writeHelpAuditLog(app, request, {
      action,
      targetType: 'user_feedback_ticket',
      targetId: ticket.id,
      reason: body.handleRemark,
      before: toFeedbackPayload(existing),
      after: toFeedbackPayload(ticket, accountMap.get(ticket.accountId ?? ''), links),
      metadata: {
        status: body.status ?? null,
        priority: body.priority ?? null,
        assigneeId: body.assigneeId ?? null,
        tags: body.tags ?? null,
        linkedOrderId: body.linkedOrderId ?? null,
        linkedVehicleId: body.linkedVehicleId ?? null,
        linkedAftersaleId: body.linkedAftersaleId ?? null,
        quickReplyId: body.quickReplyId ?? null
      }
    })

    return success(toFeedbackPayload(ticket, accountMap.get(ticket.accountId ?? ''), links))
  })

}
