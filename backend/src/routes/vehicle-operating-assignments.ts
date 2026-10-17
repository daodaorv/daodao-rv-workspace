import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'

const assignmentInput = z.object({
  vehicleId: z.string().trim().min(1),
  partnerId: z.string().trim().min(1),
  basisPoints: z.number().int().min(0).max(10000).nullable().default(null),
  reason: z.string().trim().min(2).max(200),
}).strict()

async function platformOnly(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '车辆经营分配由平台授权人员管理')
}

async function requirePartner(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
  const partner = await app.prisma.cooperationPartner.findUnique({ where: { accountId: request.user.sub }, select: { id: true, status: true } })
  if (!partner || partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
  return partner
}

function assignmentPayload(item: { id: string; vehicleId: string; partnerId: string; basisPoints: number | null; config: unknown; startedAt: Date; endedAt: Date | null; createdById: string; endedById: string | null; reason: string; endReason: string | null }) {
  return { ...item, status: item.endedAt ? 'ended' : 'active', startedAt: item.startedAt.toISOString(), endedAt: item.endedAt?.toISOString() ?? null }
}

type PartnerVehicleItem = {
  id: string
  name: string
  licensePlate: string | null
  status: string
  storeName: string
  sourceType: string
  sourceOwnerId: string | null
  relationTypes: Array<'source' | 'operating'>
  partnerId: string
  assignmentId: string | null
  basisPoints?: number | null
}

export async function registerVehicleOperatingAssignmentReadRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/my-vehicles', { preHandler: [app.authenticate] }, async request => {
    const partner = await requirePartner(app, request)
    const [sourceVehicles, assignments] = await Promise.all([
      app.prisma.vehicle.findMany({ where: { OR: [{ sourceType: 'partner', sourceOwnerId: partner.id }, { sourceType: 'agency', sourceOwnerId: partner.id }] }, include: { store: { select: { name: true } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
      app.prisma.vehicleOperatingAssignment.findMany({ where: { partnerId: partner.id, endedAt: null }, include: { vehicle: { include: { store: { select: { name: true } } } } }, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }] })
    ])
    const source: PartnerVehicleItem[] = sourceVehicles.map(vehicle => ({ id: vehicle.id, name: vehicle.name, licensePlate: vehicle.licensePlate, status: vehicle.status, storeName: vehicle.store.name, sourceType: vehicle.sourceType, sourceOwnerId: vehicle.sourceOwnerId, relationTypes: ['source'], partnerId: partner.id, assignmentId: null }))
    const byId = new Map(source.map(item => [item.id, item]))
    for (const item of assignments) {
      const vehicle = item.vehicle
      const existing = byId.get(vehicle.id)
      byId.set(vehicle.id, { id: vehicle.id, name: vehicle.name, licensePlate: vehicle.licensePlate, status: vehicle.status, storeName: vehicle.store.name, sourceType: vehicle.sourceType, sourceOwnerId: vehicle.sourceOwnerId, relationTypes: existing ? ['source', 'operating'] : ['operating'], partnerId: partner.id, assignmentId: item.id, basisPoints: item.basisPoints })
    }
    return success({ items: [...byId.values()], total: byId.size })
  })
}

export async function registerVehicleOperatingAssignmentRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/vehicle-operating-assignments', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ vehicleId: z.string().trim().min(1).optional(), partnerId: z.string().trim().min(1).optional(), status: z.enum(['active', 'ended', 'all']).default('active'), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where = {
      ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
      ...(query.partnerId ? { partnerId: query.partnerId } : {}),
      ...(query.status === 'active' ? { endedAt: null } : query.status === 'ended' ? { endedAt: { not: null } } : {})
    }
    const [items, total] = await Promise.all([
      app.prisma.vehicleOperatingAssignment.findMany({ where, include: { vehicle: { select: { id: true, name: true, licensePlate: true, sourceType: true, sourceOwnerId: true } }, partner: { select: { id: true, name: true, status: true } } }, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.vehicleOperatingAssignment.count({ where })
    ])
    return success({ items: items.map(item => ({ ...assignmentPayload(item), vehicle: item.vehicle, partner: item.partner })), total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/cooperation/vehicle-operating-assignments', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = assignmentInput.parse(request.body)
    try {
      const saved = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT "id" FROM "Vehicle" WHERE "id" = ${body.vehicleId} FOR UPDATE`
        const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, select: { id: true } })
        if (!vehicle) throw createHttpError(404, '车辆不存在')
        const partner = await tx.cooperationPartner.findFirst({ where: { id: body.partnerId, status: 'active', AND: [{ roles: { some: { role: 'agency', status: 'active' } } }, { roles: { some: { role: 'operator', status: 'active' } } }] }, select: { id: true } })
        if (!partner) throw createHttpError(400, '经营代理商不存在或未登记代理商、代运营身份')
        const current = await tx.vehicleOperatingAssignment.findFirst({ where: { vehicleId: body.vehicleId, endedAt: null } })
        if (current) throw createHttpError(409, '该车辆已有有效经营分配，请使用转配操作')
        const created = await tx.vehicleOperatingAssignment.create({ data: { vehicleId: body.vehicleId, partnerId: body.partnerId, basisPoints: body.basisPoints, createdById: request.user.sub, reason: body.reason } })
        return tx.vehicleOperatingAssignment.update({ where: { id: created.id }, data: { config: { assignmentId: created.id } } })
      })
      return success(assignmentPayload(saved))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '车辆已被其他经营分配占用，请刷新后重试')
      throw error
    }
  })

  app.post('/v1/cooperation/vehicle-operating-assignments/:id/transfer', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ partnerId: z.string().trim().min(1), basisPoints: z.number().int().min(0).max(10000).nullable().default(null), reason: z.string().trim().min(2).max(200) }).strict().parse(request.body)
    const saved = await app.prisma.$transaction(async tx => {
      const current = await tx.vehicleOperatingAssignment.findUnique({ where: { id }, select: { vehicleId: true, endedAt: true } })
      if (!current || current.endedAt) throw createHttpError(409, '经营分配不存在或已结束')
      await tx.$queryRaw`SELECT "id" FROM "Vehicle" WHERE "id" = ${current.vehicleId} FOR UPDATE`
      const partner = await tx.cooperationPartner.findFirst({ where: { id: body.partnerId, status: 'active', AND: [{ roles: { some: { role: 'agency', status: 'active' } } }, { roles: { some: { role: 'operator', status: 'active' } } }] }, select: { id: true } })
      if (!partner) throw createHttpError(400, '经营代理商不存在或未登记代理商、代运营身份')
      await tx.vehicleOperatingAssignment.update({ where: { id }, data: { endedAt: new Date(), endedById: request.user.sub, endReason: '转配：' + body.reason } })
      const created = await tx.vehicleOperatingAssignment.create({ data: { vehicleId: current.vehicleId, partnerId: body.partnerId, basisPoints: body.basisPoints, createdById: request.user.sub, reason: body.reason } })
      return tx.vehicleOperatingAssignment.update({ where: { id: created.id }, data: { config: { assignmentId: created.id } } })
    })
    return success(assignmentPayload(saved))
  })

  app.post('/v1/cooperation/vehicle-operating-assignments/:id/end', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const { reason } = z.object({ reason: z.string().trim().min(2).max(200) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      const current = await tx.vehicleOperatingAssignment.findUnique({ where: { id } })
      if (!current || current.endedAt) throw createHttpError(409, '经营分配不存在或已结束')
      await tx.$queryRaw`SELECT "id" FROM "Vehicle" WHERE "id" = ${current.vehicleId} FOR UPDATE`
      const result = await tx.vehicleOperatingAssignment.updateMany({ where: { id, endedAt: null }, data: { endedAt: new Date(), endedById: request.user.sub, endReason: reason } })
      if (!result.count) throw createHttpError(409, '经营分配已变更，请刷新重试')
      return tx.vehicleOperatingAssignment.findUniqueOrThrow({ where: { id } })
    })
    return success({ ...assignmentPayload(updated), ended: true })
  })

}
