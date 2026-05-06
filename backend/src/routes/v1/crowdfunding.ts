import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { centsToYuan } from '../../services/wallet-service.js'
import {
  buildCrowdfundingSharePayload,
  buildCrowdfundingStatistics,
  createCrowdfundingProject,
  createCrowdfundingSubscription,
  toCrowdfundingModelDetailPayload,
  toCrowdfundingModelSummaryPayload,
  toCrowdfundingProjectPayload,
  toCrowdfundingSubscriptionPayload
} from '../../services/crowdfunding-service.js'

const listModelsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10)
})

const createProjectSchema = z.object({
  modelId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(50),
  description: z.string().trim().min(1).max(500),
  images: z.array(z.string().trim().url()).max(3).optional(),
  totalShares: z.coerce.number().int().min(2).max(100),
  pricePerShare: z.coerce.number().positive(),
  durationDays: z.coerce.number().int().min(7).max(90),
  contactName: z.string().trim().min(1).max(30),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/)
})

const listProjectsQuerySchema = z.object({
  modelId: z.string().trim().min(1).optional(),
  status: z.enum(['pending', 'funding', 'success', 'rejected']).optional(),
  sortBy: z.enum(['time', 'progress', 'return']).default('time'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10)
})

const participateSchema = z.object({
  projectId: z.string().trim().min(1),
  shareCount: z.coerce.number().int().min(1).max(100),
  contactName: z.string().trim().min(1).max(30),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  remark: z.string().trim().max(200).optional()
})

