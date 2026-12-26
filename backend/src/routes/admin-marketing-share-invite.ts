import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, centsToYuan, ensurePcAdminUser, ensurePlatformStaffPermission, toIsoString } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

const rewardStatuses = ['pending', 'approved', 'granted', 'revoked', 'frozen'] as const
const rewardStatusFilters = ['all', ...rewardStatuses] as const
const inviteRewardTriggerEvents = ['register', 'first_order_completed', 'hosting_rental_shared_order'] as const
const inviteRewardTypes = ['cash', 'coupon'] as const
const rentalShareRuleError = '租赁订单推广须设置现金比例，适用全部用户，无渠道限制或邀请次数上限'
function invalidRentalShareRule(rule: {
  triggerEvent: string; rewardType: string; rewardMode: string; orderRateBps?: number | null
  audienceType: string; channelParams: unknown; limitPerInviter?: number | null
}) {
  return rule.triggerEvent === 'hosting_rental_shared_order' && (
    rule.rewardType !== 'cash' || rule.rewardMode !== 'order_rate' || rule.orderRateBps == null ||
    rule.audienceType !== 'all' || Object.keys(rule.channelParams ?? {}).length > 0 || rule.limitPerInviter != null
  )
}
const paidOrderStatuses = ['paid', 'confirmed', 'ready', 'in_progress', 'in_use', 'completed']
const completedOrderStatuses = ['completed']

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

const listOperationLogsQuerySchema = paginationSchema.extend({
  action: z.preprocess(normalizeOptionalQueryString, z.string().trim().optional()),
  targetType: z.preprocess(normalizeOptionalQueryString, z.string().trim().optional()),
  targetId: z.preprocess(normalizeOptionalQueryString, z.string().trim().optional())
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
    rewardMode: z.enum(['fixed', 'order_rate']).default('fixed'),
    orderRateBps: z.coerce.number().int().min(0).max(10000).nullish(),
    rewardAmount: z.coerce.number().min(0),
    couponId: z.string().trim().optional(),
    startsAt: z.preprocess(normalizeOptionalQueryString, z.coerce.date().optional()),
    endsAt: z.preprocess(normalizeOptionalQueryString, z.coerce.date().optional()),
    audienceType: z.preprocess(normalizeOptionalQueryString, z.string().trim().min(1).max(40).default('all')),
    channelParams: z.record(z.string(), z.unknown()).default({}),
    active: z.boolean().default(true),
    limitPerInviter: z.coerce.number().int().min(1).max(100000).optional(),
    sort: z.coerce.number().int().min(0).max(100000).default(0),
    reason: z.string().trim().min(1).max(200)
  })
  .refine((data) => data.rewardType !== 'coupon' || Boolean(data.couponId), {
    path: ['couponId'],
    message: 'couponId is required for coupon rewards'
  }).refine((data) => data.rewardMode !== 'order_rate' || (data.triggerEvent !== 'register' && data.orderRateBps != null), { path: ['orderRateBps'], message: '订单比例奖励必须配置订单比例' })

const updateInviteRewardRuleSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    triggerEvent: z.preprocess(normalizeOptionalQueryString, z.enum(inviteRewardTriggerEvents).optional()),
    rewardType: z.preprocess(normalizeOptionalQueryString, z.enum(inviteRewardTypes).optional()),
    rewardMode: z.enum(['fixed', 'order_rate']).optional(),
    orderRateBps: z.coerce.number().int().min(0).max(10000).nullable().optional(),
    rewardAmount: z.coerce.number().min(0).optional(),
    couponId: z.string().trim().nullable().optional(),
    startsAt: z.preprocess(normalizeOptionalQueryString, z.coerce.date().nullable().optional()),
    endsAt: z.preprocess(normalizeOptionalQueryString, z.coerce.date().nullable().optional()),
    audienceType: z.preprocess(normalizeOptionalQueryString, z.string().trim().min(1).max(40).optional()),
    channelParams: z.record(z.string(), z.unknown()).optional(),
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
  avatarAsset?: { url: string } | null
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
    avatar: account.avatarAsset?.url ?? '',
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function getRewardReviewStatus(status: string) {
  if (status === 'revoked') return 'revoked'
  if (status === 'approved' || status === 'granted') return 'approved'
  if (status === 'frozen') return 'risk_hold'
  return 'pending'
}

