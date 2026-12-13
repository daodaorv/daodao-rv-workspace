import { guardParkingEntry } from '../services/handoff-parking-guard.js'
import { parkingDeliverySchema, updateParkingDelivery } from '../services/static-parking-lifecycle.js'
import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { createHttpError, getAdminAuthorizationContext, getAdminDataScope, ensureAdminActionPermission, ensurePlatformStaffPermission } from './admin-helpers.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { readOssAssetContent } from '../services/media-asset-service.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { parkingCustodyPermission } from '../services/static-parking-access.js'
import { resolveRolePermissions } from '../services/system-role-service.js'
import { staffScopeRoles } from '../services/staff-scope-roles.js'
import { addStaticParkingPeriods } from '../lib/static-parking-months.js'

const base = '/v1/hosting/static-parking'
const params = z.object({ id: z.string().min(1) })
const mediaIds = z.array(z.string().min(1)).max(12).default([])
const text = z.string().trim().min(1).max(2000)
const includeApplication = { plan: true, store: true, vehicle: true } as const
const STATIC_PARKING_MEDIA_PURPOSES = ['check-in', 'custody', 'check-out', 'evidence', 'video'] as const

export function matchesStaticParkingMediaKey(objectKey: string | null | undefined, applicationId: string, pathPrefix = '') {
  return STATIC_PARKING_MEDIA_PURPOSES.some(purpose => matchesMediaObjectKey(objectKey, { domain: 'static-parking', entityId: applicationId, purpose, visibility: 'private' }, pathPrefix))
}

export async function parkingStaffScope(app: FastifyInstance, request: FastifyRequest): Promise<Prisma.StaticParkingApplicationWhereInput> {
  const { dataScope } = await getAdminAuthorizationContext(app, request, parkingCustodyPermission)
  if (dataScope.type === 'platform') return {}
  if (!dataScope.storeId) throw createHttpError(403, '请选择已授权的门店')
  return { storeId: dataScope.storeId }
}

async function staffApplication(app: FastifyInstance, request: FastifyRequest, id: string) {
  const application = await app.prisma.staticParkingApplication.findFirst({ where: { AND: [{ id }, await parkingStaffScope(app, request)] }, include: includeApplication })
  if (!application) throw createHttpError(404, '托管申请不存在或无权访问')
  return application
}

async function audit(tx: Prisma.TransactionClient, request: FastifyRequest, action: string, targetId: string) {
  await tx.adminAuditLog.create({ data: { module: 'hosting', action: `static_parking.${action}`, actorId: request.user.sub, targetType: 'static_parking', targetId, metadata: { source: request.user.userType } } })
}

async function resolveMedia(tx: Pick<Prisma.TransactionClient, 'fileAsset' | 'systemConfig'>, ids: string[], applicationId: string, authorId: string) {
  const unique = [...new Set(ids)]
  if (!unique.length) return []
  const assets = await tx.fileAsset.findMany({ where: { id: { in: unique }, kind: `static-parking-${applicationId}`, uploadedBy: authorId, storageProvider: 'oss', objectKey: { not: null } } })
  const config = await resolveOssConfig(tx)
  if (assets.length !== unique.length || assets.some(asset => !matchesStaticParkingMediaKey(asset.objectKey, applicationId, config.pathPrefix))) throw createHttpError(400, '附件必须由当前人员上传到本次托管记录')
  return assets.map(asset => ({ assetId: asset.id, type: asset.mimeType.startsWith('video/') ? 'video' : 'image' }))
}

async function createMediaReferences(
  tx: Prisma.TransactionClient,
  assets: Array<{ assetId: string }>,
  ownerType: string,
  ownerId: string,
  field: string,
  purpose: string
) {
  if (!assets.length) return
  await tx.fileAssetReference.createMany({
    data: assets.map((asset, sort) => ({
      assetId: asset.assetId,
      ownerType,
      ownerId,
      field,
      purpose,
      sort,
      visibility: 'private'
    })),
    skipDuplicates: true
  })
}

export function distanceKm(a: number, b: number, c: number, d: number) {
  const rad = Math.PI / 180
  const h = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h))) * 10) / 10
}

