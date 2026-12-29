import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { getVehicleTypeLabel, normalizeVehicleType } from '../lib/vehicle-types.js'
import { buildVehicleWhere, listVehiclesQuerySchema } from '../services/vehicle-library-query.js'
import { completeCooperationVehicleIntake, cooperationIntakeFields } from '../services/cooperation-vehicle-intake.js'
import { requireCooperationExecution } from '../services/cooperation-service-booking.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'
import { requiredVehicleSourceRoles } from '../services/vehicle-source-rules.js'
import { buildVehicleInventoryCalendarPayload, createVehicleFromProfile, createVehicleSchema, createVehicleTransferSchema, inventoryCalendarQuerySchema, updateVehicleStatusSchema } from './admin-vehicles.js'
import { registerOpsVehicleProfileRoutes } from './ops-vehicle-profile.js'
import { registerAdminBrandModelRoutes } from './admin-brand-models.js'
import { buildPagination, createHttpError, createPermissionDeniedAuditLog, getAdminAuthorizationContext } from './admin-helpers.js'

const storeFields = { id: true, name: true, cityId: true, city: { select: { name: true } } } satisfies Prisma.StoreSelect
const dateOnly = z.string().date().nullable()
const complianceFields = z.object({ insuranceStatus: z.enum(['insured', 'uninsured']).nullable(), insuranceExpireAt: dateOnly, inspectionExpireAt: dateOnly, nextMaintenanceAt: dateOnly }).partial().strict()

async function auditVehicleScopeMiss(app: FastifyInstance, request: FastifyRequest, id: string, storeId: string | null) {
  if (!storeId) return
  const target = await app.prisma.vehicle.findUnique({ where: { id }, select: { storeId: true, store: { select: { cityId: true } } } })
  if (!target || target.storeId === storeId) return
  await createPermissionDeniedAuditLog(app, request, { reason: 'admin data scope denied', targetType: 'vehicle', targetId: id,
    metadata: { actionCode: 'vehicles.manage', dataScopeType: 'store', allowedStoreId: storeId, deniedStoreId: target.storeId, deniedOrganizationId: target.store.cityId } })
}
function storeSummary(store: Prisma.StoreGetPayload<{ select: typeof storeFields }>) {
  return { id: store.id, name: store.name, cityId: store.cityId, cityName: store.city.name }
}

function listScopeStores(tx: Prisma.TransactionClient, scopeType: string) {
  if (scopeType !== 'platform') return []
  return tx.store.findMany({
    where: { vehicles: { some: {} } }, select: storeFields, orderBy: [{ cityId: 'asc' }, { name: 'asc' }, { id: 'asc' }]
  })
}

const fields = {
  id: true, name: true, brand: true, model: true, vehicleType: true, status: true, licensePlate: true,
  businessForms: true, sourceType: true, seats: true, beds: true, transmission: true, fuelType: true,
  insuranceStatus: true, insuranceExpireAt: true, inspectionExpireAt: true, nextMaintenanceAt: true,
  storeId: true, store: { select: storeFields }
} satisfies Prisma.VehicleSelect

function toVehicle({ vehicleType, store, ...vehicle }: Prisma.VehicleGetPayload<{ select: typeof fields }>) {
  return {
    ...vehicle, vehicleType: normalizeVehicleType(vehicleType), typeLabel: getVehicleTypeLabel(vehicleType),
    store: storeSummary(store)
  }
}

export function registerIntakeSourceOwnerRoute(app: FastifyInstance) {
  app.get('/v1/vehicles/intake-source-owners', { preHandler: app.authenticate }, async request => {
    const { dataScope: scope } = await getAdminAuthorizationContext(app, request, 'vehicles.manage')
    const storeId = scope.type === 'platform' ? null : scope.storeId
    if (scope.type === 'store' && !storeId) throw createHttpError(403, '请选择已授权门店')
    const { type, keyword, page } = z.object({ type: z.enum(['hosting', 'agency', 'partner']), keyword: z.string().trim().min(1).max(100), page: z.coerce.number().int().positive().default(1) }).parse(request.query)
    if (type === 'hosting') {
      const owner = await app.prisma.account.findFirst({ where: { status: 'active', userType: 'customer', phone: keyword,
        ...(storeId ? { hostingVehicleBindings: { some: { status: 'active', contractStatus: 'active', terminatedAt: null, vehicle: { storeId } } } } : {})
      }, select: { id: true } })
      return success({ owners: owner ? [{ id: owner.id, label: '托管车主（已脱敏）' }] : [], hasMore: false })
    }
    const partners = await app.prisma.cooperationPartner.findMany({ where: { status: 'active',
      ...(storeId ? { storeScopeMode: 'selected_stores', stores: { some: { storeId } } } : {}),
      AND: requiredVehicleSourceRoles(type).map(role => ({ roles: { some: { role, status: 'active' } } })),
      OR: [{ name: { contains: keyword } }, { partnerNo: { contains: keyword } }] }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * 30, take: 31, select: { id: true, name: true, partnerNo: true } })
    return success({ owners: partners.slice(0, 30).map(partner => ({ id: partner.id, label: `${Array.from(partner.name)[0] || '合'}*** · ***${partner.partnerNo.slice(-3)}` })), hasMore: partners.length > 30 })
  })
}