function getCampaignStatus(rule: { active: boolean; startsAt?: Date | null; endsAt?: Date | null }) {
  if (!rule.active) return 'inactive'
  const now = Date.now()
  if (rule.startsAt && rule.startsAt.getTime() > now) return 'scheduled'
  if (rule.endsAt && rule.endsAt.getTime() < now) return 'ended'
  return 'active'
}

function divideRate(numerator: number, denominator: number) {
  if (denominator <= 0) return 0
  return Number((numerator / denominator).toFixed(4))
}

function divideMultiplier(numerator: number, denominator: number) {
  if (denominator <= 0) return 0
  return Number((numerator / denominator).toFixed(4))
}

function divideCentsAmount(numerator: number, denominator: number) {
  if (denominator <= 0) return 0
  return centsToYuan(numerator / denominator)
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
  accountMap: Map<string, AccountSummary>,
  lifecycleMap = new Map<string, string>()
) {
  const riskStatus = ledger.riskStatus ?? 'clear'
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
    reviewStatus: getRewardReviewStatus(ledger.rewardStatus),
    lifecycleStatus: lifecycleMap.get(ledger.invitedAccountId) ?? 'registered',
    riskStatus,
    riskReasons: riskStatus === 'clear' ? [] : riskStatus.split(',').map((item) => item.trim()).filter(Boolean),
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
  rewardMode?: string | null
  orderRateBps?: number | null
  rewardAmount: number
  couponId?: string | null
  startsAt?: Date | null
  endsAt?: Date | null
  audienceType?: string | null
  channelParams?: Prisma.JsonValue | null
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
    rewardMode: rule.rewardMode ?? 'fixed',
    orderRateBps: rule.orderRateBps ?? null,
    rewardAmount: centsToYuan(rule.rewardAmount),
    couponId: rule.couponId ?? '',
    startsAt: toIsoString(rule.startsAt ?? null),
    endsAt: toIsoString(rule.endsAt ?? null),
    audienceType: rule.audienceType ?? 'all',
    channelParams: isRecord(rule.channelParams) ? rule.channelParams : {},
    campaignStatus: getCampaignStatus(rule),
    active: rule.active,
    limitPerInviter: rule.limitPerInviter ?? null,
    sort: rule.sort,
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString()
  }
}

function toOperationLogPayload(log: {
  id: string
  module: string
  action: string
  actorId?: string | null
  actorPhone?: string | null
  actorName?: string | null
  targetType: string
  targetId?: string | null
  reason?: string | null
  before?: Prisma.JsonValue | null
  after?: Prisma.JsonValue | null
  metadata?: Prisma.JsonValue | null
  createdAt: Date
}) {
  return {
    id: log.id,
    module: log.module,
    action: log.action,
    actorId: log.actorId ?? '',
    actorPhone: log.actorPhone ?? '',
    actorName: log.actorName ?? '',
    targetType: log.targetType,
    targetId: log.targetId ?? '',
    reason: log.reason ?? '',
    before: log.before ?? null,
    after: log.after ?? null,
    metadata: log.metadata ?? null,
    createdAt: log.createdAt.toISOString()
  }
}

type InviterAttributionStats = {
  accountId: string
  registrationCount: number
  paidAccountIds: Set<string>
  completedAccountIds: Set<string>
  grossRevenueCents: number
  refundAmountCents: number
  rewardPoolCents: number
}

function getInviterAttributionStats(map: Map<string, InviterAttributionStats>, accountId: string) {
  const existing = map.get(accountId)
  if (existing) {
    return existing
  }

  const next: InviterAttributionStats = {
    accountId,
    registrationCount: 0,
    paidAccountIds: new Set(),
    completedAccountIds: new Set(),
    grossRevenueCents: 0,
    refundAmountCents: 0,
    rewardPoolCents: 0
  }
  map.set(accountId, next)
  return next
}

