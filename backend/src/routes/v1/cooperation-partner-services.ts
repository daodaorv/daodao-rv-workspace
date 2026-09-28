import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { createHttpError } from '../admin-helpers.js'
import { isVehicleType } from '../../lib/vehicle-types.js'
import { cooperationRuleSchema } from '../../services/cooperation-rules.js'
import { resolveResourceAttribution } from '../../services/cooperation-attribution-service.js'

const inputSchema = z.object({
  requestId: z.string().uuid(), storeId: z.string().min(1), ruleId: z.string().min(1),
  externalOrderNo: z.string().trim().max(120).default(''), vehicleName: z.string().trim().min(2).max(120),
  licensePlate: z.string().trim().min(2).max(30).regex(/^[\p{L}\p{N}-]+$/u).transform(value => value.toUpperCase()),
  vehicleType: z.string().refine(isVehicleType), contactName: z.string().trim().min(1).max(60), contactPhone: z.string().regex(/^1[3-9]\d{9}$/),
  services: z.array(z.enum(['pickup', 'return', 'parking'])).min(1).max(3).refine(values => new Set(values).size === values.length),
  expectedStartAt: z.string().datetime({ offset: true }), expectedEndAt: z.string().datetime({ offset: true }).nullable().default(null), remark: z.string().trim().max(1000).default('')
}).strict().refine(value => !value.expectedEndAt || Date.parse(value.expectedEndAt) >= Date.parse(value.expectedStartAt), '预计结束不能早于开始')

export async function registerCooperationPartnerServiceRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/my-services', { preHandler: [app.authenticate] }, async request => {
    if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { accountId: request.user.sub }, include: { stores: { select: { storeId: true } } } })
    if (!partner) throw createHttpError(403, '当前账号未绑定合作方')
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { partnerId: partner.id }
    const [items, total, stores, rules] = await Promise.all([
      app.prisma.cooperationServiceOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, select: { id: true, serviceNo: true, storeId: true, vehicleName: true, licensePlate: true, vehicleType: true, services: true, expectedStartAt: true, expectedEndAt: true, status: true, version: true, createdAt: true } }),
      app.prisma.cooperationServiceOrder.count({ where }),
      app.prisma.store.findMany({ where: partner.storeScopeMode === 'all_stores' ? {} : { id: { in: partner.stores.map(item => item.storeId) } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      app.prisma.cooperationBusinessRule.findMany({ where: { businessType: 'temporary', status: 'approved' }, select: { id: true, name: true, version: true, config: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
    ])
    const visibleRules = rules.filter(rule => {
      const config = rule.config as { revenueShare?: Array<{ partyId?: string }> }
      // 平台独立承担的临时收费规则也可用于合作方预约；规则本身不向合作方暴露配置。
      return config.revenueShare?.some(item => item.partyId === partner.id || item.partyId === 'platform') === true
    }).map(({ config: _config, ...rule }) => rule)
    return success({ items, total, page: query.page, pageSize: query.pageSize, options: { stores, rules: visibleRules } })
  })

  app.post('/v1/cooperation/my-services', { preHandler: [app.authenticate] }, async request => {
    if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { accountId: request.user.sub }, include: { stores: { select: { storeId: true } } } })
    if (!partner || partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
    const body = inputSchema.parse(request.body)
    if (partner.storeScopeMode !== 'all_stores' && !partner.stores.some(store => store.storeId === body.storeId)) throw createHttpError(403, '只能提交合作方适用门店的服务')
    const id = `cs-${body.requestId}`
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))::text`
      const existing = await tx.cooperationServiceOrder.findUnique({ where: { id } })
      if (existing) {
        const same = existing.partnerId === partner.id && existing.createdById === request.user.sub && existing.source === 'partner' &&
          isDeepStrictEqual(existing.storeId, body.storeId) && isDeepStrictEqual(existing.ruleId, body.ruleId) &&
          isDeepStrictEqual(existing.externalOrderNo, body.externalOrderNo || null) && isDeepStrictEqual(existing.vehicleName, body.vehicleName) &&
          isDeepStrictEqual(existing.licensePlate, body.licensePlate) && isDeepStrictEqual(existing.vehicleType, body.vehicleType) &&
          isDeepStrictEqual(existing.contactName, body.contactName) && isDeepStrictEqual(existing.contactPhone, body.contactPhone) &&
          isDeepStrictEqual(existing.services, [...body.services].sort()) && isDeepStrictEqual(existing.expectedStartAt.getTime(), Date.parse(body.expectedStartAt)) &&
          isDeepStrictEqual(existing.expectedEndAt?.getTime() ?? null, body.expectedEndAt ? Date.parse(body.expectedEndAt) : null) && isDeepStrictEqual(existing.remark, body.remark)
        if (!same) throw createHttpError(409, '该提交编号已用于其他资料，请刷新核对')
        return tx.cooperationServiceOrder.findUniqueOrThrow({ where: { id } })
      }
      const rule = await tx.cooperationBusinessRule.findFirst({ where: { id: body.ruleId, businessType: 'temporary', status: 'approved' } })
      if (!rule) throw createHttpError(400, '请选择已批准的临时合作收费规则')
      cooperationRuleSchema.parse(rule.config && typeof rule.config === 'object' ? Object.fromEntries(Object.entries(rule.config).filter(([key]) => key !== 'partySnapshots')) : rule.config)
      const vehicle = await tx.vehicle.findUnique({ where: { licensePlate: body.licensePlate }, select: { id: true } })
      const attribution = vehicle ? await resolveResourceAttribution(tx, 'vehicle', vehicle.id) : null
      const saved = await tx.cooperationServiceOrder.create({ data: {
        id, partnerId: partner.id, source: 'partner', storeId: body.storeId, ruleId: body.ruleId, externalOrderNo: body.externalOrderNo || null,
        vehicleName: body.vehicleName, licensePlate: body.licensePlate, vehicleType: body.vehicleType, contactName: body.contactName, contactPhone: body.contactPhone,
        services: [...body.services].sort(), expectedStartAt: new Date(body.expectedStartAt), expectedEndAt: body.expectedEndAt ? new Date(body.expectedEndAt) : null,
        payer: { kind: 'partner', partnerId: partner.id, name: partner.entityName }, partnerSnapshot: { name: partner.name, partnerNo: partner.partnerNo, entityName: partner.entityName },
        ruleSnapshot: { id: rule.id, version: rule.version, config: rule.config, vehicleId: vehicle?.id ?? null, attribution }, remark: body.remark,
        createdById: request.user.sub, updatedById: request.user.sub, serviceNo: 'CS' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()
      } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.partner_service.create', actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, after: { serviceNo: saved.serviceNo, partnerId: partner.id, ruleId: rule.id } as Prisma.InputJsonValue } })
      return saved
    }))
  })
}
