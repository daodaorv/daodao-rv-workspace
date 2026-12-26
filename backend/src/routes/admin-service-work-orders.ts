import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'
import { applyCommissionRefundAdjustment, settleServiceWorkOrderCommission } from '../services/commission-settlement-service.js'
import { resolveResourceAttribution } from '../services/cooperation-attribution-service.js'
import { resolveActiveCommissionPlan } from '../services/commission-plan-service.js'
import { isCommissionFeeTypeAllowed } from '../services/commission-fee-catalog.js'
import { requireActiveServiceCatalogItem } from '../services/service-catalog.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { readOssAssetContent } from '../services/media-asset-service.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { validateFixedServicePackage } from '../services/service-package.js'

import { checkRentalWindowOccupancy } from '../services/rental-inventory.js'

const createSchema = z.object({
  serviceType: z.enum(['cleaning', 'repair', 'maintenance', 'inspection']), vehicleId: z.string().trim().optional(), storeId: z.string().trim().optional(), sourceId: z.string().trim().optional(), sourceNo: z.string().trim().min(1).max(120).optional(),
  inventoryStartAt: z.string().datetime({offset:true}).optional(), inventoryEndAt: z.string().datetime({offset:true}).optional(),
  publishedAmountCents: z.number().int().nonnegative().max(2147483647), executorAmountCents: z.number().int().nonnegative().max(2147483647), platformFeeCents: z.number().int().nonnegative().max(2147483647).default(0), materialAmountCents: z.number().int().nonnegative().max(2147483647).default(0),
  feeSnapshot: z.array(z.object({ id: z.string().trim().min(1), feeType: z.string().trim().min(1), name: z.string().trim().min(1), amountCents: z.number().int().nonnegative(), excludeFromCommission: z.boolean().default(false) }).strict()).max(50).optional(), executorDirectoryId: z.string().trim().min(1).optional(),
  requirementSnapshot: z.record(z.string(), z.unknown()).default({}), packageId: z.string().trim().min(1).optional()
}).strict()

const packageInputSchema = z.object({
  serviceCode: z.literal('cleaning'),
  name: z.string().trim().min(2).max(120),
  storeScopeMode: z.enum(['all_stores', 'selected_stores']).default('all_stores'),
  storeIds: z.array(z.string().trim().min(1)).max(200).default([]),
  fixedAmountCents: z.number().int().nonnegative().max(2147483647),
  items: z.array(z.object({ code: z.string().trim().min(1), name: z.string().trim().min(1), required: z.boolean().default(true) }).strict()).min(1).max(50),
  standardMinutes: z.number().int().positive().max(10080).optional(),
  evidenceRules: z.record(z.string(), z.unknown()).default({}),
}).strict()

async function platformOrStore(app: FastifyInstance, request: Parameters<typeof getAdminAuthorizationContext>[1]) {
  return (await getAdminAuthorizationContext(app, request, 'fulfillment.dispatch')).dataScope
}

