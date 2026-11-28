import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { createManualLockSchema, ensureNoActiveLockOverlap, releaseManualLockSchema } from './admin-vehicles.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'
import { createHttpError } from './admin-helpers.js'
import { success } from '../lib/response.js'

const manualOrder = 'ADMIN_MANUAL_UNAVAILABLE'
const select = { id: true, lockType: true, startDate: true, endDate: true, releasedAt: true, reason: true } as const

export async function registerOpsVehicleLockRoutes(app: FastifyInstance) {
  const path = '/v1/vehicles/:id/locks'
  async function withVehicle<T>(request: FastifyRequest, action: (tx: Prisma.TransactionClient, id: string) => Promise<T>, write: boolean) {
    const scope = await vehicleStaffScope(app, request)
    const { id } = request.params as { id: string }
    return app.prisma.$transaction(async tx => {
      if (write) await tx.$queryRaw(Prisma.sql`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`)
      const vehicle = await tx.vehicle.findFirst({ where: { id, ...scope.where }, select: { id: true } })
      if (!vehicle) throw createHttpError(404, '未找到可办理的车辆')
      return action(tx, vehicle.id)
    })
  }
  app.get(path, { preHandler: app.authenticate }, async request => {
    const items = await withVehicle(request, (tx, vehicleId) => tx.vehicleLock.findMany({
      where: { vehicleId, orderNo: manualOrder, releasedAt: null, expiresAt: { gt: new Date() } }, select, orderBy: [{ startDate: 'asc' }, { id: 'asc' }]
    }), false)
    return success({ items })
  })
  app.post(path, { preHandler: app.authenticate }, async request => {
    const result = await withVehicle(request, async (tx, vehicleId) => {
      const body = createManualLockSchema.parse(request.body)
      const startDate = new Date(body.startDate), endDate = new Date(body.endDate)
      if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) || endDate < startDate || endDate <= new Date()) throw createHttpError(400, '锁定起止时间无效')
      await ensureNoActiveLockOverlap(tx, vehicleId, startDate, endDate)
      const lock = await tx.vehicleLock.create({ data: { vehicleId, orderNo: manualOrder, accountId: request.user.sub, createdById: request.user.sub, lockType: body.lockType, reason: body.reason, startDate, endDate, expiresAt: endDate }, select })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.lock.create', actorId: request.user.sub, targetType: 'vehicle', targetId: vehicleId, reason: body.reason, after: { lockId: lock.id, lockType: lock.lockType, startDate: startDate.toISOString(), endDate: endDate.toISOString() } } })
      return lock
    }, true)
    return success(result)
  })
  app.patch(path + '/:lockId/release', { preHandler: app.authenticate }, async request => {
    const result = await withVehicle(request, async (tx, vehicleId) => {
      const { lockId } = request.params as { lockId: string }
      const { reason } = releaseManualLockSchema.parse(request.body)
      const lock = await tx.vehicleLock.findFirst({ where: { id: lockId, vehicleId, orderNo: manualOrder }, select })
      if (!lock) throw createHttpError(404, '未找到该车辆的人工锁定记录')
      if (lock.releasedAt) return lock
      const updated = await tx.vehicleLock.update({ where: { id: lockId }, data: { releasedAt: new Date() }, select })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.lock.release', actorId: request.user.sub, targetType: 'vehicle', targetId: vehicleId, reason, metadata: { lockId } } })
      return updated
    }, true)
    return success(result)
  })
}
