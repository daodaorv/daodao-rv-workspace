import { mkdir, writeFile } from 'node:fs/promises'
import { readExcludedCommissionFees } from '../../services/commission-fee-snapshot.js'
import path from 'node:path'
import { deflateSync } from 'node:zlib'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { success } from '../../lib/response.js'
import { createHttpError } from '../admin-helpers.js'
import { settleRegistrationInviteReward } from '../../services/invite-reward-service.js'
import { resolveActiveCommissionPlan } from '../../services/commission-plan-service.js'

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
  productId: z.union([z.string().trim().min(1), z.number().int().positive()]),
  estimatedPrice: z.coerce.number().positive()
})

const miniProgramCodeSchema = z.object({
  scene: z.string().trim().min(1).max(32),
  page: z.string().trim().min(1).default('/pages/index/index'),
  width: z.coerce.number().int().min(80).max(1280).default(200)
})

const sharePosterSchema = z.object({
  scene: z.enum(shareScenes),
  businessId: z.string().trim().min(1),
  page: z.string().trim().min(1).default('/pages/index/index'),
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).optional(),
  imageUrl: z.string().trim().url().optional(),
  price: z.string().trim().max(40).optional(),
  width: z.coerce.number().int().min(320).max(1280).default(750)
})

const shareRankingQuerySchema = paginationSchema.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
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

const pngCrcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  }
  return value >>> 0
})

