import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, centsToYuan, ensurePcAdminUser, toIsoString } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

const rewardStatuses = ['pending', 'granted', 'rejected', 'frozen'] as const
const rewardStatusFilters = ['all', ...rewardStatuses] as const
const inviteRewardTriggerEvents = ['register', 'first_order_completed'] as const
const inviteRewardTypes = ['cash', 'coupon'] as const

function normalizeOptionalQueryString(value: unknown) {
  if (typeof value !== 'string') {
    return value
  }

  const trimmed = value.trim()
  return trimmed || undefined
}

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listShareRecordsQuerySchema = paginationSchema.extend({
  scene: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const listInviteRewardsQuerySchema = paginationSchema.extend({
  status: z.preprocess(normalizeOptionalQueryString, z.enum(rewardStatusFilters).optional()),
  source: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const updateInviteRewardStatusSchema = z.object({
  status: z.enum(rewardStatuses),
  reason: z.string().trim().min(1).max(200)
})

const createInviteRewardRuleSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(80),
    triggerEvent: z.preprocess(normalizeOptionalQueryString, z.enum(inviteRewardTriggerEvents)),
    rewardType: z.preprocess(normalizeOptionalQueryString, z.enum(inviteRewardTypes)),
    rewardAmount: z.coerce.number().min(0),
    couponId: z.string().trim().optional(),
    active: z.boolean().default(true),
    limitPerInviter: z.coerce.number().int().min(1).max(100000).optional(),
    sort: z.coerce.number().int().min(0).max(100000).default(0),
    reason: z.string().trim().min(1).max(200)
  })
  .refine((data) => data.rewardType !== 'coupon' || Boolean(data.couponId), {
    path: ['couponId'],
    message: 'couponId is required for coupon rewards'
  })

const updateInviteRewardRuleSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    triggerEvent: z.preprocess(normalizeOptionalQueryString, z.enum(inviteRewardTriggerEvents).optional()),
    rewardType: z.preprocess(normalizeOptionalQueryString, z.enum(inviteRewardTypes).optional()),
    rewardAmount: z.coerce.number().min(0).optional(),
    couponId: z.string().trim().nullable().optional(),
    active: z.boolean().optional(),
    limitPerInviter: z.coerce.number().int().min(1).max(100000).nullable().optional(),
    sort: z.coerce.number().int().min(0).max(100000).optional(),
    reason: z.string().trim().min(1).max(200)
  })
  .refine((data) => Object.keys(data).some((key) => key !== 'reason'), {
    message: 'at least one invite reward rule field is required'
  })

const updateShareAchievementSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    description: z.string().trim().min(1).max(160).optional(),
    icon: z.string().trim().min(1).max(40).optional(),
    target: z.coerce.number().int().min(1).max(100000).optional(),
    sort: z.coerce.number().int().min(0).max(100000).optional(),
    reason: z.string().trim().min(1).max(200)
  })
  .refine((data) => ['name', 'description', 'icon', 'target', 'sort'].some((key) => key in data), {
    message: 'at least one share achievement field is required'
  })

type AccountSummary = {
  id: string
  phone: string
  nickname: string
  avatar: string
  inviteCode?: string | null
}

function toAccountPayload(account?: AccountSummary | null) {
  if (!account) {
    return null
  }

  return {
    id: account.id,
    phone: account.phone,
    nickname: account.nickname,
    avatar: account.avatar,
    inviteCode: account.inviteCode ?? ''
  }
}

function toShareRecordPayload(record: {
  id: string
  accountId: string
  scene: string
  method: string
  businessId: string
  shareTime: Date
  viewCount: number
  conversionCount: number
  account?: AccountSummary | null
}) {
  return {
    id: record.id,
    accountId: record.accountId,
    scene: record.scene,
    method: record.method,
    businessId: record.businessId,
    shareTime: record.shareTime.toISOString(),
    viewCount: record.viewCount,
    conversionCount: record.conversionCount,
    account: toAccountPayload(record.account)
  }
}

