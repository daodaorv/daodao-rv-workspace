import { createHash } from 'node:crypto'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensureAdminActionPermission, ensurePlatformStaffPermission, getAdminDataScope } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import {
  adjustAdminMembershipGrowth,
  grantMembershipForAdmin,
  consumeMembershipEntitlement,
  createAdminMembershipRefund,
  findMembershipPackageById,
  freezeMembershipEntitlement,
  getAdminMembershipBenefits,
  getAdminMembershipPackages,
  getAdminMembershipUserEntitlements,
  listAdminMembershipGrowthLedgers,
  listAdminMembershipOrders,
  listAdminMembershipRefunds,
  reviewAdminMembershipRefund,
  revokeMembershipEntitlement,
  toAdminMembershipBenefitPayload,
  toAdminMembershipPackagePayload
} from '../services/membership-service.js'
import { createUnifiedBusinessRefundRequest, reviewUnifiedBusinessRefund } from '../services/unified-business-payment-service.js'
import { centsToYuan, yuanToCents } from '../services/wallet-service.js'
import { toMembershipChannelRefundPayload } from '../services/membership-channel-refund-service.js'

const membershipRefundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const listPackagesQuerySchema = z.object({
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const listBenefitsQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const userEntitlementsQuerySchema = z.object({
  keyword: z.string().trim().min(1)
})
const manualGrantSchema = z.object({ accountId: z.string().trim().min(1), packageId: z.string().trim().min(1), reason: z.string().trim().min(1).max(300), idempotencyKey: z.string().trim().min(8).max(120) }).strict()

const listOrdersQuerySchema = z.object({
  status: z.string().trim().optional(),
  orderType: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listRefundsQuerySchema = z.object({
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createRefundSchema = z.object({
  orderNo: z.string().trim().min(1),
  amount: z.coerce.number().positive().refine(value => Number.isSafeInteger(yuanToCents(value)) && centsToYuan(yuanToCents(value)) === value, '金额最多保留两位小数'),
  reason: z.string().trim().min(1).max(200)
})

const reviewRefundSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

const listGrowthLedgersQuerySchema = z.object({
  accountId: z.string().trim().optional(),
  eventType: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const adjustGrowthSchema = z.object({
  accountId: z.string().trim().min(1),
  points: z.coerce.number().int().refine((value) => value !== 0, {
    message: 'points must not be zero'
  }),
  reason: z.string().trim().min(1).max(200),
  sourceId: z.string().trim().optional()
})
const entitlementTargetShape = {
  accountId: z.string().trim().min(1).max(191).optional(),
  expectedVersion: z.number().int().min(0).optional(),
  idempotencyKey: z.string().trim().min(1).max(191).optional()
}
const validateEntitlementTarget = (body: { accountId?: string; expectedVersion?: number; idempotencyKey?: string }, context: z.RefinementCtx) => {
  const supplied = [body.accountId, body.expectedVersion, body.idempotencyKey].filter(value => value !== undefined).length
  if (supplied !== 0 && supplied !== 3) context.addIssue({ code: z.ZodIssueCode.custom, message: '请完整提供目标账号、权益版本和幂等键' })
}
const entitlementConsumeSchema = z.object({
  ...entitlementTargetShape,
  quantity: z.coerce.number().int().min(1),
  reason: z.string().trim().min(1).max(120)
}).superRefine(validateEntitlementTarget)

const entitlementActionSchema = z.object({
  ...entitlementTargetShape,
  reason: z.string().trim().min(1).max(120)
}).superRefine(validateEntitlementTarget)

const updatePackageSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    price: z.coerce.number().int().min(0).optional(),
    originalPrice: z.coerce.number().int().min(0).optional(),
    durationMonths: z.coerce.number().int().min(1).max(60).optional(),
    isRecommended: z.boolean().optional(),
    active: z.boolean().optional(),
    autoRenewEnabled: z.boolean().optional(),
    autoRenewDescription: z.string().trim().min(1).max(120).optional(),
    sort: z.coerce.number().int().min(0).optional(),
    benefitIds: z.array(z.string().trim().min(1)).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'at least one membership package field is required'
  })

const updateBenefitSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    description: z.string().trim().min(1).max(120).optional(),
    icon: z.string().trim().min(1).max(40).optional(),
    type: z.enum(['DISCOUNT', 'COUPON', 'FREE_SERVICE', 'PRIORITY_BOOKING', 'DEDICATED_SUPPORT']).optional(),
    value: z.string().trim().min(1).max(120).optional(),
    grantQuantity: z.coerce.number().int().min(1).max(999).optional(),
    validityDays: z.coerce.number().int().min(1).max(3650).optional(),
    active: z.boolean().optional(),
    sort: z.coerce.number().int().min(0).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'at least one membership benefit field is required'
  })

const createPackageSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(40),
  price: z.coerce.number().int().nonnegative(),
  originalPrice: z.coerce.number().int().nonnegative(),
  durationMonths: z.coerce.number().int().min(1).max(60),
  isRecommended: z.boolean().default(false),
  active: z.boolean().default(true),
  autoRenewEnabled: z.boolean().default(true),
  autoRenewDescription: z.string().trim().min(1).max(120),
  sort: z.coerce.number().int().min(0).default(0),
  benefitIds: z.array(z.string().trim().min(1)).min(1)
})

const createBenefitSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(40),
  description: z.string().trim().min(1).max(120),
  icon: z.string().trim().min(1).max(40),
    type: z.enum(['DISCOUNT', 'COUPON', 'FREE_SERVICE', 'PRIORITY_BOOKING', 'DEDICATED_SUPPORT']),
  value: z.string().trim().max(120).optional(),
  grantQuantity: z.coerce.number().int().min(1).max(999).default(1),
  validityDays: z.coerce.number().int().min(1).max(3650).optional(),
  active: z.boolean().default(true),
  sort: z.coerce.number().int().min(0).default(0)
})

function generateMembershipRefundNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `MRF${y}${m}${d}${membershipRefundNoAlphabet()}`
}
async function ensureBenefitIdsExist(app: FastifyInstance, benefitIds: string[]) {
  const uniqueBenefitIds = Array.from(new Set(benefitIds.filter(Boolean)))
  if (uniqueBenefitIds.length === 0) {
    return uniqueBenefitIds
  }

  const benefits = await app.prisma.membershipBenefit.findMany({
    where: {
      id: {
        in: uniqueBenefitIds
      }
    },
    select: {
      id: true
    }
  })

  if (benefits.length !== uniqueBenefitIds.length) {
    throw createHttpError(400, 'membership benefit not found')
  }

  return uniqueBenefitIds
}

function registerMembershipRoutes(app: FastifyInstance, authorize: (request: FastifyRequest, action: string) => Promise<void>) {
  app.post('/v1/membership/refunds', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.refunds.create')
    const body = createRefundSchema.parse(request.body)
    const order = await app.prisma.membershipOrder.findUnique({ where: { orderNo: body.orderNo } })
    if (!order) throw createHttpError(404, '会员订单不存在')
    const online = ['wechat', 'alipay'].includes(order.paymentMethod)
    const payment = online ? await app.prisma.businessOnlinePayment.findFirst({ where: { businessType: 'membership', businessId: order.id, status: 'success' } }) : null
    if (!online && !Number.isInteger(body.amount)) throw createHttpError(400, '该余额订单退款金额须为整元')
    if (online && !payment) throw createHttpError(409, '会员订单没有已核验的渠道支付记录，不能执行退款')
    const idempotencyKey = String(request.headers['idempotency-key'] ?? '').trim()
    if ((online && !idempotencyKey) || idempotencyKey.length > 120) throw createHttpError(400, '请提供有效的幂等键')
    const payload = payment ? await toMembershipChannelRefundPayload(app.prisma, await createUnifiedBusinessRefundRequest({ paymentNo: payment.paymentNo, accountId: order.accountId, amount: yuanToCents(body.amount), reason: body.reason, idempotencyKey })) : await createAdminMembershipRefund(app.prisma, {
      orderNo: body.orderNo,
      amount: body.amount,
      reason: body.reason,
      refundNo: idempotencyKey ? 'MRF' + createHash('sha256').update(JSON.stringify([request.user.sub, idempotencyKey])).digest('hex').slice(0, 32) : generateMembershipRefundNo()
    })

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.refund.create',
      actorId: request.user.sub,
      targetType: 'membership_refund',
      targetId: payload.id,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        orderNo: payload.orderNo,
        amount: payload.amount
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.patch('/v1/membership/refunds/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.refunds.review')
    const { id } = request.params as { id: string }
    const body = reviewRefundSchema.parse(request.body)
    const channelRefund = await app.prisma.businessOnlineRefund.findFirst({ where: { id, businessType: 'membership' } })
    const payload = channelRefund ? await toMembershipChannelRefundPayload(app.prisma, await reviewUnifiedBusinessRefund({ refundNo: channelRefund.refundNo, approved: body.action === 'approve', reviewerId: request.user.sub, remark: body.remark })) : await reviewAdminMembershipRefund(app.prisma, {
      refundId: id,
      action: body.action,
      remark: body.remark,
      reviewerId: request.user.sub
    })

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.refund.review',
      actorId: request.user.sub,
      targetType: 'membership_refund',
      targetId: id,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        action: body.action,
        orderNo: payload.orderNo
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })


  app.get('/v1/membership/orders', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.view')
    const query = listOrdersQuerySchema.parse(request.query)
    return success(await listAdminMembershipOrders(app.prisma, query))
  })

  app.get('/v1/membership/refunds', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.view')
    const query = listRefundsQuerySchema.parse(request.query)
    const limit = query.page * query.pageSize
    const legacy = await listAdminMembershipRefunds(app.prisma, { ...query, page: 1, pageSize: limit })
    const statuses: Record<string, string[]> = { pending: ['PENDING_REVIEW'], approved: ['APPROVED'], processing: ['SUBMITTING', 'PROCESSING'], succeeded: ['SUCCEEDED'], rejected: ['REJECTED'], closed: ['CLOSED'], abnormal: ['ABNORMAL'] }
    const orders = query.keyword ? await app.prisma.membershipOrder.findMany({ where: { OR: [{ orderNo: { contains: query.keyword } }, { account: { phone: { contains: query.keyword } } }, { account: { nickname: { contains: query.keyword } } }] }, select: { id: true } }) : null
    const where: Prisma.BusinessOnlineRefundWhereInput = { businessType: 'membership', ...(query.status ? { status: { in: statuses[query.status] ?? [query.status.toUpperCase()] } } : {}), ...(query.keyword ? { OR: [{ refundNo: { contains: query.keyword } }, { businessId: { in: orders!.map(row => row.id) } }, { reason: { contains: query.keyword } }] } : {}) }
    const [total, channel] = await Promise.all([app.prisma.businessOnlineRefund.count({ where }), app.prisma.businessOnlineRefund.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: limit })])
    const refunds = [...legacy.refunds, ...await Promise.all(channel.map(row => toMembershipChannelRefundPayload(app.prisma, row)))].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)).slice((query.page - 1) * query.pageSize, limit)
    const combinedTotal = legacy.pagination.total + total
    return success({ refunds, pagination: { current: query.page, pageSize: query.pageSize, total: combinedTotal, pages: combinedTotal === 0 ? 0 : Math.ceil(combinedTotal / query.pageSize) } })
  })

  app.get('/v1/membership/growth-ledgers', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.view')
    const query = listGrowthLedgersQuerySchema.parse(request.query)
    return success(await listAdminMembershipGrowthLedgers(app.prisma, query))
  })

  app.get('/v1/membership/user-entitlements', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'membership.entitlements.view')
    const query = userEntitlementsQuerySchema.parse(request.query)
    const payload = await getAdminMembershipUserEntitlements(app.prisma, query.keyword)

    if (!payload) {
      return reply.status(404).send({ code: 404, message: '会员账号不存在', data: null })
    }

    return success(payload)
  })

  app.get('/v1/membership/packages', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.view')
    const query = listPackagesQuerySchema.parse(request.query)
    const packages = await getAdminMembershipPackages(app.prisma, {
      status: query.status,
      keyword: query.keyword
    })

    return success({
      packages
    })
  })

  app.get('/v1/membership/benefits', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.view')
    const query = listBenefitsQuerySchema.parse(request.query)
    const benefits = await getAdminMembershipBenefits(app.prisma, {
      status: query.status,
      type: query.type,
      keyword: query.keyword
    })

    return success({
      benefits
    })
  })

  app.post('/v1/membership/packages', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'membership.packages.manage')
    const body = createPackageSchema.parse(request.body)
    const benefitIds = await ensureBenefitIdsExist(app, body.benefitIds)
    const created = await app.prisma.membershipPackage.create({
      data: {
        id: body.id ?? `membership_package_${Date.now()}`,
        name: body.name,
        price: body.price,
        originalPrice: body.originalPrice,
        durationMonths: body.durationMonths,
        isRecommended: body.isRecommended,
        active: body.active,
        autoRenewEnabled: body.autoRenewEnabled,
        autoRenewDescription: body.autoRenewDescription,
        sort: body.sort,
        packageBenefits: { create: benefitIds.map((benefitId, sort) => ({ benefitId, sort })) }
      },
      include: { packageBenefits: { include: { benefit: true } }, _count: { select: { packageBenefits: true } } }
    })
    const payload = toAdminMembershipPackagePayload(created)
    await createAdminAuditLog(app, { module: 'membership', action: 'membership.package.create', actorId: request.user.sub, targetType: 'membership_package', targetId: created.id, after: payload as Prisma.InputJsonValue })
    return success(payload)
  })

  app.patch('/v1/membership/packages/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'membership.packages.manage')
    const { id } = request.params as { id: string }
    const body = updatePackageSchema.parse(request.body)
    const existing = await findMembershipPackageById(app.prisma, id)

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'membership package not found', data: null })
    }

    const packageData: Prisma.MembershipPackageUpdateInput = {}
    if (typeof body.name === 'string') packageData.name = body.name
    if (typeof body.price === 'number') packageData.price = body.price
    if (typeof body.originalPrice === 'number') packageData.originalPrice = body.originalPrice
    if (typeof body.durationMonths === 'number') packageData.durationMonths = body.durationMonths
    if (typeof body.isRecommended === 'boolean') packageData.isRecommended = body.isRecommended
    if (typeof body.active === 'boolean') packageData.active = body.active
    if (typeof body.autoRenewEnabled === 'boolean') packageData.autoRenewEnabled = body.autoRenewEnabled
    if (typeof body.autoRenewDescription === 'string') packageData.autoRenewDescription = body.autoRenewDescription
    if (typeof body.sort === 'number') packageData.sort = body.sort

    if (body.benefitIds) {
      const benefitIds = await ensureBenefitIdsExist(app, body.benefitIds)
      packageData.packageBenefits = benefitIds.length > 0
        ? {
            deleteMany: {},
            create: benefitIds.map((benefitId, sort) => ({
              benefitId,
              sort
            }))
          }
        : {
            deleteMany: {}
          }
    }

    const updated = await app.prisma.membershipPackage.update({
      where: { id },
      data: packageData,
      include: {
        packageBenefits: {
          include: {
            benefit: true
          }
        },
        _count: {
          select: {
            packageBenefits: true
          }
        }
      }
    })

    const payload = toAdminMembershipPackagePayload(updated)

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.package.update',
      actorId: request.user.sub,
      targetType: 'membership_package',
      targetId: id,
      before: toAdminMembershipPackagePayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        fields: Object.keys(body)
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.post('/v1/membership/benefits', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'membership.benefits.manage')
    const body = createBenefitSchema.parse(request.body)
    const created = await app.prisma.membershipBenefit.create({
      data: { id: body.id ?? `membership_benefit_${Date.now()}`, name: body.name, description: body.description, icon: body.icon, type: body.type, value: body.value, grantQuantity: body.grantQuantity, validityDays: body.validityDays, active: body.active, sort: body.sort },
      include: { _count: { select: { packageBenefits: true } } }
    })
    const payload = toAdminMembershipBenefitPayload(created)
    await createAdminAuditLog(app, { module: 'membership', action: 'membership.benefit.create', actorId: request.user.sub, targetType: 'membership_benefit', targetId: created.id, after: payload as Prisma.InputJsonValue })
    return success(payload)
  })

  app.patch('/v1/membership/benefits/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'membership.benefits.manage')
    const { id } = request.params as { id: string }
    const body = updateBenefitSchema.parse(request.body)
    const existing = await app.prisma.membershipBenefit.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            packageBenefits: true
          }
        }
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'membership benefit not found', data: null })
    }

    const updated = await app.prisma.membershipBenefit.update({
      where: { id },
      data: {
        ...(typeof body.name === 'string' ? { name: body.name } : {}),
        ...(typeof body.description === 'string' ? { description: body.description } : {}),
        ...(typeof body.icon === 'string' ? { icon: body.icon } : {}),
        ...(typeof body.type === 'string' ? { type: body.type } : {}),
        ...(typeof body.value === 'string' ? { value: body.value } : {}),
        ...(typeof body.grantQuantity === 'number' ? { grantQuantity: body.grantQuantity } : {}),
        ...(typeof body.validityDays === 'number' ? { validityDays: body.validityDays } : {}),
        ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
        ...(typeof body.sort === 'number' ? { sort: body.sort } : {})
      },
      include: {
        _count: {
          select: {
            packageBenefits: true
          }
        }
      }
    })

    const payload = toAdminMembershipBenefitPayload(updated)

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.benefit.update',
      actorId: request.user.sub,
      targetType: 'membership_benefit',
      targetId: id,
      before: toAdminMembershipBenefitPayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        fields: Object.keys(body)
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })
  app.post('/v1/membership/growth-ledgers/adjust', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'membership.growth.adjust')
    const body = adjustGrowthSchema.parse(request.body)
    const payload = await adjustAdminMembershipGrowth(app.prisma, {
      accountId: body.accountId,
      points: body.points,
      reason: body.reason,
      sourceId: body.sourceId,
      operatorId: request.user.sub
    })

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.growth.adjust',
      actorId: request.user.sub,
      targetType: 'membership_growth_ledger',
      targetId: payload.id,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        accountId: payload.accountId,
        points: payload.points,
        balanceAfter: payload.balanceAfter
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.post('/v1/membership/manual-grants', { preHandler: [app.authenticate] }, async (request, _reply) => {
    await authorize(request, 'membership.packages.manage')
    const body = manualGrantSchema.parse(request.body)
    const result = await grantMembershipForAdmin(app.prisma, { ...body, operatorId: request.user.sub })
    await createAdminAuditLog(app, { module: 'membership', action: 'membership.manual_grant', actorId: request.user.sub, targetType: 'account', targetId: body.accountId, reason: body.reason, metadata: { packageId: body.packageId, idempotencyKey: body.idempotencyKey } as Prisma.InputJsonValue })
    return success({ accountId: body.accountId, packageId: body.packageId, memberStartedAt: result.account.memberStartedAt, memberEndsAt: result.account.memberEndsAt, entitlementIds: result.entitlements.map(item => item.id) })
  })

  app.post('/v1/membership/entitlements/:id/consume', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'membership.entitlements.consume')
    const { id } = request.params as { id: string }
    const body = entitlementConsumeSchema.parse(request.body)
    const payload = await consumeMembershipEntitlement(app.prisma, id, {
      accountId: body.accountId, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey,
      quantity: body.quantity,
      reason: body.reason,
      operatorId: request.user.sub
    })

    if (!payload) {
      return reply.status(404).send({ code: 404, message: '会员权益不存在', data: null })
    }

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.entitlement.consume',
      actorId: request.user.sub,
      targetType: 'membership_entitlement',
      targetId: id,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        quantity: body.quantity,
        reason: body.reason
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.post('/v1/membership/entitlements/:id/freeze', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'membership.entitlements.freeze')
    const { id } = request.params as { id: string }
    const body = entitlementActionSchema.parse(request.body)
    const payload = await freezeMembershipEntitlement(app.prisma, id, {
      accountId: body.accountId, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey,
      reason: body.reason,
      operatorId: request.user.sub
    })

    if (!payload) {
      return reply.status(404).send({ code: 404, message: '会员权益不存在', data: null })
    }

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.entitlement.freeze',
      actorId: request.user.sub,
      targetType: 'membership_entitlement',
      targetId: id,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        reason: body.reason
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.post('/v1/membership/entitlements/:id/revoke', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'membership.entitlements.revoke')
    const { id } = request.params as { id: string }
    const body = entitlementActionSchema.parse(request.body)
    const payload = await revokeMembershipEntitlement(app.prisma, id, {
      accountId: body.accountId, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey,
      reason: body.reason,
      operatorId: request.user.sub
    })

    if (!payload) {
      return reply.status(404).send({ code: 404, message: '会员权益不存在', data: null })
    }

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.entitlement.revoke',
      actorId: request.user.sub,
      targetType: 'membership_entitlement',
      targetId: id,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        reason: body.reason
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

}

export function registerOpsMembershipRoutes(app: FastifyInstance) {
  registerMembershipRoutes(app, (request, action) => ensurePlatformStaffPermission(app, request, action))
}

export async function registerAdminMembershipRoutes(app: FastifyInstance) {
  registerMembershipRoutes(app, async (request, action) => {
    await ensureAdminActionPermission(app, request, action)
    if (['membership.entitlements.consume', 'membership.entitlements.freeze', 'membership.entitlements.revoke'].includes(action) && (await getAdminDataScope(app, request)).type !== 'platform') {
      throw createHttpError(403, '当前数据范围不允许操作会员资产')
    }
  })
}