function crc32(buffer: Buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc = pngCrcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer) {
  const typeBuffer = Buffer.from(type, 'ascii')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function createGeneratedPng(width: number, height: number, seed: string) {
  const normalizedWidth = Math.max(80, Math.min(width, 1280))
  const normalizedHeight = Math.max(80, Math.min(height, 1800))
  const rawRows: Buffer[] = []
  const hash = Array.from(seed).reduce((sum, char) => sum + char.charCodeAt(0), 0)

  for (let y = 0; y < normalizedHeight; y += 1) {
    const row = Buffer.alloc(1 + normalizedWidth * 4)
    row[0] = 0
    for (let x = 0; x < normalizedWidth; x += 1) {
      const offset = 1 + x * 4
      const stripe = Math.floor((x + y + hash) / 36) % 2
      const highlight = x > normalizedWidth * 0.12 && x < normalizedWidth * 0.88 && y > normalizedHeight * 0.68 && y < normalizedHeight * 0.83
      row[offset] = highlight ? 255 : stripe ? 255 : 255
      row[offset + 1] = highlight ? 184 : stripe ? 178 : 159
      row[offset + 2] = highlight ? 77 : stripe ? 77 : 41
      row[offset + 3] = 255
    }
    rawRows.push(row)
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(normalizedWidth, 0)
  header.writeUInt32BE(normalizedHeight, 4)
  header[8] = 8
  header[9] = 6
  header[10] = 0
  header[11] = 0
  header[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.concat(rawRows))),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function safeFileToken(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'share'
}

async function writeGeneratedPng(filename: string, width: number, height: number, seed: string) {
  const directory = path.resolve(env.UPLOAD_BASE_DIR, 'generated')
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, filename), createGeneratedPng(width, height, seed))
  return `${env.PUBLIC_BASE_URL}/uploads/generated/${filename}`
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

  app.get('/v1/commission/my-earnings', { preHandler: [app.authenticate] }, async (request) => {
    const query = z.object({
      status: z.string().trim().optional(),
      partyRole: z.string().trim().optional(),
      businessType: z.string().trim().min(1).max(40).optional(),
      from: z.string().trim().optional(),
      to: z.string().trim().optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(20)
    }).parse(request.query)
    if (query.partyRole && !['partner', 'supplier', 'vehicle_source', 'distributor', 'store', 'service_provider', 'user'].includes(query.partyRole)) throw createHttpError(400, '收益身份无效')
    const from = query.from ? new Date(query.from) : undefined
    const to = query.to ? new Date(query.to) : undefined
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw createHttpError(400, '收益账期日期格式无效')
    if (from && to && from > to) throw createHttpError(400, '收益账期起止日期无效')
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { accountId: request.user.sub }, select: { id: true } })
    const partyIds = partner ? [request.user.sub, partner.id] : [request.user.sub]
    const businessPlans = query.businessType
      ? await app.prisma.commissionPlan.findMany({ where: { businessType: query.businessType }, select: { id: true } })
      : null
    const where = {
      partyId: { in: partyIds },
      ...(query.partyRole ? { partyRole: query.partyRole } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(businessPlans ? { planId: { in: businessPlans.map(plan => plan.id) } } : {}),
      ...((from || to) ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {})
    }
    const [items, total, aggregate, withdrawals, walletTransactions] = await Promise.all([
      app.prisma.commissionAllocation.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.commissionAllocation.count({ where }),
      app.prisma.commissionAllocation.aggregate({ where, _sum: { amountCents: true, adjustmentCents: true } }),
      app.prisma.walletWithdrawal.findMany({ where: { accountId: request.user.sub }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20, select: { id: true, withdrawalNo: true, amount: true, accountType: true, status: true, reviewRemark: true, reviewedAt: true, createdAt: true } }),
      app.prisma.walletTransaction.findMany({ where: { accountId: request.user.sub, relatedType: 'commission_allocation', type: 'INCOME', status: 'success' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20, select: { id: true, amount: true, balanceAfter: true, relatedId: true, createdAt: true } })
    ])
    const planIds = [...new Set(items.map(item => item.planId))]
    const allocationIds = items.map(item => item.id)
    const [plans, adjustments] = await Promise.all([
      app.prisma.commissionPlan.findMany({ where: { id: { in: planIds } }, select: { id: true, businessType: true, version: true, settlementCycle: true, refundAdjustmentRule: true } }),
      app.prisma.commissionAdjustment.findMany({ where: { allocationId: { in: allocationIds }, status: { in: ['pending', 'approved'] } }, orderBy: { createdAt: 'desc' }, select: { id: true, allocationId: true, kind: true, amountCents: true, reason: true, status: true, createdAt: true } })
    ])
    const planMap = new Map(plans.map(plan => [plan.id, plan]))
    const adjustmentMap = new Map<string, typeof adjustments>()
    for (const adjustment of adjustments) {
      const current = adjustmentMap.get(adjustment.allocationId) ?? []
      current.push(adjustment)
      adjustmentMap.set(adjustment.allocationId, current)
    }
    return success({
      items: items.map(item => {
        const plan = planMap.get(item.planId)
        const fees = readExcludedCommissionFees(item.feeSnapshot)
        return {
          id: item.id,
          orderId: item.orderId,
          orderNo: item.orderNo,
          partyRole: item.partyRole,
          amountCents: item.amountCents,
          adjustmentCents: item.adjustmentCents,
          payableCents: Math.max(0, item.amountCents - item.adjustmentCents),
          status: item.status,
          businessType: plan?.businessType ?? null,
          planVersion: plan?.version ?? item.planVersion,
          settlementCycle: plan?.settlementCycle ?? null,
          refundAdjustmentRule: plan?.refundAdjustmentRule ?? null,
          excludedCents: fees.reduce((sum, fee) => sum + fee.amountCents, 0),
          excludedItems: fees,
          adjustments: (adjustmentMap.get(item.id) ?? []).map(adjustment => ({ ...adjustment, createdAt: adjustment.createdAt.toISOString() })),
          settledAt: item.settledAt?.toISOString() ?? null,
          createdAt: item.createdAt.toISOString()
        }
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
      summary: { amountCents: aggregate._sum.amountCents ?? 0, adjustmentCents: aggregate._sum.adjustmentCents ?? 0, payableCents: (aggregate._sum.amountCents ?? 0) - (aggregate._sum.adjustmentCents ?? 0) },
      settlements: walletTransactions.map(transaction => ({ id: transaction.id, allocationId: transaction.relatedId, amountCents: transaction.amount, balanceAfterCents: transaction.balanceAfter, createdAt: transaction.createdAt.toISOString() })),
      withdrawals: withdrawals.map(withdrawal => ({ id: withdrawal.id, withdrawalNo: withdrawal.withdrawalNo, amountCents: withdrawal.amount, accountType: withdrawal.accountType, status: withdrawal.status, reviewRemark: withdrawal.reviewRemark, reviewedAt: withdrawal.reviewedAt?.toISOString() ?? null, createdAt: withdrawal.createdAt.toISOString() }))
    })
  })

  app.get('/v1/commission/my-settlement-batches', { preHandler: [app.authenticate] }, async request => {
    const query = z.object({ partyRole: z.string().trim().optional(), status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    if (query.partyRole && !['partner', 'supplier', 'vehicle_source', 'distributor', 'store', 'service_provider', 'user'].includes(query.partyRole)) throw createHttpError(400, '收益身份无效')
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { accountId: request.user.sub }, select: { id: true, status: true } })
    if (!partner || partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
    const where = { partyId: { in: [request.user.sub, partner.id] }, ...(query.partyRole ? { partyRole: query.partyRole } : {}), ...(query.status ? { status: query.status } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.commissionSettlementBatch.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, select: { id: true, statementNo: true, partyRole: true, periodFrom: true, periodTo: true, totalCents: true, status: true, paymentReference: true, paidAt: true, createdAt: true, _count: { select: { allocations: true } } } }),
      app.prisma.commissionSettlementBatch.count({ where })
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/commission/my-settlement-batches/:id', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { accountId: request.user.sub }, select: { id: true, status: true } })
    if (!partner || partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
    const batch = await app.prisma.commissionSettlementBatch.findFirst({ where: { id, partyId: { in: [request.user.sub, partner.id] } }, select: { id: true, statementNo: true, partyRole: true, periodFrom: true, periodTo: true, totalCents: true, status: true, paymentReference: true, paidAt: true, createdAt: true, allocations: { select: { id: true, orderId: true, orderNo: true, partyRole: true, amountCents: true, adjustmentCents: true, status: true, settledAt: true, createdAt: true } } } })
    if (!batch) throw createHttpError(404, '结算单不存在')
    return success(batch)
  })

  app.get('/v1/commission/my-earnings/export', { preHandler: [app.authenticate] }, async (request, reply) => {
    const query = z.object({
      status: z.string().trim().optional(),
      partyRole: z.string().trim().optional(),
      businessType: z.string().trim().min(1).max(40).optional(),
      from: z.string().trim().optional(),
      to: z.string().trim().optional()
    }).parse(request.query)
    if (query.partyRole && !['partner', 'supplier', 'vehicle_source', 'distributor', 'store', 'service_provider', 'user'].includes(query.partyRole)) throw createHttpError(400, '收益身份无效')
    const from = query.from ? new Date(query.from) : undefined
    const to = query.to ? new Date(query.to) : undefined
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw createHttpError(400, '收益账期日期格式无效')
    if (from && to && from > to) throw createHttpError(400, '收益账期起止日期无效')
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { accountId: request.user.sub }, select: { id: true, status: true } })
    if (!partner || partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
    const businessPlans = query.businessType
      ? await app.prisma.commissionPlan.findMany({ where: { businessType: query.businessType }, select: { id: true } })
      : null
    const where = {
      partyId: { in: [request.user.sub, partner.id] },
      ...(query.partyRole ? { partyRole: query.partyRole } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(businessPlans ? { planId: { in: businessPlans.map(plan => plan.id) } } : {}),
      ...((from || to) ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {})
    }
    const total = await app.prisma.commissionAllocation.count({ where })
    if (total > 10000) throw createHttpError(413, '导出结果超过单次上限，请缩小账期或业务线范围后重试')
    const items = await app.prisma.commissionAllocation.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 10000 })
    const plans = await app.prisma.commissionPlan.findMany({ where: { id: { in: [...new Set(items.map(item => item.planId))] } }, select: { id: true, businessType: true } })
    const businessTypes = new Map(plans.map(plan => [plan.id, plan.businessType]))
    const cell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const rows = [['订单号', '业务线', '身份', '分润金额（元）', '退款调整（元）', '可结算（元）', '状态', '创建时间', '结算时间'], ...items.map(item => [item.orderNo ?? item.orderId, businessTypes.get(item.planId) ?? '', item.partyRole, (item.amountCents / 100).toFixed(2), (item.adjustmentCents / 100).toFixed(2), (Math.max(0, item.amountCents - item.adjustmentCents) / 100).toFixed(2), item.status, item.createdAt.toISOString(), item.settledAt?.toISOString() ?? ''])]
    const csv = `\uFEFF${rows.map(row => row.map(cell).join(',')).join('\r\n')}`
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="commission-earnings-${new Date().toISOString().slice(0, 10)}.csv"`).send(csv)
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

  app.get('/v1/share/rankings', { preHandler: [app.authenticate] }, async (request) => {
    const query = shareRankingQuerySchema.parse(request.query)
    const grouped = await app.prisma.shareRecord.groupBy({
      by: ['accountId'],
      _count: { _all: true },
      _sum: {
        viewCount: true,
        conversionCount: true
      }
    })

    const accountIds = grouped.map((item) => item.accountId)
    const accounts = await app.prisma.account.findMany({
      where: { id: { in: accountIds } },
      select: {
        id: true,
        nickname: true,
        avatarAsset: { select: { url: true } }
      }
    })
    const accountMap = new Map(accounts.map((account) => [account.id, account]))

    const ranked = grouped
      .map((item) => ({
        userId: item.accountId,
        username: accountMap.get(item.accountId)?.nickname ?? '分享用户',
        avatar: accountMap.get(item.accountId)?.avatarAsset?.url ?? '',
        shareCount: item._count._all,
        viewCount: item._sum.viewCount ?? 0,
        conversionCount: item._sum.conversionCount ?? 0
      }))
      .sort((left, right) =>
        right.shareCount - left.shareCount ||
        right.conversionCount - left.conversionCount ||
        right.viewCount - left.viewCount ||
        left.userId.localeCompare(right.userId)
      )
      .map((item, index) => ({
        rank: index + 1,
        ...item
      }))

    const skip = (query.page - 1) * query.pageSize
    const list = ranked.slice(skip, skip + query.pageSize)
    const myRank = ranked.find((item) => item.userId === request.user.sub)?.rank ?? null

    return success({
      list,
      myRank,
      total: ranked.length,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: skip + list.length < ranked.length
    })
  })

  app.post('/v1/share/commission/preview', { preHandler: [app.authenticate] }, async (request) => {
    const body = commissionPreviewSchema.parse(request.body)
    const productType = body.productType.toLowerCase()
    const businessType = productType === 'vehicle' || productType === 'vehicle_rental' ? 'vehicle_rental' : productType
    const resourceType = businessType === 'vehicle_rental' ? 'vehicle' : businessType
    const plan = await resolveActiveCommissionPlan(app.prisma, businessType, [{ id: 'preview', feeType: 'rental', name: '预估订单', amountCents: Math.round(body.estimatedPrice * 100) }], resourceType, String(body.productId))
    const snapshot = (plan?.feeSnapshot ?? []) as Array<{ amountCents: number; excludeFromCommission?: boolean }>
    const distributableCents = snapshot.filter(item => !item.excludeFromCommission).reduce((sum, item) => sum + item.amountCents, 0)
    const currentPlan = plan ? await app.prisma.commissionPlan.findUnique({ where: { id: plan.planId }, select: { participants: true } }) : null
    const participants = Array.isArray(currentPlan?.participants) ? currentPlan.participants as Array<{ role?: string; basisPoints?: number }> : []
    const rewardBasisPoints = participants.filter(item => item.role !== 'platform').reduce((sum, item) => sum + (typeof item.basisPoints === 'number' ? item.basisPoints : 0), 0)
    const totalEstimate = plan ? roundCurrency(distributableCents / 100 * rewardBasisPoints / 10000) : 0

    return success({
      productType,
      productId: body.productId,
      estimatedPrice: roundCurrency(body.estimatedPrice),
      totalEstimate,
      isPlusReward: false,
      plusRewardAmount: 0,
      configured: Boolean(plan)
    })
  })

  app.post('/v1/share/mini-program-code', { preHandler: [app.authenticate] }, async (request) => {
    const body = miniProgramCodeSchema.parse(request.body)
    const safeScene = safeFileToken(body.scene)
    const safePage = encodeURIComponent(body.page)
    const url = await writeGeneratedPng(`mini-program-code-${safeScene}.png`, body.width, body.width, `${body.scene}:${body.page}`)

    return success({ url: `${url}?page=${safePage}&width=${body.width}` })
  })

  app.post('/v1/share/poster', { preHandler: [app.authenticate] }, async (request) => {
    const body = sharePosterSchema.parse(request.body)
    const token = `${safeFileToken(body.scene)}-${safeFileToken(body.businessId)}`
    const miniProgramCodeUrl = await writeGeneratedPng(
      `mini-program-code-${token}.png`,
      240,
      240,
      `${body.scene}:${body.businessId}:${body.page}`
    )
    const posterUrl = await writeGeneratedPng(
      `share-poster-${token}.png`,
      body.width,
      Math.round(body.width * 1.778),
      `${body.title}:${body.subtitle ?? ''}:${body.price ?? ''}:${body.imageUrl ?? ''}`
    )

    return success({
      url: posterUrl,
      posterUrl,
      miniProgramCodeUrl,
      scene: body.scene,
      businessId: body.businessId,
      page: body.page,
      title: body.title,
      subtitle: body.subtitle,
      price: body.price
    })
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
        where: {
          referredById: request.user.sub,
          inviteRelationStatus: 'active'
        },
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

    const activeInvitedAccountIds = new Set(invitedAccounts.map((item) => item.id))
    const activeRewardLedger = rewardLedger.filter((item) => activeInvitedAccountIds.has(item.invitedAccountId))
    const firstOrderCompletedIds = new Set(
      activeRewardLedger.filter((item) => item.rewardSource === 'first_order_completed').map((item) => item.invitedAccountId)
    )
    const totalRewards = activeRewardLedger.reduce((sum, item) => sum + item.rewardAmount, 0)

    return success({
      totalInvites: invitedAccounts.length,
      successfulRegistrations: activeRewardLedger.filter((item) => item.rewardSource === 'register').length,
      completedFirstOrders: firstOrderCompletedIds.size,
      totalRewards: roundCurrency(totalRewards / 100),
      inviteCode
    })
  })

  app.get('/v1/invite/records', { preHandler: [app.authenticate] }, async (request) => {
    const query = paginationSchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const activeInviteWhere = {
      referredById: request.user.sub,
      inviteRelationStatus: 'active'
    }
    const total = await app.prisma.account.count({ where: activeInviteWhere })
    const accounts = await app.prisma.account.findMany({
      where: activeInviteWhere,
      orderBy: { createdAt: 'desc' },
      skip,
      take: query.pageSize,
      select: {
        id: true,
        nickname: true,
        avatarAsset: { select: { url: true } },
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
          avatar: account.avatarAsset?.url ?? '',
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
        avatarAsset: { select: { url: true } }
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
          referredAt: now,
          inviteRelationStatus: 'active',
          inviteRelationRemark: null,
          inviteRelationUpdatedAt: null,
          inviteRelationUpdatedById: null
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