export async function registerOpsVehicleLibraryRoutes(app: FastifyInstance) {
  registerOpsVehicleProfileRoutes(app)
  await registerAdminBrandModelRoutes(app, async (request, write) => {
    const scope = await vehicleStaffScope(app, request)
    if (write && scope.scopeType !== 'platform') throw createHttpError(403, '只有平台车辆管理员可以维护品牌型号')
    return scope.scopeType === 'platform'
  })

  app.get('/v1/vehicles/intake-stores', { preHandler: app.authenticate }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const stores = await app.prisma.store.findMany({
      where: { id: scope.storeId ?? undefined, cityId: scope.cityId ?? undefined }, select: storeFields, orderBy: [{ cityId: 'asc' }, { name: 'asc' }, { id: 'asc' }]
    })
    return success({ stores: stores.map(storeSummary) })
  })
  app.get('/v1/vehicles/cooperation-intakes/:id', { preHandler: app.authenticate }, async request => {
    requireCooperationExecution()
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().trim().min(1).max(100) }).parse(request.params)
    const storeId = scope.storeId
    if (!storeId) throw createHttpError(403, '仅执行门店员工可为本申请入库')
    const service = await app.prisma.cooperationServiceOrder.findFirst({
      where: { id, storeId, store: { cityId: scope.cityId ?? undefined }, status: 'pending_intake', vehicleId: null },
      select: { id: true, serviceNo: true, storeId: true, licensePlate: true, version: true, status: true }
    })
    if (!service) throw createHttpError(404, '本店待入库服务单不存在')
    return success({ ...service, disposition: 'intake_to_store' })
  })
  app.post('/v1/vehicles', { preHandler: app.authenticate }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const { cooperationServiceId, cooperationServiceVersion, ...vehicleInput } = cooperationIntakeFields.parse(request.body)
    const body = createVehicleSchema.parse(vehicleInput)
    if (cooperationServiceId) {
      requireCooperationExecution()
      const intakeStoreId = scope.storeId
      if (intakeStoreId !== body.storeId) throw createHttpError(403, '仅执行门店员工可为本申请入库')
      if (body.cooperationTerms !== undefined) throw createHttpError(400, '请在车辆档案中按权限维护合作方式')
      body.licensePlate = body.licensePlate.toUpperCase()
      body.intakeAt = new Date().toISOString()
    }
    if (scope.storeId && scope.storeId !== body.storeId) throw createHttpError(403, '只能向所属门店登记车辆')
    const store = await app.prisma.store.findFirst({ where: { id: body.storeId, cityId: scope.cityId ?? undefined }, select: { id: true } })
    if (!store) throw createHttpError(404, '未找到可办理入库的门店')
    const actorId = request.user.sub
    const vehicle = await createVehicleFromProfile(app, actorId, body, cooperationServiceId && cooperationServiceVersion
      ? (tx, created) => completeCooperationVehicleIntake(tx, { id: cooperationServiceId, version: cooperationServiceVersion, actorId, vehicle: created })
      : undefined)
    return success({ id: vehicle.id, storeId: vehicle.storeId, status: vehicle.status })
  })
  registerIntakeSourceOwnerRoute(app)
  app.get('/v1/vehicles', { preHandler: [app.authenticate] }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const query = listVehiclesQuerySchema.parse(request.query)
    const where = { AND: [buildVehicleWhere(query), scope.where] }
    return app.prisma.$transaction(async tx => {
      const [total, rows, stores] = await Promise.all([
        tx.vehicle.count({ where }),
        tx.vehicle.findMany({ where, select: fields, orderBy: [{ storeId: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        listScopeStores(tx, scope.scopeType)
      ])
      return success({ vehicles: rows.map(toVehicle), pagination: buildPagination({ total, page: query.page, pageSize: query.pageSize }),
        scopeType: scope.scopeType, storeId: scope.storeId, scopeStores: stores.map(storeSummary) })
    }, { isolationLevel: 'RepeatableRead' })
  })
  app.get('/v1/vehicles/inventory-calendar', { preHandler: [app.authenticate] }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const query = inventoryCalendarQuerySchema.parse(request.query)
    const [calendar, stores] = await app.prisma.$transaction(async tx => Promise.all([
      buildVehicleInventoryCalendarPayload(tx, query, scope.where), listScopeStores(tx, scope.scopeType)
    ]), { isolationLevel: 'RepeatableRead' })
    const { vehicleCount, dayCount, totalVehicleDays, occupiedDays, availableDays, inTransitDays, lockedDays,
      offlineDays, inUseDays, maintenanceDays, utilizationRate, utilizationBreakdown, storeBreakdown, storeRiskAlerts, vehicleUtilization, transferFlowSummary } = calendar.summary
    return success({
      startDate: calendar.startDate, endDate: calendar.endDate, scopeType: scope.scopeType, storeId: scope.storeId,
      scopeStores: stores.map(storeSummary), days: calendar.days,
      summary: { vehicleCount, dayCount, totalVehicleDays, occupiedDays, availableDays, inTransitDays, lockedDays,
        offlineDays, inUseDays, maintenanceDays, utilizationRate, utilizationBreakdown, storeBreakdown, storeRiskAlerts, vehicleUtilization,
        transferFlowSummary: { ...transferFlowSummary, routeRecords: transferFlowSummary.routeRecords.map(({
          routeKey, routeLabel, fromStoreId, fromStoreName, toStoreId, toStoreName, transferCount, vehicleCount,
          inTransitVehicleDays, plannedTransferCount, missingScheduleCount, sameDayCompletedCount, earlyCompletedCount,
          extendedTransferCount, latestScheduledAt, latestTransferredAt, statusAfterTransferCounts, statusBreakdown
        }) => ({
          routeKey, routeLabel, fromStoreId, fromStoreName, toStoreId, toStoreName, transferCount, vehicleCount,
          inTransitVehicleDays, plannedTransferCount, missingScheduleCount, sameDayCompletedCount, earlyCompletedCount,
          extendedTransferCount, latestScheduledAt, latestTransferredAt, statusAfterTransferCounts, statusBreakdown
        })) } },
      vehicles: calendar.vehicles.map(({ id, name, licensePlate, status, sourceType, cityId, cityName, storeId, storeName, days }) => ({
        id, name, licensePlate, status, sourceType, cityId, cityName, storeId, storeName,
        days: days.map(({ date, status, source }) => ({ date, status, source }))
      }))
    })
  })
  app.patch('/v1/vehicles/:id/compliance', { preHandler: app.authenticate }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    const { previous, changes } = z.object({ previous: complianceFields.extend({ insuranceStatus: z.string().nullable().optional() }), changes: complianceFields }).strict().parse(request.body)
    const keys = Object.keys(changes) as Array<keyof typeof changes>
    if (!keys.length || keys.length !== Object.keys(previous).length || keys.some(key => !Object.hasOwn(previous, key))) throw createHttpError(400, '请提交已修改的资料及原值')
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`
      const before = await tx.vehicle.findFirst({ where: { id, ...scope.where }, select: { insuranceStatus: true, insuranceExpireAt: true, inspectionExpireAt: true, nextMaintenanceAt: true } })
      if (!before) throw createHttpError(404, '未找到可办理的车辆')
      for (const key of keys) {
        const raw = before[key], actual = raw instanceof Date ? raw.toISOString().slice(0, 10) : raw
        if (actual !== previous[key]) throw createHttpError(409, '车辆资料已更新，请重新核对后保存')
      }
      const data: Prisma.VehicleUpdateInput = { insuranceStatus: changes.insuranceStatus }
      for (const key of ['insuranceExpireAt', 'inspectionExpireAt', 'nextMaintenanceAt'] as const) {
        const value = changes[key]
        if (value !== undefined) data[key] = value === null ? null : new Date(`${value}T00:00:00Z`)
      }
      await tx.vehicle.update({ where: { id }, data })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.profile.update', actorId: request.user.sub, targetType: 'vehicle', targetId: id, before: previous, after: changes } })
      return success({ id })
    })
  })
  app.patch('/v1/vehicles/:id/status', { preHandler: app.authenticate }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    const body = updateVehicleStatusSchema.extend({ previousStatus: z.string().min(1) }).parse(request.body)
    const response = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`
      const current = await tx.vehicle.findFirst({ where: { id, ...scope.where }, select: { status: true } })
      if (!current) return null
      if (body.previousStatus !== current.status) throw createHttpError(409, '车辆状态已变更，请重新读取档案')
      const result = await tx.vehicle.update({ where: { id }, data: { status: body.status }, select: { id: true, status: true, updatedAt: true } })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.status.update', actorId: request.user.sub, targetType: 'vehicle', targetId: id, reason: body.reason, before: current, after: { status: result.status } } })
      return success(result)
    })
    if (!response) {
      await auditVehicleScopeMiss(app, request, id, scope.storeId)
      throw createHttpError(404, '未找到可办理的车辆')
    }
    return response
  })
  app.post('/v1/vehicles/:id/transfers', { preHandler: app.authenticate }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().trim().min(1).max(191) }).parse(request.params)
    const body = createVehicleTransferSchema.extend({ fromStoreId: z.string().trim().min(1) }).parse(request.body)
    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null
    if (scheduledAt && !Number.isFinite(scheduledAt.getTime())) throw createHttpError(400, '计划调拨时间无效')
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`
      const vehicle = await tx.vehicle.findFirst({ where: { id, ...scope.where }, select: { storeId: true, status: true } })
      if (!vehicle) throw createHttpError(404, '未找到可调拨的车辆')
      if (vehicle.storeId !== body.fromStoreId) throw createHttpError(409, '车辆归属已变更，请重新读取档案')
      if (vehicle.storeId === body.toStoreId) throw createHttpError(409, '调入和调出门店不能相同')
      const destination = await tx.store.findUnique({ where: { id: body.toStoreId }, select: { id: true } })
      if (!destination) throw createHttpError(404, '调入门店不存在')
      const record = await tx.vehicleTransferRecord.create({ data: { vehicleId: id, fromStoreId: vehicle.storeId, toStoreId: destination.id,
        scheduledAt, statusAfterTransfer: body.statusAfterTransfer, reason: body.reason, createdById: request.user.sub }, select: { id: true, transferredAt: true } })
      const updated = await tx.vehicle.update({ where: { id }, data: { storeId: destination.id, status: body.statusAfterTransfer }, select: { storeId: true, status: true } })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.transfer.create', actorId: request.user.sub, targetType: 'vehicle', targetId: id, reason: body.reason,
        before: vehicle, after: updated, metadata: { transferId: record.id } } })
      return success(record)
    })
  })
  app.get('/v1/vehicles/:id/transfers', { preHandler: app.authenticate }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().trim().min(1).max(191) }).parse(request.params)
    const { page, pageSize } = z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    return app.prisma.$transaction(async tx => {
      if (!await tx.vehicle.findFirst({ where: { id, ...scope.where }, select: { id: true } })) throw createHttpError(404, '未找到可查看的车辆档案')
      const where = { vehicleId: id, ...(scope.storeId ? { OR: [{ fromStoreId: scope.storeId }, { toStoreId: scope.storeId }] } : {}) }
      const [total, items] = await Promise.all([tx.vehicleTransferRecord.count({ where }), tx.vehicleTransferRecord.findMany({ where,
        select: { id: true, fromStore: { select: { name: true } }, toStore: { select: { name: true } }, scheduledAt: true, transferredAt: true, statusAfterTransfer: true, reason: true },
        orderBy: [{ transferredAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize })])
      return success({ items, pagination: buildPagination({ total, page, pageSize }) })
    }, { isolationLevel: 'RepeatableRead' })
  })
  app.get('/v1/vehicles/:id', { preHandler: [app.authenticate] }, async request => {
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().trim().min(1).max(191) }).parse(request.params)
    const vehicle = await app.prisma.vehicle.findFirst({ where: { id, ...scope.where }, select: { ...fields, richContent: true, image: true, images: true } })
    if (!vehicle) {
      await auditVehicleScopeMiss(app, request, id, scope.storeId)
      throw createHttpError(404, '未找到可查看的车辆档案')
    }
    return success(toVehicle(vehicle))
  })
}