async function definePublicStaticParkingCustody(app: FastifyInstance) {
  app.get(`${base}/stores`, async request => {
    const query = z.object({ parkingType: z.enum(['outdoor', 'indoor']), cityId: z.string().optional(), latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional() }).refine(q => (q.latitude === undefined) === (q.longitude === undefined), '经纬度必须同时提供').parse(request.query)
    const stores = await app.prisma.store.findMany({ where: { status: 'active', ...(query.parkingType === 'indoor' ? { staticParkingIndoor: true } : { staticParkingOutdoor: true }), ...(query.cityId ? { cityId: query.cityId } : {}) }, include: { city: true } })
    return success(stores.map(s => ({ id: s.id, name: s.name, cityId: s.cityId, cityName: s.city.name, address: s.address, phone: s.phone, latitude: s.latitude, longitude: s.longitude, businessHours: s.businessHours, distanceKm: query.latitude === undefined ? null : distanceKm(query.latitude, query.longitude!, s.latitude, s.longitude) })).sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.name.localeCompare(b.name)))
  })
  app.get(`${base}/vehicles`, { preHandler: [app.authenticate] }, async request => success(await app.prisma.staticParkingVehicle.findMany({ where: { application: { accountId: request.user.sub } }, include: { application: { include: { store: { select: { id: true, name: true, address: true, phone: true } }, plan: true } } }, orderBy: { checkedInAt: 'desc' }, take: 100 })))
  app.get(`${base}/vehicles/:id/records`, { preHandler: [app.authenticate] }, async request => {
    const { id } = params.parse(request.params)
    const vehicle = await app.prisma.staticParkingVehicle.findFirst({ where: { id, application: { accountId: request.user.sub } } })
    if (!vehicle) throw createHttpError(404, '车辆不存在')
    return success(await app.prisma.staticParkingRecord.findMany({ where: { vehicleId: id }, include: { updates: { orderBy: { createdAt: 'asc' } } }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: 200 }))
  })
}

async function defineParkingDeliveryManagement(app: FastifyInstance, mobile: boolean) {
  const authorize = async (request: FastifyRequest) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.operations.manage')
    else await ensureAdminActionPermission(app, request, 'hosting.operations.manage')
  }
  const preHandler = [app.authenticate, authorize]
  const scopedStore = async (request: FastifyRequest) => {
    if (mobile) return undefined
    const scope = await getAdminDataScope(app, request)
    return scope.type === 'store' ? scope.storeId || '__none__' : undefined
  }
  app.put(`${base}/:id/delivery`, { preHandler }, async request => {
    const { id } = params.parse(request.params)
    const delivery = parkingDeliverySchema.parse(request.body)
    if (mobile && !delivery.expectedUpdatedAt) throw createHttpError(400, '请刷新申请后重试')
    const scopedStoreId = await scopedStore(request)
    return success(await app.prisma.$transaction(async tx => {
      const updated = await updateParkingDelivery(tx, { id, scopedStoreId, delivery })
      await audit(tx, request, 'delivery.update', id)
      return updated
    }))
  })
  app.get(`${base}/stores`, { preHandler }, async request => {
    return success(await app.prisma.store.findMany({ where: { id: await scopedStore(request) }, select: { id: true, name: true, address: true, status: true, staticParkingOutdoor: true, staticParkingIndoor: true }, orderBy: { name: 'asc' } }))
  })
  app.put(`${base}/stores/:id`, { preHandler }, async request => {
    const { id } = params.parse(request.params)
    const storeId = await scopedStore(request)
    if (storeId && id !== storeId) throw createHttpError(403, '无权配置其他门店')
    const data = z.object({ staticParkingOutdoor: z.boolean(), staticParkingIndoor: z.boolean() }).parse(request.body)
    return success(await app.prisma.$transaction(async tx => { const store = await tx.store.update({ where: { id }, data }); await audit(tx, request, 'store.configure', id); return store }))
  })
}

async function defineAdminStaticParkingCustody(app: FastifyInstance) {
  await defineParkingDeliveryManagement(app, false)
  await registerStaffStaticParkingCustody(app)
}

