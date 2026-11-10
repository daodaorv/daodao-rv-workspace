import type { FastifyInstance } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  generateEnterpriseBookingRequestNo,
  toEnterpriseBookingRequestPayload,
  yuanToCents
} from '../services/enterprise-booking-service.js'
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { customAlphabet } from 'nanoid'
import { createUnifiedBusinessPayment } from '../services/unified-business-payment-service.js'
import { createWalletTransaction, generateWalletFreezeNo, getWalletAvailability } from '../services/wallet-service.js'
import { consumeWalletFunds } from '../services/wallet-funding-service.js'

const enterpriseOrderNo = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 10)
const enterpriseGuaranteeNo = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 12)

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

async function buildEnterpriseBookingWhere(app: FastifyInstance, query: z.infer<typeof listEnterpriseBookingQuerySchema>) {
  return {
    ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
    ...(query.businessScenario && query.businessScenario !== 'all' ? { businessScenario: query.businessScenario } : {}),
    ...(query.settlementStatus && query.settlementStatus !== 'all' ? { settlementStatus: query.settlementStatus } : {}),
    ...(query.keyword
      ? await insensitiveWhere(app.prisma, 'EnterpriseBookingRequest', ['requestNo', 'companyName', 'contactName', 'contactPhone'], query.keyword)
      : {})
  }
}