function buildProjectOrderBy(sortBy: 'time' | 'progress' | 'return') {
  if (sortBy === 'progress') {
    return [{ soldShares: 'desc' as const }, { createdAt: 'desc' as const }]
  }

  if (sortBy === 'return') {
    return [{ estimatedAnnualReturn: 'desc' as const }, { createdAt: 'desc' as const }]
  }

  return [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
}

export async function registerCrowdfundingRoutes(app: FastifyInstance) {
  app.get('/v1/crowdfunding/models', async (request) => {
    const query = listModelsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = { status: 'active' }

    const [total, models] = await Promise.all([
      app.prisma.crowdfundingModel.count({ where }),
      app.prisma.crowdfundingModel.findMany({
        where,
        include: {
          _count: {
            select: {
              projects: true
            }
          }
        },
        orderBy: [{ isRecommended: 'desc' }, { sort: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      list: models.map(toCrowdfundingModelSummaryPayload),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: skip + models.length < total
    })
  })

  app.get('/v1/crowdfunding/models/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const model = await app.prisma.crowdfundingModel.findFirst({
      where: {
        id,
        status: 'active'
      },
      include: {
        _count: {
          select: {
            projects: true
          }
        }
      }
    })

    if (!model) {
      return reply.status(404).send({
        code: 404,
        message: '众筹车型不存在',
        data: null
      })
    }

    return success(toCrowdfundingModelDetailPayload(model))
  })

  app.post('/v1/crowdfunding/projects', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = createProjectSchema.parse(request.body)
      const project = await app.prisma.$transaction((tx) =>
        createCrowdfundingProject(tx, {
          accountId: request.user.sub,
          modelId: body.modelId,
          title: body.title,
          description: body.description,
          images: body.images,
          totalShares: body.totalShares,
          pricePerShare: body.pricePerShare,
          durationDays: body.durationDays,
          contactName: body.contactName,
          contactPhone: body.contactPhone
        })
      )

      return success(toCrowdfundingProjectPayload(project, request.user.sub))
    } catch (error) {
      const message = error instanceof Error ? error.message : '众筹项目提交失败'
      const statusCode = ['用户不存在', '众筹车型不存在'].includes(message) ? 404 : 400
      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })

  app.get('/v1/crowdfunding/projects', async (request) => {
    const query = listProjectsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.modelId ? { modelId: query.modelId } : {}),
      ...(query.status
        ? { status: query.status }
        : {
            status: {
              in: ['funding', 'success']
            }
          })
    }

    const [total, projects] = await Promise.all([
      app.prisma.crowdfundingProject.count({ where }),
      app.prisma.crowdfundingProject.findMany({
        where,
        include: {
          model: {
            select: {
              id: true,
              name: true,
              brand: true,
              thumbnail: true
            }
          },
          initiator: {
            select: {
              id: true,
              nickname: true,
              avatar: true
            }
          },
          subscriptions: {
            select: {
              id: true,
              shareCount: true,
              amount: true,
              accountId: true,
              createdAt: true
            }
          }
        },
        orderBy: buildProjectOrderBy(query.sortBy),
        skip,
        take: query.pageSize
      })
    ])

    return success({
      list: projects.map((project) => toCrowdfundingProjectPayload(project)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: skip + projects.length < total
    })
  })

  app.get('/v1/crowdfunding/projects/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const project = await app.prisma.crowdfundingProject.findUnique({
      where: { id },
      include: {
        model: {
          select: {
            id: true,
            name: true,
            brand: true,
            thumbnail: true
          }
        },
        initiator: {
          select: {
            id: true,
            nickname: true,
            avatar: true
          }
        },
        subscriptions: {
          select: {
            id: true,
            shareCount: true,
            amount: true,
            accountId: true,
            createdAt: true
          }
        }
      }
    })

    if (!project) {
      return reply.status(404).send({
        code: 404,
        message: '众筹项目不存在',
        data: null
      })
    }

    return success(toCrowdfundingProjectPayload(project))
  })

  app.post('/v1/crowdfunding/participate', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = participateSchema.parse(request.body)
      const subscription = await app.prisma.$transaction((tx) =>
        createCrowdfundingSubscription(tx, {
          accountId: request.user.sub,
          projectId: body.projectId,
          shareCount: body.shareCount,
          contactName: body.contactName,
          contactPhone: body.contactPhone,
          remark: body.remark
        })
      )

      return success(toCrowdfundingSubscriptionPayload(subscription))
    } catch (error) {
      const message = error instanceof Error ? error.message : '众筹认购失败'
      const statusCode = ['用户不存在', '众筹项目不存在'].includes(message)
        ? 404
        : ['当前项目暂不可认购', '可认购份额不足'].includes(message)
          ? 409
          : 400

      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })

  app.get('/v1/crowdfunding/my-projects', { preHandler: [app.authenticate] }, async (request) => {
    const accountId = request.user.sub
    const projects = await app.prisma.crowdfundingProject.findMany({
      where: {
        OR: [{ initiatorId: accountId }, { subscriptions: { some: { accountId } } }]
      },
      include: {
        model: {
          select: {
            id: true,
            name: true,
            brand: true,
            thumbnail: true
          }
        },
        initiator: {
          select: {
            id: true,
            nickname: true,
            avatar: true
          }
        },
        subscriptions: {
          where: {
            accountId
          },
          select: {
            id: true,
            shareCount: true,
            amount: true,
            accountId: true,
            createdAt: true
          }
        }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    })

    return success(projects.map((project) => toCrowdfundingProjectPayload(project, accountId)))
  })

  app.get('/v1/crowdfunding/my-shares', { preHandler: [app.authenticate] }, async (request) => {
    const subscriptions = await app.prisma.crowdfundingSubscription.findMany({
      where: {
        accountId: request.user.sub
      },
      include: {
        project: {
          include: {
            model: {
              select: {
                id: true,
                name: true,
                brand: true,
                thumbnail: true
              }
            }
          }
        }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    })

    return success(buildCrowdfundingSharePayload(subscriptions))
  })

  app.get('/v1/crowdfunding/statistics', { preHandler: [app.authenticate] }, async (request) => {
    const subscriptions = await app.prisma.crowdfundingSubscription.findMany({
      where: {
        accountId: request.user.sub
      },
      include: {
        project: {
          select: {
            totalShares: true,
            estimatedMonthlyIncome: true,
            estimatedAnnualReturn: true
          }
        }
      }
    })

    return success(
      buildCrowdfundingStatistics(
        subscriptions.map((subscription) => ({
          shares: subscription.shareCount,
          amount: subscription.amount,
          project: subscription.project
        }))
      )
    )
  })

  app.get('/v1/crowdfunding/shares/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const subscription = await app.prisma.crowdfundingSubscription.findUnique({
      where: { id: params.id },
      include: {
        project: {
          include: {
            model: true
          }
        }
      }
    })

    if (!subscription) {
      return reply.status(404).send({ code: 404, message: 'share not found', data: null })
    }

    return success({
      id: subscription.id,
      shareCount: subscription.shareCount,
      amount: centsToYuan(subscription.amount),
      project: {
        id: subscription.project.id,
        projectNo: subscription.project.projectNo,
        modelName: subscription.project.model.name,
        totalShares: subscription.project.totalShares,
        soldShares: subscription.project.soldShares,
        pricePerShare: centsToYuan(subscription.project.pricePerShare),
        estimatedMonthlyIncome: centsToYuan(subscription.project.estimatedMonthlyIncome),
        estimatedAnnualReturn: subscription.project.estimatedAnnualReturn,
        contactName: subscription.project.contactName,
        contactPhone: subscription.project.contactPhone,
        status: subscription.project.status
      },
      createdAt: subscription.createdAt.toISOString()
    })
  })

  app.get('/v1/crowdfunding/share-market', async (request) => {
    const query = request.query as { page?: string; pageSize?: string; projectId?: string }
    const page = Number(query.page ?? 1)
    const pageSize = Number(query.pageSize ?? 20)

    return success({
      list: [],
      total: 0,
      page,
      pageSize,
      hasMore: false
    })
  })

  app.post('/v1/crowdfunding/shares/sell', { preHandler: [app.authenticate] }, async (request, reply) => {
    return reply.status(400).send({ code: 400, message: '份额出售功能即将上线', data: null })
  })

  app.post('/v1/crowdfunding/shares/:id/buy', { preHandler: [app.authenticate] }, async (request, reply) => {
    return reply.status(400).send({ code: 400, message: '份额购买功能即将上线', data: null })
  })

  app.post('/v1/crowdfunding/shares/:id/cancel', { preHandler: [app.authenticate] }, async (request, reply) => {
    return reply.status(400).send({ code: 400, message: '取消挂单功能即将上线', data: null })
  })

  app.get('/v1/crowdfunding/income-records', { preHandler: [app.authenticate] }, async (request) => {
    const query = request.query as { projectId?: string; page?: string; pageSize?: string }
    const page = Number(query.page ?? 1)
    const pageSize = Number(query.pageSize ?? 20)

    return success({
      list: [],
      total: 0,
      page,
      pageSize,
      hasMore: false
    })
  })

  app.post('/v1/crowdfunding/withdraw', { preHandler: [app.authenticate] }, async (request, reply) => {
    return reply.status(400).send({ code: 400, message: '众筹收益提现功能即将上线', data: null })
  })

  app.post('/v1/crowdfunding/self-use/book', { preHandler: [app.authenticate] }, async (request, reply) => {
    return reply.status(400).send({ code: 400, message: '自用预约功能即将上线', data: null })
  })

  app.get('/v1/crowdfunding/self-use/available-dates', { preHandler: [app.authenticate] }, async (request) => {
    return success({
      dates: [],
      maxDaysPerMonth: 3
    })
  })
}
