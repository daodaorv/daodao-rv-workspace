import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { isVehicleType } from '../lib/vehicle-types.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { resolveResourceAttribution } from '../services/cooperation-attribution-service.js'
import { normalizeCooperationServiceCodes, requireActiveServiceCatalogItem } from '../services/service-catalog.js'
import { ensureUnifiedServiceWorkOrder } from '../services/service-work-order-service.js'
import { quoteSnapshot } from '../services/cooperation-service-quotes.js'

const payerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('partner'), partnerId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('other'), name: z.string().trim().min(2).max(120) }).strict()
])
const serviceInput = z.object({
  requestId: z.string().uuid(), partnerId: z.string().min(1), quoteId: z.string().min(1), ruleId: z.string().min(1).optional(), storeId: z.string().min(1),
  externalOrderNo: z.string().trim().max(120).default(''),
  vehicleName: z.string().trim().min(2).max(120), licensePlate: z.string().trim().min(2).max(30).regex(/^[\p{L}\p{N}-]+$/u, '车牌不能含空格或特殊字符').transform(value => value.toUpperCase()),
  vehicleType: z.string().refine(isVehicleType, '请选择标准房车类型'),
  contactName: z.string().trim().min(1).max(60), contactPhone: z.string().regex(/^1[3-9]\d{9}$/),
  services: z.array(z.enum(['handover', 'pickup', 'return', 'parking'])).min(1).max(3).refine(values => new Set(values).size === values.length, '服务项目不能重复'),
  expectedStartAt: z.string().datetime({ offset: true }), expectedEndAt: z.string().datetime({ offset: true }).nullable().default(null),
  payer: payerSchema, remark: z.string().trim().max(1000).default('')
}).strict().refine(value => !value.expectedEndAt || Date.parse(value.expectedEndAt) >= Date.parse(value.expectedStartAt), '预计结束不能早于开始')