export async function registerAdminServiceWorkOrderRoutes(app: FastifyInstance) {
  const pageQuery = z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().positive().max(100).default(20) })
  app.get('/v1/service-work-orders/store-options', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { page, pageSize } = pageQuery.parse(request.query)
    const where = scope.type === 'store' ? { id: scope.storeId! } : {}
    const [items, total] = await Promise.all([
      app.prisma.store.findMany({ where, select: { id: true, name: true }, orderBy: { id: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
      app.prisma.store.count({ where }),
    ])
    return success({ items, total, page, pageSize })
  })
  app.get('/v1/service-work-orders/vehicle-options', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { page, pageSize, storeId } = pageQuery.extend({ storeId: z.string().trim().min(1) }).parse(request.query)
    if (scope.type === 'store' && storeId !== scope.storeId) throw createHttpError(403, '只能查询所属门店车辆')
    const where = { storeId }
    const [items, total] = await Promise.all([
      app.prisma.vehicle.findMany({ where, select: { id: true, name: true, licensePlate: true, storeId: true }, orderBy: { id: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
      app.prisma.vehicle.count({ where }),
    ])
    return success({ items, total, page, pageSize })
  })
  app.get('/v1/service-work-orders/executor-options', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const query = pageQuery.extend({ serviceCode: z.string().trim().min(1), storeId: z.string().trim().min(1).optional() }).parse(request.query)
    if (scope.type === 'store' && query.storeId && query.storeId !== scope.storeId) throw createHttpError(403, '只能查询所属门店的执行主体')
    const storeId = scope.type === 'store' ? scope.storeId : query.storeId
    const where: Prisma.ServiceExecutorDirectoryWhereInput = {
      status: 'active', types: { some: { serviceCatalogItem: { serviceCode: query.serviceCode } } },
      OR: [{ stores: { none: {} } }, ...(storeId ? [{ stores: { some: { storeId } } }] : [])],
    }
    const [items, total] = await Promise.all([
      app.prisma.serviceExecutorDirectory.findMany({ where, select: { id: true, name: true, subjectType: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.serviceExecutorDirectory.count({ where }),
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.get('/v1/service-packages', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const query = z.object({ serviceCode: z.string().trim().optional(), status: z.string().trim().optional() }).parse(request.query)
    const packages = await app.prisma.servicePackage.findMany({ where: { ...(query.serviceCode ? { serviceCode: query.serviceCode } : {}), ...(query.status ? { status: query.status } : { status: 'active' }), ...(scope.type === 'store' && scope.storeId ? { OR: [{ storeScopeMode: 'all_stores' }, { storeIds: { array_contains: [scope.storeId] } }] } : {}) }, orderBy: [{ serviceCode: 'asc' }, { version: 'desc' }] })
    return success(packages)
  })

  app.post('/v1/service-packages', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    if (scope.type !== 'platform') throw createHttpError(403, '整备套餐由平台授权人员维护')
    const body = packageInputSchema.parse(request.body)
    if (body.storeScopeMode === 'selected_stores' && body.storeIds.length === 0) throw createHttpError(400, '请选择整备套餐适用门店')
    if (body.storeIds.length && await app.prisma.store.count({ where: { id: { in: body.storeIds } } }) !== body.storeIds.length) throw createHttpError(400, '整备套餐适用门店不存在')
    const latest = await app.prisma.servicePackage.findFirst({ where: { serviceCode: body.serviceCode, name: body.name }, orderBy: { version: 'desc' }, select: { version: true } })
    const row = await app.prisma.servicePackage.create({ data: { packageNo: `PKG-${new Date().toISOString().slice(0,10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`, serviceCode: body.serviceCode, name: body.name, version: (latest?.version ?? 0) + 1, storeScopeMode: body.storeScopeMode, storeIds: body.storeIds as Prisma.InputJsonValue, fixedAmountCents: body.fixedAmountCents, items: body.items as Prisma.InputJsonValue, standardMinutes: body.standardMinutes, evidenceRules: body.evidenceRules as Prisma.InputJsonValue, createdById: request.user.sub, updatedById: request.user.sub } })
    return success(row)
  })

  app.get('/v1/service-work-orders', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const query = z.object({ status: z.string().trim().optional(), serviceType: z.string().trim().optional(), serviceCode: z.string().trim().optional(), sourceType: z.string().trim().optional(), storeId: z.string().trim().min(1).optional(), sourceNo: z.string().trim().min(1).max(120).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    if (scope.type === 'store' && query.storeId && query.storeId !== scope.storeId) throw createHttpError(403, '只能查询所属门店工单')
    const where: Prisma.ServiceWorkOrderWhereInput = { ...(query.storeId ? { storeId: query.storeId } : {}), ...(query.sourceNo ? await insensitiveWhere(app.prisma, 'ServiceWorkOrder', ['sourceNo', 'workOrderNo'], query.sourceNo) : {}), ...(query.status ? { status: query.status } : {}), ...(query.serviceCode || query.serviceType ? { serviceCode: query.serviceCode ?? query.serviceType } : {}), ...(query.sourceType ? { sourceType: query.sourceType } : {}), ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) }
    const [items, total] = await Promise.all([app.prisma.serviceWorkOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: { fulfillmentTasks: { select: { id: true, taskNo: true, status: true, taskType: true } } } }), app.prisma.serviceWorkOrder.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/service-work-orders', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const body = createSchema.parse(request.body)
    const storeId = body.storeId || (scope.type !== 'platform' ? scope.storeId : undefined)
    if (scope.type !== 'platform' && storeId !== scope.storeId) throw createHttpError(403, '只能向所属门店发布工单')
    if (body.serviceType === 'cleaning' && (!storeId || !body.packageId)) throw createHttpError(400, '整备任务必须指定门店和启用套餐，不接受自填套餐快照')
    if (body.serviceType === 'cleaning' && body.executorDirectoryId) throw createHttpError(400, '整备任务发布时不需要指定执行主体，由整备人员接单时自动绑定')
    const selectedPackage = body.packageId ? await app.prisma.servicePackage.findFirst({ where: { id: body.packageId, serviceCode: body.serviceType, status: 'active', ...(storeId ? { OR: [{ storeScopeMode: 'all_stores' }, { storeIds: { array_contains: [storeId] } }] } : {}) } }) : null
    if (body.packageId && !selectedPackage) throw createHttpError(400, '整备套餐不存在、已停用或不适用于当前门店')
    const packageSnapshotInput = selectedPackage ? { id: selectedPackage.id, version: selectedPackage.version, name: selectedPackage.name, fixedAmountCents: selectedPackage.fixedAmountCents, items: selectedPackage.items as Array<{ code: string; name: string; required?: boolean }> } : undefined
    const packageSnapshot = validateFixedServicePackage({ serviceCode: body.serviceType, executorAmountCents: body.executorAmountCents, packageSnapshot: packageSnapshotInput })
    const { packageId: _packageId, inventoryStartAt, inventoryEndAt, ...workOrderBody } = body
    const catalogItem = await requireActiveServiceCatalogItem(app.prisma, body.serviceType)
    if (!catalogItem || !['fulfillment', 'aftersale'].includes(catalogItem.category)) throw createHttpError(400, '服务项目未在统一服务目录中启用')
    if (scope.type !== 'platform' && storeId !== scope.storeId) throw createHttpError(403, '只能向所属门店发布工单')
    if (storeId && !await app.prisma.store.findUnique({ where: { id: storeId }, select: { id: true } })) throw createHttpError(400, '所选门店不存在')
    if (body.vehicleId && !await app.prisma.vehicle.findFirst({ where: { id: body.vehicleId, ...(storeId ? { storeId } : {}) }, select: { id: true } })) throw createHttpError(400, '所选车辆不在工单门店范围内')
    if (body.executorDirectoryId) { const directory = await app.prisma.serviceExecutorDirectory.findUnique({ where: { id: body.executorDirectoryId }, include: { types: { include: { serviceCatalogItem: { select: { serviceCode: true } } } }, stores: true } }); if (!directory || directory.status !== 'active') throw createHttpError(400, '所选服务执行主体当前不可用'); if (!directory.types.some(item => item.serviceCatalogItem.serviceCode === body.serviceType)) throw createHttpError(400, '执行主体不支持当前服务类型'); if (directory.stores.length > 0 && (!storeId || !directory.stores.some(item => item.storeId === storeId))) throw createHttpError(400, '执行主体不在当前门店范围内') }
    const workOrderNo = `SW-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`
    if (body.executorAmountCents + body.platformFeeCents + body.materialAmountCents > body.publishedAmountCents) throw createHttpError(400, '执行应付、平台服务费和材料费合计不能超过工单发布金额')
    const feeSnapshot = body.feeSnapshot ?? [
      { id: `${workOrderNo}:executor_fee`, feeType: 'executor_fee', name: '执行服务费', amountCents: body.executorAmountCents, excludeFromCommission: true },
      { id: `${workOrderNo}:platform_service_fee`, feeType: 'platform_service_fee', name: '平台服务费', amountCents: body.platformFeeCents, excludeFromCommission: false },
      { id: `${workOrderNo}:material_fee`, feeType: 'material_fee', name: '材料费', amountCents: body.materialAmountCents, excludeFromCommission: true },
    ]
    const unsupportedFeeType = feeSnapshot.find(item => !isCommissionFeeTypeAllowed('service', item.feeType))
    if (unsupportedFeeType) throw createHttpError(400, `服务收费项不在标准目录中：${unsupportedFeeType.feeType}`)
    const feeSnapshotTotal = feeSnapshot.reduce((sum, item) => sum + item.amountCents, 0)
    if (feeSnapshotTotal !== body.publishedAmountCents) throw createHttpError(400, '收费项快照合计必须等于工单发布金额')
    if (feeSnapshot.filter(item => item.feeType === 'platform_service_fee').reduce((sum, item) => sum + item.amountCents, 0) !== body.platformFeeCents) throw createHttpError(400, '平台服务费收费项快照与金额不一致')
    if (body.feeSnapshot && feeSnapshot.filter(item => item.feeType === 'executor_fee').reduce((sum, item) => sum + item.amountCents, 0) !== body.executorAmountCents) throw createHttpError(400, '执行人员收费项快照与金额不一致')
    if (body.feeSnapshot && feeSnapshot.filter(item => item.feeType === 'material_fee').reduce((sum, item) => sum + item.amountCents, 0) !== body.materialAmountCents) throw createHttpError(400, '材料费收费项快照与金额不一致')
    const row = await app.prisma.$transaction(async tx => {
      const id = randomUUID()
      if (body.vehicleId) {
        await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${body.vehicleId} FOR UPDATE`
        const startDate = inventoryStartAt ? new Date(inventoryStartAt) : new Date()
        const endDate = inventoryEndAt ? new Date(inventoryEndAt) : new Date('9999-12-31T00:00:00Z')
        if (endDate <= startDate) throw createHttpError(400, '占用结束时间须晚于开始时间')
        if (!await checkRentalWindowOccupancy(tx, body.vehicleId, startDate, endDate, new Date(), body.serviceType === 'repair')) throw createHttpError(409, '车辆在工单占用时段内不可用')
        await tx.vehicleLock.create({data:{vehicleId:body.vehicleId, accountId:request.user.sub, orderNo:workOrderNo, lockType:'maintenance', startDate, endDate, expiresAt:endDate}})
      }
      const resolved = await resolveActiveCommissionPlan(tx, 'service', feeSnapshot, 'service', id)
      const plan = resolved ? await tx.commissionPlan.findUniqueOrThrow({ where: { id: resolved.planId } }) : null
      const attribution = body.vehicleId ? await resolveResourceAttribution(tx, 'vehicle', body.vehicleId) : { partners: [] }
      const commissionSnapshot = {
        version: 1,
        plan: plan ? { id: plan.id, version: plan.version, participants: plan.participants, snapshot: plan.snapshot } : null,
        sourcePartners: attribution.partners.filter(item => item.relationRole === 'vehicle_source' && item.basisPoints !== null).map(item => ({ partnerId: item.partnerId, basisPoints: item.basisPoints }))
      }
      const requirementSnapshot = { ...body.requirementSnapshot, ...(packageSnapshot ? { packageSnapshot } : {}) }
      return tx.serviceWorkOrder.create({ data: { id, workOrderNo, ...workOrderBody, serviceCode: catalogItem.serviceCode, serviceCatalogVersion: catalogItem.version, sourceType: 'manual', feeSnapshot: resolved?.feeSnapshot ?? feeSnapshot as Prisma.InputJsonValue, commissionSnapshot: commissionSnapshot as Prisma.InputJsonValue, storeId, requirementSnapshot: requirementSnapshot as Prisma.InputJsonValue, createdById: request.user.sub } })
    })
    return success(row)
  })

  app.get('/v1/service-work-orders/:id/evidence/:assetId/content', { preHandler: [app.authenticate] }, async (request, reply) => {
    const scope = await platformOrStore(app, request)
    const { id, assetId } = z.object({ id: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    const order = await app.prisma.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) }, select: { evidence: true } })
    if (!order || !Array.isArray(order.evidence) || !order.evidence.includes(assetId)) throw createHttpError(404, '工单证据不存在')
    const asset = await app.prisma.fileAsset.findUnique({ where: { id: assetId } })
    const config = await resolveOssConfig(app.prisma)
    if (!asset || asset.storageProvider !== 'oss' || !asset.objectKey || !matchesMediaObjectKey(asset.objectKey, { domain: 'service-work-orders', entityId: id, purpose: 'evidence', visibility: 'private' }, config.pathPrefix)) throw createHttpError(404, '工单证据不存在')
    const client = createOssClient(config)
    if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用')
    const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: async key => client.get(key) } })
    return reply.header('Content-Type', asset.mimeType).header('Content-Length', content.byteLength).header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').send(content)
  })

  app.post('/v1/service-work-orders/:id/approve', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ note: z.string().trim().min(2).max(500).default('服务工单验收通过') }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ServiceWorkOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const workOrder = await tx.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
      if (!workOrder) throw createHttpError(404, '服务工单不存在')
      if (workOrder.status === 'completed') return workOrder
      if (workOrder.status !== 'pending_acceptance' || !workOrder.executorDirectoryId) throw createHttpError(409, '工单尚未绑定有效执行主体或没有提交完成')
      const directory = await tx.serviceExecutorDirectory.findUnique({ where: { id: workOrder.executorDirectoryId } }); if (!directory) throw createHttpError(409, '执行主体不存在，不能生成应付')
      const completion = await tx.adminAuditLog.findFirst({
        where: { targetType: 'service_work_order', targetId: id, action: { in: ['service_work_order.complete', 'service_work_order.proxy_complete'] } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true }
      })
      const acceptanceSnapshot = { acceptedById: request.user.sub, acceptedAt: new Date().toISOString(), note: body.note, completionRecordId: completion?.id ?? null, executorDirectoryId: directory.id, executorAmountCents: workOrder.executorAmountCents, evidence: workOrder.evidence }
      const updated = await tx.serviceWorkOrder.update({ where: { id }, data: { status: 'completed', acceptanceSnapshot } })
      await tx.vehicleLock.updateMany({where:{vehicleId:workOrder.vehicleId ?? '',orderNo:workOrder.workOrderNo,lockType:'maintenance',releasedAt:null},data:{releasedAt:new Date()}})
      const serviceCode = workOrder.serviceCode ?? workOrder.serviceType
      const payableSourceType = serviceCode === 'cleaning' ? 'cleaning' : serviceCode === 'repair' ? 'repair' : 'maintenance'
      const payableSubjectId = directory.subjectType === 'technician' ? directory.id : directory.subjectType === 'partner' ? directory.partnerId! : directory.accountId!
      await tx.supplierSettlement.upsert({
        where: { subjectId_sourceType_sourceId: { subjectId: payableSubjectId, sourceType: payableSourceType, sourceId: workOrder.id } },
        create: { subjectId: payableSubjectId, subjectType: directory.subjectType, sourceType: payableSourceType, sourceId: workOrder.id, sourceNo: workOrder.workOrderNo, quotedCents: workOrder.executorAmountCents, approvedCents: workOrder.executorAmountCents, privateCostSnapshot: { workOrderNo: workOrder.workOrderNo, serviceType: serviceCode, executorDirectoryId: directory.id, subjectType: directory.subjectType, subjectId: payableSubjectId, assigneeId: workOrder.assigneeId, executorAmountCents: workOrder.executorAmountCents, note: body.note }, createdById: request.user.sub },
        update: {}
      })
      const sourcePartners = !workOrder.commissionSnapshot && workOrder.vehicleId
        ? (await resolveResourceAttribution(tx, 'vehicle', workOrder.vehicleId)).partners.filter(item => item.relationRole === 'vehicle_source')
        : []
      await settleServiceWorkOrderCommission(tx, workOrder, new Date(), sourcePartners.filter(item => item.basisPoints !== null).map(item => ({ partnerId: item.partnerId, basisPoints: item.basisPoints! })))
      await tx.adminAuditLog.create({ data: { module: 'fulfillment', action: 'service_work_order.approve', actorId: request.user.sub, targetType: 'service_work_order', targetId: id, reason: body.note, before: { status: workOrder.status }, after: { status: updated.status, acceptanceSnapshot } } })
      return updated
    })
    return success(result)
  })

  app.post('/v1/service-work-orders/:id/return', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ note: z.string().trim().min(2).max(500) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ServiceWorkOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const workOrder = await tx.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
      if (!workOrder) throw createHttpError(404, '服务工单不存在')
      if (workOrder.status === 'returned_for_rework') return workOrder
      if (workOrder.status !== 'pending_acceptance') throw createHttpError(409, '只有待验收工单可以退回整改')
      const snapshot = { ...(workOrder.requirementSnapshot as Record<string, unknown>), lastReworkNote: body.note, returnedAt: new Date().toISOString() }
      const row = await tx.serviceWorkOrder.update({ where: { id }, data: { status: 'returned_for_rework', requirementSnapshot: snapshot as Prisma.InputJsonValue } })
      await tx.adminAuditLog.create({ data: { module: 'fulfillment', action: 'service_work_order.return', actorId: request.user.sub, targetType: 'service_work_order', targetId: id, reason: body.note, before: { status: workOrder.status }, after: { status: row.status, requirementSnapshot: snapshot } } })
      return row
    })
    return success(updated)
  })

  app.post('/v1/service-work-orders/:id/assign', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ executorDirectoryId: z.string().min(1), assigneeId: z.string().min(1).optional() }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ServiceWorkOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const workOrder = await tx.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
      if (!workOrder) throw createHttpError(404, '服务工单不存在')
      if (!['draft', 'published', 'returned_for_rework'].includes(workOrder.status)) throw createHttpError(409, '当前状态不能重新指派')
      const directory = await tx.serviceExecutorDirectory.findUnique({ where: { id: body.executorDirectoryId }, include: { types: { include: { serviceCatalogItem: { select: { serviceCode: true } } } }, stores: true, account: { select: { id: true, phone: true, nickname: true } }, partner: { select: { id: true, partnerNo: true, name: true } } } })
      if (!directory || directory.status !== 'active') throw createHttpError(400, '执行主体当前不可用')
       if (!directory.types.some(item => item.serviceCatalogItem.serviceCode === (workOrder.serviceCode ?? workOrder.serviceType))) throw createHttpError(400, '执行主体不支持当前服务项目')
      if (directory.stores.length && (!workOrder.storeId || !directory.stores.some(item => item.storeId === workOrder.storeId))) throw createHttpError(400, '执行主体不在工单门店范围内')
      if (body.assigneeId) {
        const assignee = await tx.account.findFirst({ where: { id: body.assigneeId, status: 'active' }, select: { adminStoreId: true } })
        const matchesSubject = directory.subjectType === 'partner' && directory.partnerId
          ? process.env.COOPERATION_MANAGEMENT_ENABLED === 'true' && await tx.cooperationPartnerAccountBinding.count({ where: { accountId: body.assigneeId, partnerId: directory.partnerId, status: 'active', partner: { status: 'active' } } }) > 0
          : directory.accountId === body.assigneeId
        if (!assignee || !matchesSubject || (assignee.adminStoreId && assignee.adminStoreId !== workOrder.storeId)) throw createHttpError(400, '所选人员不在执行主体或门店范围内')
      }
      const executorSnapshot = { id: directory.id, name: directory.name, subjectType: directory.subjectType, accountId: directory.accountId, partnerId: directory.partnerId, serviceCode: workOrder.serviceCode ?? workOrder.serviceType, capturedAt: new Date().toISOString() }
      const row = await tx.serviceWorkOrder.update({ where: { id }, data: { executorDirectoryId: directory.id, assigneeId: body.assigneeId ?? null, status: 'published', acceptedAt: null, acceptedById: null, completedAt: null, executorSnapshot } })
      await tx.adminAuditLog.create({ data: { module: 'fulfillment', action: 'service_work_order.assign', actorId: request.user.sub, targetType: 'service_work_order', targetId: id, before: { status: workOrder.status, executorDirectoryId: workOrder.executorDirectoryId }, after: { status: row.status, executorDirectoryId: row.executorDirectoryId, executorSnapshot } } })
      return row
    })
    return success(result)
  })

  app.post('/v1/service-work-orders/:id/cancel', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ note: z.string().trim().min(2).max(500) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ServiceWorkOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const workOrder = await tx.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
      if (!workOrder) throw createHttpError(404, '服务工单不存在')
      if (['completed', 'cancelled'].includes(workOrder.status)) throw createHttpError(409, '当前工单不能取消')
      const requirementSnapshot = { ...(workOrder.requirementSnapshot as Record<string, unknown>), cancelNote: body.note, cancelledAt: new Date().toISOString() }
      const row = await tx.serviceWorkOrder.update({ where: { id }, data: { status: 'cancelled', requirementSnapshot } })
      await tx.vehicleLock.updateMany({where:{vehicleId:workOrder.vehicleId ?? '',orderNo:workOrder.workOrderNo,lockType:'maintenance',releasedAt:null},data:{releasedAt:new Date()}})
      await tx.adminAuditLog.create({ data: { module: 'fulfillment', action: 'service_work_order.cancel', actorId: request.user.sub, targetType: 'service_work_order', targetId: id, reason: body.note, before: { status: workOrder.status }, after: { status: row.status, requirementSnapshot } } })
      return row
    }))
  })

  app.get('/v1/service-work-orders/:id/timeline', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const workOrder = await app.prisma.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) }, include: { fulfillmentTasks: { include: { logs: { orderBy: { createdAt: 'asc' } } } }, incidentReport: { select: { id: true, reportNo: true, reportType: true, status: true } }, cooperationServiceOrders: { select: { id: true, serviceNo: true, status: true } } } })
    if (!workOrder) throw createHttpError(404, '服务工单不存在')
    const operations = await app.prisma.adminAuditLog.findMany({
      where: { targetType: 'service_work_order', targetId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, action: true, reason: true, createdAt: true, actorId: true, after: true },
    })
    const timeline = operations.map(({ after, ...operation }) => {
      if (operation.action !== 'service_work_order.proxy_complete' || !after || typeof after !== 'object' || Array.isArray(after)) return operation
      return { ...operation, recording: { actualWorker: after.actualWorker, result: after.result, serviceDocumentNo: after.serviceDocumentNo, partnerId: after.partnerId, evidence: after.evidence } }
    })
    return success({ workOrder, operations: timeline, events: workOrder.fulfillmentTasks.flatMap(task => task.logs.map(log => ({ ...log, taskNo: task.taskNo }))) })
  })

  app.post('/v1/service-work-orders/:id/commission-refund-adjustment', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({
      refundId: z.string().trim().min(1).max(120),
      refundCents: z.number().int().positive(),
      commissionableRefundCents: z.number().int().nonnegative().optional(),
      reason: z.string().trim().min(2).max(500)
    }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ServiceWorkOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const workOrder = await tx.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
      if (!workOrder) throw createHttpError(404, '服务工单不存在')
      if (workOrder.status !== 'completed') throw createHttpError(409, '只有已验收完成的服务工单可以冲减分润')
      const feeItems = Array.isArray(workOrder.feeSnapshot) ? workOrder.feeSnapshot as Array<{ amountCents?: number; excludeFromCommission?: boolean }> : []
      const commissionableTotal = feeItems.length > 0
        ? feeItems.filter(item => item.excludeFromCommission !== true).reduce((sum, item) => sum + Number(item.amountCents ?? 0), 0)
        : workOrder.platformFeeCents
      if (body.refundCents > workOrder.publishedAmountCents) throw createHttpError(400, '退款金额不能超过工单发布金额')
      // 工单锁内按每次登记的审计累计。零分冲减没有分录行，仍占用退款编号和退款额度。
      const history = await tx.adminAuditLog.findMany({ where: {
        module: 'commission', action: 'service_work_order.refund_adjustment', targetType: 'service_work_order', targetId: workOrder.id
      }, select: { after: true } })
      const recorded = new Map<string, { refundCents: number; commissionableRefundCents: number }>()
      for (const row of history) {
        const entry = z.object({ refundId: z.string(), refundCents: z.number().int().positive(), commissionableRefundCents: z.number().int().nonnegative() }).parse(row.after)
        recorded.set(entry.refundId, entry)
      }
      const existing = await tx.commissionAdjustment.findFirst({ where: { orderId: workOrder.id, sourceReference: body.refundId } })
      if (existing) return { created: false, adjustmentId: existing.id }
      if (recorded.has(body.refundId)) return { created: false, adjustmentCount: 0 }
      let remaining = workOrder.publishedAmountCents
      let remainingBasis = commissionableTotal
      for (const entry of recorded.values()) {
        remaining -= entry.refundCents
        remainingBasis -= entry.commissionableRefundCents
      }
      if (body.refundCents > remaining) throw createHttpError(400, '累计退款金额不能超过工单发布金额')
      const commissionableRefundCents = body.commissionableRefundCents ?? Math.min(body.refundCents, remainingBasis)
      if (commissionableRefundCents > remainingBasis || commissionableRefundCents > body.refundCents) throw createHttpError(400, '退款可分润金额不能超过退款金额或工单剩余可分润收费项')
      // 剩余退款额度由可分润和排除费用两部分组成，不能通过少报可分润金额保留应付分润。
      if (body.refundCents - commissionableRefundCents > remaining - remainingBasis) throw createHttpError(400, '退款中排除分润的金额不能超过工单剩余可排除费用')
      const allocations = await tx.commissionAllocation.count({ where: { orderId: workOrder.id } })
      if (allocations === 0) throw createHttpError(409, '该工单尚未生成分润分录')
      const applied = await applyCommissionRefundAdjustment(tx, workOrder.id, body.refundId, body.refundCents, request.user.sub, commissionableRefundCents, { source: 'service', remainingBasisCents: remainingBasis - commissionableRefundCents })
      await tx.adminAuditLog.create({ data: { module: 'commission', action: 'service_work_order.refund_adjustment', actorId: request.user.sub, targetType: 'service_work_order', targetId: workOrder.id, reason: body.reason, after: { refundId: body.refundId, refundCents: body.refundCents, commissionableRefundCents, created: applied.created } } })
      return { created: applied.created > 0, adjustmentCount: applied.created }
    }, { isolationLevel: 'ReadCommitted' })
    return success(result)
  })
}
