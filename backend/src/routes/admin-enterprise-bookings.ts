import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  generateEnterpriseBookingRequestNo,
  toEnterpriseBookingRequestPayload,
  yuanToCents
} from '../services/enterprise-booking-service.js'
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

const listEnterpriseBookingQuerySchema = z.object({
  status: z.string().trim().optional(),
  businessScenario: z.string().trim().optional(),
  settlementStatus: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createAdminEnterpriseBookingSchema = z.object({
  accountId: z.string().trim().optional(),
  companyName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(1).max(60),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  contactEmail: z.string().trim().email().max(120).optional(),
  businessScenario: z.enum(['enterprise_rental', 'team_building', 'event_support', 'long_term_contract']),
  vehicleCount: z.coerce.number().int().min(1).max(200),
  attendeeCount: z.coerce.number().int().min(1).max(2000),
  startTime: z.string().trim().min(1),
  endTime: z.string().trim().min(1),
  pickupCity: z.string().trim().max(60).optional(),
  pickupStoreId: z.string().trim().max(80).optional(),
  returnStoreId: z.string().trim().max(80).optional(),
  itinerary: z.string().trim().max(1000).optional(),
  budgetAmount: z.coerce.number().positive().optional(),
  contractRequired: z.boolean().optional(),
  invoiceRequired: z.boolean().optional(),
  creditRequired: z.boolean().optional(),
  settlementMethod: z.enum(['offline_bank_transfer', 'platform_balance', 'monthly_settlement']).optional(),
  riskNotes: z.string().trim().max(1000).optional()
})

const readinessStatusSchema = z.enum(['not_required', 'pending', 'ready', 'blocked'])

const updateEnterpriseBookingSchema = z.object({
  status: z.enum(['reviewing', 'approved', 'rejected', 'converted', 'cancelled']).optional(),
  contractStatus: readinessStatusSchema.optional(),
  invoiceStatus: readinessStatusSchema.optional(),
  creditStatus: readinessStatusSchema.optional(),
  settlementStatus: readinessStatusSchema.optional(),
  riskNotes: z.string().trim().max(1000).nullable().optional(),
  reviewRemark: z.string().trim().max(1000).nullable().optional()
})

function parseDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function normalizeOptionalString(value?: string | null) {
  const normalized = value?.trim() ?? ''
  return normalized || undefined
}

async function ensureStoreExists(app: FastifyInstance, storeId?: string) {
  if (!storeId) {
    return
  }
  const store = await app.prisma.store.findUnique({ where: { id: storeId }, select: { id: true } })
  if (!store) {
    throw createHttpError(404, '门店不存在')
  }
}

async function resolveRequestAccountId(app: FastifyInstance, accountId?: string) {
  if (accountId) {
    const account = await app.prisma.account.findUnique({ where: { id: accountId }, select: { id: true } })
    if (!account) {
      throw createHttpError(404, '用户不存在')
    }
    return account.id
  }

  const fallback = await app.prisma.account.findFirst({
    where: {
      userType: 'customer',
      status: 'active'
    },
    orderBy: {
      createdAt: 'asc'
    },
    select: {
      id: true
    }
  })
  if (!fallback) {
    throw createHttpError(404, '缺少可关联的客户账号')
  }
  return fallback.id
}

function buildEnterpriseBookingWhere(query: z.infer<typeof listEnterpriseBookingQuerySchema>) {
  return {
    ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
    ...(query.businessScenario && query.businessScenario !== 'all' ? { businessScenario: query.businessScenario } : {}),
    ...(query.settlementStatus && query.settlementStatus !== 'all' ? { settlementStatus: query.settlementStatus } : {}),
    ...(query.keyword
      ? {
          OR: [
            { requestNo: { contains: query.keyword, mode: 'insensitive' as const } },
            { companyName: { contains: query.keyword, mode: 'insensitive' as const } },
            { contactName: { contains: query.keyword, mode: 'insensitive' as const } },
            { contactPhone: { contains: query.keyword, mode: 'insensitive' as const } }
          ]
        }
      : {})
  }
}

export async function registerAdminEnterpriseBookingRoutes(app: FastifyInstance) {
  app.get('/v1/enterprise-bookings', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listEnterpriseBookingQuerySchema.parse(request.query)
    const where = buildEnterpriseBookingWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, requests, grouped] = await Promise.all([
      app.prisma.enterpriseBookingRequest.count({ where }),
      app.prisma.enterpriseBookingRequest.findMany({
        where,
        include: {
          pickupStore: { select: { id: true, name: true, cityId: true } },
          returnStore: { select: { id: true, name: true, cityId: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize
      }),
      app.prisma.enterpriseBookingRequest.groupBy({
        by: ['status'],
        _count: { _all: true }
      })
    ])

    const statusCounts = grouped.reduce<Record<string, number>>((counts, item) => {
      counts[item.status] = item._count._all
      return counts
    }, {})
    const budgetAggregate = await app.prisma.enterpriseBookingRequest.aggregate({
      where,
      _sum: { budgetAmount: true }
    })
    const blockedReadinessCount = await app.prisma.enterpriseBookingRequest.count({
      where: {
        ...where,
        OR: [
          { contractStatus: 'blocked' },
          { invoiceStatus: 'blocked' },
          { creditStatus: 'blocked' },
          { settlementStatus: 'blocked' }
        ]
      }
    })

    return success({
      requests: requests.map(toEnterpriseBookingRequestPayload),
      summary: {
        total,
        pendingCount: statusCounts.pending ?? 0,
        reviewingCount: statusCounts.reviewing ?? 0,
        approvedCount: statusCounts.approved ?? 0,
        convertedCount: statusCounts.converted ?? 0,
        blockedReadinessCount,
        budgetAmount: centsToYuan(budgetAggregate._sum.budgetAmount ?? 0)
      },
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })

  app.post('/v1/enterprise-bookings', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createAdminEnterpriseBookingSchema.parse(request.body)
    const startTime = parseDateTime(body.startTime)
    const endTime = parseDateTime(body.endTime)
    if (!startTime || !endTime || endTime.getTime() <= startTime.getTime()) {
      throw createHttpError(400, '用车时间范围无效')
    }

    const pickupStoreId = normalizeOptionalString(body.pickupStoreId)
    const returnStoreId = normalizeOptionalString(body.returnStoreId)
    await ensureStoreExists(app, pickupStoreId)
    await ensureStoreExists(app, returnStoreId)
    const accountId = await resolveRequestAccountId(app, normalizeOptionalString(body.accountId))

    const created = await app.prisma.enterpriseBookingRequest.create({
      data: {
        requestNo: generateEnterpriseBookingRequestNo(),
        accountId,
        companyName: body.companyName,
        contactName: body.contactName,
        contactPhone: body.contactPhone,
        contactEmail: normalizeOptionalString(body.contactEmail),
        businessScenario: body.businessScenario,
        vehicleCount: body.vehicleCount,
        attendeeCount: body.attendeeCount,
        startTime,
        endTime,
        pickupCity: normalizeOptionalString(body.pickupCity),
        pickupStoreId,
        returnStoreId,
        itinerary: normalizeOptionalString(body.itinerary),
        budgetAmount: typeof body.budgetAmount === 'number' ? yuanToCents(body.budgetAmount) : null,
        contractRequired: body.contractRequired ?? true,
        invoiceRequired: body.invoiceRequired ?? true,
        creditRequired: body.creditRequired ?? false,
        creditStatus: body.creditRequired ? 'pending' : 'not_required',
        settlementMethod: body.settlementMethod ?? 'offline_bank_transfer',
        riskNotes: normalizeOptionalString(body.riskNotes),
        metadata: {
          source: 'admin_console'
        }
      },
      include: {
        pickupStore: { select: { id: true, name: true, cityId: true } },
        returnStore: { select: { id: true, name: true, cityId: true } }
      }
    })

    await createAdminAuditLog(app, {
      module: 'enterprise',
      action: 'enterprise.booking.create',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'enterprise_booking_request',
      targetId: created.id,
      reason: body.riskNotes ?? null,
      after: {
        requestNo: created.requestNo,
        companyName: created.companyName,
        businessScenario: created.businessScenario,
        status: created.status
      }
    })

    return success(toEnterpriseBookingRequestPayload(created))
  })

  app.patch('/v1/enterprise-bookings/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateEnterpriseBookingSchema.parse(request.body)
    const existing = await app.prisma.enterpriseBookingRequest.findFirst({
      where: {
        OR: [{ id }, { requestNo: id }]
      }
    })
    if (!existing) {
      throw createHttpError(404, '企业团建需求不存在')
    }

    const nextStatus = body.status
    if (nextStatus && !['pending', 'reviewing'].includes(existing.status) && nextStatus !== 'converted') {
      throw createHttpError(409, '当前状态不能继续审核')
    }

    const now = new Date()
    const updated = await app.prisma.enterpriseBookingRequest.update({
      where: { id: existing.id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.contractStatus ? { contractStatus: body.contractStatus } : {}),
        ...(body.invoiceStatus ? { invoiceStatus: body.invoiceStatus } : {}),
        ...(body.creditStatus ? { creditStatus: body.creditStatus } : {}),
        ...(body.settlementStatus ? { settlementStatus: body.settlementStatus } : {}),
        ...(body.riskNotes !== undefined ? { riskNotes: normalizeOptionalString(body.riskNotes) ?? null } : {}),
        ...(body.reviewRemark !== undefined ? { reviewRemark: normalizeOptionalString(body.reviewRemark) ?? null } : {}),
        reviewedAt: now,
        reviewedById: request.user.sub,
        ...(body.status === 'approved' ? { approvedAt: now, rejectedAt: null } : {}),
        ...(body.status === 'rejected' ? { rejectedAt: now, approvedAt: null } : {})
      },
      include: {
        pickupStore: { select: { id: true, name: true, cityId: true } },
        returnStore: { select: { id: true, name: true, cityId: true } }
      }
    })

    await createAdminAuditLog(app, {
      module: 'enterprise',
      action: 'enterprise.booking.review',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'enterprise_booking_request',
      targetId: existing.id,
      reason: body.reviewRemark ?? null,
      before: {
        requestNo: existing.requestNo,
        status: existing.status,
        contractStatus: existing.contractStatus,
        invoiceStatus: existing.invoiceStatus,
        creditStatus: existing.creditStatus,
        settlementStatus: existing.settlementStatus
      },
      after: {
        requestNo: updated.requestNo,
        status: updated.status,
        contractStatus: updated.contractStatus,
        invoiceStatus: updated.invoiceStatus,
        creditStatus: updated.creditStatus,
        settlementStatus: updated.settlementStatus
      }
    })

    return success(toEnterpriseBookingRequestPayload(updated))
  })
}
