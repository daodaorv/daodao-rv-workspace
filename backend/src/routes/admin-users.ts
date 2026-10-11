import type { FastifyInstance } from 'fastify'
import type { Contact, Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, centsToYuan, createHttpError, ensureAdminActionPermission, ensurePcAdminUser, toIsoString } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import {
  createWalletTransaction,
  generateWalletFreezeNo,
  getWalletAvailability,
  toWalletTransactionPayload,
  yuanToCents
} from '../services/wallet-service.js'

const listUsersQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  userType: z.string().trim().optional(),
  status: z.string().trim().optional(),
  riskLevel: z.enum(['normal', 'watch', 'restricted', 'blocked']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const exportUsersQuerySchema = listUsersQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(1000).default(500)
})

const reviewDriverLicenseSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

const updateAccountStatusSchema = z.object({
  status: z.enum(['active', 'disabled', 'frozen']),
  reason: z.string().trim().max(200).optional()
})

const updateAccountRiskSchema = z.object({
  riskLevel: z.enum(['normal', 'watch', 'restricted', 'blocked']),
  riskTags: z.array(z.string().trim()).max(30).optional().default([]),
  riskRemark: z.string().trim().max(300).nullable().optional(),
  reason: z.string().trim().min(1).max(200),
  secondConfirmText: z.string().trim().max(80).optional()
})

const inviteRelationActions = ['freeze', 'clear', 'restore', 'rebind'] as const

const updateInviteRelationSchema = z.object({
  action: z.enum(inviteRelationActions),
  referrerAccountId: z.string().trim().optional(),
  inviteCode: z.string().trim().optional(),
  reason: z.string().trim().min(1).max(300)
})

const createWalletFreezeSchema = z.object({
  amount: z.coerce.number().positive(),
  freezeType: z.string().trim().min(1).max(60),
  relatedType: z.string().trim().max(80).optional(),
  relatedId: z.string().trim().max(120).optional(),
  reason: z.string().trim().min(1).max(300)
})

const walletFreezeActionSchema = z.object({
  reason: z.string().trim().min(1).max(300)
})

const userInclude = {
  driverLicense: true,
  avatarAsset: true
} satisfies Prisma.AccountInclude

type UserWithRelations = Prisma.AccountGetPayload<{
  include: typeof userInclude
}>

type SensitivePayloadOptions = {
  revealSensitive?: boolean
}

const walletFreezeLedgerInclude = {
  operator: {
    select: {
      id: true,
      phone: true,
      nickname: true
    }
  }
} satisfies Prisma.WalletFreezeLedgerInclude

type WalletFreezeLedgerWithOperator = Prisma.WalletFreezeLedgerGetPayload<{
  include: typeof walletFreezeLedgerInclude
}>

const SENSITIVE_HIDDEN_TEXT = '已隐藏'
const USER_RISK_BLOCK_SECOND_CONFIRM_TEXT = '确认阻断用户下单'

function maskIdentifier(value: string | null | undefined, visibleStart = 3, visibleEnd = 4) {
  const text = value?.trim() ?? ''
  if (!text) {
    return ''
  }

  if (text.length <= visibleStart + visibleEnd) {
    if (text.length <= 2) {
      return '*'.repeat(text.length)
    }
    return `${text.slice(0, 1)}${'*'.repeat(Math.max(1, text.length - 2))}${text.slice(-1)}`
  }

  return `${text.slice(0, visibleStart)}${'*'.repeat(text.length - visibleStart - visibleEnd)}${text.slice(-visibleEnd)}`
}

function maskIdCard(value: string | null | undefined) {
  return maskIdentifier(value, 6, 4)
}

function maskSensitiveUrl(value: string | null | undefined) {
  return value?.trim() ? SENSITIVE_HIDDEN_TEXT : ''
}

function buildUserWhere(query: z.infer<typeof listUsersQuerySchema>) {
  const where: Prisma.AccountWhereInput = {}

  if (query.userType) {
    where.userType = query.userType
  }

  if (query.status) {
    where.status = query.status
  }

  if (query.riskLevel) {
    where.riskLevel = query.riskLevel
  }

  if (query.keyword) {
    where.OR = [
      {
        phone: {
          contains: query.keyword
        }
      },
      {
        nickname: {
          contains: query.keyword
        }
      },
      {
        inviteCode: {
          contains: query.keyword
        }
      }
    ]
  }

  return where
}

