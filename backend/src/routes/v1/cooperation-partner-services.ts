import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { createHttpError } from '../admin-helpers.js'
import { quoteStatuses } from '../../services/cooperation-service-quotes.js'
import { requireActiveCooperationPartner } from '../../services/cooperation-partner-identity-service.js'

import { bookingStatusFilter, bookingVehicleWhere, cooperationBookingSchema, createCooperationBooking, requireCooperationExecution } from '../../services/cooperation-service-booking.js'

const quoteInputSchema = z.object({
  serviceCode: z.string().trim().min(1).max(60),
  storeScopeMode: z.enum(['all_stores', 'selected_stores']).default('selected_stores'),
  storeIds: z.array(z.string().trim().min(1)).max(200).default([]),
  priceCents: z.number().int().nonnegative().max(2147483647),
  pricingUnit: z.enum(['per_service', 'per_day', 'per_hour', 'per_item', 'fixed']).default('per_service'),
  validFrom: z.string().datetime({ offset: true }).nullable().optional(),
  validTo: z.string().datetime({ offset: true }).nullable().optional()
}).strict()

import { authenticateCooperationPartnerPortal } from '../../services/cooperation-partner-portal-auth.js'
import { readCooperationVehicleCase } from '../../services/cooperation-parking.js'

const collaborationRateSchema = z.object({ config: z.object({ handoverPairCents: z.number(), parkingDayCents: z.number() }) })

const applicationSelect = {
  id: true, serviceNo: true, externalOrderNo: true, storeId: true, store: { select: { name: true } },
  status: true, vehicleId: true, vehicleName: true, licensePlate: true, ruleSnapshot: true,
  handoverAmountCents: true, parking: { select: { amountCents: true } },
  expectedStartAt: true, expectedEndAt: true, contactName: true, contactPhone: true, services: true, createdAt: true
} satisfies Prisma.CooperationServiceOrderSelect

function applicationPayload({ store, ruleSnapshot, ...item }: Prisma.CooperationServiceOrderGetPayload<{ select: typeof applicationSelect }>) {
  const rate = collaborationRateSchema.safeParse(ruleSnapshot)
  return { ...item, storeName: store.name, ...readCooperationVehicleCase(ruleSnapshot), frozenRates: rate.success ? rate.data.config : null }
}

function partnerApplicationWhere(partner: { id: string; storeScopeMode: string; stores: { storeId: string }[] }): Prisma.CooperationServiceOrderWhereInput {
  return {
    partnerId: partner.id, orderType: 'external', OR: ['in_library', 'outside_library'].map(vehicleCase => ({ ruleSnapshot: { path: '$.vehicleCase', equals: vehicleCase } })),
    ...(partner.storeScopeMode === 'all_stores' ? {} : { storeId: { in: partner.stores.map(row => row.storeId) } })
  }
}

export async function registerCooperationPartnerServiceRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/my-handover', { preHandler: [app.authenticate] }, async request => {
    requireCooperationExecution()
    const partner = await requireActiveCooperationPartner(app.prisma, request.user.sub)
    if (!partner) throw createHttpError(403, '当前账号未绑定合作方')
    const query = z.object({
      page: z.coerce.number().int().positive().default(1)
    }).parse(request.query)
    const where = {
      partnerId: partner.id,
      orderType: 'external',
      ...(partner.storeScopeMode === 'all_stores' ? {} : { storeId: { in: partner.stores.map(store => store.storeId) } })
    }
    const [items, total, rental] = await Promise.all([
      app.prisma.cooperationServiceOrder.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * 20, take: 20,
        select: { id: true, serviceNo: true, externalOrderNo: true, vehicleName: true, licensePlate: true, expectedStartAt: true,
          expectedEndAt: true, services: true, status: true, handoverAmountCents: true, ruleSnapshot: true,
          parking: { select: { amountCents: true } }
        }
      }),
      app.prisma.cooperationServiceOrder.count({ where }),
      process.env.COMMISSION_MANAGEMENT_ENABLED === 'true' ? app.prisma.commissionAllocation.findMany({
        where: { partyId: partner.id, partyRole: { in: ['vehicle_source', 'vehicle_source_floor', 'distributor', 'store', 'operator'] },
          attributionSnapshot: { path: '$.rentalSource', not: Prisma.AnyNull } },
        orderBy: [{ settledAt: 'desc' }, { id: 'desc' }], take: 30,
        select: { id: true, orderId: true, orderNo: true, partyRole: true, amountCents: true, adjustmentCents: true, settledAt: true }
      }) : []
    ])
    const posted = new Set((rental.length ? await app.prisma.order.findMany({
      where: { id: { in: rental.map(row => row.orderId) }, status: { in: ['completed', 'settled'] },
        attributionSnapshot: { path: '$.rentalCommissionPostedAt', not: Prisma.AnyNull } },
      select: { id: true }
    }) : []).map(order => order.id))
    return success({ items: items.map(({ ruleSnapshot, ...item }) => {
      const rule = z.object({ config: z.object({ handoverPairCents: z.number(), parkingDayCents: z.number() }) }).safeParse(ruleSnapshot)
      return { ...item, frozenRates: rule.success ? rule.data.config : null }
    }), rental: rental.map(({ orderId, ...row }) => ({ ...row, posted: posted.has(orderId) })), total, page: query.page, pageSize: 20 })
  })
  const base = '/v1/cooperation/partner-applications'
  app.get(`${base}/options`, async request => {
    requireCooperationExecution()
    const partner = await authenticateCooperationPartnerPortal(app, request)
    const query = z.object({ storeId: z.string().min(1).optional(), keyword: z.string().trim().max(120).default('') }).parse(request.query)
    const stores = await app.prisma.store.findMany({
      where: { status: 'active', ...(partner.storeScopeMode === 'all_stores' ? {} : { id: { in: partner.stores.map(store => store.storeId) } }) },
      select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }]
    })
    if (query.storeId && !stores.some(store => store.id === query.storeId)) throw createHttpError(403, '所选门店超出合作方档案适用范围')
    const vehicles = query.storeId ? await app.prisma.vehicle.findMany({
      where: {
        ...bookingVehicleWhere(query.storeId),
        ...(query.keyword ? { AND: [{ OR: [{ name: { contains: query.keyword } }, { licensePlate: { contains: query.keyword } }] }] } : {})
      },
      select: { id: true, name: true, licensePlate: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 50
    }) : []
    return success({ stores, vehicles })
  })
  app.get(base, async request => {
    requireCooperationExecution()
    const partner = await authenticateCooperationPartnerPortal(app, request)
    const query = z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      keyword: z.string().trim().max(120).default(''),
      storeId: z.string().min(1).optional(),
      status: z.enum(['pending', 'in_progress', 'pending_partner_handover', 'completed', 'rejected', 'withdrawn']).optional(),
      service: z.enum(['handover', 'parking']).optional()
    }).parse(request.query)
    if (query.storeId && partner.storeScopeMode !== 'all_stores' && !partner.stores.some(store => store.storeId === query.storeId)) {
      throw createHttpError(403, '所选门店超出合作方档案适用范围')
    }
    const where: Prisma.CooperationServiceOrderWhereInput = {
      AND: [{ ...partnerApplicationWhere(partner), ...(query.status ? { status: bookingStatusFilter(query.status) } : {}) },
        { storeId: query.storeId }],
      ...(query.service ? { services: { array_contains: [query.service] } } : {}),
      ...(query.keyword ? { OR: [{ serviceNo: { contains: query.keyword } }, { externalOrderNo: { contains: query.keyword } },
        { licensePlate: { contains: query.keyword } }, { contactName: { contains: query.keyword } }, { contactPhone: { contains: query.keyword } }] } : {})
    }
    const [items, total] = await Promise.all([
      app.prisma.cooperationServiceOrder.findMany({ where, select: applicationSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * 20, take: 20 }),
      app.prisma.cooperationServiceOrder.count({ where })
    ])
    return success({ items: items.map(applicationPayload), total, page: query.page, pageSize: 20 })
  })
  app.get(`${base}/:id`, async request => {
    requireCooperationExecution()
    const partner = await authenticateCooperationPartnerPortal(app, request)
    const { id } = z.object({ id: z.string().min(1).max(100) }).parse(request.params)
    const item = await app.prisma.cooperationServiceOrder.findFirst({ where: { id, ...partnerApplicationWhere(partner) }, select: applicationSelect })
    if (!item) throw createHttpError(404, '合作商服务申请不存在')
    return success(applicationPayload(item))
  })
  app.post(base, async request => {
    requireCooperationExecution()
    const partner = await authenticateCooperationPartnerPortal(app, request)
    const parsed = cooperationBookingSchema.safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, parsed.error.issues.find(issue => issue.code === 'custom')?.message ?? '请核对合作商服务申请资料')
    const item = await app.prisma.$transaction(tx => createCooperationBooking(tx, parsed.data, { id: partner.accountId, partnerId: partner.id }))
    return success({ id: item.id, serviceNo: item.serviceNo })
  })
  app.get('/v1/cooperation/my-service-quotes', { preHandler: [app.authenticate] }, async request => {
    if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
    const partner = await requireActiveCooperationPartner(app.prisma, request.user.sub)
    if (!partner) throw createHttpError(403, '当前账号未绑定合作方')
    const query = z.object({ status: z.enum(quoteStatuses).optional() }).parse(request.query)
    return success(await app.prisma.cooperationPartnerServiceQuote.findMany({ where: { partnerId: partner.id, ...(query.status ? { status: query.status } : {}) }, include: { serviceCatalogItem: true }, orderBy: [{ updatedAt: 'desc' }, { version: 'desc' }] }))
  })
  app.post('/v1/cooperation/my-service-quotes', { preHandler: [app.authenticate] }, async request => {
    if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
    const partner = await requireActiveCooperationPartner(app.prisma, request.user.sub)
    if (!partner || partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
    const body = quoteInputSchema.parse(request.body)
    if (body.serviceCode === 'cleaning') throw createHttpError(400, '整备使用固定价套餐任务，不接受报价')
    if (body.storeScopeMode === 'selected_stores' && body.storeIds.length === 0) throw createHttpError(400, '请选择至少一个报价适用门店')
    const allowedStoreIds = partner.storeScopeMode === 'all_stores' ? (await app.prisma.store.findMany({ select: { id: true } })).map(item => item.id) : partner.stores.map(item => item.storeId)
    if (body.storeIds.some(storeId => !allowedStoreIds.includes(storeId))) throw createHttpError(403, '报价门店超出合作方适用范围')
    if (body.validFrom && body.validTo && new Date(body.validFrom) > new Date(body.validTo)) throw createHttpError(400, '报价生效时间不能晚于失效时间')
    const item = await app.prisma.serviceCatalogItem.findUnique({ where: { serviceCode: body.serviceCode }, select: { id: true, status: true, customerVisible: true } })
    if (!item || item.status !== 'active' || !item.customerVisible) throw createHttpError(400, '服务项目不存在、已停用或暂不接受合作方报价')
    const capability = await app.prisma.cooperationPartnerServiceCapability.findUnique({ where: { partnerId_serviceCatalogItemId: { partnerId: partner.id, serviceCatalogItemId: item.id } } })
    if (!capability || capability.status !== 'active') throw createHttpError(400, '请先在合作方档案中开通该服务能力')
    return success(await app.prisma.$transaction(async tx => {
      const latest = await tx.cooperationPartnerServiceQuote.findFirst({ where: { partnerId: partner.id, serviceCatalogItemId: item.id }, orderBy: { version: 'desc' } })
      return tx.cooperationPartnerServiceQuote.create({ data: { partnerId: partner.id, serviceCatalogItemId: item.id, version: (latest?.version ?? 0) + 1, storeScopeMode: body.storeScopeMode, storeIdsSnapshot: body.storeIds as Prisma.InputJsonValue, priceCents: body.priceCents, pricingUnit: body.pricingUnit, status: 'pending_review', submittedAt: new Date(), validFrom: body.validFrom ? new Date(body.validFrom) : null, validTo: body.validTo ? new Date(body.validTo) : null, createdById: request.user.sub }, include: { serviceCatalogItem: true } })
    }))
  })
  app.get('/v1/cooperation/my-services', { preHandler: [app.authenticate] }, async request => {
    if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
    const partner = await requireActiveCooperationPartner(app.prisma, request.user.sub)
    if (!partner) throw createHttpError(403, '当前账号未绑定合作方')
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { partnerId: partner.id }
    const [items, total, stores, quotes, serviceCatalog] = await Promise.all([
      app.prisma.cooperationServiceOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: { workOrder: { select: { id: true, workOrderNo: true, serviceCode: true, status: true, acceptanceSnapshot: true } } } }),
      app.prisma.cooperationServiceOrder.count({ where }),
      app.prisma.store.findMany({ where: partner.storeScopeMode === 'all_stores' ? {} : { id: { in: partner.stores.map(item => item.storeId) } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      app.prisma.cooperationPartnerServiceQuote.findMany({ where: { partnerId: partner.id, status: 'approved' }, include: { serviceCatalogItem: true }, orderBy: [{ updatedAt: 'desc' }, { version: 'desc' }] }),
      app.prisma.serviceCatalogItem.findMany({
        where: {
          category: 'cooperation', status: 'active', customerVisible: true,
          partnerCapabilities: { some: { partnerId: partner.id, status: 'active', OR: [{ validFrom: null }, { validFrom: { lte: new Date() } }], AND: [{ OR: [{ validTo: null }, { validTo: { gte: new Date() } }] }] } }
        },
        orderBy: [{ serviceCode: 'asc' }]
      })
    ])
    return success({ items: items.map(item => ({ ...item, workOrderId: item.workOrder?.id ?? null, workOrderNo: item.workOrder?.workOrderNo ?? null, workOrderStatus: item.workOrder?.status ?? null, workOrderServiceCode: item.workOrder?.serviceCode ?? null, acceptanceSnapshot: item.workOrder?.acceptanceSnapshot ?? null })), total, page: query.page, pageSize: query.pageSize, options: { stores, quotes, serviceCatalog } })
  })

}
