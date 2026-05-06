import { customAlphabet } from 'nanoid'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { settleRegistrationInviteReward } from '../../services/invite-reward-service.js'

const shareCodeAlphabet = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8)
const shareScenes = ['vehicle', 'special_offer', 'community', 'campsite', 'tour', 'hosting', 'invite'] as const
const shareMethods = ['mini_program', 'poster', 'moments'] as const
const achievementDefinitions = [
  {
    id: 'share-achievement-starter',
    name: '分享新星',
    description: '累计完成 1 次分享',
    icon: 'sparkles',
    target: 1,
    sort: 1
  },
  {
    id: 'share-achievement-driver',
    name: '分享达人',
    description: '累计完成 10 次分享',
    icon: 'medal',
    target: 10,
    sort: 2
  },
  {
    id: 'share-achievement-converter',
    name: '邀请伯乐',
    description: '累计带来 3 次注册转化',
    icon: 'trophy',
    target: 3,
    sort: 3
  }
] as const

type ShareScene = (typeof shareScenes)[number]
type ShareMethod = (typeof shareMethods)[number]

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10)
})

const shareRecordSchema = z.object({
  scene: z.enum(shareScenes),
  method: z.enum(shareMethods),
  businessId: z.string().trim().min(1),
  shareTime: z.string().datetime().optional()
})

const shareViewSchema = z.object({
  scene: z.enum(shareScenes),
  businessId: z.string().trim().min(1),
  shareFrom: z.string().trim().min(1),
  viewTime: z.string().datetime().optional()
})

const shareHistoryQuerySchema = paginationSchema.extend({
  scene: z.enum(shareScenes).optional()
})

const commissionPreviewSchema = z.object({
  productType: z.string().trim().min(1),
  productId: z.coerce.number().int().positive(),
  estimatedPrice: z.coerce.number().positive()
})

const miniProgramCodeSchema = z.object({
  scene: z.string().trim().min(1).max(32),
  page: z.string().trim().min(1).default('/pages/index/index'),
  width: z.coerce.number().int().min(80).max(1280).default(200)
})

const bindInviteSchema = z.object({
  inviteCode: z.string().trim().min(4).max(32)
})

function toShareRecordPayload(record: {
  id: string
  accountId: string
  scene: string
  method: string
  businessId: string
  shareTime: Date
  viewCount: number
  conversionCount: number
}) {
  return {
    id: record.id,
    userId: record.accountId,
    scene: record.scene,
    method: record.method,
    businessId: record.businessId,
    shareTime: record.shareTime.toISOString(),
    viewCount: record.viewCount,
    conversionCount: record.conversionCount
  }
}

function roundCurrency(value: number) {
  return Number(value.toFixed(2))
}

function buildBySceneMap() {
  return Object.fromEntries(
    shareScenes.map((scene) => [scene, { shares: 0, views: 0, conversions: 0 }])
  ) as Record<ShareScene, { shares: number; views: number; conversions: number }>
}

async function ensureAchievementDefinitions(app: FastifyInstance) {
  for (const definition of achievementDefinitions) {
    await app.prisma.shareAchievementDefinition.upsert({
      where: { id: definition.id },
      update: definition,
      create: definition
    })
  }
}

async function ensureAccountInviteCode(app: FastifyInstance, accountId: string) {
  const account = await app.prisma.account.findUnique({
    where: { id: accountId },
    select: { inviteCode: true }
  })

  if (!account) {
    throw new Error('account not found')
  }

  if (account.inviteCode) {
    return account.inviteCode
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `DD${shareCodeAlphabet()}`
    try {
      const updated = await app.prisma.account.update({
        where: { id: accountId },
        data: { inviteCode: candidate },
        select: { inviteCode: true }
      })
      return updated.inviteCode ?? candidate
    } catch {
      continue
    }
  }

  throw new Error('invite code generation failed')
}

async function findAccessibleShareRecord(app: FastifyInstance, accountId: string, scene: ShareScene, businessId: string) {
  return app.prisma.shareRecord.findFirst({
    where: {
      accountId,
      scene,
      businessId
    },
    orderBy: {
      shareTime: 'desc'
    }
  })
}

async function getOptionalViewerId(request: FastifyRequest) {
  if (!request.headers.authorization) {
    return undefined
  }

  try {
    await request.jwtVerify()
    return request.user.sub
  } catch {
    return undefined
  }
}