async function getUserSummary(app: FastifyInstance, accountId: string) {
  const [
    orderCount,
    couponCount,
    contactCount,
    walletTransactionCount,
    walletWithdrawalCount,
    hostingVehicleCount,
    crowdfundingSubscriptionCount
  ] = await Promise.all([
    app.prisma.order.count({ where: { accountId } }),
    app.prisma.userCoupon.count({ where: { accountId } }),
    app.prisma.contact.count({ where: { accountId } }),
    app.prisma.walletTransaction.count({ where: { accountId } }),
    app.prisma.walletWithdrawal.count({ where: { accountId } }),
    app.prisma.hostingVehicleBinding.count({ where: { accountId } }),
    app.prisma.crowdfundingSubscription.count({ where: { accountId } })
  ])

  return {
    orderCount,
    couponCount,
    contactCount,
    walletTransactionCount,
    walletWithdrawalCount,
    hostingVehicleCount,
    crowdfundingSubscriptionCount
  }
}

async function getUserAssetAggregation(app: FastifyInstance, user: UserWithRelations) {
  const [
    walletTransactions,
    invitedAccounts,
    referrer,
    inviteRewardLedgers,
    ratingReviews,
    shareRecords,
    inviteRewardLedgerCount,
    ratingAggregates,
    shareAggregates
  ] = await Promise.all([
    app.prisma.walletTransaction.findMany({
      where: { accountId: user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10
    }),
    app.prisma.account.findMany({
      where: { referredById: user.id },
      orderBy: [{ referredAt: 'desc' }, { createdAt: 'desc' }],
      take: 10
    }),
    user.referredById
      ? app.prisma.account.findUnique({
          where: { id: user.referredById }
        })
      : Promise.resolve(null),
    app.prisma.inviteRewardLedger.findMany({
      where: {
        OR: [
          { inviterAccountId: user.id },
          { invitedAccountId: user.id }
        ]
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10
    }),
    app.prisma.ratingReview.findMany({
      where: { accountId: user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10
    }),
    app.prisma.shareRecord.findMany({
      where: { accountId: user.id },
      orderBy: [{ shareTime: 'desc' }, { id: 'desc' }],
      take: 10
    }),
    app.prisma.inviteRewardLedger.count({
      where: {
        OR: [
          { inviterAccountId: user.id },
          { invitedAccountId: user.id }
        ]
      }
    }),
    app.prisma.ratingReview.aggregate({
      where: { accountId: user.id },
      _count: { _all: true },
      _sum: { rewardPoints: true }
    }),
    app.prisma.shareRecord.aggregate({
      where: { accountId: user.id },
      _count: { _all: true },
      _sum: {
        viewCount: true,
        conversionCount: true
      }
    })
  ])

  return {
    assetOverview: {
      walletTransactionCount: await app.prisma.walletTransaction.count({ where: { accountId: user.id } }),
      inviteRewardLedgerCount,
      ratingReviewCount: ratingAggregates._count._all,
      shareRecordCount: shareAggregates._count._all,
      shareViewCount: shareAggregates._sum.viewCount ?? 0,
      shareConversionCount: shareAggregates._sum.conversionCount ?? 0,
      ratingRewardPoints: ratingAggregates._sum.rewardPoints ?? 0
    },
    walletTransactions: walletTransactions.map((transaction) => ({
      id: transaction.id,
      type: transaction.type,
      source: transaction.source,
      status: transaction.status,
      amount: centsToYuan(transaction.amount),
      balanceAfter: centsToYuan(transaction.balanceAfter),
      description: transaction.description,
      relatedType: transaction.relatedType,
      relatedId: transaction.relatedId,
      createdAt: transaction.createdAt.toISOString()
    })),
    invite: {
      relation: toInviteRelationPayload(user),
      referrer: referrer
        ? {
            id: referrer.id,
            phone: referrer.phone,
            nickname: referrer.nickname,
            inviteCode: referrer.inviteCode
          }
        : null,
      invitedAccounts: invitedAccounts.map((account) => ({
        id: account.id,
        phone: account.phone,
        nickname: account.nickname,
        status: account.status,
        referredAt: toIsoString(account.referredAt),
        inviteRelationStatus: account.inviteRelationStatus || 'active',
        inviteRelationRemark: account.inviteRelationRemark ?? null,
        inviteRelationUpdatedAt: toIsoString(account.inviteRelationUpdatedAt),
        inviteRelationUpdatedById: account.inviteRelationUpdatedById ?? null,
        createdAt: account.createdAt.toISOString()
      }))
    },
    inviteRewardLedgers: inviteRewardLedgers.map((ledger) => ({
      id: ledger.id,
      inviterAccountId: ledger.inviterAccountId,
      invitedAccountId: ledger.invitedAccountId,
      rewardAmount: centsToYuan(ledger.rewardAmount),
      rewardStatus: ledger.rewardStatus,
      rewardSource: ledger.rewardSource,
      rewardType: ledger.rewardType,
      orderNo: ledger.orderNo,
      riskStatus: ledger.riskStatus,
      settledAt: toIsoString(ledger.settledAt),
      createdAt: ledger.createdAt.toISOString()
    })),
    ratingReviews: ratingReviews.map((review) => ({
      id: review.id,
      orderId: review.orderId,
      type: review.type,
      targetId: review.targetId,
      targetName: review.targetName,
      rating: review.rating,
      content: review.content,
      status: review.status,
      rewardPoints: review.rewardPoints,
      createdAt: review.createdAt.toISOString()
    })),
    shareRecords: shareRecords.map((record) => ({
      id: record.id,
      scene: record.scene,
      method: record.method,
      businessId: record.businessId,
      viewCount: record.viewCount,
      conversionCount: record.conversionCount,
      shareTime: record.shareTime.toISOString()
    }))
  }
}

function toDriverLicensePayload(driverLicense: UserWithRelations['driverLicense'], options: SensitivePayloadOptions = {}) {
  if (!driverLicense) {
    return null
  }

  const revealSensitive = options.revealSensitive === true

  return {
    id: driverLicense.id,
    licenseNo: revealSensitive ? driverLicense.licenseNo : maskIdentifier(driverLicense.licenseNo),
    frontImage: revealSensitive ? driverLicense.frontImage : maskSensitiveUrl(driverLicense.frontImage),
    backImage: revealSensitive ? driverLicense.backImage : maskSensitiveUrl(driverLicense.backImage),
    status: driverLicense.status,
    sensitiveMasked: !revealSensitive,
    createdAt: driverLicense.createdAt.toISOString(),
    updatedAt: driverLicense.updatedAt.toISOString()
  }
}

function toContactPrivacyPayload(contact: Contact) {
  return {
    id: contact.id,
    name: contact.name,
    phone: contact.phone,
    idCard: maskIdCard(contact.idCard),
    driverLicenseNo: maskIdentifier(contact.driverLicenseNo),
    driverLicenseFront: maskSensitiveUrl(contact.driverLicenseFront),
    driverLicenseBack: maskSensitiveUrl(contact.driverLicenseBack),
    sensitiveMasked: true,
    isDefault: contact.isDefault,
    status: contact.status
  }
}

function normalizeRiskTags(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const result: string[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const normalized = typeof item === 'string' ? item.trim() : ''
    if (!normalized || seen.has(normalized)) {
      continue
    }

    seen.add(normalized)
    result.push(normalized)
    if (result.length >= 10) {
      break
    }
  }

  return result
}

function toUserRiskPayload(user: Pick<UserWithRelations, 'riskLevel' | 'riskTags' | 'riskRemark' | 'riskUpdatedAt' | 'riskUpdatedById'>) {
  return {
    riskLevel: user.riskLevel || 'normal',
    riskTags: normalizeRiskTags(user.riskTags),
    riskRemark: user.riskRemark ?? null,
    riskUpdatedAt: toIsoString(user.riskUpdatedAt),
    riskUpdatedById: user.riskUpdatedById ?? null
  }
}

function toInviteRelationPayload(user: Pick<UserWithRelations, 'id' | 'referredById' | 'referredAt' | 'inviteRelationStatus' | 'inviteRelationRemark' | 'inviteRelationUpdatedAt' | 'inviteRelationUpdatedById'>) {
  return {
    accountId: user.id,
    status: user.inviteRelationStatus || 'active',
    referredById: user.referredById ?? null,
    referredAt: toIsoString(user.referredAt),
    remark: user.inviteRelationRemark ?? null,
    updatedAt: toIsoString(user.inviteRelationUpdatedAt),
    updatedById: user.inviteRelationUpdatedById ?? null
  }
}

function toWalletFreezeLedgerPayload(ledger: WalletFreezeLedgerWithOperator) {
  return {
    id: ledger.id,
    freezeNo: ledger.freezeNo,
    accountId: ledger.accountId,
    freezeType: ledger.freezeType,
    status: ledger.status,
    amount: centsToYuan(ledger.amount),
    remainingAmount: centsToYuan(ledger.remainingAmount),
    deductedAmount: centsToYuan(ledger.deductedAmount),
    releasedAmount: centsToYuan(ledger.releasedAmount),
    reason: ledger.reason,
    releaseReason: ledger.releaseReason,
    deductReason: ledger.deductReason,
    relatedType: ledger.relatedType,
    relatedId: ledger.relatedId,
    operatedAt: toIsoString(ledger.operatedAt),
    operatedById: ledger.operatedById,
    operator: 'operator' in ledger && ledger.operator
      ? {
          id: ledger.operator.id,
          phone: ledger.operator.phone,
          nickname: ledger.operator.nickname
        }
      : null,
    createdAt: ledger.createdAt.toISOString(),
    updatedAt: ledger.updatedAt.toISOString()
  }
}

async function toUserListItem(app: FastifyInstance, user: UserWithRelations) {
  return {
    id: user.id,
    phone: user.phone,
    nickname: user.nickname,
    avatar: user.avatarAsset?.url ?? '',
    userType: user.userType,
    status: user.status,
    ...toUserRiskPayload(user),
    roles: user.roles,
    balance: centsToYuan(user.balance),
    member: {
      tagName: user.memberTagName,
      startedAt: toIsoString(user.memberStartedAt),
      endsAt: toIsoString(user.memberEndsAt),
      autoRenew: user.memberAutoRenew
    },
    inviteCode: user.inviteCode,
    referredById: user.referredById,
    referredAt: toIsoString(user.referredAt),
    inviteRelation: toInviteRelationPayload(user),
    inviteRelationStatus: user.inviteRelationStatus || 'active',
    inviteRelationRemark: user.inviteRelationRemark ?? null,
    inviteRelationUpdatedAt: toIsoString(user.inviteRelationUpdatedAt),
    inviteRelationUpdatedById: user.inviteRelationUpdatedById ?? null,
    driverLicense: toDriverLicensePayload(user.driverLicense),
    summary: await getUserSummary(app, user.id),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString()
  }
}

function escapeCsvValue(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function buildUserExportCsv(rows: Array<Record<string, unknown>>) {
  const columns = [
    'id',
    'phone',
    'nickname',
    'userType',
    'status',
    'riskLevel',
    'riskTagsText',
    'riskRemark',
    'balance',
    'memberTagName',
    'memberEndsAt',
    'inviteCode',
    'driverLicenseStatus',
    'orderCount',
    'couponCount',
    'contactCount',
    'walletTransactionCount',
    'walletWithdrawalCount',
    'hostingVehicleCount',
    'crowdfundingSubscriptionCount',
    'createdAt',
    'updatedAt'
  ]

  return [
    columns.join(','),
    ...rows.map((row) => columns.map((column) => escapeCsvValue(row[column])).join(','))
  ].join('\n')
}

function generateUserExportBatchNo() {
  const date = new Date()
  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  return `AUX${ymd}${Math.random().toString(36).slice(2, 8).toUpperCase()}`
}

async function findUserOrThrow(app: FastifyInstance, id: string) {
  const user = await app.prisma.account.findUnique({
    where: { id },
    include: userInclude
  })

  if (!user) {
    throw createHttpError(404, 'user not found')
  }

  return user
}

export async function registerAdminUserRoutes(app: FastifyInstance) {
  app.get('/v1/users', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listUsersQuerySchema.parse(request.query)
    const where = buildUserWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, users] = await Promise.all([
      app.prisma.account.count({ where }),
      app.prisma.account.findMany({
        where,
        include: userInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      users: await Promise.all(users.map((user) => toUserListItem(app, user))),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/users/export', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = exportUsersQuerySchema.parse(request.query)
    const where = buildUserWhere(query)
    const exportBatchNo = generateUserExportBatchNo()

    const users = await app.prisma.account.findMany({
      where,
      include: userInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.pageSize
    })
    const rows = await Promise.all(
      users.map(async (user) => {
        const summary = await getUserSummary(app, user.id)
        const risk = toUserRiskPayload(user)

        return {
          id: user.id,
          phone: user.phone,
          nickname: user.nickname,
          userType: user.userType,
          status: user.status,
          riskLevel: risk.riskLevel,
          riskTagsText: risk.riskTags.join(','),
          riskRemark: risk.riskRemark ?? '',
          balance: centsToYuan(user.balance),
          memberTagName: user.memberTagName ?? '',
          memberEndsAt: toIsoString(user.memberEndsAt) ?? '',
          inviteCode: user.inviteCode ?? '',
          driverLicenseStatus: user.driverLicense?.status ?? 'missing',
          orderCount: summary.orderCount,
          couponCount: summary.couponCount,
          contactCount: summary.contactCount,
          walletTransactionCount: summary.walletTransactionCount,
          walletWithdrawalCount: summary.walletWithdrawalCount,
          hostingVehicleCount: summary.hostingVehicleCount,
          crowdfundingSubscriptionCount: summary.crowdfundingSubscriptionCount,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString()
        }
      })
    )
    const statuses = rows.reduce<Record<string, number>>((counts, row) => {
      counts[row.status] = (counts[row.status] ?? 0) + 1
      return counts
    }, {})
    const riskLevels = rows.reduce<Record<string, number>>((counts, row) => {
      counts[row.riskLevel] = (counts[row.riskLevel] ?? 0) + 1
      return counts
    }, {})

    await createAdminAuditLog(app, {
      module: 'users',
      action: 'users.export',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'account_export',
      targetId: exportBatchNo,
      reason: 'user export',
      metadata: {
        filters: {
          keyword: query.keyword,
          userType: query.userType,
          status: query.status,
          riskLevel: query.riskLevel
        },
        total: rows.length
      } as Prisma.InputJsonValue
    })

    return success({
      exportBatchNo,
      generatedAt: new Date().toISOString(),
      summary: {
        total: rows.length,
        statuses,
        riskLevels
      },
      rows,
      csvText: buildUserExportCsv(rows)
    })
  })

  app.get('/v1/users/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const user = await findUserOrThrow(app, id)

    const [contacts, recentOrders, walletSummary, walletFreezeLedgers, coupons, hostingBindings, crowdfundingSubscriptions] = await Promise.all([
      app.prisma.contact.findMany({
        where: { accountId: id },
        orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
        take: 10
      }),
      app.prisma.order.findMany({
        where: { accountId: id },
        include: {
          vehicle: true,
          pickupStore: true,
          returnStore: true
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 10
      }),
      Promise.all([
        getWalletAvailability(app.prisma, id),
        app.prisma.walletTransaction.aggregate({
          where: { accountId: id, type: 'INCOME', status: 'success' },
          _sum: { amount: true }
        }),
        app.prisma.walletTransaction.aggregate({
          where: { accountId: id, type: 'EXPENSE' },
          _sum: { amount: true }
        })
      ]),
      app.prisma.walletFreezeLedger.findMany({
        where: { accountId: id },
        include: walletFreezeLedgerInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 10
      }),
      app.prisma.userCoupon.findMany({
        where: { accountId: id },
        include: { coupon: true },
        orderBy: [{ claimedAt: 'desc' }, { id: 'desc' }],
        take: 10
      }),
      app.prisma.hostingVehicleBinding.findMany({
        where: { accountId: id },
        include: { vehicle: true },
        orderBy: [{ createdAt: 'desc' }],
        take: 10
      }),
      app.prisma.crowdfundingSubscription.findMany({
        where: { accountId: id },
        include: { project: true },
        orderBy: [{ createdAt: 'desc' }],
        take: 10
      })
    ])

    return success({
      ...(await toUserListItem(app, user)),
      contacts: contacts.map(toContactPrivacyPayload),
      recentOrders: recentOrders.map((order) => ({
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
        vehicleId: order.vehicleId,
        vehicleName: order.vehicle.name,
        pickupStoreName: order.pickupStore.name,
        returnStoreName: order.returnStore.name,
        actualAmount: centsToYuan(order.actualAmount),
        pickupTime: order.pickupTime.toISOString(),
        returnTime: order.returnTime.toISOString(),
        createdAt: order.createdAt.toISOString()
      })),
      wallet: {
        balance: centsToYuan(walletSummary[0]?.balance ?? user.balance),
        frozenAmount: centsToYuan(walletSummary[0]?.frozenAmount ?? 0),
        manualFrozenAmount: centsToYuan(walletSummary[0]?.manualFrozenAmount ?? 0),
        availableBalance: centsToYuan(walletSummary[0]?.availableBalance ?? user.balance),
        totalIncome: centsToYuan(walletSummary[1]._sum.amount ?? 0),
        totalExpense: centsToYuan(walletSummary[2]._sum.amount ?? 0)
      },
      walletFreezeLedgers: walletFreezeLedgers.map(toWalletFreezeLedgerPayload),
      ...(await getUserAssetAggregation(app, user)),
      coupons: coupons.map((userCoupon) => ({
        id: userCoupon.id,
        couponId: userCoupon.couponId,
        couponName: userCoupon.coupon.name,
        status: userCoupon.status,
        claimedAt: userCoupon.claimedAt.toISOString(),
        usedAt: toIsoString(userCoupon.usedAt),
        orderNo: userCoupon.orderNo
      })),
      hostingBindings: hostingBindings.map((binding) => ({
        id: binding.id,
        vehicleId: binding.vehicleId,
        vehicleName: binding.vehicle.name,
        status: binding.status,
        sourceType: binding.sourceType,
        plateNumber: binding.plateNumber,
        insuranceStatus: binding.insuranceStatus,
        nextMaintenanceAt: toIsoString(binding.nextMaintenanceAt)
      })),
      crowdfundingSubscriptions: crowdfundingSubscriptions.map((subscription) => ({
        id: subscription.id,
        projectId: subscription.projectId,
        projectName: subscription.project.title,
        projectStatus: subscription.project.status,
        shareCount: subscription.shareCount,
        amount: centsToYuan(subscription.amount),
        createdAt: subscription.createdAt.toISOString()
      }))
    })
  })

  app.patch('/v1/users/:id/invite-relation', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateInviteRelationSchema.parse(request.body)
    const referrerAccountId = body.referrerAccountId?.trim() || null
    const inviteCode = body.inviteCode?.trim() || null

    const updated = await app.prisma.$transaction(async (tx) => {
      const user = await tx.account.findUnique({
        where: { id }
      })

      if (!user) {
        throw createHttpError(404, 'user not found')
      }

      const before = toInviteRelationPayload(user)
      const now = new Date()
      let data: Prisma.AccountUncheckedUpdateInput

      if (body.action === 'rebind') {
        if (!referrerAccountId && !inviteCode) {
          throw createHttpError(400, 'rebind requires referrerAccountId or inviteCode')
        }

        const referrer = referrerAccountId
          ? await tx.account.findUnique({ where: { id: referrerAccountId } })
          : await tx.account.findFirst({ where: { inviteCode } })

        if (!referrer) {
          throw createHttpError(404, 'referrer account not found')
        }
        if (referrer.id === id) {
          throw createHttpError(400, 'cannot bind self invite relation')
        }

        data = {
          referredById: referrer.id,
          referredAt: now,
          inviteRelationStatus: 'active',
          inviteRelationRemark: body.reason,
          inviteRelationUpdatedAt: now,
          inviteRelationUpdatedById: request.user.sub
        }
      } else {
        if (!user.referredById) {
          throw createHttpError(409, 'invite relation has no referrer')
        }

        data = {
          inviteRelationStatus: body.action === 'restore' ? 'active' : body.action === 'freeze' ? 'frozen' : 'cleared',
          inviteRelationRemark: body.reason,
          inviteRelationUpdatedAt: now,
          inviteRelationUpdatedById: request.user.sub
        }
      }

      const account = await tx.account.update({
        where: { id },
        data
      })
      const after = toInviteRelationPayload(account)

      await tx.adminAuditLog.create({
        data: {
          module: 'users',
          action: 'users.invite_relation.update',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'account',
          targetId: id,
          reason: body.reason,
          before: before as Prisma.InputJsonValue,
          after: after as Prisma.InputJsonValue,
          metadata: {
            action: body.action,
            referrerAccountId,
            inviteCode
          } as Prisma.InputJsonValue
        }
      })

      return account
    })

    return success({
      ...toInviteRelationPayload(updated),
      reason: body.reason,
      updatedAt: updated.updatedAt.toISOString()
    })
  })

  app.post('/v1/users/:id/wallet-freezes', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createWalletFreezeSchema.parse(request.body)
    await findUserOrThrow(app, id)

    const amount = yuanToCents(body.amount)
    const freeze = await app.prisma.$transaction(async (tx) => {
      const availability = await getWalletAvailability(tx, id)
      if (!availability) {
        throw createHttpError(404, 'user not found')
      }
      if (availability.availableBalance < amount) {
        throw createHttpError(409, 'wallet freeze amount exceeds available balance')
      }

      const created = await tx.walletFreezeLedger.create({
        data: {
          freezeNo: generateWalletFreezeNo(),
          accountId: id,
          freezeType: body.freezeType,
          status: 'active',
          amount,
          remainingAmount: amount,
          deductedAmount: 0,
          releasedAmount: 0,
          reason: body.reason,
          relatedType: body.relatedType ?? null,
          relatedId: body.relatedId ?? null,
          operatedAt: new Date(),
          operatedById: request.user.sub
        },
        include: walletFreezeLedgerInclude
      })
      const payload = toWalletFreezeLedgerPayload(created)

      await tx.adminAuditLog.create({
        data: {
          module: 'users',
          action: 'users.wallet_freeze.create',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'wallet_freeze_ledger',
          targetId: created.id,
          reason: body.reason,
          after: payload as Prisma.InputJsonValue,
          metadata: {
            accountId: id,
            freezeType: body.freezeType,
            relatedType: body.relatedType,
            relatedId: body.relatedId
          } as Prisma.InputJsonValue
        }
      })

      return created
    })

    return success(toWalletFreezeLedgerPayload(freeze))
  })

  app.post('/v1/users/:id/wallet-freezes/:freezeId/release', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id, freezeId } = request.params as { id: string; freezeId: string }
    const body = walletFreezeActionSchema.parse(request.body)
    await findUserOrThrow(app, id)

    const freeze = await app.prisma.$transaction(async (tx) => {
      const existing = await tx.walletFreezeLedger.findFirst({
        where: {
          id: freezeId,
          accountId: id
        },
        include: walletFreezeLedgerInclude
      })

      if (!existing) {
        throw createHttpError(404, 'wallet freeze ledger not found')
      }
      if (existing.status !== 'active') {
        throw createHttpError(409, 'wallet freeze ledger is not active')
      }

      const before = toWalletFreezeLedgerPayload(existing)
      const updated = await tx.walletFreezeLedger.update({
        where: { id: freezeId },
        data: {
          status: 'released',
          remainingAmount: 0,
          releasedAmount: existing.remainingAmount,
          releaseReason: body.reason,
          operatedAt: new Date(),
          operatedById: request.user.sub
        },
        include: walletFreezeLedgerInclude
      })
      const after = toWalletFreezeLedgerPayload(updated)

      await tx.adminAuditLog.create({
        data: {
          module: 'users',
          action: 'users.wallet_freeze.release',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'wallet_freeze_ledger',
          targetId: updated.id,
          reason: body.reason,
          before: before as Prisma.InputJsonValue,
          after: after as Prisma.InputJsonValue,
          metadata: {
            accountId: id,
            releasedAmount: after.releasedAmount
          } as Prisma.InputJsonValue
        }
      })

      return updated
    })

    return success(toWalletFreezeLedgerPayload(freeze))
  })

  app.post('/v1/users/:id/wallet-freezes/:freezeId/deduct', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id, freezeId } = request.params as { id: string; freezeId: string }
    const body = walletFreezeActionSchema.parse(request.body)
    await findUserOrThrow(app, id)

    const result = await app.prisma.$transaction(async (tx) => {
      const existing = await tx.walletFreezeLedger.findFirst({
        where: {
          id: freezeId,
          accountId: id
        },
        include: walletFreezeLedgerInclude
      })

      if (!existing) {
        throw createHttpError(404, 'wallet freeze ledger not found')
      }
      if (existing.status !== 'active') {
        throw createHttpError(409, 'wallet freeze ledger is not active')
      }

      const account = await tx.account.findUnique({
        where: { id },
        select: {
          balance: true
        }
      })

      if (!account) {
        throw createHttpError(404, 'user not found')
      }
      if (account.balance < existing.remainingAmount) {
        throw createHttpError(409, 'wallet balance is lower than freeze amount')
      }

      const before = toWalletFreezeLedgerPayload(existing)
      const balanceAfter = account.balance - existing.remainingAmount

      await tx.account.update({
        where: { id },
        data: {
          balance: {
            decrement: existing.remainingAmount
          }
        }
      })

      const updated = await tx.walletFreezeLedger.update({
        where: { id: freezeId },
        data: {
          status: 'deducted',
          remainingAmount: 0,
          deductedAmount: existing.remainingAmount,
          deductReason: body.reason,
          operatedAt: new Date(),
          operatedById: request.user.sub
        },
        include: walletFreezeLedgerInclude
      })

      const transaction = await createWalletTransaction(tx, {
        accountId: id,
        type: 'EXPENSE',
        source: 'WALLET_FREEZE_DEDUCTION',
        status: 'success',
        amount: existing.remainingAmount,
        balanceAfter,
        description: `Wallet freeze deduction ${updated.freezeNo}`,
        relatedType: 'wallet_freeze_ledger',
        relatedId: updated.id
      })
      const after = toWalletFreezeLedgerPayload(updated)

      await tx.adminAuditLog.create({
        data: {
          module: 'users',
          action: 'users.wallet_freeze.deduct',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'wallet_freeze_ledger',
          targetId: updated.id,
          reason: body.reason,
          before: before as Prisma.InputJsonValue,
          after: after as Prisma.InputJsonValue,
          metadata: {
            accountId: id,
            deductedAmount: after.deductedAmount,
            walletTransactionId: transaction.id
          } as Prisma.InputJsonValue
        }
      })

      return {
        freeze: updated,
        walletTransaction: transaction
      }
    })

    return success({
      ...toWalletFreezeLedgerPayload(result.freeze),
      walletTransaction: toWalletTransactionPayload(result.walletTransaction)
    })
  })

  app.post('/v1/users/:id/driver-license/review', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = reviewDriverLicenseSchema.parse(request.body)
    await findUserOrThrow(app, id)

    const license = await app.prisma.driverLicense.findUnique({
      where: { accountId: id }
    })

    if (!license) {
      throw createHttpError(404, 'driver license not found')
    }

    const status = body.action === 'approve' ? 'approved' : 'rejected'
    const updated = await app.prisma.driverLicense.update({
      where: { accountId: id },
      data: { status }
    })
    const payload = toDriverLicensePayload(updated)

    await createAdminAuditLog(app, {
      module: 'users',
      action: 'users.driver_license.review',
      actorId: request.user.sub,
      targetType: 'driver_license',
      targetId: id,
      reason: body.remark,
      before: toDriverLicensePayload(license) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: { action: body.action } as Prisma.InputJsonValue
    })

    return success({
      accountId: id,
      action: body.action,
      remark: body.remark ?? null,
      driverLicense: payload
    })
  })

  app.patch('/v1/users/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateAccountStatusSchema.parse(request.body)
    const user = await findUserOrThrow(app, id)

    const updated = await app.prisma.account.update({
      where: { id },
      data: {
        status: body.status
      }
    })

    await createAdminAuditLog(app, {
      module: 'users',
      action: 'users.account.status.update',
      actorId: request.user.sub,
      targetType: 'account',
      targetId: id,
      reason: body.reason,
      before: { status: user.status } as Prisma.InputJsonValue,
      after: { status: updated.status } as Prisma.InputJsonValue,
      metadata: { userType: updated.userType } as Prisma.InputJsonValue
    })

    return success({
      id: updated.id,
      phone: updated.phone,
      userType: updated.userType,
      status: updated.status,
      reason: body.reason ?? null,
      updatedAt: updated.updatedAt.toISOString()
    })
  })

  app.patch('/v1/users/:id/risk', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateAccountRiskSchema.parse(request.body)
    const user = await findUserOrThrow(app, id)
    const before = toUserRiskPayload(user)
    const riskTags = normalizeRiskTags(body.riskTags)
    const riskRemark = body.riskRemark?.trim() || null
    const isBlockingOrderCreation = body.riskLevel === 'blocked' && before.riskLevel !== 'blocked'

    if (isBlockingOrderCreation) {
      await ensureAdminActionPermission(app, request, 'users.risk.block')
      if (body.secondConfirmText !== USER_RISK_BLOCK_SECOND_CONFIRM_TEXT) {
        throw createHttpError(400, 'user risk block second confirmation mismatch')
      }
    }

    const updated = await app.prisma.account.update({
      where: { id },
      data: {
        riskLevel: body.riskLevel,
        riskTags,
        riskRemark,
        riskUpdatedAt: new Date(),
        riskUpdatedById: request.user.sub
      },
      include: userInclude
    })
    const after = toUserRiskPayload(updated)

    await createAdminAuditLog(app, {
      module: 'users',
      action: 'users.risk.update',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'account',
      targetId: id,
      reason: body.reason,
      before: before as Prisma.InputJsonValue,
      after: after as Prisma.InputJsonValue,
      metadata: {
        userType: updated.userType,
        highRiskSecondConfirm: isBlockingOrderCreation,
        secondConfirmText: isBlockingOrderCreation ? body.secondConfirmText : undefined
      } as Prisma.InputJsonValue
    })

    return success({
      id: updated.id,
      phone: updated.phone,
      userType: updated.userType,
      ...after,
      reason: body.reason,
      updatedAt: updated.updatedAt.toISOString()
    })
  })
}