function toInviteRewardPayload(
  ledger: {
    id: string
    inviterAccountId: string
    invitedAccountId: string
    rewardAmount: number
    rewardStatus: string
    rewardSource: string
    rewardType?: string
    ruleId?: string | null
    couponId?: string | null
    orderId?: string | null
    orderNo?: string | null
    settledAt?: Date | null
    riskStatus?: string | null
    createdAt: Date
    updatedAt: Date
  },
  accountMap: Map<string, AccountSummary>
) {
  return {
    id: ledger.id,
    inviterAccountId: ledger.inviterAccountId,
    invitedAccountId: ledger.invitedAccountId,
    rewardAmount: centsToYuan(ledger.rewardAmount),
    rewardStatus: ledger.rewardStatus,
    rewardSource: ledger.rewardSource,
    rewardType: ledger.rewardType ?? 'cash',
    ruleId: ledger.ruleId ?? null,
    couponId: ledger.couponId ?? null,
    orderId: ledger.orderId ?? null,
    orderNo: ledger.orderNo ?? null,
    settledAt: toIsoString(ledger.settledAt ?? null),
    riskStatus: ledger.riskStatus ?? 'clear',
    createdAt: ledger.createdAt.toISOString(),
    updatedAt: ledger.updatedAt.toISOString(),
    inviter: toAccountPayload(accountMap.get(ledger.inviterAccountId)),
    invited: toAccountPayload(accountMap.get(ledger.invitedAccountId))
  }
}

function toShareAchievementPayload(achievement: {
  id: string
  name: string
  description: string
  icon: string
  target: number
  sort: number
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: achievement.id,
    name: achievement.name,
    description: achievement.description,
    icon: achievement.icon,
    target: achievement.target,
    sort: achievement.sort,
    createdAt: achievement.createdAt.toISOString(),
    updatedAt: achievement.updatedAt.toISOString()
  }
}

function toInviteRewardRulePayload(rule: {
  id: string
  name: string
  triggerEvent: string
  rewardType: string
  rewardAmount: number
  couponId?: string | null
  active: boolean
  limitPerInviter?: number | null
  sort: number
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: rule.id,
    name: rule.name,
    triggerEvent: rule.triggerEvent,
    rewardType: rule.rewardType,
    rewardAmount: centsToYuan(rule.rewardAmount),
    couponId: rule.couponId ?? '',
    active: rule.active,
    limitPerInviter: rule.limitPerInviter ?? null,
    sort: rule.sort,
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString()
  }
}

function buildInviteRewardRuleCreateData(body: z.infer<typeof createInviteRewardRuleSchema>) {
  return {
    id: body.id,
    name: body.name,
    triggerEvent: body.triggerEvent,
    rewardType: body.rewardType,
    rewardAmount: Math.round(body.rewardAmount * 100),
    couponId: body.couponId || null,
    active: body.active,
    limitPerInviter: body.limitPerInviter ?? null,
    sort: body.sort
  }
}

function buildInviteRewardRuleUpdateData(body: z.infer<typeof updateInviteRewardRuleSchema>) {
  const data: Prisma.InviteRewardRuleUncheckedUpdateInput = {}

  if (typeof body.name === 'string') data.name = body.name
  if (typeof body.triggerEvent === 'string') data.triggerEvent = body.triggerEvent
  if (typeof body.rewardType === 'string') data.rewardType = body.rewardType
  if (typeof body.rewardAmount === 'number') data.rewardAmount = Math.round(body.rewardAmount * 100)
  if (body.couponId !== undefined) data.couponId = body.couponId || null
  if (typeof body.active === 'boolean') data.active = body.active
  if (body.limitPerInviter !== undefined) data.limitPerInviter = body.limitPerInviter
  if (typeof body.sort === 'number') data.sort = body.sort

  return data
}

function buildShareRecordWhere(query: z.infer<typeof listShareRecordsQuerySchema>) {
  const where: Prisma.ShareRecordWhereInput = {}

  if (query.scene && query.scene !== 'all') {
    where.scene = query.scene
  }

  if (query.keyword) {
    where.OR = [
      { id: { contains: query.keyword } },
      { businessId: { contains: query.keyword } },
      {
        account: {
          is: {
            OR: [
              { phone: { contains: query.keyword } },
              { nickname: { contains: query.keyword } },
              { inviteCode: { contains: query.keyword } }
            ]
          }
        }
      }
    ]
  }

  return where
}

async function buildInviteRewardWhere(app: FastifyInstance, query: z.infer<typeof listInviteRewardsQuerySchema>) {
  const where: Prisma.InviteRewardLedgerWhereInput = {}

  if (query.status && query.status !== 'all') {
    where.rewardStatus = query.status
  }

  if (query.source && query.source !== 'all') {
    where.rewardSource = query.source
  }

  if (query.keyword) {
    const accounts = await app.prisma.account.findMany({
      where: {
        OR: [
          { id: { contains: query.keyword } },
          { phone: { contains: query.keyword } },
          { nickname: { contains: query.keyword } },
          { inviteCode: { contains: query.keyword } }
        ]
      },
      select: {
        id: true
      }
    })
    const accountIds = accounts.map((account) => account.id)

    where.OR = [
      { id: { contains: query.keyword } },
      { inviterAccountId: { in: accountIds } },
      { invitedAccountId: { in: accountIds } }
    ]
  }

  return where
}