export async function registerShareRoutes(app: FastifyInstance) {
  const publicBaseUrl = process.env.PUBLIC_BASE_URL ?? 'http://127.0.0.1:3001'

  app.post('/v1/share/record', { preHandler: [app.authenticate] }, async (request) => {
    const body = shareRecordSchema.parse(request.body)
    const shareTime = body.shareTime ? new Date(body.shareTime) : new Date()

    const record = await app.prisma.shareRecord.create({
      data: {
        accountId: request.user.sub,
        scene: body.scene,
        method: body.method,
        businessId: body.businessId,
        shareTime
      }
    })

    return success(toShareRecordPayload(record))
  })

  app.post('/v1/share/view', async (request, reply) => {
    const body = shareViewSchema.parse(request.body)
    const shareRecord = await app.prisma.shareRecord.findFirst({
      where: {
        accountId: body.shareFrom,
        scene: body.scene,
        businessId: body.businessId
      },
      orderBy: {
        shareTime: 'desc'
      }
    })

    if (!shareRecord) {
      return reply.status(404).send({ code: 404, message: 'share record not found', data: null })
    }

    const viewerId = await getOptionalViewerId(request)
    const viewTime = body.viewTime ? new Date(body.viewTime) : new Date()

    const updatedRecord = await app.prisma.$transaction(async (tx) => {
      await tx.shareViewLog.create({
        data: {
          shareRecordId: shareRecord.id,
          viewerAccountId: viewerId,
          scene: body.scene,
          businessId: body.businessId,
          shareFromId: body.shareFrom,
          viewTime
        }
      })

      return tx.shareRecord.update({
        where: { id: shareRecord.id },
        data: {
          viewCount: {
            increment: 1
          }
        }
      })
    })

    return success(toShareRecordPayload(updatedRecord))
  })

  app.get('/v1/share/stats', { preHandler: [app.authenticate] }, async (request) => {
    const records = await app.prisma.shareRecord.findMany({
      where: { accountId: request.user.sub },
      orderBy: { shareTime: 'desc' }
    })

    const byScene = buildBySceneMap()
    for (const record of records) {
      const scene = record.scene as ShareScene
      if (!byScene[scene]) {
        continue
      }
      byScene[scene].shares += 1
      byScene[scene].views += record.viewCount
      byScene[scene].conversions += record.conversionCount
    }

    return success({
      totalShares: records.length,
      totalViews: records.reduce((sum, item) => sum + item.viewCount, 0),
      totalConversions: records.reduce((sum, item) => sum + item.conversionCount, 0),
      byScene
    })
  })

  app.get('/v1/share/history', { preHandler: [app.authenticate] }, async (request) => {
    const query = shareHistoryQuerySchema.parse(request.query)
    const where = {
      accountId: request.user.sub,
      ...(query.scene ? { scene: query.scene } : {})
    }

    const total = await app.prisma.shareRecord.count({ where })
    const skip = (query.page - 1) * query.pageSize
    const records = await app.prisma.shareRecord.findMany({
      where,
      orderBy: { shareTime: 'desc' },
      skip,
      take: query.pageSize
    })

    return success({
      list: records.map((record) => toShareRecordPayload(record)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: skip + records.length < total
    })
  })

  app.get('/v1/share/achievements', { preHandler: [app.authenticate] }, async (request) => {
    await ensureAchievementDefinitions(app)
    const [definitions, records] = await Promise.all([
      app.prisma.shareAchievementDefinition.findMany({ orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] }),
      app.prisma.shareRecord.findMany({
        where: { accountId: request.user.sub },
        orderBy: { shareTime: 'desc' }
      })
    ])

    const totalShares = records.length
    const totalConversions = records.reduce((sum, item) => sum + item.conversionCount, 0)

    return success(
      definitions.map((definition) => {
        const progress = definition.id === 'share-achievement-converter' ? totalConversions : totalShares
        const unlocked = progress >= definition.target
        const unlockRecord = unlocked ? records[records.length - 1] : null
        return {
          id: definition.id,
          name: definition.name,
          description: definition.description,
          icon: definition.icon,
          unlocked,
          unlockTime: unlocked && unlockRecord ? unlockRecord.shareTime.toISOString() : undefined,
          progress: Math.min(progress, definition.target),
          target: definition.target
        }
      })
    )
  })

  app.post('/v1/share/commission/preview', { preHandler: [app.authenticate] }, async (request) => {
    const body = commissionPreviewSchema.parse(request.body)
    const productType = body.productType.toLowerCase()
    const rate = productType === 'vehicle' ? 0.12 : productType === 'campsite' || productType === 'tour' ? 0.08 : 0.05
    const totalEstimate = roundCurrency(body.estimatedPrice * rate)
    const isPlusReward = body.estimatedPrice >= 1000
    const plusRewardAmount = isPlusReward ? roundCurrency(Math.max(8, body.estimatedPrice * 0.02)) : 0

    return success({
      productType,
      productId: body.productId,
      estimatedPrice: roundCurrency(body.estimatedPrice),
      totalEstimate,
      isPlusReward,
      plusRewardAmount
    })
  })

  app.post('/v1/share/mini-program-code', { preHandler: [app.authenticate] }, async (request) => {
    const body = miniProgramCodeSchema.parse(request.body)
    const safeScene = encodeURIComponent(body.scene)
    const safePage = encodeURIComponent(body.page)
    const url = `${publicBaseUrl}/uploads/generated/mini-program-code-${safeScene}.png?page=${safePage}&width=${body.width}`

    return success({ url })
  })

  app.post('/v1/invite/generate-code', { preHandler: [app.authenticate] }, async (request) => {
    const inviteCode = await ensureAccountInviteCode(app, request.user.sub)
    return success({
      inviteCode,
      inviteUrl: `${publicBaseUrl}/invite/${inviteCode}`
    })
  })

  app.get('/v1/invite/stats', { preHandler: [app.authenticate] }, async (request) => {
    const [inviteCode, invitedAccounts, rewardLedger] = await Promise.all([
      ensureAccountInviteCode(app, request.user.sub),
      app.prisma.account.findMany({
        where: { referredById: request.user.sub },
        select: {
          id: true,
          createdAt: true
        }
      }),
      app.prisma.inviteRewardLedger.findMany({
        where: { inviterAccountId: request.user.sub },
        orderBy: { createdAt: 'desc' }
      })
    ])

    const firstOrderCompletedIds = new Set(
      rewardLedger.filter((item) => item.rewardSource === 'first_order_completed').map((item) => item.invitedAccountId)
    )
    const totalRewards = rewardLedger.reduce((sum, item) => sum + item.rewardAmount, 0)

    return success({
      totalInvites: invitedAccounts.length,
      successfulRegistrations: rewardLedger.filter((item) => item.rewardSource === 'register').length,
      completedFirstOrders: firstOrderCompletedIds.size,
      totalRewards: roundCurrency(totalRewards / 100),
      inviteCode
    })
  })

  app.get('/v1/invite/records', { preHandler: [app.authenticate] }, async (request) => {
    const query = paginationSchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const total = await app.prisma.account.count({ where: { referredById: request.user.sub } })
    const accounts = await app.prisma.account.findMany({
      where: { referredById: request.user.sub },
      orderBy: { createdAt: 'desc' },
      skip,
      take: query.pageSize,
      select: {
        id: true,
        nickname: true,
        avatar: true,
        createdAt: true
      }
    })
    const ledgers = await app.prisma.inviteRewardLedger.findMany({
      where: {
        inviterAccountId: request.user.sub,
        invitedAccountId: {
          in: accounts.map((item) => item.id)
        }
      }
    })
    const ledgerMap = new Map<string, typeof ledgers>()
    for (const ledger of ledgers) {
      const grouped = ledgerMap.get(ledger.invitedAccountId) ?? []
      grouped.push(ledger)
      ledgerMap.set(ledger.invitedAccountId, grouped)
    }

    return success({
      list: accounts.map((account) => {
        const accountLedgers = ledgerMap.get(account.id) ?? []
        const firstOrderCompleted = accountLedgers.some((ledger) => ledger.rewardSource === 'first_order_completed')
        const rewardAmountCents = accountLedgers.reduce((sum, ledger) => sum + ledger.rewardAmount, 0)
        const pending = accountLedgers.some((ledger) => ledger.rewardStatus !== 'granted')
        return {
          id: account.id,
          username: account.nickname,
          avatar: account.avatar,
          registerTime: account.createdAt.toISOString(),
          status: firstOrderCompleted ? 'first_order_completed' : 'registered',
          rewardStatus: pending ? 'pending' : 'granted',
          rewardAmount: roundCurrency(rewardAmountCents / 100)
        }
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: skip + accounts.length < total
    })
  })

  app.post('/v1/invite/bind', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = bindInviteSchema.parse(request.body)
    const currentAccount = await app.prisma.account.findUnique({
      where: { id: request.user.sub },
      select: {
        id: true,
        inviteCode: true,
        referredById: true,
        createdAt: true,
        nickname: true,
        avatar: true
      }
    })

    if (!currentAccount) {
      return reply.status(404).send({ code: 404, message: 'account not found', data: null })
    }

    if (currentAccount.referredById) {
      return reply.status(400).send({ code: 400, message: 'invite already bound', data: null })
    }

    const inviter = await app.prisma.account.findFirst({
      where: { inviteCode: body.inviteCode },
      select: {
        id: true
      }
    })

    if (!inviter) {
      return reply.status(400).send({ code: 400, message: 'invite code invalid', data: null })
    }

    if (inviter.id === currentAccount.id) {
      return reply.status(400).send({ code: 400, message: 'cannot bind self invite code', data: null })
    }

    const now = new Date()
    await app.prisma.$transaction(async (tx) => {
      await tx.account.update({
        where: { id: currentAccount.id },
        data: {
          referredById: inviter.id,
          referredAt: now
        }
      })

      await settleRegistrationInviteReward(tx, {
        inviterAccountId: inviter.id,
        invitedAccountId: currentAccount.id,
        settledAt: now
      })
    })

    const boundRecord = await findAccessibleShareRecord(app, inviter.id, 'invite', currentAccount.id)
    const shareRecord = boundRecord
      ? await app.prisma.shareRecord.update({
          where: { id: boundRecord.id },
          data: {
            conversionCount: {
              increment: 1
            }
          }
        })
      : await app.prisma.shareRecord.create({
          data: {
            accountId: inviter.id,
            scene: 'invite',
            method: 'mini_program',
            businessId: currentAccount.id,
            shareTime: now,
            viewCount: 0,
            conversionCount: 1
          }
        })

    return success(toShareRecordPayload(shareRecord))
  })
}