function toInviterAttributionPayload(stats: InviterAttributionStats, account?: AccountSummary | null) {
  const netRevenueCents = stats.grossRevenueCents - stats.refundAmountCents

  return {
    accountId: stats.accountId,
    account: toAccountPayload(account),
    registrationCount: stats.registrationCount,
    paidOrderCount: stats.paidAccountIds.size,
    completedOrderCount: stats.completedAccountIds.size,
    grossRevenue: centsToYuan(stats.grossRevenueCents),
    refundAmount: centsToYuan(stats.refundAmountCents),
    netRevenue: centsToYuan(netRevenueCents),
    rewardPoolAmount: centsToYuan(stats.rewardPoolCents),
    rewardPoolRoi: divideMultiplier(netRevenueCents, stats.rewardPoolCents),
    rewardPoolCostRate: divideRate(stats.rewardPoolCents, netRevenueCents)
  }
}

function buildInviteRewardRuleCreateData(body: z.infer<typeof createInviteRewardRuleSchema>): Prisma.InviteRewardRuleCreateInput {
  return {
    id: body.id,
    name: body.name,
    triggerEvent: body.triggerEvent,
    rewardType: body.rewardType,
    rewardMode: body.rewardMode,
    orderRateBps: body.orderRateBps ?? null,
    rewardAmount: Math.round(body.rewardAmount * 100),
    ...(body.couponId ? { coupon: { connect: { id: body.couponId } } } : {}),
    startsAt: body.startsAt ?? null,
    endsAt: body.endsAt ?? null,
    audienceType: body.audienceType,
    channelParams: body.channelParams as Prisma.InputJsonValue,
    active: body.active,
    limitPerInviter: body.limitPerInviter ?? null,
    sort: body.sort
  }
}

function buildInviteRewardRuleUpdateData(body: z.infer<typeof updateInviteRewardRuleSchema>) {
  const data: Prisma.InviteRewardRuleUpdateInput = {}

  if (typeof body.name === 'string') data.name = body.name
  if (typeof body.triggerEvent === 'string') data.triggerEvent = body.triggerEvent
  if (typeof body.rewardType === 'string') data.rewardType = body.rewardType
  if (typeof body.rewardMode === 'string') data.rewardMode = body.rewardMode
  if (body.orderRateBps !== undefined) data.orderRateBps = body.orderRateBps
  if (typeof body.rewardAmount === 'number') data.rewardAmount = Math.round(body.rewardAmount * 100)
  if (body.couponId !== undefined) {
    data.coupon = body.couponId ? { connect: { id: body.couponId } } : { disconnect: true }
  }
  if (body.startsAt !== undefined) data.startsAt = body.startsAt
  if (body.endsAt !== undefined) data.endsAt = body.endsAt
  if (typeof body.audienceType === 'string') data.audienceType = body.audienceType
  if (body.channelParams !== undefined) data.channelParams = body.channelParams as Prisma.InputJsonValue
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
      avatarAsset: { select: { url: true } },
      inviteCode: true
    }
  })

  return new Map(accounts.map((account) => [account.id, account]))
}

async function getInviteLifecycleMap(app: FastifyInstance, accountIds: string[]) {
  const uniqueAccountIds = Array.from(new Set(accountIds.filter(Boolean)))
  if (uniqueAccountIds.length === 0) {
    return new Map<string, string>()
  }

  const orders = await app.prisma.order.findMany({
    where: {
      accountId: { in: uniqueAccountIds }
    },
    select: {
      accountId: true,
      status: true
    }
  })
  const lifecycleMap = new Map<string, string>()
  for (const order of orders) {
    const current = lifecycleMap.get(order.accountId)
    if (completedOrderStatuses.includes(order.status)) {
      lifecycleMap.set(order.accountId, 'completed')
    } else if (paidOrderStatuses.includes(order.status) && current !== 'completed') {
      lifecycleMap.set(order.accountId, 'paid')
    } else if (!current) {
      lifecycleMap.set(order.accountId, 'ordered')
    }
  }

  return lifecycleMap
}

function createNotFoundPayload(message: string) {
  return {
    code: 404,
    message,
    data: null
  }
}

