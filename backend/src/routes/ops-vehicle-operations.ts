import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createVehicleOperation, createOperationRecordSchema, registerVehicleAssetUpload, retireVehicle, retireVehicleSchema, updateVehicleStatusSchema, toOperationRecordPayload } from './admin-vehicles.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { buildPagination, createHttpError } from './admin-helpers.js'
import { success } from '../lib/response.js'

export async function registerOpsVehicleOperationRoutes(app: FastifyInstance) {
  registerVehicleAssetUpload(app, async (request, id) => {
    const scope = await vehicleStaffScope(app, request)
    const where = { id, ...scope.where }
    await ensureVehicle(app.prisma, where)
    return where
  }, true)
  const path = '/v1/vehicles/:id/operation-records'
  async function vehicleAccess(request: FastifyRequest) {
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    return { id, where: { id, ...scope.where } }
  }
  async function ensureVehicle(db: Pick<Prisma.TransactionClient, 'vehicle'>, where: Prisma.VehicleWhereInput) {
    if (!await db.vehicle.findFirst({ where, select: { id: true } })) throw createHttpError(404, '未找到可办理的车辆')
  }
  app.get(path, { preHandler: app.authenticate }, async request => {
    const vehicle = await vehicleAccess(request)
    const { page, pageSize } = z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    return app.prisma.$transaction(async tx => {
      await ensureVehicle(tx, vehicle.where)
      const where = { vehicleId: vehicle.id }
      const [total, records] = await Promise.all([tx.vehicleOperationRecord.count({ where }), tx.vehicleOperationRecord.findMany({ where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize })])
      return success({ items: records.map(toOperationRecordPayload), pagination: buildPagination({ total, page, pageSize }) })
    }, { isolationLevel: 'RepeatableRead' })
  })
  app.post('/v1/vehicles/:id/operation-assets/upload', { preHandler: app.authenticate }, async request => {
    const vehicle = await vehicleAccess(request)
    await ensureVehicle(app.prisma, vehicle.where)
    const uploaded = await persistMultipartUpload(app, request, `vehicle-operation-${vehicle.id}`, { mediaOnly: true, maxBytes: 100 * 1024 * 1024,
      mediaDescriptor: { domain: 'vehicles', entityId: vehicle.id, purpose: 'attachment', visibility: 'private' } })
    return success({ assetId: uploaded.id, mimeType: uploaded.mimeType })
  })
  app.post('/v1/vehicles/:id/retire', { preHandler: app.authenticate }, async request => {
    const vehicle = await vehicleAccess(request)
    const body = retireVehicleSchema.extend({ previousStatus: updateVehicleStatusSchema.shape.status }).parse(request.body)
    const occurredAt = body.occurredAt === undefined ? new Date() : new Date(body.occurredAt)
    if (!Number.isFinite(occurredAt.getTime())) throw createHttpError(400, '办理时间无效')
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${vehicle.id} FOR UPDATE`
      const before = await tx.vehicle.findFirst({ where: vehicle.where, select: { id: true, status: true } })
      if (!before) throw createHttpError(404, '未找到可办理的车辆')
      if (before.status !== body.previousStatus || before.status === body.retireType) throw createHttpError(409, '车辆状态已变更或已完成办理，请刷新后重试')
      const { updated, record } = await retireVehicle(tx, vehicle.id, request.user.sub, body, occurredAt)
      const operationRecord = toOperationRecordPayload(record)
      const after = { id: updated.id, status: updated.status }
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.retire.create', actorId: request.user.sub,
        targetType: 'vehicle', targetId: vehicle.id, reason: body.reason, before, after, metadata: { operationRecord } } })
      return success({ vehicle: after, operationRecord })
    })
  })
  app.post(path, { preHandler: app.authenticate }, async request => {
    const vehicle = await vehicleAccess(request)
    const body = createOperationRecordSchema.extend({ recordType: createOperationRecordSchema.shape.recordType.exclude(['retire']) }).parse(request.body)
    const occurredAt = body.occurredAt ? new Date(body.occurredAt) : new Date()
    if (!Number.isFinite(occurredAt.getTime())) throw createHttpError(400, '办理时间无效')
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${vehicle.id} FOR UPDATE`
      await ensureVehicle(tx, vehicle.where)
      const record = await createVehicleOperation(tx, vehicle.id, request.user.sub, body, occurredAt)
      const result = toOperationRecordPayload(record)
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.operation_record.create', actorId: request.user.sub, targetType: 'vehicle', targetId: vehicle.id, reason: body.title, after: result } })
      return success(result)
    })
  })
}
