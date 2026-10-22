import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { centsToYuan, yuanToCents } from '../services/hosting-service.js'
import { reviewCrowdfundingProject, toCrowdfundingProjectPayload } from '../services/crowdfunding-service.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'

const modelIdAlphabet = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 8)

const listProjectsQuerySchema = z.object({
  status: z.enum(['pending', 'funding', 'success', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listModelsQuerySchema = z.object({
  status: z.enum(['active', 'inactive']).optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const modelBodySchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(1).max(80),
  brand: z.string().trim().min(1).max(50),
  // Media is uploaded after the stable model ID exists.  Accepting URL strings
  // here would let callers bypass the OSS asset/reference contract.
  thumbnail: z.never().optional(),
  images: z.never().optional(),
  thumbnailAssetId: z.string().trim().min(1).optional(),
  imageAssetIds: z.array(z.string().trim().min(1)).max(8).default([]),
  purchasePrice: z.coerce.number().positive(),
  suggestedShares: z.coerce.number().int().min(1).max(10000),
  suggestedPricePerShare: z.coerce.number().positive(),
  estimatedMonthlyIncome: z.coerce.number().min(0),
  estimatedAnnualReturn: z.coerce.number().min(0).max(100),
  description: z.string().trim().min(1).max(1000),
  specifications: z.unknown().optional(),
  isRecommended: z.boolean().default(false),
  sort: z.coerce.number().int().min(0).default(0),
  status: z.enum(['active', 'inactive']).default('active')
})

const updateModelBodySchema = modelBodySchema.partial().extend({
  reason: z.string().trim().max(200).optional()
})

const reviewProjectSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

const listSubscriptionsQuerySchema = z.object({
  projectId: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  status: z.enum(['pending', 'funding', 'success', 'rejected']).optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listShareLedgerQuerySchema = z.object({
  projectId: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  status: z.enum(['pending', 'funding', 'success', 'rejected']).optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const subscriptionInclude = {
  account: {
    select: {
      id: true,
      phone: true,
      nickname: true,
      avatarAsset: { select: { url: true } }
    }
  },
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
} satisfies Prisma.CrowdfundingSubscriptionInclude

type AdminCrowdfundingModel = Prisma.CrowdfundingModelGetPayload<{
  include: {
    _count: {
      select: {
        projects: true
      }
    }
  }
}>

type AdminCrowdfundingSubscription = Prisma.CrowdfundingSubscriptionGetPayload<{
  include: typeof subscriptionInclude
}>

function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw new Error('pc admin permission required')
  }
}

function ensurePcAdminOrReply(
  request: { user: { userType: string } },
  reply: { status: (code: number) => { send: (payload: unknown) => unknown } }
) {
  try {
    ensurePcAdminUser(request)
    return null
  } catch (error) {
    return reply.status(403).send({
      code: 403,
      message: error instanceof Error ? error.message : 'forbidden',
      data: null
    })
  }
}

function generateModelId() {
  return `cf_model_${modelIdAlphabet()}`
}

function pickStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function pickObject(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function toAdminCrowdfundingModelPayload(model: AdminCrowdfundingModel) {
  return {
    id: model.id,
    name: model.name,
    brand: model.brand,
    thumbnail: model.thumbnail,
    images: pickStringArray(model.images),
    purchasePrice: centsToYuan(model.purchasePrice),
    suggestedShares: model.suggestedShares,
    suggestedPricePerShare: centsToYuan(model.suggestedPricePerShare),
    estimatedMonthlyIncome: centsToYuan(model.estimatedMonthlyIncome),
    estimatedAnnualReturn: model.estimatedAnnualReturn,
    description: model.description,
    specifications: pickObject(model.specifications),
    isRecommended: model.isRecommended,
    sort: model.sort,
    status: model.status,
    projectCount: model._count.projects,
    createdAt: model.createdAt.toISOString(),
    updatedAt: model.updatedAt.toISOString()
  }
}

function buildModelCreateData(body: z.infer<typeof modelBodySchema>) {
  return {
    id: body.id || generateModelId(),
    name: body.name,
    brand: body.brand,
    thumbnail: '',
    images: [],
    purchasePrice: yuanToCents(body.purchasePrice),
    suggestedShares: body.suggestedShares,
    suggestedPricePerShare: yuanToCents(body.suggestedPricePerShare),
    estimatedMonthlyIncome: yuanToCents(body.estimatedMonthlyIncome),
    estimatedAnnualReturn: body.estimatedAnnualReturn,
    description: body.description,
    specifications: pickObject(body.specifications) as Prisma.InputJsonValue,
    isRecommended: body.isRecommended,
    sort: body.sort,
    status: body.status
  }
}

function buildModelUpdateData(body: z.infer<typeof updateModelBodySchema>) {
  return {
    name: body.name,
    brand: body.brand,
    thumbnail: undefined,
    images: undefined,
    purchasePrice: typeof body.purchasePrice === 'number' ? yuanToCents(body.purchasePrice) : undefined,
    suggestedShares: body.suggestedShares,
    suggestedPricePerShare:
      typeof body.suggestedPricePerShare === 'number' ? yuanToCents(body.suggestedPricePerShare) : undefined,
    estimatedMonthlyIncome:
      typeof body.estimatedMonthlyIncome === 'number' ? yuanToCents(body.estimatedMonthlyIncome) : undefined,
    estimatedAnnualReturn: body.estimatedAnnualReturn,
    description: body.description,
    specifications:
      body.specifications === undefined ? undefined : pickObject(body.specifications) as Prisma.InputJsonValue,
    isRecommended: body.isRecommended,
    sort: body.sort,
    status: body.status
  }
}

async function resolveCrowdfundingModelAssets(
  app: FastifyInstance,
  modelId: string,
  input: { thumbnailAssetId?: string; imageAssetIds?: string[] }
) {
  const ids = Array.from(new Set([
    ...(input.thumbnailAssetId ? [input.thumbnailAssetId] : []),
    ...(input.imageAssetIds ?? [])
  ]))
  if (!ids.length) return { thumbnail: undefined as string | undefined, images: undefined as string[] | undefined, ids: [] as string[] }

  const assets = await app.prisma.fileAsset.findMany({ where: { id: { in: ids } } })
  if (assets.length !== ids.length) throw createHttpError(400, '众筹媒体资产不存在')
  const byId = new Map(assets.map(asset => [asset.id, asset]))
  for (const id of ids) {
    const asset = byId.get(id)!
    if (asset.storageProvider !== 'oss' || !asset.objectKey?.startsWith(`public/crowdfunding/${modelId}/`)) {
      throw createHttpError(400, '众筹媒体必须是当前车型目录下的 OSS 公共资产')
    }
  }
  const thumbnail = input.thumbnailAssetId ? byId.get(input.thumbnailAssetId)!.url : undefined
  const images = input.imageAssetIds?.map(id => byId.get(id)!.url)
  return { thumbnail, images, ids }
}

function buildSubscriptionWhere(
  query: z.infer<typeof listSubscriptionsQuerySchema> | z.infer<typeof listShareLedgerQuerySchema>
): Prisma.CrowdfundingSubscriptionWhereInput {
  const where: Prisma.CrowdfundingSubscriptionWhereInput = {}

  if (query.projectId) {
    where.projectId = query.projectId
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }
  if (query.status) {
    where.project = { status: query.status }
  }
  if (query.keyword) {
    where.OR = [
      { subscriptionNo: { contains: query.keyword } },
      { contactName: { contains: query.keyword } },
      { contactPhone: { contains: query.keyword } },
      { account: { phone: { contains: query.keyword } } },
      { account: { nickname: { contains: query.keyword } } },
      { project: { projectNo: { contains: query.keyword } } },
      { project: { title: { contains: query.keyword } } }
    ]
  }

  return where
}

function toAdminSubscriptionPayload(subscription: AdminCrowdfundingSubscription) {
  return {
    id: subscription.id,
    subscriptionNo: subscription.subscriptionNo,
    projectId: subscription.projectId,
    projectNo: subscription.project.projectNo,
    projectTitle: subscription.project.title,
    projectStatus: subscription.project.status,
    accountId: subscription.accountId,
    account: {
      id: subscription.account.id,
      phone: subscription.account.phone,
      nickname: subscription.account.nickname,
      avatar: subscription.account.avatarAsset?.url ?? ''
    },
    model: {
      id: subscription.project.model.id,
      name: subscription.project.model.name,
      brand: subscription.project.model.brand,
      thumbnail: subscription.project.model.thumbnail
    },
    shareCount: subscription.shareCount,
    amount: centsToYuan(subscription.amount),
    contactName: subscription.contactName,
    contactPhone: subscription.contactPhone,
    remark: subscription.remark,
    createdAt: subscription.createdAt.toISOString(),
    updatedAt: subscription.updatedAt.toISOString()
  }
}

function buildShareLedgerPayload(subscriptions: AdminCrowdfundingSubscription[]) {
  const grouped = new Map<
    string,
    {
      projectId: string
      projectNo: string
      projectTitle: string
      projectStatus: string
      totalShares: number
      estimatedMonthlyIncome: number
      account: AdminCrowdfundingSubscription['account']
      model: AdminCrowdfundingSubscription['project']['model']
      shareCount: number
      investmentAmount: number
      subscriptionCount: number
      latestSubscribedAt: Date
    }
  >()

  for (const subscription of subscriptions) {
    const key = `${subscription.projectId}:${subscription.accountId}`
    const existing = grouped.get(key)

    if (existing) {
      existing.shareCount += subscription.shareCount
      existing.investmentAmount += subscription.amount
      existing.subscriptionCount += 1
      if (subscription.createdAt > existing.latestSubscribedAt) {
        existing.latestSubscribedAt = subscription.createdAt
      }
      continue
    }

    grouped.set(key, {
      projectId: subscription.projectId,
      projectNo: subscription.project.projectNo,
      projectTitle: subscription.project.title,
      projectStatus: subscription.project.status,
      totalShares: subscription.project.totalShares,
      estimatedMonthlyIncome: subscription.project.estimatedMonthlyIncome,
      account: subscription.account,
      model: subscription.project.model,
      shareCount: subscription.shareCount,
      investmentAmount: subscription.amount,
      subscriptionCount: 1,
      latestSubscribedAt: subscription.createdAt
    })
  }

  return Array.from(grouped.values())
    .sort((left, right) => right.latestSubscribedAt.getTime() - left.latestSubscribedAt.getTime())
    .map((item) => {
      const monthlyIncome =
        item.totalShares > 0 ? (item.estimatedMonthlyIncome * item.shareCount) / item.totalShares : 0

      return {
        id: `${item.projectId}:${item.account.id}`,
        projectId: item.projectId,
        projectNo: item.projectNo,
        projectTitle: item.projectTitle,
        projectStatus: item.projectStatus,
        account: item.account,
        model: item.model,
        shareCount: item.shareCount,
        investmentAmount: centsToYuan(item.investmentAmount),
        estimatedMonthlyIncome: centsToYuan(monthlyIncome),
        subscriptionCount: item.subscriptionCount,
        latestSubscribedAt: item.latestSubscribedAt.toISOString()
      }
    })
}

export async function registerAdminCrowdfundingProjectRoutes(app: FastifyInstance) {
  app.post('/v1/crowdfunding/models/:id/assets/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) return forbidden
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const purpose = z.object({ purpose: z.enum(['cover', 'gallery', 'detail', 'video']).default('gallery') }).parse(request.query).purpose
    const model = await app.prisma.crowdfundingModel.findUnique({ where: { id }, select: { id: true, thumbnail: true, images: true } })
    if (!model) throw createHttpError(404, '众筹车型不存在')
    const uploaded = await persistMultipartUpload(app, request, `crowdfunding-model-${id}`, {
      mediaOnly: true, maxBytes: 100 * 1024 * 1024, imageOnly: purpose !== 'video',
      mediaDescriptor: { domain: 'crowdfunding', entityId: id, purpose, visibility: 'public' }
    })
    try {
      const result = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`CrowdfundingModel\` WHERE \`id\` = ${id} FOR UPDATE`
        const current = await tx.crowdfundingModel.findUniqueOrThrow({ where: { id }, select: { thumbnail: true, images: true } })
        const images = Array.isArray(current.images) ? current.images.filter((item): item is string => typeof item === 'string') : []
        const nextImages = purpose === 'cover' ? images : [...images, uploaded.url].slice(-8)
        const saved = await tx.crowdfundingModel.update({ where: { id }, data: purpose === 'cover' ? { thumbnail: uploaded.url } : { images: nextImages }, select: { thumbnail: true, images: true } })
        await tx.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'crowdfunding_model', ownerId: id, field: purpose === 'cover' ? 'thumbnail' : 'images', purpose, sort: purpose === 'cover' ? 0 : Math.max(0, nextImages.indexOf(uploaded.url)), visibility: 'public' } })
        return saved
      })
      return success({ assetId: uploaded.id, url: uploaded.url, purpose, model: result })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '众筹车型媒体保存失败且 OSS 补偿清理失败') }
      throw error
    }
  })
  app.get('/v1/crowdfunding/models', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) {
      return forbidden
    }

    const query = listModelsQuerySchema.parse(request.query)
    const where: Prisma.CrowdfundingModelWhereInput = {}
    if (query.status) {
      where.status = query.status
    }
    if (query.keyword) {
      where.OR = [
        { id: { contains: query.keyword } },
        { name: { contains: query.keyword } },
        { brand: { contains: query.keyword } }
      ]
    }
    const skip = (query.page - 1) * query.pageSize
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
      models: models.map(toAdminCrowdfundingModelPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/crowdfunding/models', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) {
      return forbidden
    }

    const body = modelBodySchema.parse(request.body)
    const modelId = body.id || generateModelId()
    const resolvedAssets = await resolveCrowdfundingModelAssets(app, modelId, body)
    const created = await app.prisma.crowdfundingModel.create({
      data: { ...buildModelCreateData(body), id: modelId, thumbnail: resolvedAssets.thumbnail ?? '', images: resolvedAssets.images ?? [] },
      include: {
        _count: {
          select: {
            projects: true
          }
        }
      }
    })
    if (resolvedAssets.ids.length) {
      await app.prisma.fileAssetReference.createMany({
        data: resolvedAssets.ids.map((assetId, index) => ({
          assetId,
          ownerType: 'crowdfunding_model',
          ownerId: created.id,
          field: assetId === body.thumbnailAssetId ? 'thumbnail' : 'images',
          purpose: assetId === body.thumbnailAssetId ? 'cover' : 'gallery',
          sort: assetId === body.thumbnailAssetId ? 0 : index,
          visibility: 'public'
        })),
        skipDuplicates: true
      })
    }
    const payload = toAdminCrowdfundingModelPayload(created)

    await createAdminAuditLog(app, {
      module: 'crowdfunding',
      action: 'crowdfunding.model.create',
      actorId: request.user.sub,
      targetType: 'crowdfunding_model',
      targetId: created.id,
      after: payload as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.patch('/v1/crowdfunding/models/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) {
      return forbidden
    }

    const { id } = request.params as { id: string }
    const body = updateModelBodySchema.parse(request.body)
    const previous = await app.prisma.crowdfundingModel.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            projects: true
          }
        }
      }
    })

    if (!previous) {
      return reply.status(404).send({ code: 404, message: 'crowdfunding model not found', data: null })
    }

    const resolvedAssets = await resolveCrowdfundingModelAssets(app, id, body)
    const updated = await app.prisma.crowdfundingModel.update({
      where: { id },
      data: {
        ...buildModelUpdateData(body),
        ...(resolvedAssets.thumbnail !== undefined ? { thumbnail: resolvedAssets.thumbnail } : {}),
        ...(resolvedAssets.images !== undefined ? { images: resolvedAssets.images } : {})
      },
      include: {
        _count: {
          select: {
            projects: true
          }
        }
      }
    })
    if (resolvedAssets.ids.length) {
      await app.prisma.fileAssetReference.createMany({
        data: resolvedAssets.ids.map((assetId, index) => ({
          assetId,
          ownerType: 'crowdfunding_model',
          ownerId: id,
          field: assetId === body.thumbnailAssetId ? 'thumbnail' : 'images',
          purpose: assetId === body.thumbnailAssetId ? 'cover' : 'gallery',
          sort: assetId === body.thumbnailAssetId ? 0 : index,
          visibility: 'public'
        })),
        skipDuplicates: true
      })
    }
    const payload = toAdminCrowdfundingModelPayload(updated)

    await createAdminAuditLog(app, {
      module: 'crowdfunding',
      action: 'crowdfunding.model.update',
      actorId: request.user.sub,
      targetType: 'crowdfunding_model',
      targetId: id,
      reason: body.reason,
      before: toAdminCrowdfundingModelPayload(previous) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.get('/v1/crowdfunding/projects', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) {
      return forbidden
    }

    const query = listProjectsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = query.status ? { status: query.status } : { status: 'pending' }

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
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      projects: projects.map((project) => ({
        ...toCrowdfundingProjectPayload(project),
        reviewedAt: project.reviewedAt?.toISOString() ?? null
      })),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/crowdfunding/projects/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) {
      return forbidden
    }

    const { id } = request.params as { id: string }
    const body = reviewProjectSchema.parse(request.body)

    try {
      const project = await app.prisma.$transaction((tx) =>
        reviewCrowdfundingProject(tx, {
          projectId: id,
          reviewerId: request.user.sub,
          action: body.action,
          reviewRemark: body.remark
        })
      )

      return success({
        ...toCrowdfundingProjectPayload(project),
        reviewedAt: project.reviewedAt?.toISOString() ?? null,
        action: body.action
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '众筹项目审核失败'
      const statusCode = message === '众筹项目不存在' ? 404 : 409
      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })

  app.get('/v1/crowdfunding/subscriptions', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) {
      return forbidden
    }

    const query = listSubscriptionsQuerySchema.parse(request.query)
    const where = buildSubscriptionWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, subscriptions] = await Promise.all([
      app.prisma.crowdfundingSubscription.count({ where }),
      app.prisma.crowdfundingSubscription.findMany({
        where,
        include: subscriptionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      subscriptions: subscriptions.map(toAdminSubscriptionPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/crowdfunding/share-ledger', { preHandler: [app.authenticate] }, async (request, reply) => {
    const forbidden = ensurePcAdminOrReply(request, reply)
    if (forbidden) {
      return forbidden
    }

    const query = listShareLedgerQuerySchema.parse(request.query)
    const subscriptions = await app.prisma.crowdfundingSubscription.findMany({
      where: buildSubscriptionWhere(query),
      include: subscriptionInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    })
    const ledgers = buildShareLedgerPayload(subscriptions)
    const skip = (query.page - 1) * query.pageSize

    return success({
      ledgers: ledgers.slice(skip, skip + query.pageSize),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total: ledgers.length
      })
    })
  })
}
