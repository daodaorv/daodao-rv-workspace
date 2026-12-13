import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { isVehicleType } from '../lib/vehicle-types.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { resolveResourceAttribution } from '../services/cooperation-attribution-service.js'
import { normalizeCooperationServiceCodes, requireActiveServiceCatalogItem, supportedServiceFlows } from '../services/service-catalog.js'
import { ensureUnifiedServiceWorkOrder } from '../services/service-work-order-service.js'
import { quoteSnapshot } from '../services/cooperation-service-quotes.js'
import { capabilityCoversStores } from '../services/cooperation-service-capabilities.js'
import { requireLegacyHandoffCreation, requireLegacyPlatformHandoffCreation } from '../services/handoff-cutover.js'

import { bookingStatusFilter, requireCooperationExecution } from '../services/cooperation-service-booking.js'
import { isCooperationBooking, readCooperationVehicleCase } from '../services/cooperation-parking.js'

const serviceOrderDetails = {
  order: { select: { orderNo: true } },
  parking: true,
  store: { select: { name: true } },
  workOrder: { select: { id: true, workOrderNo: true, status: true, serviceCode: true, acceptanceSnapshot: true } }
} satisfies Prisma.CooperationServiceOrderInclude

const payerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('partner'), partnerId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('other'), name: z.string().trim().min(2).max(120) }).strict()
])
const serviceInput = z.object({
  requestId: z.string().uuid(), partnerId: z.string().min(1), quoteId: z.string().min(1), ruleId: z.string().min(1).optional(), storeId: z.string().min(1),
  externalOrderNo: z.string().trim().max(120).default(''),
  orderType: z.enum(['external', 'platform']).optional(),
  orderId: z.string().trim().min(1).optional(), vehicleId: z.string().trim().min(1).optional(),
  vehicleName: z.string().trim().min(2).max(120), licensePlate: z.string().trim().min(2).max(30).regex(/^[\p{L}\p{N}-]+$/u, '车牌不能含空格或特殊字符').transform(value => value.toUpperCase()),
  vehicleType: z.string().refine(isVehicleType, '请选择标准房车类型'),
  contactName: z.string().trim().min(1).max(60), contactPhone: z.string().regex(/^1[3-9]\d{9}$/),
  services: z.array(z.enum(['handover', 'pickup', 'return', 'parking'])).min(1).max(3).refine(values => new Set(values).size === values.length, '服务项目不能重复'),
  expectedStartAt: z.string().datetime({ offset: true }), expectedEndAt: z.string().datetime({ offset: true }).nullable().default(null),
  payer: payerSchema, remark: z.string().trim().max(1000).default('')
}).strict().refine(value => !value.expectedEndAt || Date.parse(value.expectedEndAt) >= Date.parse(value.expectedStartAt), '预计结束不能早于开始')
  .refine(value => !!value.orderType && !!value.vehicleId && (value.orderType === 'platform' ? !!value.orderId && !value.externalOrderNo : !value.orderId && !!value.externalOrderNo), '请选择订单来源、车辆及对应订单')

const orderServiceInput = z.object({
  requestId: z.string().uuid(),
  orderType: z.enum(['external', 'platform']),
  orderId: z.string().trim().min(1).optional(),
  externalOrderNo: z.string().trim().min(1).max(120).optional(),
  vehicleId: z.string().trim().min(1),
  storeId: z.string().trim().min(1),
  serviceCode: z.string().trim().min(1),
  expectedStartAt: z.string().datetime({ offset: true }),
  expectedEndAt: z.string().datetime({ offset: true }).nullable().default(null),
  remark: z.string().trim().max(1000).default('')
}).strict().superRefine((value, ctx) => {
  if (value.orderType === 'platform' && (!value.orderId || value.externalOrderNo)) ctx.addIssue({ code: 'custom', message: '平台订单必须关联平台订单，不能填写外部订单号' })
  if (value.orderType === 'external' && (value.orderId || !value.externalOrderNo)) ctx.addIssue({ code: 'custom', message: '外部订单必须填写外部订单号，不能关联平台订单' })
  if (value.expectedEndAt && Date.parse(value.expectedEndAt) < Date.parse(value.expectedStartAt)) ctx.addIssue({ code: 'custom', message: '预计结束不能早于开始' })
})