async function defineStaffStaticParkingCustody(app: FastifyInstance) {
  app.get(`${base}/workbench`, { preHandler: [app.authenticate] }, async request => {
    const scope = await parkingStaffScope(app, request)
    return success(await app.prisma.staticParkingApplication.findMany({ where: { AND: [scope, { OR: [{ status: 'APPROVED', paymentStatus: 'PAID' }, { vehicle: { isNot: null } }] }] }, include: includeApplication, orderBy: { createdAt: 'desc' }, take: 200 }))
  })
  app.get(`${base}/workbench/vehicles`, { preHandler: [app.authenticate] }, async request => {
    const { applicationId } = z.object({ applicationId: z.string().min(1) }).parse(request.query)
    const { storeId, status, paymentStatus, licensePlate } = await staffApplication(app, request, applicationId)
    if (!storeId || status !== 'APPROVED' || paymentStatus !== 'PAID' || !licensePlate) return success([])
    return success(await app.prisma.vehicle.findMany({
      where: { storeId, licensePlate, status: { not: 'retired' } },
      select: { id: true, name: true, licensePlate: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 200
    }))
  })
  app.post(`${base}/:id/media`, { preHandler: [app.authenticate] }, async request => {
    const { id } = params.parse(request.params)
    await staffApplication(app, request, id)
    const query = z.object({ purpose: z.enum(['check-in', 'custody', 'check-out', 'evidence', 'video']).default('evidence') }).parse(request.query)
    return success(await persistMultipartUpload(app, request, `static-parking-${id}`, { mediaOnly: true, maxBytes: 50 * 1024 * 1024, mediaDescriptor: { domain: 'static-parking', entityId: id, purpose: query.purpose, visibility: 'private' } }))
  })
  app.get(`${base}/:id/media/:assetId`, { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, assetId } = params.extend({ assetId: z.string().min(1) }).parse(request.params)
    await staffApplication(app, request, id)
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: `static-parking-${id}` } })
    const config = await resolveOssConfig(app.prisma)
    if (!asset || asset.storageProvider !== 'oss' || !asset.objectKey || !matchesStaticParkingMediaKey(asset.objectKey, id, config.pathPrefix)) throw createHttpError(404, '媒体不存在或尚未进入 OSS')
    const client = createOssClient(config)
    if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用，无法读取媒体')
    const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: key => client.get(key) } })
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(content)
  })
  app.post(`${base}/:id/intake`, { preHandler: [app.authenticate] }, async request => {
    const { id } = params.parse(request.params)
    const a = await staffApplication(app, request, id)
    const body = z.object({ vehicleId: z.string().trim().min(1), licensePlate: z.string().trim().toUpperCase().min(5).max(15), vehicleName: z.string().trim().min(1).max(80), mileage: z.number().int().min(0).max(10000000), description: text, mediaIds: mediaIds.refine(ids => ids.length > 0, '请上传验车照片或视频'), signerName: z.string().trim().min(1).max(40) }).parse(request.body)
    if (!a.storeId) throw createHttpError(409, '缺少交付门店')
    if (a.store?.status !== 'active' || !((a.parkingType || a.plan.parkingType) === 'indoor' ? a.store.staticParkingIndoor : a.store.staticParkingOutdoor)) throw createHttpError(409, '交付门店当前不能提供该场地服务，请联系管理人员')
    if (a.vehicle) throw createHttpError(409, '车辆已经入场')
    if (a.licensePlate && a.licensePlate !== body.licensePlate) throw createHttpError(409, '车牌与申请不一致，请核实申请资料')
    return success(await app.prisma.$transaction(async tx => {
      // Conditional transition serializes PC/mobile intake; uniqueness protects duplicate parked assets.
      const claimed = await tx.staticParkingApplication.updateMany({
        where: { id, status: 'APPROVED', paymentStatus: 'PAID', storeId: a.storeId, updatedAt: a.updatedAt },
        data: { status: 'ACTIVE' }
      })
      if (!claimed.count) throw createHttpError(409, '需审核通过并支付后才能验车入场，或任务已变更')
      const parkingType = a.parkingType || a.plan.parkingType
      const [store] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM Store WHERE id = ${a.storeId} AND status = 'active' AND IF(${parkingType} = 'indoor', staticParkingIndoor, staticParkingOutdoor) FOR UPDATE`
      if (!store) throw createHttpError(409, '交付门店当前不能提供该场地服务，请联系管理人员')
      const [worker] = await tx.$queryRaw<Array<{ roles: Prisma.JsonValue; usesScopedRoleGrants: boolean }>>`
        SELECT a.roles, a.usesScopedRoleGrants FROM Account a
        JOIN Session s ON s.accountId = a.id
        JOIN StaffStoreBinding b ON b.accountId = a.id AND b.storeId = s.currentStoreId
        WHERE a.id = ${request.user.sub} AND a.status = 'active' AND a.userType = 'staff' AND (a.staffScope = 'store' OR a.usesScopedRoleGrants = TRUE)
        AND s.id = ${request.user.sessionId ?? ''} AND s.revokedAt IS NULL AND s.expiresAt > ${new Date()}
        AND b.storeId = ${a.storeId} FOR UPDATE`
      const roles = worker ? await staffScopeRoles(tx, request.user.sub, worker, 'store', a.storeId) : []
      if (!(await resolveRolePermissions(tx, roles)).includes(parkingCustodyPermission)) throw createHttpError(403, '仅已获入场权限的交付门店员工可验车入场')
      const startAt = new Date()
      const prepaidRenewals = await tx.staticParkingRenewal.findMany({ where: { applicationId: id, status: 'PAID' }, select: { months: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
      const endAt = addStaticParkingPeriods(startAt, [a.months, ...prepaidRenewals.map(renewal => renewal.months)])
      await tx.staticParkingApplication.update({ where: { id }, data: { startAt, endAt } })
      const media = await resolveMedia(tx, body.mediaIds, id, request.user.sub)
      const [libraryVehicle] = await tx.$queryRaw<Array<{
        id: string; name: string; storeId: string; licensePlate: string | null; status: string; businessForms: Prisma.JsonValue
      }>>`SELECT id, name, storeId, licensePlate, status, businessForms FROM Vehicle WHERE id = ${body.vehicleId} FOR UPDATE`
      if (!libraryVehicle || libraryVehicle.status === 'retired') throw createHttpError(409, '请先在车辆库完成入库，再选择车辆验收入场')
      if (libraryVehicle.storeId !== a.storeId || libraryVehicle.licensePlate !== body.licensePlate) throw createHttpError(409, '车辆库中的门店或车牌与交付资料不一致')
      const uses = Array.isArray(libraryVehicle.businessForms) ? libraryVehicle.businessForms.filter((v): v is string => typeof v === 'string') : []
      if (uses.includes('rental')) throw createHttpError(409, '已开放租赁运营的车辆不能验收入场')
      if (process.env.HANDOFF_SERVICES_ENABLED === 'true') await guardParkingEntry(tx, body.licensePlate, 'static')
      const [occupied] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM StaticParkingVehicle WHERE libraryVehicleId = ${libraryVehicle.id} AND status = 'parked' FOR UPDATE
      `
      if (occupied) throw createHttpError(409, '该车辆已有在场托管记录')
      await tx.vehicle.update({ where: { id: libraryVehicle.id }, data: { businessForms: [...new Set([...uses, 'static_hosting'])] } })
      const vehicle = await tx.staticParkingVehicle.create({ data: { libraryVehicleId: libraryVehicle.id, applicationId: id, licensePlate: body.licensePlate, vehicleName: libraryVehicle.name, mileage: body.mileage, inspectorId: request.user.sub } })
      const record = await tx.staticParkingRecord.create({ data: { vehicleId: vehicle.id, kind: 'intake', category: 'inspection', description: `${body.description}\n交车确认人：${body.signerName}`, occurredAt: startAt, media, authorId: request.user.sub } })
      await createMediaReferences(tx, media, 'static-parking-record', record.id, 'media', 'evidence')
      await audit(tx, request, 'intake', vehicle.id)
      return vehicle
    }))
  })
  app.get(`${base}/:id/records`, { preHandler: [app.authenticate] }, async request => {
    const a = await staffApplication(app, request, params.parse(request.params).id)
    return success(a.vehicle ? await app.prisma.staticParkingRecord.findMany({ where: { vehicleId: a.vehicle.id }, include: { updates: { orderBy: { createdAt: 'asc' } } }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: 200 }) : [])
  })
  app.post(`${base}/:id/records`, { preHandler: [app.authenticate] }, async request => {
    const a = await staffApplication(app, request, params.parse(request.params).id)
    const body = z.object({ kind: z.enum(['maintenance', 'incident']), category: z.enum(['cleaning', 'battery', 'utilities', 'inspection', 'repair', 'damage', 'accident', 'weather', 'theft', 'other']), description: text, occurredAt: z.string().datetime(), mediaIds }).parse(request.body)
    if (!a.vehicle || a.vehicle.status !== 'parked') throw createHttpError(409, '车辆尚未入场或已经离场')
    const occurredAt = new Date(body.occurredAt)
    if (occurredAt > new Date() || occurredAt < a.vehicle.checkedInAt) throw createHttpError(400, '记录时间必须在入场后且不晚于当前时间')
    return success(await app.prisma.$transaction(async tx => {
      const media = await resolveMedia(tx, body.mediaIds, a.id, request.user.sub)
      const record = await tx.staticParkingRecord.create({ data: { vehicleId: a.vehicle!.id, kind: body.kind, category: body.category, description: body.description, occurredAt, media, status: body.kind === 'incident' ? 'open' : 'completed', authorId: request.user.sub } })
      await createMediaReferences(tx, media, 'static-parking-record', record.id, 'media', 'evidence')
      await audit(tx, request, 'record.create', record.id)
      return record
    }))
  })
  app.post(`${base}/:id/records/:recordId/updates`, { preHandler: [app.authenticate] }, async request => {
    const { id, recordId } = params.extend({ recordId: z.string() }).parse(request.params)
    const a = await staffApplication(app, request, id)
    const body = z.object({ status: z.enum(['processing', 'resolved']), description: text, mediaIds }).parse(request.body)
    if (!a.vehicle) throw createHttpError(404, '车辆不存在')
    return success(await app.prisma.$transaction(async tx => {
      const changed = await tx.staticParkingRecord.updateMany({ where: { id: recordId, vehicleId: a.vehicle!.id, kind: 'incident', status: { in: ['open', 'processing'] } }, data: { status: body.status } })
      if (!changed.count) throw createHttpError(409, '事件不存在或已经解决')
      const media = await resolveMedia(tx, body.mediaIds, id, request.user.sub)
      const update = await tx.staticParkingRecordUpdate.create({ data: { recordId, status: body.status, description: body.description, media, authorId: request.user.sub } })
      await createMediaReferences(tx, media, 'static-parking-record-update', update.id, 'media', 'evidence')
      await audit(tx, request, 'incident.update', recordId)
      return update
    }))
  })
}

