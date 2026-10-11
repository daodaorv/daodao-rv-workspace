import { normalizeRichContent, richContentFromText } from '../../lib/rich-content.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'

const defaultHelpCategories = [
  { id: 'order', name: '订单与支付', icon: 'file-text', sort: 1, active: true },
  { id: 'vehicle', name: '车辆与用车', icon: 'car', sort: 2, active: true },
  { id: 'membership', name: '会员与优惠', icon: 'star', sort: 3, active: true }
] as const

const defaultHelpArticles = [
  {
    id: 'help_order_refund',
    categoryId: 'order',
    title: '订单取消后何时退款？',
    summary: '了解订单取消后的退款路径和到账时效。',
    richContent: richContentFromText('# 订单取消后何时退款？\n\n- 余额支付：原路退回余额。\n- 转账支付：审核通过后按原路径退款。\n\n如遇节假日，以银行实际处理时间为准。'),
    views: 128,
    helpful: 18,
    isHot: true,
    status: 'published',
    sort: 1
  },
  {
    id: 'help_vehicle_accident',
    categoryId: 'vehicle',
    title: '发生事故后应该怎么处理？',
    summary: '用车途中发生事故时的标准处理流程。',
    richContent: richContentFromText('# 发生事故后应该怎么处理？\n\n1. 先确保人员安全。\n2. 立即提交车辆异常申报。\n3. 保留现场照片并等待客服联系。'),
    views: 92,
    helpful: 14,
    isHot: true,
    status: 'published',
    sort: 1
  },
  {
    id: 'help_member_plus',
    categoryId: 'membership',
    title: 'PLUS 会员有哪些权益？',
    summary: '快速了解 PLUS 会员权益与使用方式。',
    richContent: richContentFromText('# PLUS 会员有哪些权益？\n\n- 租车 95 折\n- 免费取消\n- 专属客服\n- 生日优惠'),
    views: 76,
    helpful: 11,
    isHot: false,
    status: 'published',
    sort: 1
  },
  {
    id: 'help_user_agreement',
    categoryId: 'membership',
    title: '用户协议',
    summary: '平台用户注册、使用与服务约束说明。',
    richContent: richContentFromText('# 用户协议\n\n1. 注册与账号使用需遵守平台规则。\n2. 下单、支付、评价等行为应基于真实信息。\n3. 平台可在必要时依据规则处理违规账号。'),
    views: 54,
    helpful: 7,
    isHot: false,
    status: 'published',
    sort: 2
  },
  {
    id: 'help_privacy_policy',
    categoryId: 'membership',
    title: '隐私政策',
    summary: '说明平台对用户信息的收集、使用和保护方式。',
    richContent: richContentFromText('# 隐私政策\n\n- 平台仅在提供服务所必需的范围内处理个人信息。\n- 登录、订单、支付和联系客服等场景会使用必要数据。\n- 用户可通过平台入口申请查询或更正个人资料。'),
    views: 49,
    helpful: 6,
    isHot: false,
    status: 'published',
    sort: 3
  }
] as const

