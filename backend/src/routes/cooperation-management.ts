import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { cooperationRuleSchema, partnerInputSchema, partnerTransitions } from '../services/cooperation-rules.js'
import { quoteStatuses } from '../services/cooperation-service-quotes.js'
import { requiredVehicleSourceRoles } from '../services/vehicle-source-rules.js'

async function platformOnly(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '合作方主体与计费规则由平台授权人员管理')
}
async function validateStores(app: FastifyInstance, ids: string[]) {
  if (await app.prisma.store.count({ where: { id: { in: ids } } }) !== ids.length) throw createHttpError(400, '所选门店不存在')
}
function payload(record: { stores: Array<{ storeId: string }>; [key: string]: unknown }) {
  const { stores, ...rest } = record
  return { ...rest, storeIds: stores.map(item => item.storeId) }
}
function settlementAccountPayload<T extends { accountNumber: string }>(account: T) {
  const { accountNumber, ...rest } = account
  return { ...rest, accountNumber: accountNumber.length > 4 ? `${'*'.repeat(Math.max(0, accountNumber.length - 4))}${accountNumber.slice(-4)}` : accountNumber }
}

export const supplierProductSchema = z.object({
  code: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(160),
  serviceType: z.string().trim().min(1).max(60),
  businessType: z.enum(['tour', 'campsite', 'vehicle', 'service']),
  pricingUnit: z.enum(['per_person', 'per_child', 'per_day', 'per_group', 'fixed']),
  adultCostCents: z.number().int().min(0).default(0),
  childCostCents: z.number().int().min(0).default(0),
  fixedCostCents: z.number().int().min(0).default(0),
  settlementMethod: z.enum(['offline_bank_transfer', 'platform_balance', 'monthly_settlement']).default('offline_bank_transfer'),
  assetIds: z.array(z.string().trim().min(1)).max(50).default([]),
  status: z.enum(['active', 'inactive']).default('active'),
  effectiveFrom: z.string().datetime({ offset: true }).nullable().optional(),
  effectiveTo: z.string().datetime({ offset: true }).nullable().optional()
}).strict()

export const supplierProductPatchSchema = supplierProductSchema.extend({
  adultCostCents: supplierProductSchema.shape.adultCostCents.removeDefault(),
  childCostCents: supplierProductSchema.shape.childCostCents.removeDefault(),
  fixedCostCents: supplierProductSchema.shape.fixedCostCents.removeDefault(),
  settlementMethod: supplierProductSchema.shape.settlementMethod.removeDefault(),
  assetIds: supplierProductSchema.shape.assetIds.removeDefault(),
  status: supplierProductSchema.shape.status.removeDefault()
}).partial()

