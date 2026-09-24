import type { FastifyInstance, FastifyRequest } from 'fastify'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser, ensureAdminStoreScope, getAdminDataScope } from './admin-helpers.js'
import { createVehicleCost, reviseVehicleCost, vehicleCostSchema } from '../services/vehicle-cost-service.js'

export async function registerAdminVehicleCostRoutes(app: FastifyInstance) {
  async function authorize(request: FastifyRequest) {
    ensurePcAdminUser(request)
    const { vehicleId } = request.params as { vehicleId: string }
    const vehicle = await app.prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { id: true, storeId: true, store: { select: { cityId: true } } } })
    if (!vehicle) throw createHttpError(404, '车辆不存在')
    await ensureAdminStoreScope(app, request, await getAdminDataScope(app, request), {
      actionCode: 'finance.view', targetType: 'vehicle', targetId: vehicle.id,
      storeId: vehicle.storeId, organizationId: vehicle.store.cityId
    })
    return vehicle.id
  }
  app.get('/v1/vehicles/:vehicleId/costs', { preHandler: [app.authenticate] }, async request => {
    const vehicleId = await authorize(request)
    return success({ records: await app.prisma.vehicleCostRecord.findMany({ where: { vehicleId }, orderBy: [{ effectiveFrom: 'desc' }, { id: 'asc' }] }) })
  })
  app.post('/v1/vehicles/:vehicleId/costs', { preHandler: [app.authenticate] }, async request => {
    const vehicleId = await authorize(request)
    const input = vehicleCostSchema.parse(request.body)
    return success(await app.prisma.$transaction(tx => createVehicleCost(tx, vehicleId, request.user.sub, input)))
  })
  app.post('/v1/vehicles/:vehicleId/costs/:recordId/revisions', { preHandler: [app.authenticate] }, async request => {
    const vehicleId = await authorize(request)
    const { recordId } = request.params as { recordId: string }
    const input = vehicleCostSchema.parse(request.body)
    return success(await app.prisma.$transaction(tx => reviseVehicleCost(tx, vehicleId, recordId, request.user.sub, input)))
  })
}

