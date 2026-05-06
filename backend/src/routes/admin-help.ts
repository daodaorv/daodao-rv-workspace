import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser } from './admin-helpers.js'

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

    return success(toCategoryPayload(updated))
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
      select: { id: true }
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

    return success(toArticlePayload(updated))
  })
}