async function scopeFor(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
  return getAdminDataScope(app, request)
}
/** 预约信息不产生停车事实、租赁订单或应收。后续确认必须经过协议和资源核验。 */
export async function registerCooperationServiceOrderRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/service-options', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(app, request)
    const query = z.object({ keyword: z.string().trim().max(120).default('') }).parse(request.query)
    const [partners, quotes, stores] = await Promise.all([
      app.prisma.cooperationPartner.findMany({ where: { status: 'active', ...(scope.type !== 'platform' ? { OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId: scope.storeId ?? '__denied__' } } }] } : {}), ...(query.keyword ? { AND: [{ OR: [{ name: { contains: query.keyword } }, { partnerNo: { contains: query.keyword } }] }] } : {}) }, select: { id: true, name: true, partnerNo: true, storeScopeMode: true, stores: { select: { storeId: true } } }, take: 50, orderBy: { name: 'asc' } }),
      app.prisma.cooperationPartnerServiceQuote.findMany({ where: { status: 'approved', serviceCatalogItem: { status: 'active', category: 'cooperation' } }, include: { serviceCatalogItem: { select: { serviceCode: true, name: true } }, partner: { select: { id: true } } }, orderBy: [{ updatedAt: 'desc' }, { version: 'desc' }], take: 200 }),
      app.prisma.store.findMany({ where: { status: 'active' }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 })
    ])
    const allStoreIds = partners.some(partner => partner.storeScopeMode === 'all_stores') ? (await app.prisma.store.findMany({ select: { id: true } })).map(store => store.id) : []
    return success({ partners: partners.map(({ stores: partnerStores, ...partner }) => ({ ...partner, storeIds: partner.storeScopeMode === 'all_stores' ? allStoreIds : partnerStores.map(store => store.storeId) })), quotes: quotes.map(item => ({ id: item.id, partnerId: item.partnerId, serviceCode: item.serviceCatalogItem.serviceCode, serviceName: item.serviceCatalogItem.name, version: item.version, priceCents: item.priceCents, pricingUnit: item.pricingUnit, storeIds: item.storeScopeMode === 'all_stores' ? allStoreIds : Array.isArray(item.storeIdsSnapshot) ? item.storeIdsSnapshot.map(String) : [] })), stores })
  })
  app.get('/v1/cooperation/services', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(app, request)
    const query = z.object({ page: z.coerce.number().int().positive().default(1), keyword: z.string().trim().max(120).default('') }).parse(request.query)
    const where: Prisma.CooperationServiceOrderWhereInput = {
      ...(scope.type !== 'platform' ? { storeId: scope.storeId ?? '__denied__' } : {}),
      ...(query.keyword ? { OR: [{ serviceNo: { contains: query.keyword } }, { licensePlate: { contains: query.keyword } }, { externalOrderNo: { contains: query.keyword } }] } : {})
    }
    const [items, total] = await Promise.all([app.prisma.cooperationServiceOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * 20, take: 20, include: { workOrder: { select: { id: true, workOrderNo: true, status: true, serviceCode: true, acceptanceSnapshot: true } } } }), app.prisma.cooperationServiceOrder.count({ where })])
    return success({ items: items.map(item => ({ ...item, workOrderId: item.workOrder?.id ?? null, workOrderNo: item.workOrder?.workOrderNo ?? null, workOrderStatus: item.workOrder?.status ?? null, workOrderServiceCode: item.workOrder?.serviceCode ?? null, acceptanceSnapshot: item.workOrder?.acceptanceSnapshot ?? null })), total, page: query.page, pageSize: 20 })
  })
  app.post('/v1/cooperation/services', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(app, request)
    const parsed = serviceInput.safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请完整填写车辆、服务、付款责任方及有效预约时间；不接受预计费用或手动车架号')
    const { requestId, payer, ...body } = parsed.data
    if (scope.type !== 'platform' && scope.storeId !== body.storeId) throw createHttpError(403, '无权为该门店录入服务')
    const id = 'cs-' + requestId
    const legacyServices = [...body.services].sort()
    const input = { ...body, externalOrderNo: body.externalOrderNo || null, services: normalizeCooperationServiceCodes(legacyServices).sort(), expectedStartAt: new Date(body.expectedStartAt), expectedEndAt: body.expectedEndAt ? new Date(body.expectedEndAt) : null }
    try {
      return success(await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))::text`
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
        for (const partyId of partyIds) await tx.$queryRaw`SELECT "id" FROM "CooperationPartner" WHERE "id" = ${partyId} FOR UPDATE`
        const partners = await tx.cooperationPartner.findMany({ where: { id: { in: partyIds }, status: 'active', OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId: body.storeId } } }] } })
        if (partners.length !== partyIds.length) throw createHttpError(400, '合作方或付款方不在该门店的有效授权范围')
        const partner = partners.find(item => item.id === body.partnerId)!
        const primaryServiceCode = input.services.includes('handover') ? 'handover' : 'parking'
        const catalogItem = await requireActiveServiceCatalogItem(tx as never, primaryServiceCode)
        if (!catalogItem || catalogItem.category !== 'cooperation') throw createHttpError(400, '合作服务项目未在统一服务目录中启用')
        const capability = await tx.cooperationPartnerServiceCapability.findUnique({ where: { partnerId_serviceCatalogItemId: { partnerId: body.partnerId, serviceCatalogItemId: catalogItem.id } } })
        const now = new Date()
        if (!capability || capability.status !== 'active' || (capability.validFrom && capability.validFrom > now) || (capability.validTo && capability.validTo < now)) throw createHttpError(400, '合作方当前没有该服务能力或能力已过期')
        if (capability.storeScopeMode === 'selected_stores') {
          const configuredStoreIds = Array.isArray((capability.configSnapshot as { storeIds?: unknown }).storeIds) ? (capability.configSnapshot as { storeIds: unknown[] }).storeIds.map(String) : []
          if (!configuredStoreIds.includes(body.storeId)) throw createHttpError(400, '合作方服务能力不适用于当前门店')
        }
        const quote = await tx.cooperationPartnerServiceQuote.findFirst({ where: { id: body.quoteId, partnerId: body.partnerId, serviceCatalogItemId: catalogItem.id, status: 'approved' } })
        if (!quote) throw createHttpError(400, '请选择平台已审核通过的合作方报价')
        if ((quote.validFrom && quote.validFrom > now) || (quote.validTo && quote.validTo < now)) throw createHttpError(400, '所选合作方报价当前不在有效期内')
        const quoteStores = quote.storeScopeMode === 'all_stores' ? null : (Array.isArray(quote.storeIdsSnapshot) ? quote.storeIdsSnapshot.map(String) : [])
        if (quoteStores && !quoteStores.includes(body.storeId)) throw createHttpError(400, '所选报价不适用于当前门店')
        const pricingRule = body.ruleId ? await tx.cooperationBusinessRule.findFirst({ where: { id: body.ruleId, status: 'approved', businessType: 'temporary' } }) : null
        if (body.ruleId && !pricingRule) throw createHttpError(400, '请选择已审核的临时合作计费规则')
        const payerSnapshot = payer.kind === 'other' ? payer : { ...payer, name: partners.find(item => item.id === payer.partnerId)!.entityName }
        const vehicle = await tx.vehicle.findUnique({ where: { licensePlate: body.licensePlate }, select: { id: true } })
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
      await tx.$queryRaw`SELECT "id" FROM "CooperationServiceOrder" WHERE "id" = ${id} FOR UPDATE`
      const order = await tx.cooperationServiceOrder.findUnique({ where: { id } })
      if (!order || (scope.type !== 'platform' && order.storeId !== scope.storeId)) throw createHttpError(404, '服务单不存在')
      if (order.status !== 'pending' || order.version !== parsed.data.expectedVersion) throw createHttpError(409, '服务单状态或版本已变化，请刷新')
      const saved = await tx.cooperationServiceOrder.update({ where: { id }, data: { status: parsed.data.status, version: { increment: 1 }, updatedById: request.user.sub } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.service.status', actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, reason: parsed.data.reason, before: { status: order.status, version: order.version }, after: { status: saved.status, version: saved.version } } })
      return saved
    }))
  })
}
