import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser, getAdminDataScope } from './admin-helpers.js'
import { chinaDate, compileRentalPriceRules, quoteVehicleRental, type RentalPriceGroup } from '../services/vehicle-rental-pricing-service.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}, '日期无效')
const kind = z.enum(['city_factor', 'time_factor', 'city_add', 'vehicle_add', 'replacement'])
const optionalId = z.string().trim().min(1).nullish().transform(value => value ?? null)
const optionalDate = dateKey.nullish().transform(value => value ?? null)
const optionalInteger = z.number().int().nullish().transform(value => value ?? null)

export const rentalPriceRuleSchema = z.object({
  name: z.string().trim().min(1).max(100), kind,
  startDate: optionalDate, endDate: optionalDate,
  factorBasisPoints: optionalInteger, amountCents: optionalInteger,
  active: z.boolean(), reason: z.string().trim().min(1).max(500),
  targets: z.array(z.object({ cityId: optionalId, storeId: optionalId,
    brandModelProfileId: optionalId, vehicleId: optionalId }).strict()).max(500)
}).strict().superRefine((rule, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (rule.startDate !== null && rule.endDate !== null && rule.endDate < rule.startDate) issue('结束日期不得早于开始日期')
  if (rule.kind !== 'city_factor' && (!rule.startDate || !rule.endDate)) issue('请设置完整生效日期')
  if (rule.kind === 'city_factor' && (rule.startDate || rule.endDate)) issue('城市系数为固定配置，不设日期')
  if (rule.kind === 'time_factor' && rule.targets.length) issue('全国时段系数不接受适用对象')
  if (rule.kind !== 'time_factor' && !rule.targets.length) issue('请至少选择一个适用对象')
  const keys = new Set<string>()
  for (const target of rule.targets) {
    const key = [target.cityId, target.storeId, target.brandModelProfileId, target.vehicleId].join('|')
    if (keys.has(key)) issue('适用对象不能重复')
    keys.add(key)
    if (rule.kind === 'city_factor' && (!target.cityId || target.storeId || target.brandModelProfileId || target.vehicleId)) issue('城市系数只能关联城市')
    if (rule.kind === 'vehicle_add' && (!target.vehicleId || target.cityId || target.storeId || target.brandModelProfileId)) issue('车辆差额只能关联车辆')
    if (rule.kind === 'city_add' && (!target.cityId || !target.brandModelProfileId || target.storeId || target.vehicleId)) issue('城市车型调整必须明确指定城市和品牌型号组合')
    if (rule.kind === 'replacement' && (!target.storeId || !target.brandModelProfileId || target.cityId || target.vehicleId)) issue('特殊替换价必须明确指定门店和品牌型号组合')
  }
  if (rule.kind === 'city_factor' || rule.kind === 'time_factor') {
    if (rule.factorBasisPoints === null || rule.factorBasisPoints < 1 || rule.factorBasisPoints > 50000) issue('系数必须为 0.0001 至 5.0000')
  } else if (rule.factorBasisPoints !== null) issue('金额规则不接受系数')
  if (rule.kind === 'city_add' && (rule.amountCents === null || rule.amountCents < -70000 || rule.amountCents > 20000 || rule.amountCents % 10000 !== 0)) issue('城市车型调整须为 -700 至 +200 元的整百元')
  if (rule.kind === 'replacement' && (rule.amountCents === null || rule.amountCents < 0 || rule.amountCents > 2147483647 || rule.amountCents % 10000 !== 9900)) issue('特殊替换价须为非负的 x99 元')
  if (rule.kind === 'time_factor' && rule.amountCents !== null) issue('时段系数不接受金额')
})
type RuleInput = z.output<typeof rentalPriceRuleSchema>
const rangeQuery = z.object({ vehicleId: z.string().min(1), startDate: dateKey, endDate: dateKey }).strict().refine(value => {
  const days = (Date.parse(value.endDate) - Date.parse(value.startDate)) / 86400000
  return days >= 0 && days <= 549
}, '日期范围最多 550 天')
function targetKey(target: RuleInput['targets'][number]) {
  return createHash('sha256').update([target.cityId, target.storeId, target.brandModelProfileId, target.vehicleId]
    .map(value => value ?? '').join(':')).digest('hex')
}
function targetData(targets: RuleInput['targets']) {
  return targets.map(target => ({ ...target, targetKey: targetKey(target) }))
}
function toPublicGroup(group: RentalPriceGroup) {
  const targets = group.targets.map(target => {
    if (group.kind === 'city_factor') return { cityId: target.cityId }
    if (group.kind === 'vehicle_add') return { vehicleId: target.vehicleId }
    if (group.kind === 'city_add') return { cityId: target.cityId, brandModelProfileId: target.brandModelProfileId }
    return { storeId: target.storeId, brandModelProfileId: target.brandModelProfileId }
  })
  return { id: group.id, version: group.version, name: group.name, kind: group.kind,
    startDate: group.startDate, endDate: group.endDate,
    factorBasisPoints: group.factorBasisPoints, amountCents: group.amountCents,
    active: group.active, reason: group.reason, createdAt: group.createdAt,
    updatedAt: group.updatedAt, targets }
}