export async function registerCooperationManagementRoutes(app: FastifyInstance) {
  const roleSchema = z.enum(['supplier','agency','distributor','vehicle_source','operator','store','service_provider'])
  const resourceSchema = z.object({ resourceType: z.enum(['vehicle','campsite','tour','store','service']), resourceId: z.string().trim().min(1), relationRole: z.string().trim().min(1).max(60), basisPoints: z.number().int().min(0).max(10000).nullable().optional(), effectiveFrom: z.string().datetime({ offset: true }).nullable().optional(), effectiveTo: z.string().datetime({ offset: true }).nullable().optional() }).strict()
  const capabilitySchema = z.object({
    serviceCode: z.string().trim().min(1).max(60),
    storeScopeMode: z.enum(['all_stores', 'selected_stores']).optional(),
    configSnapshot: z.object({ storeIds: z.array(z.string().trim().min(1)).max(200).refine(ids => new Set(ids).size === ids.length, '门店不能重复').optional() }).catchall(z.unknown()).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    validFrom: z.string().datetime({ offset: true }).nullable().optional(),
    validTo: z.string().datetime({ offset: true }).nullable().optional(),
  }).strict()
  const quoteSchema = z.object({
    serviceCode: z.string().trim().min(1).max(60),
    storeScopeMode: z.enum(['all_stores', 'selected_stores']).default('selected_stores'),
    storeIds: z.array(z.string().trim().min(1)).max(200).default([]),
    priceCents: z.number().int().nonnegative().max(2147483647),
    pricingUnit: z.enum(['per_service', 'per_day', 'per_hour', 'per_item', 'fixed']).default('per_service'),
    validFrom: z.string().datetime({ offset: true }).nullable().optional(),
    validTo: z.string().datetime({ offset: true }).nullable().optional()
  }).strict()
  const quoteReviewSchema = z.object({ decision: z.enum(['approve', 'reject', 'inactive']), reason: z.string().trim().min(2).max(1000) }).strict()
  app.get('/v1/cooperation/partners/:id/service-capabilities', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    return success(await app.prisma.cooperationPartnerServiceCapability.findMany({ where: { partnerId: id }, include: { serviceCatalogItem: true }, orderBy: [{ status: 'asc' }, { createdAt: 'asc' }] }))
  })
  app.post('/v1/cooperation/partners/:id/service-capabilities/batch', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ items: z.array(capabilitySchema).min(1).max(100).refine(items => new Set(items.map(item => item.serviceCode)).size === items.length, '服务项目不能重复') }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      // 同一主体的批次串行执行，同时与档案范围调整保持一致。
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${id} FOR UPDATE`
      const partner = await tx.cooperationPartner.findUnique({ where: { id }, include: { stores: true } })
      if (!partner) throw createHttpError(404, '合作方不存在')
      const items = []
      for (const input of body.items) {
        const item = await tx.serviceCatalogItem.findUnique({ where: { serviceCode: input.serviceCode }, select: { id: true, status: true } })
        if (!item || item.status !== 'active') throw createHttpError(400, '服务项目不存在或已停用')
        const where = { partnerId_serviceCatalogItemId: { partnerId: id, serviceCatalogItemId: item.id } }
        const current = await tx.cooperationPartnerServiceCapability.findUnique({ where })
        const validFrom = input.validFrom === undefined ? current?.validFrom ?? null : input.validFrom ? new Date(input.validFrom) : null
        const validTo = input.validTo === undefined ? current?.validTo ?? null : input.validTo ? new Date(input.validTo) : null
        if (validFrom && validTo && validFrom > validTo) throw createHttpError(400, '服务能力生效时间不能晚于失效时间')
        const configSnapshot = (input.configSnapshot ?? current?.configSnapshot ?? {}) as Prisma.InputJsonObject
        const storeIds = configSnapshot.storeIds
        if (storeIds !== undefined) {
          if (!Array.isArray(storeIds) || !storeIds.every(storeId => typeof storeId === 'string' && storeId.trim().length > 0) || new Set(storeIds).size !== storeIds.length) throw createHttpError(400, '服务能力门店范围无效')
          const selected = storeIds as string[]
          if (await tx.store.count({ where: { id: { in: selected } } }) !== selected.length) throw createHttpError(400, '所选门店不存在')
          if (partner.storeScopeMode !== 'all_stores' && selected.some(storeId => !partner.stores.some(store => store.storeId === storeId))) throw createHttpError(400, '服务能力门店不能超出合作方范围')
        }
        const data = { storeScopeMode: input.storeScopeMode ?? current?.storeScopeMode ?? 'selected_stores', configSnapshot, status: input.status ?? current?.status ?? 'active', validFrom, validTo }
        items.push(await tx.cooperationPartnerServiceCapability.upsert({ where, update: data, create: { ...data, partnerId: id, serviceCatalogItemId: item.id }, include: { serviceCatalogItem: true } }))
      }
      return { items }
    }))
  })
  app.patch('/v1/cooperation/partners/:id/service-capabilities/:capabilityId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, capabilityId } = z.object({ id: z.string().min(1), capabilityId: z.string().min(1) }).parse(request.params)
    const body = z.object({ status: z.enum(['active', 'inactive']) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${id} FOR UPDATE`
      const result = await tx.cooperationPartnerServiceCapability.updateMany({ where: { id: capabilityId, partnerId: id }, data: body })
      if (!result.count) throw createHttpError(404, '服务能力不存在')
      return tx.cooperationPartnerServiceCapability.findUniqueOrThrow({ where: { id: capabilityId }, include: { serviceCatalogItem: true } })
    }))
  })
  app.delete('/v1/cooperation/partners/:id/service-capabilities/:capabilityId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, capabilityId } = z.object({ id: z.string().min(1), capabilityId: z.string().min(1) }).parse(request.params)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${id} FOR UPDATE`
      const result = await tx.cooperationPartnerServiceCapability.deleteMany({ where: { id: capabilityId, partnerId: id } })
      if (!result.count) throw createHttpError(404, '服务能力不存在')
      return { deleted: true }
    }))
  })
  app.get('/v1/cooperation/partners/:id/service-quotes', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const query = z.object({ status: z.enum(quoteStatuses).optional() }).parse(request.query)
    return success(await app.prisma.cooperationPartnerServiceQuote.findMany({ where: { partnerId: id, ...(query.status ? { status: query.status } : {}) }, include: { serviceCatalogItem: true }, orderBy: [{ serviceCatalogItem: { serviceCode: 'asc' } }, { version: 'desc' }] }))
  })
  app.post('/v1/cooperation/partners/:id/service-quotes', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = quoteSchema.parse(request.body)
    if (body.serviceCode === 'cleaning') throw createHttpError(400, '整备使用固定价套餐任务，不接受报价')
    if (body.storeScopeMode === 'selected_stores' && body.storeIds.length === 0) throw createHttpError(400, '请选择至少一个报价适用门店')
    await validateStores(app, body.storeIds)
    if (body.validFrom && body.validTo && new Date(body.validFrom) > new Date(body.validTo)) throw createHttpError(400, '报价生效时间不能晚于失效时间')
    const [partner, item] = await Promise.all([
      app.prisma.cooperationPartner.findUnique({ where: { id }, select: { id: true, status: true } }),
      app.prisma.serviceCatalogItem.findUnique({ where: { serviceCode: body.serviceCode }, select: { id: true, status: true } })
    ])
    if (!partner || partner.status === 'terminated') throw createHttpError(404, '合作方不存在或已终止')
    if (!item || item.status !== 'active') throw createHttpError(400, '服务项目不存在或已停用')
    return success(await app.prisma.$transaction(async tx => {
      const latest = await tx.cooperationPartnerServiceQuote.findFirst({ where: { partnerId: id, serviceCatalogItemId: item.id }, orderBy: { version: 'desc' } })
      return tx.cooperationPartnerServiceQuote.create({ data: { partnerId: id, serviceCatalogItemId: item.id, version: (latest?.version ?? 0) + 1, storeScopeMode: body.storeScopeMode, storeIdsSnapshot: body.storeIds as Prisma.InputJsonValue, priceCents: body.priceCents, pricingUnit: body.pricingUnit, validFrom: body.validFrom ? new Date(body.validFrom) : null, validTo: body.validTo ? new Date(body.validTo) : null, createdById: request.user.sub }, include: { serviceCatalogItem: true } })
    }))
  })
  app.post('/v1/cooperation/partners/:id/service-quotes/:quoteId/review', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, quoteId } = z.object({ id: z.string().min(1), quoteId: z.string().min(1) }).parse(request.params)
    const body = quoteReviewSchema.parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartnerServiceQuote\` WHERE \`id\` = ${quoteId} FOR UPDATE`
      const quote = await tx.cooperationPartnerServiceQuote.findFirst({ where: { id: quoteId, partnerId: id }, include: { serviceCatalogItem: true } })
      if (!quote) throw createHttpError(404, '合作方报价不存在')
      if (quote.status === 'approved' && body.decision === 'approve') return quote
      if (!['draft', 'pending_review', 'rejected'].includes(quote.status)) throw createHttpError(409, '当前报价状态不允许审核')
      const status = body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected' : 'inactive'
      const saved = await tx.cooperationPartnerServiceQuote.update({ where: { id: quoteId }, data: { status, reviewedById: request.user.sub, reviewedAt: new Date(), reviewReason: body.reason, submittedAt: quote.submittedAt ?? new Date() }, include: { serviceCatalogItem: true } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.service_quote.review', actorId: request.user.sub, targetType: 'cooperation_service_quote', targetId: quoteId, reason: body.reason, before: { status: quote.status, version: quote.version }, after: { status: saved.status, version: saved.version } } })
      return saved
    }))
  })
  app.get('/v1/cooperation/partners/:id/supplier-products', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const query = z.object({ keyword: z.string().trim().max(120).default(''), status: z.enum(['active', 'inactive', 'all']).default('active') }).parse(request.query)
    return success(await app.prisma.cooperationSupplierProduct.findMany({
      where: { partnerId: id, ...(query.status === 'all' ? {} : { status: query.status }), ...(query.keyword ? { OR: [{ name: { contains: query.keyword } }, { code: { contains: query.keyword } }] } : {}) },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }]
    }))
  })
  app.post('/v1/cooperation/partners/:id/supplier-products', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = supplierProductSchema.parse(request.body)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { id: true, status: true } })
    if (!partner || !['active', 'pending'].includes(partner.status)) throw createHttpError(404, '合作方不存在或尚未生效')
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom) > new Date(body.effectiveTo)) throw createHttpError(400, '供应产品生效时间不能晚于失效时间')
    return success(await app.prisma.cooperationSupplierProduct.create({ data: { ...body, partnerId: id, assetIds: body.assetIds as Prisma.InputJsonValue, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null } }))
  })
  app.patch('/v1/cooperation/partners/:id/supplier-products/:productId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, productId } = z.object({ id: z.string().min(1), productId: z.string().min(1) }).parse(request.params)
    const body = supplierProductPatchSchema.parse(request.body)
    const current = await app.prisma.cooperationSupplierProduct.findFirst({ where: { id: productId, partnerId: id } })
    if (!current) throw createHttpError(404, '供应产品不存在')
    const effectiveFrom = body.effectiveFrom === undefined ? current.effectiveFrom : body.effectiveFrom ? new Date(body.effectiveFrom) : null
    const effectiveTo = body.effectiveTo === undefined ? current.effectiveTo : body.effectiveTo ? new Date(body.effectiveTo) : null
    if (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo) throw createHttpError(400, '供应产品生效时间不能晚于失效时间')
    return success(await app.prisma.cooperationSupplierProduct.update({ where: { id: productId }, data: { ...body, ...(body.assetIds ? { assetIds: body.assetIds as Prisma.InputJsonValue } : {}), effectiveFrom, effectiveTo } }))
  })
  app.get('/v1/cooperation/partners/:id/profile', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { vehiclesPage, vehiclesPageSize } = z.object({ vehiclesPage: z.coerce.number().int().min(1).default(1), vehiclesPageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, include: { accountBindings: { select: { id: true, accountId: true, status: true, account: { select: { id: true, nickname: true, phone: true, status: true } } } }, stores: true, ownedStores: { include: { city: { select: { name: true } } }, orderBy: [{ cityId: 'asc' }, { name: 'asc' }] }, roles: { where: { status: 'active' } }, settlementAccounts: { where: { status: 'active' } }, resourceBindings: { where: { status: 'active' }, orderBy: { createdAt: 'desc' } }, serviceCapabilities: { include: { serviceCatalogItem: true }, orderBy: [{ status: 'asc' }, { createdAt: 'asc' }] }, serviceQuotes: { include: { serviceCatalogItem: true }, orderBy: [{ updatedAt: 'desc' }, { version: 'desc' }] } } })
    if (!partner) throw createHttpError(404, '合作方不存在')
    const vehicleWhere = { sourceType: { in: ['partner', 'agency'] }, sourceOwnerId: id }
    const [vehicles, vehiclesTotal] = await app.prisma.$transaction([
      app.prisma.vehicle.findMany({ where: vehicleWhere, select: { id: true, name: true, licensePlate: true, status: true, intakeAt: true, store: { select: { name: true } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (vehiclesPage - 1) * vehiclesPageSize, take: vehiclesPageSize }),
      app.prisma.vehicle.count({ where: vehicleWhere })
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
    return success({ ...payload(partner), roles: partner.roles, ownedStores: partner.ownedStores.map(store => ({ id: store.id, name: store.name, cityName: store.city.name, storeType: store.storeType, status: store.status, supportsCrossStoreReturn: store.supportsCrossStoreReturn })), settlementAccounts: partner.settlementAccounts.map(({ accountNumber, ...account }) => ({ ...account, accountNumber: accountNumber.length > 4 ? `${'*'.repeat(Math.max(0, accountNumber.length - 4))}${accountNumber.slice(-4)}` : accountNumber })), resourceBindings: partner.resourceBindings, vehicles: vehicles.map(vehicle => ({ ...vehicle, intakeAt: vehicle.intakeAt?.toISOString() ?? null, storeName: vehicle.store.name })), vehiclesTotal, vehiclesPage, vehiclesPageSize, serviceQuotes: partner.serviceQuotes })
  })
  app.get('/v1/cooperation/partners/:id/channel-codes', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    return success(await app.prisma.distributionChannelCode.findMany({ where: { partnerId: id }, orderBy: { createdAt: 'desc' } }))
  })
  app.post('/v1/cooperation/partners/:id/channel-codes', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ code: z.string().trim().min(3).max(80), basisPoints: z.number().int().min(0).max(10000) }).strict().parse(request.body)
    const partner = await app.prisma.cooperationPartner.findFirst({ where: { id, status: 'active', roles: { some: { status: 'active', role: { in: ['distributor', 'store'] } } } }, select: { id: true } })
    if (!partner) throw createHttpError(400, '渠道主体必须是有效分销商或合作门店')
    return success(await app.prisma.distributionChannelCode.create({ data: { ...body, partnerId: id, createdById: request.user.sub } }))
  })
  app.post('/v1/cooperation/partners/:id/roles', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ role: roleSchema, config: z.record(z.string(), z.unknown()).optional() }).strict().parse(request.body)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { id: true, status: true } })
    if (!partner || partner.status === 'terminated') throw createHttpError(404, '合作方不存在或已终止')
    return success(await app.prisma.cooperationPartnerRole.upsert({ where: { partnerId_role: { partnerId: id, role: body.role } }, create: { partnerId: id, role: body.role, config: (body.config ?? {}) as Prisma.InputJsonValue }, update: { status: 'active', config: (body.config ?? {}) as Prisma.InputJsonValue } }))
  })
  app.delete('/v1/cooperation/partners/:id/roles/:role', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, role } = z.object({ id: z.string().min(1), role: roleSchema }).parse(request.params)
    await app.prisma.cooperationPartnerRole.updateMany({ where: { partnerId: id, role }, data: { status: 'inactive' } })
    return success({ updated: true })
  })
  app.get('/v1/cooperation/partners/:id/settlement-accounts', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const items = await app.prisma.cooperationSettlementAccount.findMany({ where: { partnerId: id, status: 'active' }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] })
    return success({ items: items.map(settlementAccountPayload) })
  })
  app.post('/v1/cooperation/partners/:id/settlement-accounts', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const bodySchema = z.object({ accountType: z.literal('bank'), accountName: z.string().trim().min(2).max(120), accountNumber: z.string().trim().min(4).max(120), bankName: z.string().trim().min(1), isDefault: z.boolean().default(false) }).strict()
    const parsedBody = bodySchema.safeParse(request.body)
    if (!parsedBody.success) throw createHttpError(400, (request.body as { bankName?: unknown })?.bankName ? '仅支持银行卡收款账户且开户行不能为空' : '请填写开户行')
    const body = parsedBody.data
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { status: true } })
    if (!partner || !['active', 'pending'].includes(partner.status)) throw createHttpError(404, '合作方不存在或尚未生效')
    const saved = await app.prisma.$transaction(async tx => { if (body.isDefault) await tx.cooperationSettlementAccount.updateMany({ where: { partnerId: id, status: 'active' }, data: { isDefault: false } }); return tx.cooperationSettlementAccount.create({ data: { ...body, partnerId: id } }) })
    return success(settlementAccountPayload(saved))
  })
  app.put('/v1/cooperation/partners/:id/settlement-accounts/:accountId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, accountId } = z.object({ id: z.string().min(1), accountId: z.string().min(1) }).parse(request.params)
    const bodySchema = z.object({ accountType: z.literal('bank'), accountName: z.string().trim().min(2).max(120), accountNumber: z.string().trim().min(4).max(120), bankName: z.string().trim().min(1), isDefault: z.boolean() }).strict()
    const parsedBody = bodySchema.safeParse(request.body)
    if (!parsedBody.success) throw createHttpError(400, (request.body as { bankName?: unknown })?.bankName ? '仅支持银行卡收款账户且开户行不能为空' : '请填写开户行')
    const body = parsedBody.data
    const saved = await app.prisma.$transaction(async tx => {
      const current = await tx.cooperationSettlementAccount.findFirst({ where: { id: accountId, partnerId: id, status: 'active' } })
      if (!current) throw createHttpError(404, '结算账户不存在或已停用')
      if (body.isDefault) await tx.cooperationSettlementAccount.updateMany({ where: { partnerId: id, status: 'active', id: { not: accountId } }, data: { isDefault: false } })
      return tx.cooperationSettlementAccount.update({ where: { id: accountId }, data: body })
    })
    return success(settlementAccountPayload(saved))
  })
  app.delete('/v1/cooperation/partners/:id/settlement-accounts/:accountId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, accountId } = z.object({ id: z.string().min(1), accountId: z.string().min(1) }).parse(request.params)
    const current = await app.prisma.cooperationSettlementAccount.findFirst({ where: { id: accountId, partnerId: id, status: 'active' } })
    if (!current) throw createHttpError(404, '结算账户不存在或已停用')
    await app.prisma.cooperationSettlementAccount.update({ where: { id: accountId }, data: { status: 'inactive', isDefault: false } })
    return success({ updated: true })
  })
  app.post('/v1/cooperation/partners/:id/resources', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = resourceSchema.parse(request.body)
    if (body.resourceType === 'vehicle' && body.relationRole === 'vehicle_source') throw createHttpError(400, '车辆来源统一在车辆库维护，不能通过通用资源关联修改')
    if (body.resourceType === 'vehicle' && body.relationRole === 'operator') throw createHttpError(400, '车辆经营关系统一通过经营分配维护')
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom).getTime() > new Date(body.effectiveTo).getTime()) throw createHttpError(400, '资源关系生效时间不能晚于失效时间')
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { status: true, roles: { where: { status: 'active' }, select: { role: true } } } })
    if (!partner || partner.status === 'terminated') throw createHttpError(404, '合作方不存在或已终止')
    const roles = new Set(partner.roles.map(item => item.role))
    const allowedByRole: Record<string, string[]> = {
      store: ['store'], service_provider: ['service'],
      supplier: ['vehicle', 'campsite', 'tour', 'service', 'store'],
      distributor: ['vehicle', 'campsite', 'tour', 'store']
    }
    if (!roles.has(body.relationRole) || !(allowedByRole[body.relationRole] ?? []).includes(body.resourceType)) throw createHttpError(400, '关联身份必须已登记且支持所选资源类型')
    const resourceExists = body.resourceType === 'vehicle' ? await app.prisma.vehicle.count({ where: { id: body.resourceId } }) : body.resourceType === 'campsite' ? await app.prisma.campsite.count({ where: { id: body.resourceId } }) : body.resourceType === 'tour' ? await app.prisma.tour.count({ where: { id: body.resourceId } }) : body.resourceType === 'store' ? await app.prisma.store.count({ where: { id: body.resourceId } }) : await app.prisma.serviceWorkOrder.count({ where: { id: body.resourceId } })
    if (!resourceExists) throw createHttpError(400, '关联资源不存在')
    return success(await app.prisma.cooperationResourceBinding.upsert({ where: { partnerId_resourceType_resourceId_relationRole: { partnerId: id, resourceType: body.resourceType, resourceId: body.resourceId, relationRole: body.relationRole } }, create: { partnerId: id, resourceType: body.resourceType, resourceId: body.resourceId, relationRole: body.relationRole, basisPoints: body.basisPoints ?? null, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null }, update: { status: 'active', basisPoints: body.basisPoints ?? null, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null } }))
  })
  app.patch('/v1/cooperation/partners/:id/resources/:bindingId/source-terms', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, bindingId } = z.object({ id: z.string().min(1), bindingId: z.string().min(1) }).parse(request.params)
    const body = z.object({
      basisPoints: z.number().int().min(0).max(10000).nullable(),
      effectiveFrom: z.string().datetime({ offset: true }).nullable(),
      effectiveTo: z.string().datetime({ offset: true }).nullable(),
      reason: z.string().trim().min(2).max(200)
    }).strict().parse(request.body)
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom) > new Date(body.effectiveTo)) throw createHttpError(400, '来源分成生效时间不能晚于失效时间')
    const record = await app.prisma.$transaction(async tx => {
      const binding = await tx.cooperationResourceBinding.findFirst({ where: { id: bindingId, partnerId: id, resourceType: 'vehicle', relationRole: 'vehicle_source', status: 'active' } })
      if (!binding) throw createHttpError(404, '有效车辆来源关系不存在')
      // 与车辆库来源写入共用车辆行锁，等待后重新核对当前来源；条款入口不可建立或换绑来源。
      await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${binding.resourceId} FOR UPDATE`
      const currentBinding = await tx.cooperationResourceBinding.findFirst({ where: { id: bindingId, partnerId: id, status: 'active' } })
      if (!currentBinding) throw createHttpError(409, '来源关系已变更，请刷新重试')
      const vehicle = await tx.vehicle.findUnique({ where: { id: binding.resourceId }, select: { sourceType: true, sourceOwnerId: true } })
      if (!vehicle || !['partner', 'agency'].includes(vehicle.sourceType) || vehicle.sourceOwnerId !== id) throw createHttpError(409, '该关系已不是当前车辆来源，请刷新后在车辆库核对')
      const partner = await tx.cooperationPartner.findFirst({ where: { id, status: 'active', AND: requiredVehicleSourceRoles(vehicle.sourceType).map(role => ({ roles: { some: { role, status: 'active' } } })) }, select: { id: true } })
      if (!partner) throw createHttpError(409, '当前来源主体或所需身份已失效')
      const updated = await tx.cooperationResourceBinding.updateMany({ where: { id: bindingId, partnerId: id, status: 'active' }, data: {
        basisPoints: body.basisPoints,
        effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null,
        effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null
      } })
      if (!updated.count) throw createHttpError(409, '来源关系已变更，请刷新重试')
      const after = await tx.cooperationResourceBinding.findUniqueOrThrow({ where: { id: bindingId } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.vehicle_source.terms.update', actorId: request.user.sub, targetType: 'cooperation_resource_binding', targetId: bindingId, reason: body.reason, before: { basisPoints: currentBinding.basisPoints, effectiveFrom: currentBinding.effectiveFrom?.toISOString() ?? null, effectiveTo: currentBinding.effectiveTo?.toISOString() ?? null }, after: { basisPoints: after.basisPoints, effectiveFrom: after.effectiveFrom?.toISOString() ?? null, effectiveTo: after.effectiveTo?.toISOString() ?? null } } })
      return after
    })
    return success(record)
  })
  app.delete('/v1/cooperation/partners/:id/resources/:bindingId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, bindingId } = z.object({ id: z.string().min(1), bindingId: z.string().min(1) }).parse(request.params)
    const binding = await app.prisma.cooperationResourceBinding.findFirst({ where: { id: bindingId, partnerId: id }, select: { resourceType: true, relationRole: true } })
    if (binding?.resourceType === 'vehicle' && binding.relationRole === 'vehicle_source') throw createHttpError(400, '车辆来源统一在车辆库维护，不能通过通用资源关联停用')
    if (binding?.resourceType === 'vehicle' && binding.relationRole === 'operator') throw createHttpError(400, '车辆经营关系统一通过经营分配维护')
    await app.prisma.cooperationResourceBinding.updateMany({ where: { id: bindingId, partnerId: id }, data: { status: 'inactive' } })
    return success({ updated: true })
  })
  app.get('/v1/cooperation/rules/parties', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const query=z.object({keyword:z.string().trim().max(120).default('')}).parse(request.query)
    return success({items:await app.prisma.cooperationPartner.findMany({where:{status:'active',...(query.keyword?{OR:[{name:{contains:query.keyword}},{partnerNo:{contains:query.keyword}}]}:{})},select:{id:true,name:true,partnerNo:true,roles:{where:{status:'active'},select:{role:true}}},take:50,orderBy:{name:'asc'}}).then(items => items.map(item => ({ ...item, roles: item.roles.map(role => role.role) })))})
  })
  app.get('/v1/cooperation/partners', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ keyword: z.string().trim().max(120).default(''), status: z.enum(['draft','pending','active','rejected','paused','terminated']).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where: Prisma.CooperationPartnerWhereInput = { ...(query.status ? {status:query.status} : {}), ...(query.keyword ? { OR: [{name:{contains:query.keyword}},{partnerNo:{contains:query.keyword}},{contactPhone:{contains:query.keyword}}] } : {}) }
    const [rows,total]=await Promise.all([app.prisma.cooperationPartner.findMany({where,include:{stores:true},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(query.page-1)*query.pageSize,take:query.pageSize}),app.prisma.cooperationPartner.count({where})])
    return success({ items:rows.map(payload),total,page:query.page,pageSize:query.pageSize })
  })
  app.post('/v1/cooperation/partners', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const parsed=partnerInputSchema.extend({requestId:z.string().uuid()}).safeParse(request.body)
    if(!parsed.success)throw createHttpError(400,'请完整填写合作方主体、联系人与适用门店')
    const {storeIds,requestId,...data}=parsed.data
    if (data.storeScopeMode === 'selected_stores' && storeIds.length === 0) throw createHttpError(400, '请选择至少一个适用门店')
    await validateStores(app,storeIds)
    const saved=await app.prisma.$transaction(async tx=>{
      const id='cp-'+requestId
      await acquireTransactionLock(tx, id)
      const existing=await tx.cooperationPartner.findUnique({where:{id},include:{stores:true}})
      if(existing){
        const same=existing.createdById===request.user.sub&&Object.entries(data).every(([key,value])=>existing[key as keyof typeof data]===value)&&isDeepStrictEqual(existing.stores.map(s=>s.storeId).sort(),[...storeIds].sort())
        if(!same)throw createHttpError(409,'该提交编号已用于其他资料，请刷新核对')
        return existing
      }
      const record=await tx.cooperationPartner.create({data:{id,...data,partnerNo:'CP'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase(),createdById:request.user.sub,updatedById:request.user.sub,stores:{create:data.storeScopeMode === 'all_stores' ? [] : storeIds.map(storeId=>({storeId}))}},include:{stores:true}})
      await tx.distributionChannelCode.create({ data: { code: `P-${record.partnerNo}`, partnerId: record.id, basisPoints: 0, status: 'active', createdById: request.user.sub } })
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.partner.create',actorId:request.user.sub,targetType:'cooperation_partner',targetId:record.id,after:payload(record) as Prisma.InputJsonValue}})
      return record
    })
    return success(payload(saved))
  })
  app.delete('/v1/cooperation/partners/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${id} FOR UPDATE`
      const partner = await tx.cooperationPartner.findUnique({ where: { id }, include: { stores: true } })
      if (!partner) throw createHttpError(404, '合作方不存在')
      if (!['draft', 'rejected'].includes(partner.status)) throw createHttpError(409, '仅草稿或驳回合作方可删除，请使用停用或终止')
      const [accountBindings, roles, settlementAccounts, resourceBindings, channelCodes, serviceExecutors, supplierProducts, serviceCapabilities, serviceQuotes, inquiryResponses, procurementOrders, serviceOrders, vehicleAssignments, ownedStores, vehicles, commissionAllocations, commissionBatches, supplierSettlements] = await Promise.all([
        tx.cooperationPartnerAccountBinding.count({ where: { partnerId: id } }),
        tx.cooperationPartnerRole.count({ where: { partnerId: id } }),
        tx.cooperationSettlementAccount.count({ where: { partnerId: id } }),
        tx.cooperationResourceBinding.count({ where: { partnerId: id } }),
        tx.distributionChannelCode.findMany({ where: { partnerId: id }, select: { code: true } }),
        tx.serviceExecutorDirectory.count({ where: { partnerId: id } }),
        tx.cooperationSupplierProduct.count({ where: { partnerId: id } }),
        tx.cooperationPartnerServiceCapability.count({ where: { partnerId: id } }),
        tx.cooperationPartnerServiceQuote.count({ where: { partnerId: id } }),
        tx.cooperationServiceInquiryResponse.count({ where: { partnerId: id } }),
        tx.cooperationProcurementOrder.count({ where: { partnerId: id } }),
        tx.cooperationServiceOrder.count({ where: { partnerId: id } }),
        tx.vehicleOperatingAssignment.count({ where: { partnerId: id } }),
        tx.store.count({ where: { ownerPartnerId: id } }),
        tx.vehicle.count({ where: { sourceType: { in: ['partner', 'agency'] }, sourceOwnerId: id } }),
        tx.commissionAllocation.count({ where: { partyId: id } }),
        tx.commissionSettlementBatch.count({ where: { partyId: id } }),
        tx.supplierSettlement.count({ where: { subjectId: id } })
      ])
      if ([accountBindings, roles, settlementAccounts, resourceBindings, serviceExecutors, supplierProducts, serviceCapabilities, serviceQuotes, inquiryResponses, procurementOrders, serviceOrders, vehicleAssignments, ownedStores, vehicles, commissionAllocations, commissionBatches, supplierSettlements].some(count => count > 0) || channelCodes.some(item => item.code !== `P-${partner.partnerNo}`)) {
        throw createHttpError(409, '合作方已有业务关联，不能删除，请使用停用或终止')
      }
      await tx.distributionChannelCode.deleteMany({ where: { partnerId: id } })
      await tx.cooperationPartner.delete({ where: { id } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.partner.delete', actorId: request.user.sub, targetType: 'cooperation_partner', targetId: id, before: payload(partner) as Prisma.InputJsonValue } })
    })
    return success({ deleted: true })
  })
  app.put('/v1/cooperation/partners/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const {id}=z.object({id:z.string().min(1)}).parse(request.params)
    const parsed=partnerInputSchema.extend({expectedVersion:z.number().int().positive()}).safeParse(request.body)
    if(!parsed.success)throw createHttpError(400,'合作方资料或版本无效')
    const {storeIds,expectedVersion,...data}=parsed.data
    if (data.storeScopeMode === 'selected_stores' && storeIds.length === 0) throw createHttpError(400, '请选择至少一个适用门店')
    await validateStores(app,storeIds)
    return success(payload(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${id} FOR UPDATE`
      const record=await tx.cooperationPartner.findUnique({where:{id},include:{stores:true}})
      if(!record)throw createHttpError(404,'合作方不存在')
      if(record.version!==expectedVersion)throw createHttpError(409,'合作方资料已更新，请刷新后重试')
      if(!['draft','rejected'].includes(record.status))throw createHttpError(409,'仅草稿或驳回资料可编辑，已生效主体不得直接改写')
      await tx.cooperationPartnerStore.deleteMany({where:{partnerId:id}})
      const saved=await tx.cooperationPartner.update({where:{id},data:{...data,version:{increment:1},updatedById:request.user.sub,stores:{create:data.storeScopeMode === 'all_stores' ? [] : storeIds.map(storeId=>({storeId}))}},include:{stores:true}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.partner.update',actorId:request.user.sub,targetType:'cooperation_partner',targetId:id,before:payload(record) as Prisma.InputJsonValue,after:payload(saved) as Prisma.InputJsonValue}})
      return saved
    })))
  })
  app.post('/v1/cooperation/partners/:id/status', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const {id}=z.object({id:z.string().min(1)}).parse(request.params)
    const body=z.object({expectedVersion:z.number().int().positive(),status:z.enum(['pending','active','rejected','paused','terminated']),reason:z.string().trim().min(5).max(1000)}).strict().safeParse(request.body)
    if(!body.success)throw createHttpError(400,'请指定状态、版本并说明至少5字的原因')
    return success(payload(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${id} FOR UPDATE`
      const record=await tx.cooperationPartner.findUnique({where:{id},include:{stores:true}})
      if(!record)throw createHttpError(404,'合作方不存在')
      if(record.version!==body.data.expectedVersion||!partnerTransitions[record.status]?.includes(body.data.status))throw createHttpError(409,'合作方状态或版本已变化，不允许本次转换')
      const saved=await tx.cooperationPartner.update({where:{id},data:{status:body.data.status,version:{increment:1},updatedById:request.user.sub},include:{stores:true}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.partner.status',actorId:request.user.sub,targetType:'cooperation_partner',targetId:id,reason:body.data.reason,before:{status:record.status,version:record.version},after:{status:saved.status,version:saved.version}}})
      return saved
    })))
  })
  app.get('/v1/cooperation/rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const query=z.object({businessType:z.enum(['temporary','managed','consignment']).optional(),page:z.coerce.number().int().min(1).default(1)}).parse(request.query)
    const where={businessType:query.businessType}
    const [items,total]=await Promise.all([app.prisma.cooperationBusinessRule.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(query.page-1)*30,take:30}),app.prisma.cooperationBusinessRule.count({where})])
    return success({items,total,page:query.page,pageSize:30})
  })
  app.post('/v1/cooperation/rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const body=z.object({name:z.string().trim().min(2).max(120),config:cooperationRuleSchema}).strict().safeParse(request.body)
    if(!body.success)throw createHttpError(400,body.error.issues.map(issue=>issue.message).join('；'))
    const {name,config}=body.data
    if (config.businessType === 'temporary') requireLegacyHandoffCreation()
    const partnerIds=config.revenueShare.map(p=>p.partyId).filter(id=>id!=='platform')
    const parties=await app.prisma.cooperationPartner.findMany({where:{id:{in:partnerIds},status:'active'},select:{id:true,name:true,entityName:true}})
    if(parties.length!==partnerIds.length)throw createHttpError(400,'分润主体须为平台或有效合作方')
    const configSnapshot={...config,partySnapshots:config.revenueShare.map(p=>p.partyId==='platform'?{partyId:'platform',name:'平台',entityName:'平台'}:{partyId:p.partyId,name:parties.find(party=>party.id===p.partyId)!.name,entityName:parties.find(party=>party.id===p.partyId)!.entityName})}
    return success(await app.prisma.$transaction(async tx=>{
      await acquireTransactionLock(tx, 'cooperation-rule:'+config.businessType)
      const latest=await tx.cooperationBusinessRule.findFirst({where:{businessType:config.businessType},orderBy:{version:'desc'}})
      if(latest?.status==='draft'&&latest.createdById===request.user.sub&&latest.name===name&&isDeepStrictEqual(latest.config,configSnapshot))return latest
      const saved=await tx.cooperationBusinessRule.create({data:{name,businessType:config.businessType,version:(latest?.version??0)+1,config:configSnapshot as Prisma.InputJsonValue,createdById:request.user.sub}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.rule.create',actorId:request.user.sub,targetType:'cooperation_rule',targetId:saved.id,after:{businessType:saved.businessType,version:saved.version,config}}})
      return saved
    }))
  })
  app.post('/v1/cooperation/rules/:id/approve', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const {id}=z.object({id:z.string().min(1)}).parse(request.params)
    const body=z.object({reason:z.string().trim().min(5).max(1000)}).strict().safeParse(request.body)
    if(!body.success)throw createHttpError(400,'请说明批准原因，至少5字')
    return success(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationBusinessRule\` WHERE \`id\` = ${id} FOR UPDATE`
      const rule=await tx.cooperationBusinessRule.findUnique({where:{id}})
      if(!rule)throw createHttpError(404,'规则版本不存在')
      if(rule.status==='approved')return rule
      if (rule.businessType === 'temporary') requireLegacyHandoffCreation()
      const config=rule.config as {revenueShare:Array<{partyId:string}>}
      const ids=config.revenueShare.map(p=>p.partyId).filter(id=>id!=='platform').sort()
      for(const partnerId of ids)await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${partnerId} FOR UPDATE`
      if(await tx.cooperationPartner.count({where:{id:{in:ids},status:'active'}})!==ids.length)throw createHttpError(409,'分润主体已暂停或终止，请建立更正规则')
      const saved=await tx.cooperationBusinessRule.update({where:{id},data:{status:'approved',approvedAt:new Date(),approvedById:request.user.sub}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.rule.approve',actorId:request.user.sub,targetType:'cooperation_rule',targetId:id,reason:body.data.reason,after:{version:saved.version,status:saved.status}}})
      return saved
    }))
  })
}
import { requireLegacyHandoffCreation } from '../services/handoff-cutover.js'
