import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { getCouponApplicableProducts } from '../services/coupon-service.js'

const listCouponsQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  category: z.string().trim().optional(),
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const couponLifecycleStatuses = ['draft', 'pending', 'active', 'inactive', 'paused', 'expired', 'archived', 'voided'] as const

const updateCouponStatusSchema = z.object({
  status: z.enum(couponLifecycleStatuses),
  previousStatus: z.enum(couponLifecycleStatuses).optional(),
  reason: z.string().trim().max(200).optional()
})

const copyCouponSchema = z.object({
  reason: z.string().trim().max(200).optional()
})

const createCouponSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(120),
  type: z.string().trim().min(1).max(40),
  couponKind: z.enum(['amount_discount', 'daily_rental_day']).default('amount_discount'),
  unit: z.enum(['amount', 'day']).default('amount'),
  quantity: z.coerce.number().int().positive().default(1),
  amount: z.coerce.number().int().nonnegative(),
  minAmount: z.coerce.number().int().nonnegative().default(0),
  scope: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).optional(),
  stackRule: z.string().trim().max(300).optional(),
  specialLimit: z.string().trim().max(300).optional(),
  price: z.coerce.number().int().nonnegative().default(0),
  stock: z.coerce.number().int().nonnegative().default(0),
  limitPerUser: z.coerce.number().int().positive().default(1),
  validFrom: z.string().datetime().optional(),
  validTo: z.string().datetime().optional(),
  badge: z.string().trim().max(40).optional(),
  isNew: z.boolean().default(false),
  isVip: z.boolean().default(false),
  isHot: z.boolean().default(false),
  categoryCode: z.string().trim().min(1).max(40),
  categoryName: z.string().trim().min(1).max(80),
  applicableProducts: z.array(z.string().trim().min(1).max(80)).max(50).default([])
})

const previewCouponQuerySchema = z.object({
  accountId: z.string().trim().optional(),
  orderAmount: z.coerce.number().min(0).default(0),
  productType: z.string().trim().optional(),
  cityCode: z.string().trim().optional(),
  memberLevel: z.string().trim().optional()
})

const couponInclude = {
  _count: {
    select: {
      userCoupons: true
    }
  }
} satisfies Prisma.CouponInclude

type CouponWithCounts = Prisma.CouponGetPayload<{
  include: typeof couponInclude
}>

type CouponLifecycleStatus = typeof couponLifecycleStatuses[number]

function toCouponJsonInput(value: Prisma.JsonValue): Prisma.InputJsonValue {
  return value === null ? [] : value as Prisma.InputJsonValue
}

function buildCopiedCouponName(name: string) {
  const normalized = name.trim() || '优惠券'
  return normalized.endsWith('（副本）') ? normalized : `${normalized}（副本）`
}
const couponStatusText: Record<CouponLifecycleStatus, string> = {
  draft: '草稿',
  pending: '待发布',
  active: '已发布',
  inactive: '已停用',
  paused: '已暂停',
  expired: '已过期',
  archived: '已归档',
  voided: '已作废'
}

function normalizeLifecycleStatus(status: string): CouponLifecycleStatus {
  return couponLifecycleStatuses.includes(status as CouponLifecycleStatus) ? status as CouponLifecycleStatus : 'draft'
}

function getCouponStatusText(status: string) {
  return couponStatusText[normalizeLifecycleStatus(status)] ?? status
}

function getCouponNextActions(status: string) {
  switch (normalizeLifecycleStatus(status)) {
    case 'draft':
      return ['submit', 'publish', 'archive']
    case 'pending':
      return ['publish', 'pause', 'archive', 'void']
    case 'active':
      return ['pause', 'archive', 'void']
    case 'inactive':
    case 'paused':
      return ['publish', 'archive', 'void']
    case 'expired':
      return ['archive']
    case 'archived':
    case 'voided':
      return []
    default:
      return []
  }
}

function roundPercent(numerator: number, denominator: number) {
  if (denominator <= 0) {
    return 0
  }

  return Number(((numerator / denominator) * 100).toFixed(2))
}

function buildRiskHints(coupon: CouponWithCounts) {
  const hints: string[] = []
  if (coupon.limitPerUser > 0) {
    hints.push(`每人限领 ${coupon.limitPerUser} 张`)
  }
  if (coupon.stock > 0) {
    hints.push(`总库存 ${coupon.stock} 张，剩余 ${Math.max(0, coupon.stock - coupon.claimedCount)} 张`)
  }
  if (coupon.stackRule?.trim()) {
    hints.push(coupon.stackRule.trim())
  }
  if (coupon.specialLimit?.trim()) {
    hints.push(coupon.specialLimit.trim())
  }
  return hints
}