async function getAccountMap(app: FastifyInstance, accountIds: string[]) {
  const uniqueAccountIds = Array.from(new Set(accountIds.filter(Boolean)))
  if (uniqueAccountIds.length === 0) {
    return new Map<string, AccountSummary>()
  }

  const accounts = await app.prisma.account.findMany({
    where: {
      id: {
        in: uniqueAccountIds
      }
    },
    select: {
      id: true,
      phone: true,
      nickname: true,
      avatar: true,
      inviteCode: true
    }
  })

  return new Map(accounts.map((account) => [account.id, account]))
}

function createNotFoundPayload(message: string) {
  return {
    code: 404,
    message,
    data: null
  }
}

export async function registerAdminMarketingShareInviteRoutes(app: FastifyInstance) {
  app.get('/v1/marketing/share-invite/summary', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const [
      shareCount,
      shareAggregate,
      inviteRewardCount,
      pendingRewardCount,
      grantedRewardCount,
      pendingRewardAggregate,
      grantedRewardAggregate
    ] = await Promise.all([
      app.prisma.shareRecord.count(),
      app.prisma.shareRecord.aggregate({
        _sum: {
          viewCount: true,
          conversionCount: true
        }
      }),
      app.prisma.inviteRewardLedger.count(),
      app.prisma.inviteRewardLedger.count({ where: { rewardStatus: 'pending' } }),
      app.prisma.inviteRewardLedger.count({ where: { rewardStatus: 'granted' } }),
      app.prisma.inviteRewardLedger.aggregate({
        where: { rewardStatus: 'pending' },
        _sum: { rewardAmount: true }
      }),
      app.prisma.inviteRewardLedger.aggregate({
        where: { rewardStatus: 'granted' },
        _sum: { rewardAmount: true }
      })
    ])

    return success({
      totalShares: shareCount,
      totalViews: shareAggregate._sum.viewCount ?? 0,
      totalConversions: shareAggregate._sum.conversionCount ?? 0,
      inviteRewardCount,
      pendingRewardCount,
      grantedRewardCount,
      pendingRewardAmount: centsToYuan(pendingRewardAggregate._sum.rewardAmount ?? 0),
      grantedRewardAmount: centsToYuan(grantedRewardAggregate._sum.rewardAmount ?? 0)
    })
  })

  app.get('/v1/marketing/share-records', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listShareRecordsQuerySchema.parse(request.query)
    const where = buildShareRecordWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, records] = await Promise.all([
      app.prisma.shareRecord.count({ where }),
      app.prisma.shareRecord.findMany({
        where,
        include: {
          account: {
            select: {
              id: true,
              phone: true,
              nickname: true,
              avatar: true,
              inviteCode: true
            }
          }
        },
        orderBy: [{ shareTime: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      records: records.map(toShareRecordPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/marketing/invite-rewards', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listInviteRewardsQuerySchema.parse(request.query)
    const where = await buildInviteRewardWhere(app, query)
    const skip = (query.page - 1) * query.pageSize

    const [total, rewards] = await Promise.all([
      app.prisma.inviteRewardLedger.count({ where }),
      app.prisma.inviteRewardLedger.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])
    const accountMap = await getAccountMap(
      app,
      rewards.flatMap((reward) => [reward.inviterAccountId, reward.invitedAccountId])
    )

    return success({
      rewards: rewards.map((reward) => toInviteRewardPayload(reward, accountMap)),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.patch('/v1/marketing/invite-rewards/:id/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateInviteRewardStatusSchema.parse(request.body)
    const existing = await app.prisma.inviteRewardLedger.findUnique({ where: { id } })

    if (!existing) {
      return reply.status(404).send(createNotFoundPayload('invite reward ledger not found'))
    }

    const updated = await app.prisma.inviteRewardLedger.update({
      where: { id },
      data: {
        rewardStatus: body.status
      }
    })
    const accountMap = await getAccountMap(app, [updated.inviterAccountId, updated.invitedAccountId])
    const payload = {
      ...toInviteRewardPayload(updated, accountMap),
      previousStatus: existing.rewardStatus
    }

    await createAdminAuditLog(app, {
      module: 'marketing',
      action: 'marketing.invite_reward.status.update',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'invite_reward_ledger',
      targetId: id,
      reason: body.reason,
      before: {
        rewardStatus: existing.rewardStatus,
        rewardAmount: centsToYuan(existing.rewardAmount),
        rewardSource: existing.rewardSource,
        updatedAt: toIsoString(existing.updatedAt)
      },
      after: {
        rewardStatus: updated.rewardStatus,
        rewardAmount: centsToYuan(updated.rewardAmount),
        rewardSource: updated.rewardSource,
        updatedAt: toIsoString(updated.updatedAt)
      },
      metadata: {
        inviterAccountId: updated.inviterAccountId,
        invitedAccountId: updated.invitedAccountId
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.get('/v1/marketing/invite-reward-rules', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const rules = await app.prisma.inviteRewardRule.findMany({
      orderBy: [{ triggerEvent: 'asc' }, { sort: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }]
    })

    return success({
      rules: rules.map(toInviteRewardRulePayload)
    })
  })

  app.post('/v1/marketing/invite-reward-rules', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const body = createInviteRewardRuleSchema.parse(request.body)
    const data = buildInviteRewardRuleCreateData(body)

    if (data.couponId) {
      const coupon = await app.prisma.coupon.findUnique({ where: { id: data.couponId } })
      if (!coupon) {
        return reply.status(404).send(createNotFoundPayload('coupon not found'))
      }
    }

    const existing = await app.prisma.inviteRewardRule.findUnique({ where: { id: data.id } })
    if (existing) {
      return reply.status(409).send({ code: 409, message: 'invite reward rule already exists', data: null })
    }

    const created = await app.prisma.inviteRewardRule.create({ data })
    const payload = toInviteRewardRulePayload(created)

    await createAdminAuditLog(app, {
      module: 'marketing',
      action: 'marketing.invite_reward_rule.create',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'invite_reward_rule',
      targetId: created.id,
      reason: body.reason,
      after: payload as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.patch('/v1/marketing/invite-reward-rules/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateInviteRewardRuleSchema.parse(request.body)
    const existing = await app.prisma.inviteRewardRule.findUnique({ where: { id } })

    if (!existing) {
      return reply.status(404).send(createNotFoundPayload('invite reward rule not found'))
    }

    const data = buildInviteRewardRuleUpdateData(body)
    const finalRewardType = body.rewardType ?? existing.rewardType
    const finalCouponId = body.couponId === undefined ? existing.couponId : body.couponId || null

    if (finalRewardType === 'coupon' && !finalCouponId) {
      return reply.status(400).send({ code: 400, message: 'couponId is required for coupon rewards', data: null })
    }

    if (finalCouponId) {
      const coupon = await app.prisma.coupon.findUnique({ where: { id: finalCouponId } })
      if (!coupon) {
        return reply.status(404).send(createNotFoundPayload('coupon not found'))
      }
    }

    const updated = await app.prisma.inviteRewardRule.update({
      where: { id },
      data
    })
    const payload = toInviteRewardRulePayload(updated)

    await createAdminAuditLog(app, {
      module: 'marketing',
      action: 'marketing.invite_reward_rule.update',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'invite_reward_rule',
      targetId: id,
      reason: body.reason,
      before: toInviteRewardRulePayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        fields: Object.keys(body).filter((key) => key !== 'reason')
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.get('/v1/marketing/share-achievements', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const achievements = await app.prisma.shareAchievementDefinition.findMany({
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
    })

    return success({
      achievements: achievements.map(toShareAchievementPayload)
    })
  })

  app.patch('/v1/marketing/share-achievements/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateShareAchievementSchema.parse(request.body)
    const existing = await app.prisma.shareAchievementDefinition.findUnique({ where: { id } })

    if (!existing) {
      return reply.status(404).send(createNotFoundPayload('share achievement definition not found'))
    }

    const updated = await app.prisma.shareAchievementDefinition.update({
      where: { id },
      data: {
        ...(typeof body.name === 'string' ? { name: body.name } : {}),
        ...(typeof body.description === 'string' ? { description: body.description } : {}),
        ...(typeof body.icon === 'string' ? { icon: body.icon } : {}),
        ...(typeof body.target === 'number' ? { target: body.target } : {}),
        ...(typeof body.sort === 'number' ? { sort: body.sort } : {})
      }
    })
    const payload = toShareAchievementPayload(updated)

    await createAdminAuditLog(app, {
      module: 'marketing',
      action: 'marketing.share_achievement.update',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'share_achievement_definition',
      targetId: id,
      reason: body.reason,
      before: toShareAchievementPayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        fields: Object.keys(body).filter((key) => key !== 'reason')
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })
}