export async function registerAdminRentalPricingRoutes(app: FastifyInstance, client: 'pc' | 'mobile' = 'pc') {
  async function authorize(request: FastifyRequest) {
    if (client === 'mobile') {
      const scope = await vehicleStaffScope(app, request)
      if (scope.scopeType !== 'platform') throw createHttpError(403, '车辆价格策略仅允许平台管理员维护')
      return
    }
    ensurePcAdminUser(request)
    if ((await getAdminDataScope(app, request)).type !== 'platform') throw createHttpError(403, '车辆价格策略仅允许平台管理员维护')
  }
  async function validateTargets(input: RuleInput) {
    for (const target of input.targets) {
      if (target.cityId && !await app.prisma.city.findUnique({ where: { id: target.cityId } })) throw createHttpError(400, '城市不存在')
      if (target.storeId && !await app.prisma.store.findUnique({ where: { id: target.storeId } })) throw createHttpError(400, '门店不存在')
      if (target.brandModelProfileId && !await app.prisma.brandModelProfile.findUnique({ where: { id: target.brandModelProfileId } })) throw createHttpError(400, '品牌型号不存在')
      if (target.vehicleId && !await app.prisma.vehicle.findUnique({ where: { id: target.vehicleId } })) throw createHttpError(400, '车辆不存在')
    }
  }
  function ensureNoOverlapGroups(groups: Array<{ kind: string; startDate: string | null; endDate: string | null;
    active: boolean; targets: Array<{ cityId: string | null; storeId: string | null;
      brandModelProfileId: string | null; vehicleId: string | null }> }>) {
    const seen = new Map<string, Array<{ startDate: string | null; endDate: string | null }>>()
    for (const group of groups) {
      if (!group.active) continue
      const targets = group.kind === 'time_factor' ? [{ cityId: null, storeId: null, brandModelProfileId: null, vehicleId: null }] : group.targets
      for (const target of targets) {
        const scope = JSON.stringify([group.kind, target.cityId, target.storeId, target.brandModelProfileId, target.vehicleId])
        const peers = seen.get(scope) ?? []
        if (peers.some(peer => !group.startDate || !group.endDate || !peer.startDate || !peer.endDate ||
          group.startDate <= peer.endDate && peer.startDate <= group.endDate)) throw createHttpError(409, '相同对象的价格策略日期重叠')
        peers.push(group)
        seen.set(scope, peers)
      }
    }
  }
  const base = '/v1/vehicle-price-strategy'
  if (client === 'mobile') app.get(`${base}/locations`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const [cities, stores] = await Promise.all([
      app.prisma.city.findMany({ select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
      app.prisma.store.findMany({ select: { id: true, name: true, city: { select: { name: true } } }, orderBy: [{ cityId: 'asc' }, { name: 'asc' }, { id: 'asc' }] })
    ])
    return success({ cities, stores: stores.map(store => ({ id: store.id, name: `${store.city.name} · ${store.name}` })) })
  })
  async function publicationCoverage() {
    const vehicles = await app.prisma.vehicle.findMany({ where: { status: 'available', businessForms: { array_contains: ['rental'] }, brandModelProfile: { is: { status: 'active' } } },
      include: { store: { include: { city: true } }, brandModelProfile: true } })
    const rules = compileRentalPriceRules(await app.prisma.vehicleRentalPriceRule.findMany({ where: { active: true }, include: { targets: { orderBy: { targetKey: 'asc' } } }, orderBy: { id: 'asc' } }))
    const start = new Date(`${chinaDate(Date.now())}T02:00:00Z`)
    const endDate = new Date(start)
    endDate.setUTCMonth(endDate.getUTCMonth() + 18)
    const totalDays = Math.ceil((endDate.getTime() - start.getTime()) / 86400000)
    const missing: Array<{ vehicleId: string; vehicleCode: string; vehicleName: string; date: string; reason: string }> = []
    let missingCount = 0
    for (const vehicle of vehicles) for (let index = 0; index < totalDays; index++) {
      const pickupTime = new Date(start.getTime() + index * 86400000)
      try {
        quoteVehicleRental({ vehicleId: vehicle.id, brandModelProfileId: vehicle.brandModelProfile!.id,
          cityId: vehicle.store.cityId, storeId: vehicle.storeId, cityName: vehicle.store.city.name,
          basePriceCents: vehicle.brandModelProfile!.rentalBasePriceCents,
          pickupTime, returnTime: new Date(pickupTime.getTime() + 86400000), rules })
      } catch (error) {
        missingCount++
        if (missing.length < 100) missing.push({ vehicleId: vehicle.id, vehicleCode: vehicle.licensePlate ?? '未录入车牌',
          vehicleName: vehicle.name, date: chinaDate(pickupTime.getTime()), reason: error instanceof Error ? error.message : '价格计算失败' })
      }
    }
    return { covered: missingCount === 0, totalVehicles: vehicles.length, totalDays, missingCount, missing }
  }
  app.get(`${base}/coverage/all`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    return success(await publicationCoverage())
  })
  app.get(`${base}/rules`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const query = z.object({ kind: kind.optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query)
    const where = query.kind ? { kind: query.kind } : {}
    const [total, items] = await Promise.all([
      app.prisma.vehicleRentalPriceRule.count({ where }),
      app.prisma.vehicleRentalPriceRule.findMany({ where, include: { targets: { orderBy: { targetKey: 'asc' } } },
        orderBy: query.kind === 'time_factor'
          ? [{ startDate: 'asc' }, { endDate: 'asc' }, { id: 'asc' }]
          : [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize, take: query.pageSize })
    ])
    const ids = { city: new Set<string>(), store: new Set<string>(), brandModelProfile: new Set<string>(), vehicle: new Set<string>() }
    for (const item of items) for (const target of item.targets) {
      if (target.cityId) ids.city.add(target.cityId)
      if (target.storeId) ids.store.add(target.storeId)
      if (target.brandModelProfileId) ids.brandModelProfile.add(target.brandModelProfileId)
      if (target.vehicleId) ids.vehicle.add(target.vehicleId)
    }
    const [cities, stores, profiles, vehicles] = await Promise.all([
      app.prisma.city.findMany({ where: { id: { in: [...ids.city] } }, select: { id: true, name: true } }),
      app.prisma.store.findMany({ where: { id: { in: [...ids.store] } }, select: { id: true, name: true } }),
      app.prisma.brandModelProfile.findMany({ where: { id: { in: [...ids.brandModelProfile] } }, select: { id: true, brand: true, model: true } }),
      app.prisma.vehicle.findMany({ where: { id: { in: [...ids.vehicle] } }, select: { id: true, name: true, licensePlate: true } })
    ])
    const targetLabels = {
      city: Object.fromEntries(cities.map(item => [item.id, item.name])),
      store: Object.fromEntries(stores.map(item => [item.id, item.name])),
      brandModelProfile: Object.fromEntries(profiles.map(item => [item.id, `${item.brand} ${item.model}`.trim()])),
      vehicle: Object.fromEntries(vehicles.map(item => [item.id, item.licensePlate ? `${item.name}（${item.licensePlate}）` : item.name]))
    }
    return success({ items: items.map(toPublicGroup), targetLabels, pagination: buildPagination({ ...query, total }) })
  })
  const versionedRule = z.object({ id: z.string().min(1), version: z.number().int().positive(), rule: rentalPriceRuleSchema }).strict()
  const versionedId = z.object({ id: z.string().min(1), version: z.number().int().positive() }).strict()
  const batchSchema = z.object({
    create: z.array(rentalPriceRuleSchema).max(500).default([]),
    update: z.array(versionedRule).max(500).default([]),
    delete: z.array(versionedId).max(500).default([])
  }).strict().superRefine((batch, ctx) => {
    if (!batch.create.length && !batch.update.length && !batch.delete.length) ctx.addIssue({ code: 'custom', message: '批量操作不能为空' })
    if (batch.create.length + batch.update.length + batch.delete.length > 500) ctx.addIssue({ code: 'custom', message: '单次最多操作 500 条规则' })
    const ids = [...batch.update, ...batch.delete].map(item => item.id)
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: '同一规则不能重复操作' })
    if ([...batch.create, ...batch.update.map(item => item.rule)].reduce((count, rule) => count + rule.targets.length, 0) > 1000)
      ctx.addIssue({ code: 'custom', message: '单次最多操作 1000 个适用对象' })
  })
  type BatchInput = z.output<typeof batchSchema>
  async function mutateBatch(batch: BatchInput, actorId: string) {
    for (const rule of [...batch.create, ...batch.update.map(item => item.rule)]) await validateTargets(rule)
    return app.prisma.$transaction(async tx => {
      const existing = await tx.vehicleRentalPriceRule.findMany({ include: { targets: true } })
      const byId = new Map(existing.map(rule => [rule.id, rule]))
      for (const item of [...batch.update, ...batch.delete]) {
        const stored = byId.get(item.id)
        if (!stored || stored.version !== item.version) throw createHttpError(409, '部分规则已被修改或不存在，请刷新后重试')
      }
      const updated = new Map(batch.update.map(item => [item.id, item.rule]))
      const deleted = new Set(batch.delete.map(item => item.id))
      const finalRules = [...existing.filter(rule => !deleted.has(rule.id)).map(rule => updated.get(rule.id) ?? rule), ...batch.create]
      ensureNoOverlapGroups(finalRules)
      const removed = await Promise.all(batch.delete.map(item => tx.vehicleRentalPriceRule.delete({ where: { id: item.id } })))
      const changed = await Promise.all(batch.update.map(item => tx.vehicleRentalPriceRule.update({ where: { id: item.id },
        data: { name: item.rule.name, kind: item.rule.kind, startDate: item.rule.startDate, endDate: item.rule.endDate,
          factorBasisPoints: item.rule.factorBasisPoints, amountCents: item.rule.amountCents, active: item.rule.active,
          reason: item.rule.reason, version: { increment: 1 }, targets: { deleteMany: {}, create: targetData(item.rule.targets) } },
        include: { targets: true } })))
      const created = await Promise.all(batch.create.map(rule => tx.vehicleRentalPriceRule.create({ data: {
        name: rule.name, kind: rule.kind, startDate: rule.startDate, endDate: rule.endDate,
        factorBasisPoints: rule.factorBasisPoints, amountCents: rule.amountCents, active: rule.active,
        reason: rule.reason, createdById: actorId, targets: { create: targetData(rule.targets) }
      }, include: { targets: true } })))
      return { created, updated: changed, deleted: removed.map(item => item.id) }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
  app.post(`${base}/rules`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const rule = rentalPriceRuleSchema.parse(request.body)
    const result = await mutateBatch({ create: [rule], update: [], delete: [] }, request.user.sub)
    return success(toPublicGroup(result.created[0]))
  })
  app.post(`${base}/rules/batch`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const result = await mutateBatch(batchSchema.parse(request.body), request.user.sub)
    return success({ created: result.created.map(toPublicGroup), updated: result.updated.map(toPublicGroup), deleted: result.deleted })
  })
  app.put(`${base}/rules/:id`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const { version, rule } = z.object({ version: z.number().int().positive(), rule: rentalPriceRuleSchema }).strict().parse(request.body)
    const result = await mutateBatch({ create: [], update: [{ id, version, rule }], delete: [] }, request.user.sub)
    return success(toPublicGroup(result.updated[0]))
  })
  app.delete(`${base}/rules/:id`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const stored = await app.prisma.vehicleRentalPriceRule.findUnique({ where: { id } })
    if (!stored) throw createHttpError(404, '价格规则不存在')
    await mutateBatch({ create: [], update: [], delete: [{ id, version: stored.version }] }, request.user.sub)
    return success({ deleted: true })
  })
  const markerFields = z.object({ startDate: dateKey, endDate: dateKey, name: z.string().trim().min(1).max(100),
    note: z.string().trim().max(1000).nullish().transform(value => value ?? null) }).strict()
  const validMarkerRange = (value: { startDate: string; endDate: string }) => value.startDate <= value.endDate
  const markerSchema = markerFields.refine(validMarkerRange, '结束日期不得早于开始日期')
  const markerUpdateSchema = markerFields.extend({ expectedUpdatedAt: z.string().datetime() })
    .refine(validMarkerRange, '结束日期不得早于开始日期')
  app.get(`${base}/markers`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    return success({ items: await app.prisma.rentalCalendarMarker.findMany({ orderBy: [{ startDate: 'asc' }, { id: 'asc' }] }) })
  })
  app.post(`${base}/markers`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    return success(await app.prisma.rentalCalendarMarker.create({ data: { ...markerSchema.parse(request.body), createdById: request.user.sub } }))
  })
  app.put(`${base}/markers/:id`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const { expectedUpdatedAt, ...data } = markerUpdateSchema.parse(request.body)
    const expected = new Date(expectedUpdatedAt)
    const updatedAt = new Date(Math.max(Date.now(), expected.getTime() + 1))
    const marker = await app.prisma.$transaction(async tx => {
      const result = await tx.rentalCalendarMarker.updateMany({
        where: { id, updatedAt: expected }, data: { ...data, updatedAt }
      })
      if (!result.count) throw createHttpError(409, '日期标记已变更，请刷新后重试')
      return tx.rentalCalendarMarker.findUniqueOrThrow({ where: { id } })
    })
    return success(marker)
  })
  app.delete(`${base}/markers/:id`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = request.params as { id: string }
    await app.prisma.rentalCalendarMarker.delete({ where: { id } })
    return success({ deleted: true })
  })
  async function context(vehicleId: string) {
    const vehicle = await app.prisma.vehicle.findUnique({ where: { id: vehicleId }, include: { store: { include: { city: true } }, brandModelProfile: true } })
    if (!vehicle || !vehicle.brandModelProfile) throw createHttpError(404, '车辆或品牌型号不存在')
    const groups = await app.prisma.vehicleRentalPriceRule.findMany({ where: { active: true }, include: { targets: true } })
    return { vehicle, rules: compileRentalPriceRules(groups) }
  }
  function quoteDay(ctx: Awaited<ReturnType<typeof context>>, date: string) {
    const pickupTime = new Date(`${date}T02:00:00Z`)
    return quoteVehicleRental({ vehicleId: ctx.vehicle.id, brandModelProfileId: ctx.vehicle.brandModelProfile!.id,
      cityId: ctx.vehicle.store.cityId, storeId: ctx.vehicle.storeId, cityName: ctx.vehicle.store.city.name,
      basePriceCents: ctx.vehicle.brandModelProfile!.rentalBasePriceCents,
      pickupTime, returnTime: new Date(pickupTime.getTime() + 86400000), rules: ctx.rules })
  }
  app.get(`${base}/preview`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const query = rangeQuery.parse(request.query), ctx = await context(query.vehicleId)
    const pickupTime = new Date(`${query.startDate}T02:00:00Z`)
    const returnTime = new Date(Date.parse(`${query.endDate}T02:00:00Z`) + 86400000)
    return success(quoteVehicleRental({ vehicleId: ctx.vehicle.id, brandModelProfileId: ctx.vehicle.brandModelProfile!.id,
      cityId: ctx.vehicle.store.cityId, storeId: ctx.vehicle.storeId, cityName: ctx.vehicle.store.city.name,
      basePriceCents: ctx.vehicle.brandModelProfile!.rentalBasePriceCents,
      pickupTime, returnTime, rules: ctx.rules }))
  })
  app.get(`${base}/coverage`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const query = rangeQuery.parse(request.query), ctx = await context(query.vehicleId)
    const missingDates: string[] = []
    for (let time = Date.parse(`${query.startDate}T02:00:00Z`); time <= Date.parse(`${query.endDate}T02:00:00Z`); time += 86400000) {
      const date = new Date(time).toISOString().slice(0, 10)
      try { quoteDay(ctx, date) }
      catch (error) {
        if (error instanceof Error && error.message.includes('未配置车辆日租价格')) missingDates.push(date)
        else throw error
      }
    }
    return success({ covered: missingDates.length === 0, totalDays: Math.round((Date.parse(query.endDate) - Date.parse(query.startDate)) / 86400000) + 1, missingDates })
  })
}