async function buildCouponOperationSummary(db: Pick<Prisma.TransactionClient, 'userCoupon'>, coupon: CouponWithCounts) {
  const [available, used, expired, unavailable] = await Promise.all([
    db.userCoupon.count({ where: { couponId: coupon.id, status: 'available' } }),
    db.userCoupon.count({ where: { couponId: coupon.id, status: 'used' } }),
    db.userCoupon.count({ where: { couponId: coupon.id, status: 'expired' } }),
    db.userCoupon.count({ where: { couponId: coupon.id, status: { notIn: ['available', 'used', 'expired'] } } })
  ])
  const total = available + used + expired + unavailable
  const availableStock = Math.max(0, coupon.stock - coupon.claimedCount)

  return {
    couponId: coupon.id,
    lifecycle: {
      status: coupon.status,
      statusText: getCouponStatusText(coupon.status),
      nextActions: getCouponNextActions(coupon.status)
    },
    stockSummary: {
      stock: coupon.stock,
      claimedCount: coupon.claimedCount,
      availableStock,
      claimRate: roundPercent(coupon.claimedCount, coupon.stock)
    },
    claimStats: {
      total,
      available,
      used,
      expired,
      unavailable,
      useRate: roundPercent(used, total)
    },
    riskHints: buildRiskHints(coupon)
  }
}

function getActor(request: FastifyRequest) {
  return {
    actorId: request.user.sub,
    actorPhone: request.user.phone,
    actorName: request.user.phone
  }
}

function isCouponExpired(coupon: CouponWithCounts, now = new Date()) {
  return Boolean(coupon.validTo && coupon.validTo.getTime() < now.getTime())
}

function isCouponNotStarted(coupon: CouponWithCounts, now = new Date()) {
  return Boolean(coupon.validFrom && coupon.validFrom.getTime() > now.getTime())
}
function buildCouponWhere(query: z.infer<typeof listCouponsQuerySchema>) {
  const where: Prisma.CouponWhereInput = {}

  if (query.status) {
    where.status = query.status
  }

  if (query.category && query.category !== 'all') {
    where.categoryCode = query.category
  }

  if (query.keyword) {
    where.OR = [
      {
        id: {
          contains: query.keyword
        }
      },
      {
        name: {
          contains: query.keyword
        }
      },
      {
        categoryName: {
          contains: query.keyword
        }
      },
      {
        scope: {
          contains: query.keyword
        }
      },
      {
        description: {
          contains: query.keyword
        }
      }
    ]
  }

  return where
}

function toCouponPayload(coupon: CouponWithCounts) {
  const availableStock = Math.max(0, coupon.stock - coupon.claimedCount)

  return {
    id: coupon.id,
    name: coupon.name,
    type: coupon.type,
    couponKind: coupon.couponKind,
    unit: coupon.unit,
    quantity: coupon.quantity,
    amount: centsToYuan(coupon.amount),
    minAmount: centsToYuan(coupon.minAmount),
    scope: coupon.scope.trim() || '全品类',
    description: coupon.description?.trim() || '',
    stackRule: coupon.stackRule?.trim() || '',
    specialLimit: coupon.specialLimit?.trim() || '',
    price: centsToYuan(coupon.price),
    stock: coupon.stock,
    claimedCount: coupon.claimedCount,
    availableStock,
    limitPerUser: coupon.limitPerUser,
    validFrom: coupon.validFrom?.toISOString() ?? '',
    validTo: coupon.validTo?.toISOString() ?? '',
    badge: coupon.badge?.trim() || '',
    isNew: coupon.isNew,
    isVip: coupon.isVip,
    isHot: coupon.isHot,
    categoryCode: coupon.categoryCode,
    categoryName: coupon.categoryName,
    applicableProducts: getCouponApplicableProducts(coupon),
    status: coupon.status,
    statusText: getCouponStatusText(coupon.status),
    lifecycleActions: getCouponNextActions(coupon.status),
    claimedUserCount: coupon._count.userCoupons,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString()
  }
}

async function findCouponOr404(app: FastifyInstance, id: string) {
  const coupon = await app.prisma.coupon.findUnique({
    where: { id },
    include: couponInclude
  })

  return coupon
}

export async function registerAdminCouponRoutes(app: FastifyInstance) {
  registerCouponHandlers(app, ensurePcAdminUser)
}

