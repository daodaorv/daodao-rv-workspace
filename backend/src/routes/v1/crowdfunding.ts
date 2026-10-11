import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { centsToYuan } from '../../services/wallet-service.js'
import {
  buildCrowdfundingSharePayload,
  buildCrowdfundingExitRuleDisclosure,
  buildCrowdfundingStatistics,
  buyCrowdfundingShareListing,
  cancelCrowdfundingShareListing,
  createCrowdfundingIncomeWithdrawal,
  createCrowdfundingProject,
  createCrowdfundingShareListing,
  createCrowdfundingSubscription,
  getCrowdfundingIncomeTotalsByProject,
  listCrowdfundingIncomeRecords,
  listCrowdfundingShareMarket,
  toCrowdfundingModelDetailPayload,
  toCrowdfundingModelSummaryPayload,
  toCrowdfundingProjectPayload,
  toCrowdfundingShareListingPayload,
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
  // Projects are created first so that uploads can be placed under the
  // stable project ID.  URL arrays are deliberately rejected.
  images: z.never().optional(),
  imageAssetIds: z.never().optional(),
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
  remark: z.string().trim().max(200).optional(),
  riskDisclosureVersion: z.string().trim().min(1).max(80),
  riskConfirmed: z.literal(true),
  riskConfirmText: z.string().trim().min(1).max(80),
  suitabilityAnswers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(80),
        answer: z.boolean()
      })
    )
    .min(1)
})

const listShareMarketQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  projectId: z.string().trim().min(1).optional()
})

const sellShareSchema = z.object({
  shareId: z.string().trim().min(1),
  projectId: z.string().trim().min(1).optional(),
  shares: z.coerce.number().int().min(1).optional(),
  quantity: z.coerce.number().int().min(1).optional(),
  pricePerShare: z.coerce.number().positive(),
  exitRuleVersion: z.string().trim().max(80).optional(),
  exitConfirmed: z.boolean().optional(),
  exitConfirmText: z.string().trim().max(80).optional()
})

const buyShareSchema = z.object({
  paymentMethod: z.string().trim().default('wallet')
})