async function registerCustodyRoutes(app: FastifyInstance, defineRoutes: (instance: FastifyInstance) => Promise<void>) {
  await app.register(async instance => {
    instance.setErrorHandler((error: FastifyError, request, reply) => {
      if (error instanceof z.ZodError) return reply.status(400).send({ code: 400, message: '请检查必填信息、格式及日期', data: null })
      if (error.code === 'P2002') return reply.status(409).send({ code: 409, message: '该车辆已入场或车牌已被占用', data: null })
      const status = error.statusCode || 500
      request.log.error(error)
      return reply.status(status).send({ code: status, message: status === 500 ? '托管服务处理失败' : error.message, data: null })
    })
    await defineRoutes(instance)
  })
}

export const registerPublicStaticParkingCustody = (app: FastifyInstance) => registerCustodyRoutes(app, definePublicStaticParkingCustody)
export const registerAdminStaticParkingCustody = (app: FastifyInstance) => registerCustodyRoutes(app, defineAdminStaticParkingCustody)
export const registerOpsParkingDeliveryManagement = (app: FastifyInstance) => registerCustodyRoutes(app, instance => defineParkingDeliveryManagement(instance, true))
export const registerStaffStaticParkingCustody = (app: FastifyInstance) => registerCustodyRoutes(app, defineStaffStaticParkingCustody)
