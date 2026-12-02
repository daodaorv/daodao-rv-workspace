import { acquireTransactionLock } from '../../lib/transaction-lock.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { createHttpError } from '../admin-helpers.js'
import { isVehicleType } from '../../lib/vehicle-types.js'
import { resolveResourceAttribution } from '../../services/cooperation-attribution-service.js'
import { normalizeCooperationServiceCodes, requireActiveServiceCatalogItem } from '../../services/service-catalog.js'
import { ensureUnifiedServiceWorkOrder } from '../../services/service-work-order-service.js'
import { quoteStatuses, quoteSnapshot } from '../../services/cooperation-service-quotes.js'
import { capabilityCoversStores } from '../../services/cooperation-service-capabilities.js'
import { requireActiveCooperationPartner } from '../../services/cooperation-partner-identity-service.js'

import { cooperationBookingSchema, createCooperationBooking, requireCooperationExecution } from '../../services/cooperation-service-booking.js'

const partnerBookingSchema = z.object({
  requestId: z.string().uuid(),
  externalOrderNo: z.string().trim().min(1).max(120),
  vehicleId: z.string().min(1),
  services: z.array(z.enum(['handover', 'parking'])).min(1).max(2),
  expectedStartAt: z.string().datetime({ offset: true }),
  expectedEndAt: z.string().datetime({ offset: true }),
  contactName: z.string().optional(),
  contactPhone: z.string().optional(),
  remark: z.string().optional()
}).strict()

const inputSchema = z.object({
  requestId: z.string().uuid(), storeId: z.string().min(1), ruleId: z.string().min(1).optional(), quoteId: z.string().min(1),
  externalOrderNo: z.string().trim().max(120).default(''), vehicleName: z.string().trim().min(2).max(120),
  licensePlate: z.string().trim().min(2).max(30).regex(/^[\p{L}\p{N}-]+$/u).transform(value => value.toUpperCase()),
  vehicleType: z.string().refine(isVehicleType), contactName: z.string().trim().min(1).max(60), contactPhone: z.string().regex(/^1[3-9]\d{9}$/),
  services: z.array(z.enum(['handover', 'pickup', 'return', 'parking'])).min(1).max(3).refine(values => new Set(values).size === values.length),
  expectedStartAt: z.string().datetime({ offset: true }), expectedEndAt: z.string().datetime({ offset: true }).nullable().default(null), remark: z.string().trim().max(1000).default('')
}).strict().refine(value => !value.expectedEndAt || Date.parse(value.expectedEndAt) >= Date.parse(value.expectedStartAt), '预计结束不能早于开始')

const quoteInputSchema = z.object({
  serviceCode: z.string().trim().min(1).max(60),
  storeScopeMode: z.enum(['all_stores', 'selected_stores']).default('selected_stores'),
  storeIds: z.array(z.string().trim().min(1)).max(200).default([]),
  priceCents: z.number().int().nonnegative().max(2147483647),
  pricingUnit: z.enum(['per_service', 'per_day', 'per_hour', 'per_item', 'fixed']).default('per_service'),
  validFrom: z.string().datetime({ offset: true }).nullable().optional(),
  validTo: z.string().datetime({ offset: true }).nullable().optional()
}).strict()

export async function registerCooperationPartnerServiceRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/my-handover', { preHandler: [app.authenticate] }, async request => {
    requireCooperationExecution()
    const partner = await requireActiveCooperationPartner(app.prisma, request.user.sub)
    if (!partner) throw createHttpError(403, '当前账号未绑定合作方')
    const query = z.object({
      page: z.coerce.number().int().positive().default(1),
      vehicleKeyword: z.string().trim().max(120).default('')
    }).parse(request.query)
    const where = { partnerId: partner.id, orderType: 'external' }
    const [items, total, vehicles, rental] = await Promise.all([
      app.prisma.cooperationServiceOrder.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * 20, take: 20,
        select: { id: true, serviceNo: true, externalOrderNo: true, vehicleName: true, licensePlate: true, expectedStartAt: true,
          expectedEndAt: true, services: true, status: true, handoverAmountCents: true, ruleSnapshot: true,
          parking: { select: { amountCents: true } },
          tasks: { select: { taskType: true, status: true } }
        }
      }),
      app.prisma.cooperationServiceOrder.count({ where }),
      app.prisma.vehicle.findMany({
        where: { sourceOwnerId: partner.id, sourceType: { in: ['partner', 'agency'] }, status: { in: ['available', 'offline'] },
          licensePlate: { not: null }, intakeAt: { not: null },
          ...(partner.storeScopeMode === 'all_stores' ? {} : { storeId: { in: partner.stores.map(store => store.storeId) } }),
          ...(query.vehicleKeyword ? { OR: [{ name: { contains: query.vehicleKeyword } }, { licensePlate: { contains: query.vehicleKeyword } }] } : {})
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 50,
        select: { id: true, name: true, licensePlate: true }
      }),
      process.env.COMMISSION_MANAGEMENT_ENABLED === 'true' ? app.prisma.commissionAllocation.findMany({
        where: { partyId: partner.id, partyRole: { in: ['vehicle_source', 'vehicle_source_floor', 'distributor', 'store', 'operator'] },
          attributionSnapshot: { path: '$.rentalSource', not: Prisma.AnyNull } },
        orderBy: [{ settledAt: 'desc' }, { id: 'desc' }], take: 30,
        select: { id: true, orderId: true, orderNo: true, partyRole: true, amountCents: true, adjustmentCents: true, settledAt: true }
      }) : []
    ])
    const posted = new Set((rental.length ? await app.prisma.order.findMany({
      where: { id: { in: rental.map(row => row.orderId) }, status: 'completed',
        attributionSnapshot: { path: '$.rentalCommissionPostedAt', not: Prisma.AnyNull } },
      select: { id: true }
    }) : []).map(order => order.id))
    return success({ items: items.map(({ ruleSnapshot, ...item }) => {
      const rule = z.object({ config: z.object({ handoverPairCents: z.number(), parkingDayCents: z.number() }) }).safeParse(ruleSnapshot)
      return { ...item, frozenRates: rule.success ? rule.data.config : null }
    }), vehicles, rental: rental.map(({ orderId, ...row }) => ({ ...row, posted: posted.has(orderId) })), total, page: query.page, pageSize: 20 })
  })
  app.post('/v1/cooperation/my-handover', { preHandler: [app.authenticate] }, async request => {
    requireCooperationExecution()
    const partner = await requireActiveCooperationPartner(app.prisma, request.user.sub)
    if (!partner) throw createHttpError(403, '当前账号未绑定合作方')
    const input = partnerBookingSchema.safeParse(request.body)
    if (!input.success) throw createHttpError(400, '请核对外部订单号、车辆、服务项目和预约起止时间')
    const parsed = cooperationBookingSchema.safeParse({ ...input.data, orderType: 'external' })
    if (!parsed.success) throw createHttpError(400, parsed.error.issues.find(issue => issue.code === 'custom')?.message ?? '请核对代交接订单资料')
    const item = await app.prisma.$transaction(tx => createCooperationBooking(tx, parsed.data, { id: request.user.sub, source: 'partner', partnerId: partner.id }))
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

  app.post('/v1/cooperation/my-services', { preHandler: [app.authenticate] }, async request => {
    if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
    const partner = await requireActiveCooperationPartner(app.prisma, request.user.sub)
    if (!partner || partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
    const body = inputSchema.parse(request.body)
    if (partner.storeScopeMode !== 'all_stores' && !partner.stores.some(store => store.storeId === body.storeId)) throw createHttpError(403, '只能提交合作方适用门店的服务')
    const legacyServices = [...body.services].sort()
    const normalizedServices = normalizeCooperationServiceCodes(legacyServices).sort()
    const id = `cs-${body.requestId}`
    return success(await app.prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, id)
      const existing = await tx.cooperationServiceOrder.findUnique({ where: { id } })
      if (existing) {
        const same = existing.partnerId === partner.id && existing.createdById === request.user.sub && existing.source === 'partner' &&
        isDeepStrictEqual(existing.storeId, body.storeId) && isDeepStrictEqual(existing.ruleId, body.ruleId ?? null) && isDeepStrictEqual(existing.quoteId, body.quoteId) &&
          isDeepStrictEqual(existing.externalOrderNo, body.externalOrderNo || null) && isDeepStrictEqual(existing.vehicleName, body.vehicleName) &&
          isDeepStrictEqual(existing.licensePlate, body.licensePlate) && isDeepStrictEqual(existing.vehicleType, body.vehicleType) &&
          isDeepStrictEqual(existing.contactName, body.contactName) && isDeepStrictEqual(existing.contactPhone, body.contactPhone) &&
          isDeepStrictEqual(existing.services, normalizedServices) && isDeepStrictEqual(existing.expectedStartAt.getTime(), Date.parse(body.expectedStartAt)) &&
          isDeepStrictEqual(existing.expectedEndAt?.getTime() ?? null, body.expectedEndAt ? Date.parse(body.expectedEndAt) : null) && isDeepStrictEqual(existing.remark, body.remark)
        if (!same) throw createHttpError(409, '该提交编号已用于其他资料，请刷新核对')
        return tx.cooperationServiceOrder.findUniqueOrThrow({ where: { id }, include: { workOrder: { select: { id: true, workOrderNo: true, serviceCode: true, status: true, acceptanceSnapshot: true } } } }).then(item => ({ ...item, workOrderId: item.workOrder?.id ?? null, workOrderNo: item.workOrder?.workOrderNo ?? null, workOrderStatus: item.workOrder?.status ?? null, workOrderServiceCode: item.workOrder?.serviceCode ?? null, acceptanceSnapshot: item.workOrder?.acceptanceSnapshot ?? null }))
      }
      const quote = await tx.cooperationPartnerServiceQuote.findFirst({ where: { id: body.quoteId, partnerId: partner.id, status: 'approved', serviceCatalogItem: { serviceCode: { in: ['handover', 'parking'] } } } })
      if (!quote) throw createHttpError(400, '合作商报价尚未通过平台审核或已失效')
      const quoteNow = new Date()
      if ((quote.validFrom && quote.validFrom > quoteNow) || (quote.validTo && quote.validTo < quoteNow) || (quote.storeScopeMode === 'selected_stores' && !(quote.storeIdsSnapshot as unknown[]).map(String).includes(body.storeId))) throw createHttpError(400, '合作商报价当前不适用于所选门店或时间')
      const vehicle = await tx.vehicle.findUnique({ where: { licensePlate: body.licensePlate }, select: { id: true } })
      const attribution = vehicle ? await resolveResourceAttribution(tx, 'vehicle', vehicle.id) : null
      const serviceCode = normalizedServices.includes('handover') ? 'handover' : 'parking'
      const catalogItem = await requireActiveServiceCatalogItem(tx, serviceCode)
      if (!catalogItem || catalogItem.category !== 'cooperation') throw createHttpError(400, '合作服务项目未在统一服务目录中启用')
      const capability = await tx.cooperationPartnerServiceCapability.findUnique({ where: { partnerId_serviceCatalogItemId: { partnerId: partner.id, serviceCatalogItemId: catalogItem.id } } })
      const now = new Date()
      if (!capability || capability.status !== 'active' || (capability.validFrom && capability.validFrom > now) || (capability.validTo && capability.validTo < now)) throw createHttpError(400, '当前合作方没有该服务能力或能力已过期')
      if (!capabilityCoversStores(capability, [body.storeId])) throw createHttpError(400, '该服务能力不适用于当前门店')
      const saved = await tx.cooperationServiceOrder.create({ data: {
        id, partnerId: partner.id, source: 'partner', storeId: body.storeId, ruleId: body.ruleId, quoteId: quote.id, externalOrderNo: body.externalOrderNo || null,
        vehicleName: body.vehicleName, licensePlate: body.licensePlate, vehicleType: body.vehicleType, contactName: body.contactName, contactPhone: body.contactPhone,
        services: normalizedServices, expectedStartAt: new Date(body.expectedStartAt), expectedEndAt: body.expectedEndAt ? new Date(body.expectedEndAt) : null,
        payer: { kind: 'partner', partnerId: partner.id, name: partner.entityName }, partnerSnapshot: { name: partner.name, partnerNo: partner.partnerNo, entityName: partner.entityName },
        ruleSnapshot: { vehicleId: vehicle?.id ?? null, attribution, legacyServices, quoteSnapshot: quoteSnapshot(quote) }, remark: body.remark,
        serviceCode: catalogItem.serviceCode, serviceCatalogVersion: catalogItem.version,
        createdById: request.user.sub, updatedById: request.user.sub, serviceNo: 'CS' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()
      } })
      const workOrder = await ensureUnifiedServiceWorkOrder(tx, { serviceCode, sourceType: 'cooperation_service_order', sourceId: saved.id, sourceNo: saved.serviceNo, storeId: saved.storeId, createdById: request.user.sub, status: 'pending_source', requirementSnapshot: { cooperationServiceId: saved.id, services: saved.services, legacyServices } })
      const linked = await tx.cooperationServiceOrder.update({ where: { id: saved.id }, data: { workOrderId: workOrder.id }, include: { workOrder: { select: { id: true, workOrderNo: true, serviceCode: true, status: true, acceptanceSnapshot: true } } } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.partner_service.create', actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, after: { serviceNo: saved.serviceNo, partnerId: partner.id, quoteId: quote.id } as Prisma.InputJsonValue } })
      return { ...linked, workOrderId: linked.workOrder?.id ?? null, workOrderNo: linked.workOrder?.workOrderNo ?? null, workOrderStatus: linked.workOrder?.status ?? null, workOrderServiceCode: linked.workOrder?.serviceCode ?? null, acceptanceSnapshot: linked.workOrder?.acceptanceSnapshot ?? null }
    }))
  })
}