const listIncomeQuerySchema = z.object({
  projectId: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const withdrawSchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.string().trim().min(1).max(30),
  account: z.string().trim().min(1).max(100),
  projectId: z.string().trim().min(1).optional()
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
  app.post('/v1/crowdfunding/projects/:id/assets/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const purpose = z.object({ purpose: z.enum(['gallery', 'video']).default('gallery') }).parse(request.query).purpose
    const project = await app.prisma.crowdfundingProject.findUnique({ where: { id }, select: { id: true, initiatorId: true, status: true, images: true } })
    if (!project) return reply.status(404).send({ code: 404, message: '众筹项目不存在', data: null })
    if (project.initiatorId !== request.user.sub) return reply.status(403).send({ code: 403, message: '无权上传该众筹项目媒体', data: null })
    if (project.status !== 'pending') return reply.status(409).send({ code: 409, message: '仅待审核项目可上传媒体', data: null })
    const uploaded = await persistMultipartUpload(app, request, `crowdfunding-project-${id}`, {
      mediaOnly: true,
      maxBytes: 100 * 1024 * 1024,
      imageOnly: purpose !== 'video',
      mediaDescriptor: { domain: 'crowdfunding', entityId: id, purpose, visibility: 'public' }
    })
    try {
      const result = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT "id" FROM "CrowdfundingProject" WHERE "id" = ${id} FOR UPDATE`
        const current = await tx.crowdfundingProject.findUniqueOrThrow({ where: { id }, select: { images: true } })
        const images = Array.isArray(current.images) ? current.images.filter((item): item is string => typeof item === 'string') : []
        const nextImages = [...images, uploaded.url].slice(-3)
        const saved = await tx.crowdfundingProject.update({ where: { id }, data: { images: nextImages }, select: { images: true } })
        await tx.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'crowdfunding_project', ownerId: id, field: 'images', purpose, sort: Math.max(0, nextImages.indexOf(uploaded.url)), visibility: 'public' } })
        return saved
      })
      return success({ assetId: uploaded.id, url: uploaded.url, purpose, project: result })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '众筹项目媒体保存失败且 OSS 补偿清理失败') }
      throw error
    }
  })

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
              avatarAsset: { select: { url: true } }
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
            avatarAsset: { select: { url: true } }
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
          remark: body.remark,
          riskDisclosureVersion: body.riskDisclosureVersion,
          riskConfirmed: body.riskConfirmed,
          riskConfirmText: body.riskConfirmText,
          suitabilityAnswers: body.suitabilityAnswers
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
            avatarAsset: { select: { url: true } }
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

    const incomeByProjectId = await getCrowdfundingIncomeTotalsByProject({
      accountId,
      projectIds: projects.map((project) => project.id)
    })

    return success(projects.map((project) => toCrowdfundingProjectPayload(project, accountId, { incomeByProjectId })))
  })

  app.get('/v1/crowdfunding/my-shares', { preHandler: [app.authenticate] }, async (request) => {
    const accountId = request.user.sub
    const subscriptions = await app.prisma.crowdfundingSubscription.findMany({
      where: {
        accountId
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

    const incomeByProjectId = await getCrowdfundingIncomeTotalsByProject({
      accountId,
      projectIds: subscriptions.map((subscription) => subscription.projectId)
    })

    return success(buildCrowdfundingSharePayload(subscriptions, { incomeByProjectId }))
  })

  app.get('/v1/crowdfunding/statistics', { preHandler: [app.authenticate] }, async (request) => {
    const accountId = request.user.sub
    const subscriptions = await app.prisma.crowdfundingSubscription.findMany({
      where: {
        accountId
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
    const incomeByProjectId = await getCrowdfundingIncomeTotalsByProject({ accountId })
    const totalIncomeCents = Array.from(incomeByProjectId.values()).reduce((sum, amount) => sum + amount, 0)

    return success(
      buildCrowdfundingStatistics(
        subscriptions.map((subscription) => ({
          shares: subscription.shareCount,
          amount: subscription.amount,
          project: subscription.project
        })),
        { totalIncomeCents }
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

    const incomeByProjectId =
      subscription.accountId === request.user.sub
        ? await getCrowdfundingIncomeTotalsByProject({
            accountId: request.user.sub,
            projectIds: [subscription.projectId]
          })
        : new Map<string, number>()

    return success({
      id: subscription.id,
      shareCount: subscription.shareCount,
      amount: centsToYuan(subscription.amount),
      totalIncome: centsToYuan(incomeByProjectId.get(subscription.projectId) ?? 0),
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
      exitRuleDisclosure: buildCrowdfundingExitRuleDisclosure(subscription.project),
      createdAt: subscription.createdAt.toISOString()
    })
  })

  app.get('/v1/crowdfunding/share-market', async (request) => {
    const query = listShareMarketQuerySchema.parse(request.query)
    return success(
      await listCrowdfundingShareMarket({
        page: query.page,
        pageSize: query.pageSize,
        projectId: query.projectId
      })
    )
  })

  app.post('/v1/crowdfunding/shares/sell', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = sellShareSchema.parse(request.body)
      const listing = await app.prisma.$transaction((tx) =>
        createCrowdfundingShareListing(tx, {
          accountId: request.user.sub,
          shareId: body.shareId,
          projectId: body.projectId,
          shares: body.shares ?? body.quantity ?? 1,
          pricePerShare: body.pricePerShare,
          exitRuleVersion: body.exitRuleVersion,
          exitConfirmed: body.exitConfirmed,
          exitConfirmText: body.exitConfirmText
        })
      )

      return success(toCrowdfundingShareListingPayload(listing))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to list crowdfunding share'
      return reply.status(400).send({ code: 400, message, data: null })
    }
  })

  app.post('/v1/crowdfunding/shares/:id/buy', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const params = request.params as { id: string }
      const body = buyShareSchema.parse(request.body ?? {})
      const listing = await app.prisma.$transaction((tx) =>
        buyCrowdfundingShareListing(tx, {
          buyerId: request.user.sub,
          listingId: params.id,
          paymentMethod: body.paymentMethod
        })
      )

      return success(toCrowdfundingShareListingPayload(listing))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to buy crowdfunding share'
      return reply.status(400).send({ code: 400, message, data: null })
    }
  })

  app.post('/v1/crowdfunding/shares/:id/cancel', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const params = request.params as { id: string }
      const listing = await app.prisma.$transaction((tx) =>
        cancelCrowdfundingShareListing(tx, {
          accountId: request.user.sub,
          listingId: params.id
        })
      )

      return success(toCrowdfundingShareListingPayload(listing))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to cancel crowdfunding share listing'
      return reply.status(400).send({ code: 400, message, data: null })
    }
  })

  app.get('/v1/crowdfunding/income-records', { preHandler: [app.authenticate] }, async (request) => {
    const query = listIncomeQuerySchema.parse(request.query)
    return success(
      await listCrowdfundingIncomeRecords({
        accountId: request.user.sub,
        projectId: query.projectId,
        page: query.page,
        pageSize: query.pageSize
      })
    )
  })

  app.post('/v1/crowdfunding/withdraw', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = withdrawSchema.parse(request.body)
      const result = await app.prisma.$transaction((tx) =>
        createCrowdfundingIncomeWithdrawal(tx, {
          accountId: request.user.sub,
          amount: body.amount,
          method: body.method,
          account: body.account,
          projectId: body.projectId
        })
      )

      return success({
        id: result.withdrawal.id,
        withdrawalNo: result.withdrawal.withdrawalNo,
        amount: centsToYuan(result.withdrawal.amount),
        method: result.withdrawal.method,
        account: result.withdrawal.accountInfo,
        status: result.withdrawal.status,
        availableIncome: result.availableIncome,
        createdAt: result.withdrawal.createdAt.toISOString()
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to withdraw crowdfunding income'
      return reply.status(400).send({ code: 400, message, data: null })
    }
  })

  app.post('/v1/crowdfunding/self-use/book', { preHandler: [app.authenticate] }, async (_request, reply) =>
    reply.status(410).send({ code: 410, message: '众筹车辆自用预约已取消，请使用普通租赁订单和日租抵用券', data: null })
  )

  app.get('/v1/crowdfunding/self-use/available-dates', { preHandler: [app.authenticate] }, async (_request, reply) =>
    reply.status(410).send({ code: 410, message: '众筹车辆自用预约已取消，请使用普通租赁订单和日租抵用券', data: null })
  )

}
