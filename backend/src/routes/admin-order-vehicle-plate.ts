import { Prisma } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser, getAdminDataScope } from './admin-helpers.js'
import { getMobileInventoryScope } from './admin-orders.js'

const plateBody = z.object({
  vehicleId: z.string().trim().min(1),
  licensePlate: z.string().trim().min(1).max(20).regex(/^[\p{Script=Han}A-Za-z0-9·-]+$/u, '请输入有效车牌号').transform(value => value.toUpperCase())
}).strict()

export function plateRegistrationOpen(order: { archivedAt: Date | null; cancellationRequestStatus: string | null; status: string }) {
  return !order.archivedAt && order.cancellationRequestStatus !== 'pending' && ['pending', 'paid', 'confirmed', 'ready'].includes(order.status)
}

export async function registerAdminOrderVehiclePlateRoutes(app: FastifyInstance, mobile = false) {
  const path = mobile ? '/v1/rental-orders/:id/vehicle-license-plate' : '/v1/orders/:id/vehicle-license-plate'
  app.patch(path, { preHandler: [app.authenticate] }, async request => {
    if (!mobile) ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = plateBody.parse(request.body)
    const pcScope = mobile ? null : await getAdminDataScope(app, request)

    try {
      const result = await app.prisma.$transaction(async tx => {
        const scope = pcScope ?? await getMobileInventoryScope(tx, request.user.sub, request.user.userType, request.user.sessionId)
        const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM \`Order\` WHERE id = ${id} OR orderNo = ${id} ORDER BY (id = ${id}) DESC LIMIT 1 FOR UPDATE`
        const order = locked && await tx.order.findUnique({ where: { id: locked.id } })
        if (!order || (scope.type !== 'platform' && scope.storeId !== order.pickupStoreId)) {
          throw createHttpError(404, '订单不存在')
        }
        if (!plateRegistrationOpen(order)) {
          throw createHttpError(409, '当前订单不可补录车牌')
        }
        if (order.vehicleId !== body.vehicleId) throw createHttpError(409, '交付车辆已变化，请刷新订单后重试')

        await tx.$queryRaw`SELECT id FROM \`Vehicle\` WHERE id = ${order.vehicleId} FOR UPDATE`
        const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: order.vehicleId } })
        if (vehicle.storeId !== order.pickupStoreId) throw createHttpError(409, '当前车辆已不属于取车门店')
        if (vehicle.licensePlate === body.licensePlate) return { vehicleId: vehicle.id, licensePlate: body.licensePlate }
        if (vehicle.licensePlate?.trim()) throw createHttpError(409, '该车辆已登记车牌，请刷新订单')

        await tx.vehicle.update({ where: { id: vehicle.id }, data: { licensePlate: body.licensePlate } })
        await tx.adminAuditLog.create({ data: {
          module: 'orders', action: 'orders.vehicle_license_plate.register', actorId: request.user.sub,
          targetType: 'vehicle', targetId: vehicle.id,
          before: { licensePlate: vehicle.licensePlate }, after: { licensePlate: body.licensePlate },
          metadata: { orderId: order.id, orderNo: order.orderNo }
        } })
        return { vehicleId: vehicle.id, licensePlate: body.licensePlate }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted })
      return success(result)
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw createHttpError(409, '该车牌已登记在其他车辆上')
      }
      throw error
    }
  })
}