export async function registerAdminMarketingShareInviteRoutes(app: FastifyInstance, mobile = false) {
  async function authorize(request: FastifyRequest) {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'marketing.share_invite.manage')
    else ensurePcAdminUser(request)
  }
  app.get('/v1/marketing/share-invite/summary', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)

    const activeInvitedWhere: Prisma.AccountWhereInput = {
      referredById: { not: null },
      inviteRelationStatus: 'active'
    }

    const [
      shareCount,
      shareAggregate,
      shareSceneGroups,
      registeredInvitedAccounts,
      invitedOrders,
      attributedPayments,
      attributedRefunds,
      inviteRewardCount,
      pendingRewardCount,
      approvedRewardCount,
      grantedRewardCount,
      revokedRewardCount,
      frozenRewardCount,
      pendingRewardAggregate,
      approvedRewardAggregate,
      grantedRewardAggregate,
      inviteRewardLedgers
    ] = await Promise.all([
      app.prisma.shareRecord.count(),
      app.prisma.shareRecord.aggregate({
        _sum: {
          viewCount: true,
          conversionCount: true
        }
      }),
      app.prisma.shareRecord.groupBy({
        by: ['scene'],
        _count: { _all: true },
        _sum: {
          viewCount: true,
          conversionCount: true
        }
      }),
      app.prisma.account.findMany({
        where: activeInvitedWhere,
        select: {
          id: true,
          referredById: true
        }
      }),
      app.prisma.order.findMany({
        where: {
          account: activeInvitedWhere
        },
        select: {
          accountId: true,
          status: true
        }
      }),
      app.prisma.payment.findMany({
        where: {
          status: 'success',
          order: {
            account: activeInvitedWhere
          }
        },
        select: {
          amount: true,
          order: {
            select: {
              accountId: true,
              account: {
                select: {
                  referredById: true
                }
              }
            }
          }
        }
      }),
      app.prisma.paymentRefund.findMany({
        where: {
          status: 'succeeded',
          order: {
            account: activeInvitedWhere
          }
        },
        select: {
          amount: true,
          order: {
            select: {
              accountId: true,
              account: {
                select: {
                  referredById: true
                }
              }
            }
          }
        }
      }),
      app.prisma.inviteRewardLedger.count(),
      app.prisma.inviteRewardLedger.count({ where: { rewardStatus: 'pending' } }),
      app.prisma.inviteRewardLedger.count({ where: { rewardStatus: 'approved' } }),
      app.prisma.inviteRewardLedger.count({ where: { rewardStatus: 'granted' } }),
      app.prisma.inviteRewardLedger.count({ where: { rewardStatus: 'revoked' } }),
      app.prisma.inviteRewardLedger.count({ where: { rewardStatus: 'frozen' } }),
      app.prisma.inviteRewardLedger.aggregate({
        where: { rewardStatus: 'pending' },
        _sum: { rewardAmount: true }
      }),
      app.prisma.inviteRewardLedger.aggregate({
        where: { rewardStatus: 'approved' },
        _sum: { rewardAmount: true }
      }),
      app.prisma.inviteRewardLedger.aggregate({
        where: { rewardStatus: 'granted' },
        _sum: { rewardAmount: true }
      }),
      app.prisma.inviteRewardLedger.findMany({
        where: {
          rewardStatus: {
            in: ['pending', 'approved', 'granted']
          }
        },
        select: {
          inviterAccountId: true,
          rewardAmount: true,
          rewardStatus: true
        }
      })
    ])
    const totalViews = shareAggregate._sum.viewCount ?? 0
    const totalConversions = shareAggregate._sum.conversionCount ?? 0
    const totalRegistrations = registeredInvitedAccounts.length
    const orderAccountIds = new Set(invitedOrders.map((order) => order.accountId))
    const paidOrderAccountIds = new Set(
      invitedOrders.filter((order) => paidOrderStatuses.includes(order.status)).map((order) => order.accountId)
    )
    const completedOrderAccountIds = new Set(
      invitedOrders.filter((order) => completedOrderStatuses.includes(order.status)).map((order) => order.accountId)
    )
    const totalOrders = orderAccountIds.size
    const totalPaidOrders = paidOrderAccountIds.size
    const totalCompletedOrders = completedOrderAccountIds.size
    const inviterStatsMap = new Map<string, InviterAttributionStats>()
    const accountInviterMap = new Map(
      registeredInvitedAccounts
        .filter((account): account is typeof account & { referredById: string } => Boolean(account.referredById))
        .map((account) => [account.id, account.referredById])
    )

    for (const account of registeredInvitedAccounts) {
      if (account.referredById) {
        getInviterAttributionStats(inviterStatsMap, account.referredById).registrationCount += 1
      }
    }

    for (const order of invitedOrders) {
      const inviterId = accountInviterMap.get(order.accountId)
      if (!inviterId) {
        continue
      }
      const stats = getInviterAttributionStats(inviterStatsMap, inviterId)
      if (paidOrderStatuses.includes(order.status)) {
        stats.paidAccountIds.add(order.accountId)
      }
      if (completedOrderStatuses.includes(order.status)) {
        stats.completedAccountIds.add(order.accountId)
      }
    }

    for (const payment of attributedPayments) {
      const inviterId = payment.order.account.referredById
      if (inviterId) {
        getInviterAttributionStats(inviterStatsMap, inviterId).grossRevenueCents += payment.amount
      }
    }

    for (const refund of attributedRefunds) {
      const inviterId = refund.order.account.referredById
      if (inviterId) {
        getInviterAttributionStats(inviterStatsMap, inviterId).refundAmountCents += refund.amount
      }
    }

    for (const ledger of inviteRewardLedgers) {
      getInviterAttributionStats(inviterStatsMap, ledger.inviterAccountId).rewardPoolCents += ledger.rewardAmount
    }

    const inviterAccountMap = await getAccountMap(app, Array.from(inviterStatsMap.keys()))
    const shareSceneFunnels = shareSceneGroups
      .map((scene) => {
        const shareCountByScene = scene._count._all
        const viewCount = scene._sum.viewCount ?? 0
        const conversionCount = scene._sum.conversionCount ?? 0
        return {
          scene: scene.scene,
          shareCount: shareCountByScene,
          viewCount,
          conversionCount,
          clickConversionRate: divideRate(conversionCount, viewCount),
          shareConversionRate: divideRate(conversionCount, shareCountByScene)
        }
      })
      .sort((left, right) =>
        right.conversionCount - left.conversionCount ||
        right.viewCount - left.viewCount ||
        right.shareCount - left.shareCount ||
        left.scene.localeCompare(right.scene)
      )
    const topInviters = Array.from(inviterStatsMap.values())
      .map((stats) => toInviterAttributionPayload(stats, inviterAccountMap.get(stats.accountId)))
      .sort((left, right) =>
        right.netRevenue - left.netRevenue ||
        right.completedOrderCount - left.completedOrderCount ||
        right.registrationCount - left.registrationCount ||
        left.accountId.localeCompare(right.accountId)
      )
      .slice(0, 10)
    const attributedGrossRevenueCents = attributedPayments.reduce((sum, payment) => sum + payment.amount, 0)
    const attributedRefundAmountCents = attributedRefunds.reduce((sum, refund) => sum + refund.amount, 0)
    const attributedNetRevenueCents = attributedGrossRevenueCents - attributedRefundAmountCents
    const rewardPoolAmountCents = inviteRewardLedgers.reduce((sum, ledger) => sum + ledger.rewardAmount, 0)
    const conversionQualitySummary = {
      viewToRegistrationRate: divideRate(totalRegistrations, totalViews),
      registrationToPaidRate: divideRate(totalPaidOrders, totalRegistrations),
      paidToCompletedRate: divideRate(totalCompletedOrders, totalPaidOrders),
      rewardCostPerRegistration: divideCentsAmount(rewardPoolAmountCents, totalRegistrations),
      rewardCostPerPaidAccount: divideCentsAmount(rewardPoolAmountCents, totalPaidOrders),
      rewardCostPerCompletedAccount: divideCentsAmount(rewardPoolAmountCents, totalCompletedOrders),
      netRevenuePerRegistration: divideCentsAmount(attributedNetRevenueCents, totalRegistrations),
      netRevenuePerPaidAccount: divideCentsAmount(attributedNetRevenueCents, totalPaidOrders),
      netRevenuePerCompletedAccount: divideCentsAmount(attributedNetRevenueCents, totalCompletedOrders)
    }

    return success({
      totalShares: shareCount,
      totalViews,
      totalConversions,
      totalRegistrations,
      totalOrders,
      totalPaidOrders,
      totalCompletedOrders,
      clickConversionRate: divideRate(totalConversions, totalViews),
      registrationConversionRate: divideRate(totalRegistrations, totalViews),
      paidOrderConversionRate: divideRate(totalPaidOrders, totalViews),
      completedOrderConversionRate: divideRate(totalCompletedOrders, totalViews),
      inviteRewardCount,
      pendingRewardCount,
      approvedRewardCount,
      grantedRewardCount,
      revokedRewardCount,
      frozenRewardCount,
      pendingRewardAmount: centsToYuan(pendingRewardAggregate._sum.rewardAmount ?? 0),
      approvedRewardAmount: centsToYuan(approvedRewardAggregate._sum.rewardAmount ?? 0),
      grantedRewardAmount: centsToYuan(grantedRewardAggregate._sum.rewardAmount ?? 0),
      attributionSummary: {
        attributedGrossRevenue: centsToYuan(attributedGrossRevenueCents),
        attributedRefundAmount: centsToYuan(attributedRefundAmountCents),
        attributedNetRevenue: centsToYuan(attributedNetRevenueCents),
        rewardPoolAmount: centsToYuan(rewardPoolAmountCents),
        rewardPoolRoi: divideMultiplier(attributedNetRevenueCents, rewardPoolAmountCents),
        rewardPoolCostRate: divideRate(rewardPoolAmountCents, attributedNetRevenueCents)
      },
      conversionQualitySummary,
      shareSceneFunnels,
      topInviters
    })
  })

  app.get('/v1/marketing/share-records', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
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
              avatarAsset: { select: { url: true } },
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
    await authorize(request)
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
    const lifecycleMap = await getInviteLifecycleMap(app, rewards.map((reward) => reward.invitedAccountId))

    return success({
      rewards: rewards.map((reward) => toInviteRewardPayload(reward, accountMap, lifecycleMap)),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/marketing/share-invite/operation-logs', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const query = listOperationLogsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where: Prisma.AdminAuditLogWhereInput = {
      module: 'marketing',
      ...(query.action ? { action: query.action } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {})
    }

    const [total, logs] = await Promise.all([
      app.prisma.adminAuditLog.count({ where }),
      app.prisma.adminAuditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      logs: logs.map(toOperationLogPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.patch('/v1/marketing/invite-rewards/:id/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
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
    const lifecycleMap = await getInviteLifecycleMap(app, [updated.invitedAccountId])
    const payload = {
      ...toInviteRewardPayload(updated, accountMap, lifecycleMap),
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
        reviewStatus: getRewardReviewStatus(existing.rewardStatus),
        rewardAmount: centsToYuan(existing.rewardAmount),
        rewardSource: existing.rewardSource,
        updatedAt: toIsoString(existing.updatedAt)
      },
      after: {
        rewardStatus: updated.rewardStatus,
        reviewStatus: getRewardReviewStatus(updated.rewardStatus),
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
    await authorize(request)

    const rules = await app.prisma.inviteRewardRule.findMany({
      orderBy: [{ triggerEvent: 'asc' }, { sort: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }]
    })

    return success({
      rules: rules.map(toInviteRewardRulePayload)
    })
  })

  app.post('/v1/marketing/invite-reward-rules', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const body = createInviteRewardRuleSchema.parse(request.body)
    if (invalidRentalShareRule(body)) return reply.status(400).send({ code: 400, message: rentalShareRuleError, data: null })
    const data = buildInviteRewardRuleCreateData(body)

    if (body.couponId) {
      const coupon = await app.prisma.coupon.findUnique({ where: { id: body.couponId } })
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
    await authorize(request)
    const { id } = request.params as { id: string }
    const body = updateInviteRewardRuleSchema.parse(request.body)
    const existing = await app.prisma.inviteRewardRule.findUnique({ where: { id } })

    if (!existing) {
      return reply.status(404).send(createNotFoundPayload('invite reward rule not found'))
    }

    if (invalidRentalShareRule({ ...existing, ...body })) return reply.status(400).send({ code: 400, message: rentalShareRuleError, data: null })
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
    await authorize(request)

    const achievements = await app.prisma.shareAchievementDefinition.findMany({
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
    })

    return success({
      achievements: achievements.map(toShareAchievementPayload)
    })
  })

  app.patch('/v1/marketing/share-achievements/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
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