export async function registerAdminEnterpriseBookingRoutes(app: FastifyInstance) {
  app.get('/v1/enterprise-bookings', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listEnterpriseBookingQuerySchema.parse(request.query)
    const where = await buildEnterpriseBookingWhere(app, query)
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

  app.post('/v1/enterprise-bookings/:id/convert', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const requestRecord = await app.prisma.enterpriseBookingRequest.findFirst({ where: { OR: [{ id }, { requestNo: id }] } })
    if (!requestRecord) throw createHttpError(404, '企业团建需求不存在')
    if (requestRecord.status !== 'approved') throw createHttpError(409, '只有已批准的企业需求才能转换订单')
    if (requestRecord.contractRequired && requestRecord.contractStatus !== 'signed') throw createHttpError(409, '企业合同尚未签署')
    if (requestRecord.creditRequired && requestRecord.creditStatus !== 'approved') throw createHttpError(409, '企业授信尚未批准')
    const result = await app.prisma.$transaction(async tx => {
      const existing = await tx.enterpriseMasterOrder.findFirst({ where: { enterpriseRequestId: requestRecord.id } })
      if (existing) return existing
      const master = await tx.enterpriseMasterOrder.create({ data: { masterOrderNo: `EM${enterpriseOrderNo()}`, accountId: requestRecord.accountId, enterpriseRequestId: requestRecord.id, status: 'quoted', creditStatus: requestRecord.creditRequired ? 'approved' : 'not_required', contractStatus: requestRecord.contractRequired ? 'signed' : 'not_required', contractSnapshot: { requestNo: requestRecord.requestNo, companyName: requestRecord.companyName }, vehicleSnapshot: { vehicleCount: requestRecord.vehicleCount, startTime: requestRecord.startTime.toISOString(), endTime: requestRecord.endTime.toISOString() } } })
      for (let index = 0; index < requestRecord.vehicleCount; index += 1) await tx.enterpriseRentalSubOrder.create({ data: { subOrderNo: `${master.masterOrderNo}-${index + 1}`, masterOrderId: master.id, status: 'pending', inventoryStatus: 'pending', vehicleSnapshot: { sequence: index + 1 } } })
      await tx.enterpriseBookingRequest.update({ where: { id: requestRecord.id }, data: { status: 'converted' } })
      return master
    })
    return success({ masterOrderId: result.id, masterOrderNo: result.masterOrderNo, status: result.status })
  })

  app.get('/v1/enterprise-master-orders', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = z.object({ status: z.string().trim().optional(), accountId: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { ...(query.status ? { status: query.status } : {}), ...(query.accountId ? { accountId: query.accountId } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.enterpriseMasterOrder.findMany({ where, include: { subOrders: { orderBy: { subOrderNo: 'asc' } }, invoices: { orderBy: { createdAt: 'desc' }, take: 1 } }, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.enterpriseMasterOrder.count({ where })
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/enterprise-master-orders/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const master = await app.prisma.enterpriseMasterOrder.findUnique({
      where: { id },
      include: {
        subOrders: { orderBy: { subOrderNo: 'asc' } },
        guaranteeLedgers: { orderBy: { createdAt: 'asc' } },
        invoices: { orderBy: { createdAt: 'desc' }, take: 10 }
      }
    })
    if (!master) throw createHttpError(404, '企业主订单不存在')
    return success(master)
  })

  app.post('/v1/enterprise-master-orders/:id/pay-online', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ provider: z.enum(['wechat', 'alipay']), authCode: z.string().trim().min(1) }).strict().parse(request.body)
    const master = await app.prisma.enterpriseMasterOrder.findUnique({ where: { id }, select: { id: true, accountId: true, actualAmount: true, status: true } })
    if (!master) throw createHttpError(404, '企业主订单不存在')
    if (!['quoted', 'pending_payment'].includes(master.status) || master.actualAmount <= 0) throw createHttpError(409, '企业主订单当前不可支付')
    const payment = await createUnifiedBusinessPayment({ businessType: 'enterprise_master', businessId: master.id, accountId: master.accountId, provider: body.provider, amount: master.actualAmount, authCode: body.authCode })
    await app.prisma.enterpriseMasterOrder.update({ where: { id: master.id }, data: { status: 'pending_payment' } })
    return success({ paymentNo: payment.paymentNo, provider: payment.provider, amount: centsToYuan(payment.amount), paymentParams: payment.paymentParams })
  })

  app.get('/v1/enterprise-master-orders/:id/guarantees', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const master = await app.prisma.enterpriseMasterOrder.findUnique({ where: { id }, select: { id: true } })
    if (!master) throw createHttpError(404, '企业主订单不存在')
    return success(await app.prisma.enterpriseGuaranteeLedger.findMany({ where: { masterOrderId: id }, orderBy: { createdAt: 'asc' } }))
  })

  app.post('/v1/enterprise-guarantees/:id/pay-online', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ provider: z.enum(['wechat', 'alipay']), authCode: z.string().trim().min(1) }).strict().parse(request.body)
    const guarantee = await app.prisma.enterpriseGuaranteeLedger.findUnique({ where: { id } })
    if (!guarantee) throw createHttpError(404, '企业保证金台账不存在')
    if (guarantee.status !== 'pending' || guarantee.amount <= 0) throw createHttpError(409, '企业保证金当前不可支付')
    const payment = await createUnifiedBusinessPayment({ businessType: 'enterprise_guarantee', businessId: guarantee.id, accountId: guarantee.accountId, provider: body.provider, amount: guarantee.amount, authCode: body.authCode })
    return success({ paymentNo: payment.paymentNo, provider: payment.provider, amount: centsToYuan(payment.amount), paymentParams: payment.paymentParams })
  })

  app.post('/v1/enterprise-guarantees/:id/pay-wallet', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const result = await app.prisma.$transaction(async tx => {
      const guarantee = await tx.enterpriseGuaranteeLedger.findUnique({ where: { id } })
      if (!guarantee) throw createHttpError(404, '企业保证金台账不存在')
      if (guarantee.status === 'frozen') return guarantee
      if (guarantee.status !== 'pending' || guarantee.amount <= 0) throw createHttpError(409, '企业保证金当前不可支付')
      const availability = await getWalletAvailability(tx, guarantee.accountId)
      if (!availability || availability.availableBalance < guarantee.amount) throw createHttpError(409, '企业账户余额不足')
      const frozen = await tx.enterpriseGuaranteeLedger.update({ where: { id }, data: { status: 'frozen', frozenAmount: guarantee.amount, operatedAt: new Date(), operatedById: request.user.sub } })
      const freeze = await tx.walletFreezeLedger.create({ data: { freezeNo: generateWalletFreezeNo(), accountId: guarantee.accountId, freezeType: `enterprise_${guarantee.guaranteeType}`, status: 'active', amount: guarantee.amount, remainingAmount: guarantee.amount, reason: `企业主订单共享${guarantee.guaranteeType === 'vehicle' ? '车辆' : '违章'}保证金`, relatedType: 'enterprise_guarantee_ledger', relatedId: guarantee.id, operatedAt: new Date(), operatedById: request.user.sub } })
      const consumed = await consumeWalletFunds(tx, { accountId: guarantee.accountId, amount: guarantee.amount, relatedType: 'enterprise_guarantee_ledger', relatedId: guarantee.id, description: `企业共享保证金 ${guarantee.guaranteeNo}` })
      await createWalletTransaction(tx, { accountId: guarantee.accountId, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount: guarantee.amount, balanceAfter: consumed.balanceAfter, description: `企业共享保证金 ${guarantee.guaranteeNo}`, relatedType: 'enterprise_guarantee_ledger', relatedId: guarantee.id })
      return { ...frozen, freezeNo: freeze.freezeNo }
    })
    return success({ guaranteeNo: result.guaranteeNo, status: result.status, amount: centsToYuan(result.amount), freezeNo: 'freezeNo' in result ? result.freezeNo : null })
  })

  app.post('/v1/enterprise-master-orders/:id/guarantees', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ vehicleAmount: z.number().nonnegative().default(0), trafficAmount: z.number().nonnegative().default(0) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const master = await tx.enterpriseMasterOrder.findUnique({ where: { id }, select: { id: true, accountId: true } })
      if (!master) throw createHttpError(404, '企业主订单不存在')
      await tx.enterpriseGuaranteeLedger.deleteMany({ where: { masterOrderId: id, status: 'pending' } })
      const rows = []
      for (const [guaranteeType, amount] of [['vehicle', body.vehicleAmount], ['traffic', body.trafficAmount]] as const) {
        const cents = Math.round(amount * 100)
        if (cents <= 0) continue
        rows.push(await tx.enterpriseGuaranteeLedger.create({ data: { guaranteeNo: `EG${enterpriseGuaranteeNo()}`, masterOrderId: id, accountId: master.accountId, guaranteeType, status: 'pending', amount: cents, frozenAmount: 0, reason: '企业主订单共享保证金' } }))
      }
      await tx.enterpriseMasterOrder.update({ where: { id }, data: { guaranteeAmount: rows.reduce((sum, row) => sum + row.amount, 0) } })
      return rows
    })
    return success(result.map(row => ({ ...row, amount: centsToYuan(row.amount) })))
  })

  app.post('/v1/enterprise-master-orders/:id/invoice', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const result = await app.prisma.$transaction(async tx => {
      const master = await tx.enterpriseMasterOrder.findUnique({ where: { id }, include: { subOrders: { orderBy: { subOrderNo: 'asc' } } } })
      if (!master) throw createHttpError(404, '企业主订单不存在')
      if (!['paid', 'partially_fulfilled', 'fulfilled', 'settled'].includes(master.status) && master.paymentStatus !== 'paid') throw createHttpError(409, '企业主订单尚未完成收款')
      const existing = await tx.enterpriseInvoice.findFirst({ where: { masterOrderId: id, status: { in: ['pending', 'issued'] } } })
      if (existing) return existing
      const detailSnapshot = master.subOrders.map(item => ({ subOrderNo: item.subOrderNo, amount: item.actualAmount, status: item.status, vehicle: item.vehicleSnapshot }))
      return tx.enterpriseInvoice.create({ data: { invoiceNo: `EI${Date.now()}${enterpriseOrderNo()}`, masterOrderId: id, accountId: master.accountId, amount: master.actualAmount, status: 'pending', detailSnapshot } })
    })
    return success({ id: result.id, invoiceNo: result.invoiceNo, status: result.status, amount: centsToYuan(result.amount), detailSnapshot: result.detailSnapshot })
  })

  app.post('/v1/enterprise-sub-orders/:id/assign-vehicle', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ vehicleId: z.string().trim().min(1) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const sub = await tx.enterpriseRentalSubOrder.findUnique({ where: { id } })
      if (!sub) throw createHttpError(404, '企业租赁子订单不存在')
      const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, select: { id: true, name: true, brand: true, model: true, licensePlate: true, status: true } })
      if (!vehicle) throw createHttpError(404, '车辆不存在')
      if (['retired', 'maintenance', 'rented'].includes(vehicle.status)) throw createHttpError(409, '车辆当前不可分配')
      const parked = await tx.staticParkingVehicle.findFirst({ where: { libraryVehicleId: vehicle.id, status: { in: ['parked', 'checked_in', 'active'] } }, select: { id: true } })
      if (parked) throw createHttpError(409, '车辆处于静态停放状态，不能进入租赁池')
      const duplicate = await tx.enterpriseRentalSubOrder.findFirst({ where: { masterOrderId: sub.masterOrderId, vehicleId: vehicle.id, id: { not: sub.id }, status: { notIn: ['cancelled', 'refunded'] } } })
      if (duplicate) throw createHttpError(409, '同一企业主订单内该车辆已分配给其他子订单')
      return tx.enterpriseRentalSubOrder.update({ where: { id }, data: { vehicleId: vehicle.id, inventoryStatus: 'confirmed', status: 'ready', vehicleSnapshot: vehicle } })
    })
    return success({ id: result.id, subOrderNo: result.subOrderNo, vehicleId: result.vehicleId, inventoryStatus: result.inventoryStatus, status: result.status })
  })

  app.post('/v1/enterprise-sub-orders/:id/requote', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ amount: z.number().nonnegative(), enterpriseConfirmed: z.boolean() }).strict().parse(request.body)
    if (!body.enterpriseConfirmed) throw createHttpError(409, '企业尚未确认本次差额报价')
    const result = await app.prisma.$transaction(async tx => {
      const sub = await tx.enterpriseRentalSubOrder.findUnique({ where: { id }, include: { masterOrder: true } })
      if (!sub) throw createHttpError(404, '企业租赁子订单不存在')
      if (sub.masterOrder.paymentStatus === 'paid') throw createHttpError(409, '主订单已支付，差额报价需走补款流程')
      const amount = Math.round(body.amount * 100)
      const updated = await tx.enterpriseRentalSubOrder.update({ where: { id }, data: { quoteAmount: amount, actualAmount: amount } })
      const total = await tx.enterpriseRentalSubOrder.aggregate({ where: { masterOrderId: sub.masterOrderId }, _sum: { quoteAmount: true, actualAmount: true } })
      await tx.enterpriseMasterOrder.update({ where: { id: sub.masterOrderId }, data: { totalAmount: total._sum.quoteAmount ?? 0, actualAmount: total._sum.actualAmount ?? 0, status: 'quoted' } })
      return updated
    })
    return success({ id: result.id, subOrderNo: result.subOrderNo, quoteAmount: centsToYuan(result.quoteAmount), actualAmount: centsToYuan(result.actualAmount), enterpriseConfirmed: true })
  })

  app.post('/v1/enterprise-sub-orders/:id/fulfill', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const result = await app.prisma.$transaction(async tx => {
      const sub = await tx.enterpriseRentalSubOrder.findUnique({ where: { id }, select: { id: true, masterOrderId: true, status: true, inventoryStatus: true } })
      if (!sub) throw createHttpError(404, '企业租赁子订单不存在')
      if (sub.inventoryStatus !== 'confirmed') throw createHttpError(409, '子订单尚未确认车辆库存')
      if (['cancelled', 'refunded'].includes(sub.status)) throw createHttpError(409, '子订单已取消或退款')
      const updated = await tx.enterpriseRentalSubOrder.update({ where: { id }, data: { status: 'fulfilled' } })
      const states = await tx.enterpriseRentalSubOrder.findMany({ where: { masterOrderId: sub.masterOrderId }, select: { status: true } })
      const fulfilled = states.filter(item => item.status === 'fulfilled').length
      const active = states.filter(item => !['cancelled', 'refunded'].includes(item.status)).length
      await tx.enterpriseMasterOrder.update({ where: { id: sub.masterOrderId }, data: { status: active > 0 && fulfilled === active ? 'fulfilled' : 'partially_fulfilled' } })
      return updated
    })
    return success({ id: result.id, status: result.status })
  })

  app.post('/v1/enterprise-sub-orders/:id/resolve-inventory', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ action: z.enum(['replace', 'refund']), vehicleId: z.string().trim().min(1).optional(), refundAmount: z.number().nonnegative().optional() }).strict().parse(request.body)
    if (body.action === 'replace' && !body.vehicleId) throw createHttpError(400, '替换车辆时必须提供车辆')
    const result = await app.prisma.$transaction(async tx => {
      const sub = await tx.enterpriseRentalSubOrder.findUnique({ where: { id } })
      if (!sub) throw createHttpError(404, '企业租赁子订单不存在')
      if (body.action === 'replace') {
        const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId! }, select: { id: true, name: true, brand: true, model: true, licensePlate: true, status: true } })
        if (!vehicle || ['retired', 'maintenance', 'rented'].includes(vehicle.status)) throw createHttpError(409, '替换车辆当前不可用')
        const parked = await tx.staticParkingVehicle.findFirst({ where: { libraryVehicleId: vehicle.id, status: { in: ['parked', 'checked_in', 'active'] } }, select: { id: true } })
        if (parked) throw createHttpError(409, '车辆处于静态停放状态，不能进入租赁池')
        return tx.enterpriseRentalSubOrder.update({ where: { id }, data: { vehicleId: vehicle.id, inventoryStatus: 'confirmed', status: 'ready', vehicleSnapshot: vehicle } })
      }
      return tx.enterpriseRentalSubOrder.update({ where: { id }, data: { status: 'refunded', inventoryStatus: 'rejected', refundAmount: Math.round((body.refundAmount ?? sub.actualAmount / 100) * 100) } })
    })
    return success({ id: result.id, subOrderNo: result.subOrderNo, status: result.status, inventoryStatus: result.inventoryStatus, vehicleId: result.vehicleId, refundAmount: centsToYuan(result.refundAmount) })
  })

  app.post('/v1/enterprise-sub-orders/:id/deduct-guarantee', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ amount: z.number().positive(), reason: z.string().trim().min(1).max(1000) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const sub = await tx.enterpriseRentalSubOrder.findUnique({ where: { id }, select: { id: true, masterOrderId: true, status: true } })
      if (!sub) throw createHttpError(404, '企业租赁子订单不存在')
      const requested = Math.round(body.amount * 100)
      const ledgers = await tx.enterpriseGuaranteeLedger.findMany({ where: { masterOrderId: sub.masterOrderId, status: { in: ['frozen', 'partially_deducted'] } }, orderBy: [{ guaranteeType: 'asc' }, { createdAt: 'asc' }] })
      ledgers.sort((left, right) => (left.guaranteeType === 'vehicle' ? -1 : right.guaranteeType === 'vehicle' ? 1 : left.createdAt.getTime() - right.createdAt.getTime()))
      let remaining = requested
      const allocations: Array<{ guaranteeNo: string; guaranteeType: string; amount: number }> = []
      for (const ledger of ledgers) {
        if (remaining <= 0) break
        const available = Math.max(0, ledger.frozenAmount - ledger.deductedAmount - ledger.releasedAmount)
        const deduction = Math.min(remaining, available)
        if (!deduction) continue
        await tx.enterpriseGuaranteeLedger.update({ where: { id: ledger.id }, data: { deductedAmount: { increment: deduction }, status: deduction >= available ? 'deducted' : 'partially_deducted', operatedAt: new Date(), reason: body.reason } })
        allocations.push({ guaranteeNo: ledger.guaranteeNo, guaranteeType: ledger.guaranteeType, amount: deduction })
        remaining -= deduction
      }
      if (remaining > 0) throw createHttpError(409, '企业共享保证金余额不足')
      const updated = await tx.enterpriseRentalSubOrder.update({ where: { id }, data: { status: 'suspended' } })
      return { updated, allocations }
    })
    return success({ id: result.updated.id, subOrderNo: result.updated.subOrderNo, status: result.updated.status, allocations: result.allocations.map(item => ({ ...item, amount: centsToYuan(item.amount) })) })
  })
}