export function registerOpsCouponRoutes(app: FastifyInstance) {
  registerCouponHandlers(app, async request => {
    if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
    const account = await app.prisma.account.findFirst({ where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' }, select: { roles: true } })
    const roles = normalizeRoleValues(account?.roles)
    const permission = request.method === 'GET' ? 'coupon.templates.view' : 'coupon.templates.manage'
    if (!roles.some(role => role.code === 'pc_admin') || !(await resolveRolePermissions(app.prisma, roles)).includes(permission)) throw createHttpError(403, '无优惠券操作权限')
  })
}

function registerCouponHandlers(app: FastifyInstance, authorize: (request: FastifyRequest) => void | Promise<void>) {
  app.get('/v1/coupons/:id/claims', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const { page, pageSize } = listCouponsQuerySchema.pick({ page: true, pageSize: true }).parse(request.query)
    if (!(await findCouponOr404(app, id))) throw createHttpError(404, '优惠券不存在')
    const where = { couponId: id }
    const [total, claims] = await Promise.all([app.prisma.userCoupon.count({ where }), app.prisma.userCoupon.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ claimedAt: 'desc' }, { id: 'desc' }], select: { id: true, claimedAt: true, usedAt: true, status: true, remainingUnits: true, account: { select: { nickname: true } } } })])
    return success({ claims, pagination: buildPagination({ page, pageSize, total }) })
  })
  app.get('/v1/coupons', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const query = listCouponsQuerySchema.parse(request.query)
    const where = buildCouponWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, coupons] = await Promise.all([
      app.prisma.coupon.count({ where }),
      app.prisma.coupon.findMany({
        where,
        include: couponInclude,
        orderBy: [{ isHot: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      coupons: coupons.map(toCouponPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/coupons/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const coupon = await findCouponOr404(app, id)

    if (!coupon) {
      return reply.status(404).send({ code: 404, message: '优惠券不存在', data: null })
    }

    return success(toCouponPayload(coupon))
  })

  app.get('/v1/coupons/:id/operations', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const coupon = await findCouponOr404(app, id)

    if (!coupon) {
      return reply.status(404).send({ code: 404, message: '优惠券不存在', data: null })
    }

    return success(await buildCouponOperationSummary(app.prisma, coupon))
  })

  app.post('/v1/coupons', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const body = createCouponSchema.parse(request.body)
    if (body.validFrom && body.validTo && new Date(body.validTo) < new Date(body.validFrom)) {
      throw createHttpError(400, '优惠券结束时间不能早于开始时间')
    }
    const created = await app.prisma.coupon.create({
      data: {
        id: body.id ?? `coupon_${randomUUID().replaceAll('-', '')}`,
        name: body.name,
        type: body.type,
        couponKind: body.couponKind,
        unit: body.unit,
        quantity: body.couponKind === 'daily_rental_day' ? 1 : body.quantity,
        amount: body.amount,
        minAmount: body.minAmount,
        scope: body.scope,
        description: body.description,
        stackRule: body.stackRule,
        specialLimit: body.specialLimit,
        price: body.price,
        stock: body.stock,
        limitPerUser: body.limitPerUser,
        validFrom: body.validFrom ? new Date(body.validFrom) : undefined,
        validTo: body.validTo ? new Date(body.validTo) : undefined,
        badge: body.badge,
        isNew: body.isNew,
        isVip: body.isVip,
        isHot: body.isHot,
        categoryCode: body.categoryCode,
        categoryName: body.categoryName,
        applicableProducts: body.applicableProducts,
        status: 'draft'
      },
      include: couponInclude
    })
    await createAdminAuditLog(app, { ...getActor(request), module: 'coupon', action: 'coupon.template.create', targetType: 'coupon', targetId: created.id, after: toCouponPayload(created) })
    return success(toCouponPayload(created))
  })

  app.post('/v1/coupons/:id/copy', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const body = copyCouponSchema.parse(request.body ?? {})
    const source = await findCouponOr404(app, id)

    if (!source) {
      return reply.status(404).send({ code: 404, message: '优惠券不存在', data: null })
    }

    const copied = await app.prisma.coupon.create({
      data: {
        id: `coupon_copy_${randomUUID().replaceAll('-', '')}`,
        name: buildCopiedCouponName(source.name),
        type: source.type,
        couponKind: source.couponKind,
        unit: source.unit,
        quantity: source.quantity,
        amount: source.amount,
        minAmount: source.minAmount,
        scope: source.scope,
        description: source.description,
        stackRule: source.stackRule,
        specialLimit: source.specialLimit,
        price: source.price,
        stock: source.stock,
        limitPerUser: source.limitPerUser,
        claimedCount: 0,
        validFrom: source.validFrom,
        validTo: source.validTo,
        badge: source.badge,
        isNew: source.isNew,
        isVip: source.isVip,
        isHot: source.isHot,
        categoryCode: source.categoryCode,
        categoryName: source.categoryName,
        applicableProducts: toCouponJsonInput(source.applicableProducts),
        status: 'draft'
      },
      include: couponInclude
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'coupon',
      action: 'coupon.template.copy',
      targetType: 'coupon',
      targetId: copied.id,
      reason: body.reason,
      before: {
        sourceCouponId: source.id,
        status: source.status
      },
      after: {
        status: copied.status
      },
      metadata: {
        sourceCouponId: source.id,
        sourceCouponName: source.name
      }
    })

    return success(toCouponPayload(copied))
  })
  app.get('/v1/coupons/:id/preview', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const query = previewCouponQuerySchema.parse(request.query)
    const coupon = await findCouponOr404(app, id)

    if (!coupon) {
      return reply.status(404).send({ code: 404, message: '优惠券不存在', data: null })
    }

    const explanations: string[] = []
    const blockers: string[] = []
    const orderAmountCents = Math.round(query.orderAmount * 100)
    const discountAmountCents = Math.min(coupon.amount, orderAmountCents)
    const products = getCouponApplicableProducts(coupon)

    if (coupon.status !== 'active') {
      blockers.push(`优惠券当前状态为${getCouponStatusText(coupon.status)}`)
    }
    if (isCouponNotStarted(coupon)) {
      blockers.push('优惠券尚未到可用时间')
    }
    if (isCouponExpired(coupon)) {
      blockers.push('优惠券已过期')
    }
    if (coupon.stock > 0 && coupon.claimedCount >= coupon.stock) {
      blockers.push('优惠券库存已领完')
    }
    if (orderAmountCents < coupon.minAmount) {
      blockers.push(`订单金额 ${query.orderAmount} 元未达到最低使用门槛 ${centsToYuan(coupon.minAmount)} 元`)
    } else {
      explanations.push(`订单金额 ${query.orderAmount} 元满足最低使用门槛 ${centsToYuan(coupon.minAmount)} 元`)
    }
    if (query.productType && products.length > 0 && !products.map(String).includes(query.productType)) {
      blockers.push(`优惠券不适用于 ${query.productType}`)
    }

    if (query.accountId) {
      const userCouponCount = await app.prisma.userCoupon.count({
        where: {
          accountId: query.accountId,
          couponId: coupon.id
        }
      })
      if (coupon.limitPerUser > 0 && userCouponCount > coupon.limitPerUser) {
        blockers.push(`用户已超过每人限领 ${coupon.limitPerUser} 张限制`)
      }
      if (userCouponCount > 0) {
        explanations.push(`用户已持有 ${userCouponCount} 张该优惠券，可继续核验可用状态`)
      }
    }

    const available = blockers.length === 0
    return success({
      couponId: coupon.id,
      available,
      discountAmount: available ? centsToYuan(discountAmountCents) : 0,
      payableAmount: available ? centsToYuan(Math.max(0, orderAmountCents - discountAmountCents)) : centsToYuan(orderAmountCents),
      explanations,
      blockers,
      riskHints: buildRiskHints(coupon)
    })
  })

  app.patch('/v1/coupons/:id/status', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const body = updateCouponStatusSchema.parse(request.body)
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Coupon WHERE id = ${id} FOR UPDATE`
      const existing = await tx.coupon.findUnique({ where: { id }, select: { status: true } })
      if (!existing) throw createHttpError(404, '优惠券不存在')
      if (body.previousStatus && body.previousStatus !== existing.status) throw createHttpError(409, '优惠券状态已变化，请刷新后重试')
      const transitions: Record<string, string> = { pending: 'submit', active: 'publish', inactive: 'pause', paused: 'pause', archived: 'archive', voided: 'void' }
      if (!getCouponNextActions(existing.status).includes(transitions[body.status])) throw createHttpError(409, '当前状态不支持此操作')
      const updated = await tx.coupon.update({ where: { id }, data: { status: body.status }, include: couponInclude })
      const operationSummary = await buildCouponOperationSummary(tx, updated)
      await tx.adminAuditLog.create({ data: {
        ...getActor(request), module: 'coupon', action: 'coupon.lifecycle.update', targetType: 'coupon', targetId: id,
        reason: body.reason, before: { status: existing.status }, after: { status: updated.status },
        metadata: { statusText: operationSummary.lifecycle.statusText, nextActions: operationSummary.lifecycle.nextActions }
      } })
      return success({ ...toCouponPayload(updated), previousStatus: existing.status, operationSummary })
    })
  })
}