async function scopeFor(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
  return getAdminDataScope(app, request)
}
/** 预约信息不产生停车事实、租赁订单或应收。后续确认必须经过协议和资源核验。 */
export async function registerCooperationServiceOrderRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/service-options', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(app, request)
    const query = z.object({ keyword: z.string().trim().max(120).default('') }).parse(request.query)
    const [partners, quotes, stores, platformOrders] = await Promise.all([
      app.prisma.cooperationPartner.findMany({ where: { status: 'active', ...(scope.type !== 'platform' ? { OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId: scope.storeId ?? '__denied__' } } }] } : {}), ...(query.keyword ? { AND: [{ OR: [{ name: { contains: query.keyword } }, { partnerNo: { contains: query.keyword } }] }] } : {}) }, select: { id: true, name: true, partnerNo: true, storeScopeMode: true, stores: { select: { storeId: true } } }, take: 50, orderBy: { name: 'asc' } }),
      app.prisma.cooperationPartnerServiceQuote.findMany({ where: { status: 'approved', serviceCatalogItem: { status: 'active', category: 'cooperation' } }, include: { serviceCatalogItem: { select: { serviceCode: true, name: true } }, partner: { select: { id: true } } }, orderBy: [{ updatedAt: 'desc' }, { version: 'desc' }], take: 200 }),
      app.prisma.store.findMany({ where: { status: 'active', ...(scope.type !== 'platform' ? { id: scope.storeId ?? '__denied__' } : {}) }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
      app.prisma.order.findMany({ where: { ...(scope.type !== 'platform' ? { OR: [{ pickupStoreId: scope.storeId ?? '__denied__' }, { returnStoreId: scope.storeId ?? '__denied__' }] } : {}), ...(query.keyword ? { orderNo: { contains: query.keyword } } : {}) }, select: { id: true, orderNo: true, vehicleId: true, pickupStoreId: true, returnStoreId: true, contactName: true, contactPhone: true, vehicle: { select: { id: true, name: true, licensePlate: true, vehicleType: true, sourceType: true, sourceOwnerId: true, storeId: true } } }, orderBy: { createdAt: 'desc' }, take: 100 })
    ])
    const allStoreIds = stores.map(store => store.id)
    const sourceOwnerIds = [...new Set(platformOrders.map(order => order.vehicle.sourceOwnerId).filter((id): id is string => Boolean(id)))]
    const sourceOwners = sourceOwnerIds.length ? await app.prisma.cooperationPartner.findMany({ where: { id: { in: sourceOwnerIds } }, select: { id: true, name: true } }) : []
    const sourceNames = new Map(sourceOwners.map(owner => [owner.id, owner.name]))
    return success({
      partners: partners.map(({ stores: partnerStores, ...partner }) => ({ ...partner, storeIds: partner.storeScopeMode === 'all_stores' ? allStoreIds : partnerStores.map(store => store.storeId) })),
      quotes: quotes.map(item => ({ id: item.id, partnerId: item.partnerId, serviceCode: item.serviceCatalogItem.serviceCode, serviceName: item.serviceCatalogItem.name, version: item.version, priceCents: item.priceCents, pricingUnit: item.pricingUnit, storeIds: item.storeScopeMode === 'all_stores' ? allStoreIds : Array.isArray(item.storeIdsSnapshot) ? item.storeIdsSnapshot.map(String) : [] })),
      stores,
      orders: platformOrders.map(order => ({ id: order.id, orderNo: order.orderNo, orderType: 'platform', vehicleId: order.vehicle.id, vehicleName: order.vehicle.name, licensePlate: order.vehicle.licensePlate ?? '', vehicleType: order.vehicle.vehicleType, vehicleSourceType: order.vehicle.sourceType, vehicleSourceName: order.vehicle.sourceOwnerId ? sourceNames.get(order.vehicle.sourceOwnerId) ?? '合作方车辆' : '平台车辆', partnerId: order.vehicle.sourceOwnerId ?? '', storeId: order.pickupStoreId, contactName: order.contactName, contactPhone: order.contactPhone })),
      orderAppointmentEnabled: true,
    })
  })
  app.get('/v1/cooperation/services', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(app, request)
    const query = z.object({
      page: z.coerce.number().int().positive().default(1), keyword: z.string().trim().max(120).default(''),
      orderType: z.enum(['external', 'platform']).optional(), partnerId: z.string().optional(), storeId: z.string().min(1).optional(),
      status: z.string().optional(), service: z.enum(['handover', 'parking', 'external']).optional()
    }).parse(request.query)
    const where: Prisma.CooperationServiceOrderWhereInput = {
      ...(scope.type !== 'platform' ? { storeId: scope.storeId ?? '__denied__' } : {}),
      partnerId: query.partnerId,
      orderType: query.orderType,
      status: query.status ? bookingStatusFilter(query.status) : undefined,
      AND: [
        ...(query.storeId ? [{ storeId: query.storeId }] : []),
        ...(query.service === 'external' ? [{ orderType: 'external' }] : []),
        ...(query.service === 'parking' ? [{ services: { array_contains: ['parking'] } }] : []),
        ...(query.service === 'handover' ? [{ OR: ['handover', 'pickup', 'return'].map(service => ({ services: { array_contains: [service] } })) }] : [])
      ],
      ...(query.keyword ? { OR: [{ serviceNo: { contains: query.keyword } }, { licensePlate: { contains: query.keyword } }, { externalOrderNo: { contains: query.keyword } }, { contactName: { contains: query.keyword } }, { contactPhone: { contains: query.keyword } }, { order: { orderNo: { contains: query.keyword } } }] } : {})
    }
    const [items, total] = await Promise.all([app.prisma.cooperationServiceOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * 20, take: 20, include: serviceOrderDetails }), app.prisma.cooperationServiceOrder.count({ where })])
    return success({ items: items.map(item => ({ ...item, storeName: item.store.name, ...readCooperationVehicleCase(item.ruleSnapshot), workOrderId: item.workOrder?.id ?? null, workOrderNo: item.workOrder?.workOrderNo ?? null, workOrderStatus: item.workOrder?.status ?? null, workOrderServiceCode: item.workOrder?.serviceCode ?? null, acceptanceSnapshot: item.workOrder?.acceptanceSnapshot ?? null })), total, page: query.page, pageSize: 20 })
  })
  app.get('/v1/cooperation/services/:id', { preHandler: [app.authenticate] }, async request => {
    requireCooperationExecution()
    const scope = await scopeFor(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const row = await app.prisma.cooperationServiceOrder.findFirst({
      where: { id, ...(scope.type !== 'platform' ? { storeId: scope.storeId ?? '__denied__' } : {}) },
      include: serviceOrderDetails
    })
    if (!row) throw createHttpError(404, '服务单不存在')
    return success({ ...row, storeName: row.store.name, ...readCooperationVehicleCase(row.ruleSnapshot) })
  })
  app.patch('/v1/cooperation/services/:id', { preHandler: [app.authenticate] }, async request => {
    requireCooperationExecution()
    const scope = await scopeFor(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const parsed = z.object({
      expectedVersion: z.number().int().positive(),
      expectedStartAt: z.string().datetime({ offset: true }),
      expectedEndAt: z.string().datetime({ offset: true }),
      contactName: z.string().trim().max(60).optional(),
      contactPhone: z.union([z.literal(''), z.string().regex(/^1[3-9]\d{9}$/)]).optional(),
      remark: z.string().trim().max(1000).optional()
    }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请核对服务单版本、起止时间、联系人及备注')
    const { expectedVersion, expectedStartAt, expectedEndAt, ...fields } = parsed.data
    if (Date.parse(expectedEndAt) < Date.parse(expectedStartAt)) throw createHttpError(400, '还车时间不能早于起租时间')
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM CooperationServiceOrder WHERE id = ${id} FOR UPDATE`
      const where = { id, ...(scope.type !== 'platform' ? { storeId: scope.storeId ?? '__denied__' } : {}) }
      const service = await tx.cooperationServiceOrder.findFirst({ where })
      if (!service) throw createHttpError(404, '服务单不存在')
      if (!isCooperationBooking(service.ruleSnapshot) || service.status !== 'pending' || service.version !== expectedVersion) {
        throw createHttpError(409, '仅可修改待确认的预约，请刷新核对服务单版本')
      }
      if (readCooperationVehicleCase(service.ruleSnapshot).vehicleCase && (fields.contactName === '' || fields.contactPhone === '')) {
        throw createHttpError(400, '请填写租客姓名与电话')
      }
      const saved = await tx.cooperationServiceOrder.update({ where: { id }, data: {
        expectedStartAt: new Date(expectedStartAt), expectedEndAt: new Date(expectedEndAt),
        ...fields, version: { increment: 1 }, updatedById: request.user.sub
      }, include: serviceOrderDetails })
      await tx.adminAuditLog.create({ data: {
        module: 'cooperation', action: 'cooperation.service.update', actorId: request.user.sub,
        targetType: 'cooperation_service', targetId: id,
        before: { version: service.version, expectedStartAt: service.expectedStartAt.toISOString(), expectedEndAt: service.expectedEndAt?.toISOString() ?? null },
        after: { version: saved.version, expectedStartAt, expectedEndAt, updatedFields: Object.keys(fields) }
      } })
      return saved
    }))
  })
  app.post('/v1/cooperation/services', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(app, request)
    const orderParsed = orderServiceInput.safeParse(request.body)
    if (orderParsed.success) {
      const body = orderParsed.data
      if (scope.type !== 'platform' && scope.storeId !== body.storeId) throw createHttpError(403, '无权为该门店录入服务')
      const id = 'cs-' + body.requestId
      try {
        return success(await app.prisma.$transaction(async tx => {
          await acquireTransactionLock(tx, id)
          const existing = await tx.cooperationServiceOrder.findUnique({ where: { id }, include: { workOrder: { select: { id: true, workOrderNo: true, status: true, serviceCode: true, acceptanceSnapshot: true } } } })
          if (existing) return { ...existing, workOrderId: existing.workOrder?.id ?? null, workOrderNo: existing.workOrder?.workOrderNo ?? null, workOrderStatus: existing.workOrder?.status ?? null, workOrderServiceCode: existing.workOrder?.serviceCode ?? null, acceptanceSnapshot: existing.workOrder?.acceptanceSnapshot ?? null }

          const isHandoff = ['handover', 'parking', 'pickup', 'return'].includes(body.serviceCode)
          const catalogItem = await requireActiveServiceCatalogItem(tx, body.serviceCode)
          if (!catalogItem || !supportedServiceFlows(catalogItem).includes('appointment')) throw createHttpError(400, '所选服务项目未启用合作服务预约')
          const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, include: { store: { select: { id: true, name: true, ownerPartnerId: true } } } })
          if (!vehicle) throw createHttpError(400, '关联车辆不存在')

          let partnerId: string | null = null
          let partnerName = '平台'
          let payer: Prisma.InputJsonValue
          let platformOrder: { id: string; orderNo: string; vehicleId: string; pickupStoreId: string; returnStoreId: string; contactName: string; contactPhone: string } | null = null
          if (body.orderType === 'platform') {
            platformOrder = await tx.order.findUnique({ where: { id: body.orderId! }, select: { id: true, orderNo: true, vehicleId: true, pickupStoreId: true, returnStoreId: true, contactName: true, contactPhone: true } })
            if (!platformOrder || platformOrder.vehicleId !== body.vehicleId || ![platformOrder.pickupStoreId, platformOrder.returnStoreId].includes(body.storeId)) throw createHttpError(400, '平台订单与车辆或服务门店不一致')
            if (isHandoff) await requireLegacyPlatformHandoffCreation(tx, platformOrder)
            const serviceStore = await tx.store.findUnique({ where: { id: body.storeId }, select: { id: true, ownerPartnerId: true } })
            partnerId = serviceStore?.ownerPartnerId ?? null
            if (!partnerId) throw createHttpError(400, '服务门店尚未绑定合作方，无法形成合作方应付')
            payer = { kind: 'platform', name: '平台' }
          } else {
            if (!['partner', 'agency'].includes(vehicle.sourceType) || !vehicle.sourceOwnerId) throw createHttpError(400, '外部订单车辆必须绑定合作商或代理商来源')
            partnerId = vehicle.sourceOwnerId
            if (isHandoff) requireLegacyHandoffCreation({storeId: body.storeId, payerPartnerId: partnerId})
            payer = { kind: 'partner', partnerId }
          }
          const partner = await tx.cooperationPartner.findFirst({ where: { id: partnerId, status: 'active' }, select: { id: true, name: true, partnerNo: true, entityName: true } })
          if (!partner) throw createHttpError(400, '关联合作方不存在或已停用')
          partnerName = partner.name
          const attribution = await resolveResourceAttribution(tx, 'vehicle', vehicle.id)
          const externalOrderNo = body.orderType === 'external' ? body.externalOrderNo! : null
          const input = {
            id, partnerId: partner.id, quoteId: null, ruleId: null, storeId: body.storeId,
            source: 'pc', orderType: body.orderType, orderId: platformOrder?.id ?? null, vehicleId: vehicle.id,
            settlementDirection: body.orderType === 'external' ? 'receivable' : 'payable', externalOrderNo,
            vehicleName: vehicle.name, licensePlate: vehicle.licensePlate ?? '', vehicleType: vehicle.vehicleType,
            contactName: platformOrder?.contactName ?? '', contactPhone: platformOrder?.contactPhone ?? '',
            services: [catalogItem.serviceCode] as Prisma.InputJsonValue, expectedStartAt: new Date(body.expectedStartAt), expectedEndAt: body.expectedEndAt ? new Date(body.expectedEndAt) : null,
            payer, partnerSnapshot: { name: partner.name, partnerNo: partner.partnerNo, entityName: partner.entityName },
            ruleSnapshot: { orderType: body.orderType, orderId: platformOrder?.id ?? null, vehicleId: vehicle.id, attribution },
            serviceCode: catalogItem.serviceCode, serviceCatalogVersion: catalogItem.version, serviceNo: 'CS' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase(),
            remark: body.remark, createdById: request.user.sub, updatedById: request.user.sub
          }
          const saved = await tx.cooperationServiceOrder.create({ data: input })
          const workOrder = await ensureUnifiedServiceWorkOrder(tx, { serviceCode: catalogItem.serviceCode, sourceType: 'cooperation_service_order', sourceId: saved.id, sourceNo: saved.serviceNo, vehicleId: vehicle.id, storeId: body.storeId, createdById: request.user.sub, status: 'pending_source', requirementSnapshot: { cooperationServiceId: saved.id, orderType: body.orderType, orderId: platformOrder?.id ?? null, settlementDirection: input.settlementDirection } })
          const linked = await tx.cooperationServiceOrder.update({ where: { id: saved.id }, data: { workOrderId: workOrder.id }, include: { workOrder: { select: { id: true, workOrderNo: true, status: true, serviceCode: true, acceptanceSnapshot: true } } } })
          await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.service.create', actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, after: { serviceNo: saved.serviceNo, partnerId: partner.id, orderType: body.orderType, settlementDirection: input.settlementDirection, payer } } })
          return { ...linked, partnerName, workOrderId: linked.workOrder?.id ?? null, workOrderNo: linked.workOrder?.workOrderNo ?? null, workOrderStatus: linked.workOrder?.status ?? null, workOrderServiceCode: linked.workOrder?.serviceCode ?? null, acceptanceSnapshot: linked.workOrder?.acceptanceSnapshot ?? null }
        }))
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '该订单的服务预约已存在，请核对已有服务单')
        throw error
      }
    }
    const parsed = serviceInput.safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请完整填写车辆、服务、付款责任方及有效预约时间；不接受预计费用或额外字段')
    const { requestId, payer, ...body } = parsed.data
    if (scope.type !== 'platform' && scope.storeId !== body.storeId) throw createHttpError(403, '无权为该门店录入服务')
    const id = 'cs-' + requestId
    const legacyServices = [...body.services].sort()
    const input = { ...body, orderType: body.orderType ?? null, orderId: body.orderId ?? null, vehicleId: body.vehicleId ?? null, settlementDirection: body.orderType ? (body.orderType === 'platform' ? 'payable' : 'receivable') : null, externalOrderNo: body.externalOrderNo || null, services: normalizeCooperationServiceCodes(legacyServices).sort(), expectedStartAt: new Date(body.expectedStartAt), expectedEndAt: body.expectedEndAt ? new Date(body.expectedEndAt) : null }
    try {
      return success(await app.prisma.$transaction(async tx => {
        await acquireTransactionLock(tx, id)
        const existing = await tx.cooperationServiceOrder.findUnique({ where: { id } })
        if (existing) {
          const savedPayer = existing.payer as { kind: string; partnerId?: string; name: string }
          const samePayer = payer.kind === 'partner' ? savedPayer.kind === 'partner' && savedPayer.partnerId === payer.partnerId : savedPayer.kind === 'other' && savedPayer.name === payer.name
          if (existing.createdById !== request.user.sub || !samePayer || !Object.entries(input).every(([key, value]) => isDeepStrictEqual(existing[key as keyof typeof input], value))) throw createHttpError(409, '该提交编号已用于其他资料，请刷新核对')
          const replay = await tx.cooperationServiceOrder.findUniqueOrThrow({ where: { id }, include: { workOrder: { select: { id: true, workOrderNo: true, status: true, serviceCode: true, acceptanceSnapshot: true } } } })
          return { ...replay, workOrderId: replay.workOrder?.id ?? null, workOrderNo: replay.workOrder?.workOrderNo ?? null, workOrderStatus: replay.workOrder?.status ?? null, workOrderServiceCode: replay.workOrder?.serviceCode ?? null, acceptanceSnapshot: replay.workOrder?.acceptanceSnapshot ?? null }
        }
        // 与合作方暂停操作使用同一行锁，阻止审核并发时继续录入新业务。
        const partyIds = [...new Set([body.partnerId, ...(payer.kind === 'partner' ? [payer.partnerId] : [])])].sort()
        for (const partyId of partyIds) await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${partyId} FOR UPDATE`
        const partners = await tx.cooperationPartner.findMany({ where: { id: { in: partyIds }, status: 'active', OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId: body.storeId } } }] } })
        if (partners.length !== partyIds.length) throw createHttpError(400, '合作方或付款方不在该门店的有效授权范围')
        if (body.orderType !== 'platform') requireLegacyHandoffCreation({storeId: body.storeId, payerPartnerId: payer.kind === 'partner' ? payer.partnerId : null})
        const partner = partners.find(item => item.id === body.partnerId)!
        const primaryServiceCode = input.services.includes('handover') ? 'handover' : 'parking'
        const catalogItem = await requireActiveServiceCatalogItem(tx as never, primaryServiceCode)
        if (!catalogItem || catalogItem.category !== 'cooperation') throw createHttpError(400, '合作服务项目未在统一服务目录中启用')
        const capability = await tx.cooperationPartnerServiceCapability.findUnique({ where: { partnerId_serviceCatalogItemId: { partnerId: body.partnerId, serviceCatalogItemId: catalogItem.id } } })
        const now = new Date()
        if (!capability || capability.status !== 'active' || (capability.validFrom && capability.validFrom > now) || (capability.validTo && capability.validTo < now)) throw createHttpError(400, '合作方当前没有该服务能力或能力已过期')
        if (!capabilityCoversStores(capability, [body.storeId])) throw createHttpError(400, '合作方服务能力不适用于当前门店')
        const quote = await tx.cooperationPartnerServiceQuote.findFirst({ where: { id: body.quoteId, partnerId: body.partnerId, serviceCatalogItemId: catalogItem.id, status: 'approved' } })
        if (!quote) throw createHttpError(400, '请选择平台已审核通过的合作方报价')
        if ((quote.validFrom && quote.validFrom > now) || (quote.validTo && quote.validTo < now)) throw createHttpError(400, '所选合作方报价当前不在有效期内')
        const quoteStores = quote.storeScopeMode === 'all_stores' ? null : (Array.isArray(quote.storeIdsSnapshot) ? quote.storeIdsSnapshot.map(String) : [])
        if (quoteStores && !quoteStores.includes(body.storeId)) throw createHttpError(400, '所选报价不适用于当前门店')
        const pricingRule = body.ruleId ? await tx.cooperationBusinessRule.findFirst({ where: { id: body.ruleId, status: 'approved', businessType: 'temporary' } }) : null
        if (body.ruleId && !pricingRule) throw createHttpError(400, '请选择已审核的临时合作计费规则')
        const payerSnapshot = payer.kind === 'other' ? payer : { ...payer, name: partners.find(item => item.id === payer.partnerId)!.entityName }
        const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, select: { id: true } })
        if (!vehicle) throw createHttpError(400, '关联车辆不存在')
        if (body.orderType === 'platform') {
          const platformOrder = await tx.order.findUnique({ where: { id: body.orderId! } })
          if (!platformOrder || platformOrder.vehicleId !== body.vehicleId || ![platformOrder.pickupStoreId, platformOrder.returnStoreId].includes(body.storeId)) throw createHttpError(400, '平台订单与车辆或服务门店不一致')
          await requireLegacyPlatformHandoffCreation(tx, platformOrder)
        }
        const attribution = vehicle ? await resolveResourceAttribution(tx, 'vehicle', vehicle.id) : null
        const saved = await tx.cooperationServiceOrder.create({ data: { id, ...input, ruleId: body.ruleId ?? null, quoteId: quote.id, serviceCode: catalogItem.serviceCode, serviceCatalogVersion: catalogItem.version, serviceNo: 'CS' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase(), payer: payerSnapshot, partnerSnapshot: { name: partner.name, partnerNo: partner.partnerNo, entityName: partner.entityName }, ruleSnapshot: { ...(pricingRule ? { id: pricingRule.id, version: pricingRule.version, config: pricingRule.config } : {}), quoteSnapshot: quoteSnapshot(quote), vehicleId: vehicle?.id ?? null, attribution, legacyServices }, createdById: request.user.sub, updatedById: request.user.sub } })
        const workOrder = await ensureUnifiedServiceWorkOrder(tx, { serviceCode: catalogItem.serviceCode, sourceType: 'cooperation_service_order', sourceId: saved.id, sourceNo: saved.serviceNo, vehicleId: vehicle?.id ?? null, storeId: saved.storeId, createdById: request.user.sub, status: 'pending_source', requirementSnapshot: { cooperationServiceId: saved.id, services: saved.services, legacyServices } })
        const linked = await tx.cooperationServiceOrder.update({ where: { id: saved.id }, data: { workOrderId: workOrder.id }, include: { workOrder: { select: { id: true, workOrderNo: true, status: true, serviceCode: true, acceptanceSnapshot: true } } } })
        await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.service.create', actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, after: { serviceNo: saved.serviceNo, partnerId: partner.id, quoteId: quote.id, payer: payerSnapshot } } })
        return { ...linked, workOrderId: linked.workOrder?.id ?? null, workOrderNo: linked.workOrder?.workOrderNo ?? null, workOrderStatus: linked.workOrder?.status ?? null, workOrderServiceCode: linked.workOrder?.serviceCode ?? null, acceptanceSnapshot: linked.workOrder?.acceptanceSnapshot ?? null }
      }))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '该合作方的外部订单号已存在，请核对已有服务单')
      throw error
    }
  })
  app.post('/v1/cooperation/services/:id/status', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const parsed = z.object({ expectedVersion: z.number().int().positive(), status: z.enum(['rejected', 'withdrawn']), reason: z.string().trim().min(5).max(1000) }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请填写当前版本及至少5字的处理原因')
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const order = await tx.cooperationServiceOrder.findUnique({ where: { id } })
      if (!order || (scope.type !== 'platform' && order.storeId !== scope.storeId)) throw createHttpError(404, '服务单不存在')
      if (order.status !== 'pending' || order.version !== parsed.data.expectedVersion) throw createHttpError(409, '服务单状态或版本已变化，请刷新')
      const saved = await tx.cooperationServiceOrder.update({ where: { id }, data: { status: parsed.data.status, version: { increment: 1 }, updatedById: request.user.sub } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.service.status', actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, reason: parsed.data.reason, before: { status: order.status, version: order.version }, after: { status: saved.status, version: saved.version } } })
      return saved
    }))
  })
}