const listArticlesQuerySchema = z.object({
  categoryId: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createFeedbackSchema = z.object({
  category: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(80),
  content: z.string().trim().min(1).max(1000),
  contactPhone: z.string().trim().max(30).optional(),
  images: z.array(z.string().trim().min(1)).max(9).default([])
})

function toPublicArticlePayload(article: {
  id: string
  categoryId: string
  category: { name: string }
  title: string
  summary: string
  richContent: unknown
  views: number
  helpful: number
  isHot: boolean
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: article.id,
    categoryId: article.categoryId,
    categoryName: article.category.name,
    title: article.title,
    summary: article.summary,
    richContent: normalizeRichContent(article.richContent),
    views: article.views,
    helpful: article.helpful,
    isHot: article.isHot,
    createdAt: article.createdAt.toISOString(),
    updatedAt: article.updatedAt.toISOString()
  }
}

function toStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function toFeedbackTicketPayload(ticket: {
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
  createdAt: Date
  updatedAt: Date
}) {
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
    priority: ticket.priority,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString()
  }
}
async function ensureDefaultHelpContent(app: FastifyInstance) {
  const [categoryCount, articleCount] = await Promise.all([
    app.prisma.helpCategory.count(),
    app.prisma.helpArticle.count()
  ])

  if (categoryCount > 0 && articleCount > 0) {
    return
  }

  for (const category of defaultHelpCategories) {
    await app.prisma.helpCategory.upsert({
      where: { id: category.id },
      update: category,
      create: category
    })
  }

  for (const article of defaultHelpArticles) {
    await app.prisma.helpArticle.upsert({
      where: { id: article.id },
      update: article,
      create: article
    })
  }
}

export async function registerHelpRoutes(app: FastifyInstance) {
  app.get('/v1/help/categories', async () => {
    await ensureDefaultHelpContent(app)
    const categories = await app.prisma.helpCategory.findMany({
      where: { active: true },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }]
    })

    const payload = await Promise.all(
      categories.map(async (category) => ({
        id: category.id,
        name: category.name,
        icon: category.icon,
        articleCount: await app.prisma.helpArticle.count({
          where: {
            categoryId: category.id,
            status: 'published'
          }
        }),
        order: category.sort
      }))
    )

    return success(payload)
  })

  app.get('/v1/help/articles', async (request) => {
    await ensureDefaultHelpContent(app)
    const query = listArticlesQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      status: 'published',
      category: {
        active: true
      },
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.keyword
        ? {
            OR: [
              { title: { contains: query.keyword } },
              { summary: { contains: query.keyword } },
              { summary: { contains: query.keyword } }
            ]
          }
        : {})
    }
    const [total, articles] = await Promise.all([
      app.prisma.helpArticle.count({ where }),
      app.prisma.helpArticle.findMany({
        where,
        include: { category: true },
        orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      list: articles.map(toPublicArticlePayload),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: skip + query.pageSize < total
    })
  })

  app.get('/v1/help/articles/:id', async (request, reply) => {
    await ensureDefaultHelpContent(app)
    const params = request.params as { id: string }
    const article = await app.prisma.helpArticle.findFirst({
      where: {
        id: params.id,
        status: 'published',
        category: {
          active: true
        }
      },
      include: { category: true }
    })

    if (!article) {
      return reply.status(404).send({ code: 404, message: 'help article not found', data: null })
    }

    return success(toPublicArticlePayload(article))
  })

  app.get('/v1/help/hot', async () => {
    await ensureDefaultHelpContent(app)
    const articles = await app.prisma.helpArticle.findMany({
      where: {
        status: 'published',
        isHot: true,
        category: {
          active: true
        }
      },
      include: { category: true },
      orderBy: [{ sort: 'asc' }, { updatedAt: 'desc' }]
    })

    return success(articles.map(toPublicArticlePayload))
  })

  app.get('/v1/help/search', async (request) => {
    await ensureDefaultHelpContent(app)
    const query = request.query as { keyword?: string }
    const keyword = (query.keyword ?? '').trim()

    if (!keyword) {
      return success([])
    }

    const articles = await app.prisma.helpArticle.findMany({
      where: {
        status: 'published',
        category: {
          active: true
        },
        OR: [
          { title: { contains: keyword } },
          { summary: { contains: keyword } },
          { summary: { contains: keyword } }
        ]
      },
      include: { category: true },
      orderBy: [{ isHot: 'desc' }, { sort: 'asc' }, { updatedAt: 'desc' }],
      take: 20
    })

    return success(articles.map(toPublicArticlePayload))
  })

  app.post('/v1/help/feedback', { preHandler: [app.authenticate] }, async (request) => {
    const body = createFeedbackSchema.parse(request.body)
    const ticket = await app.prisma.userFeedbackTicket.create({
      data: {
        accountId: request.user.sub,
        source: 'miniprogram',
        category: body.category,
        title: body.title,
        content: body.content,
        contactPhone: body.contactPhone ?? null,
        images: body.images,
        status: 'pending',
        priority: 'normal'
      }
    })

    return success(toFeedbackTicketPayload(ticket))
  })
  app.post('/v1/help/articles/:id/helpful', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureDefaultHelpContent(app)
    const params = request.params as { id: string }
    const article = await app.prisma.helpArticle.findFirst({
      where: {
        id: params.id,
        status: 'published',
        category: {
          active: true
        }
      },
      select: { id: true }
    })
    if (!article) {
      return reply.status(404).send({ code: 404, message: 'help article not found', data: null })
    }

    const updated = await app.prisma.helpArticle.update({
      where: { id: article.id },
      data: {
        helpful: {
          increment: 1
        }
      },
      select: {
        id: true,
        helpful: true
      }
    })

    return success({ id: updated.id, helpful: updated.helpful })
  })
}
