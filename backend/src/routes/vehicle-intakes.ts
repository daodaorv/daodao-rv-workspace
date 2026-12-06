import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensureAdminActionPermission, getAdminDataScope } from './admin-helpers.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'
import { createVehicleIntake, intakeInput, intakeScenes } from '../services/vehicle-intake.js'

export async function intakeStoreScope(app: FastifyInstance, request: FastifyRequest) {
  if (request.user.userType === 'mobile_admin') return (await vehicleStaffScope(app, request)).storeId
  if (request.user.userType !== 'pc_admin') throw createHttpError(403, '请使用门店员工账号')
  await ensureAdminActionPermission(app, request, 'vehicles.manage')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform' && !scope.storeId) throw createHttpError(403, '员工未绑定门店')
  return scope.storeId
}
export async function registerVehicleIntakeRoutes(app: FastifyInstance) {
  app.get('/v1/vehicle-intakes', { preHandler: app.authenticate }, async (req) => {
    const storeId = await intakeStoreScope(app, req)
    const q = z
      .object({
        scene: z.enum(intakeScenes).optional(),
        sourceId: z.string().max(150).optional(),
        vehicleId: z.string().max(100).optional(),
        page: z.coerce.number().int().positive().default(1)
      })
      .parse(req.query)
    const items = await app.prisma.vehicleIntake.findMany({
      where: { scene: q.scene, sourceId: q.sourceId, vehicleId: q.vehicleId, storeId: storeId ?? undefined },
      include: {
        task: {
          select: { taskNo: true, status: true, acceptance: { select: { status: true, version: true } } }
        }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (q.page - 1) * 30,
      take: 30
    })
    return success({ items, page: q.page })
  })
  app.post('/v1/vehicle-intakes', { preHandler: app.authenticate }, async (req) => {
    if (process.env.UNIFIED_ACCEPTANCE_ENABLED !== 'true') throw createHttpError(503, '统一验收尚未启用')
    const storeId = await intakeStoreScope(app, req),
      input = intakeInput.parse(req.body)
    if (storeId && storeId !== input.storeId) throw createHttpError(403, '只能办理本店车辆入场')
    if (input.scene === 'cooperation_service' && process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true')
      throw createHttpError(503, '合作服务尚未启用')
    try {
      return success(await app.prisma.$transaction((tx) => createVehicleIntake(tx, req.user.sub, input)))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code))
        throw createHttpError(409, '同一来源正在办理入场，请刷新后重试')
      throw error
    }
  })
}
export async function registerCustomerIntakeRoutes(app: FastifyInstance) {
  app.get('/v1/vehicle-intakes', { preHandler: app.authenticate }, async (req) => {
    if (req.user.userType !== 'customer') throw createHttpError(403, '请使用本人签署账号')
    const items = await app.prisma.vehicleIntake.findMany({
      where: {
        signerAccountId: req.user.sub,
        task: { acceptance: { status: { in: ['awaiting_signatures', 'completed', 'disputed'] } } }
      },
      select: {
        taskId: true,
        scene: true,
        licensePlate: true,
        status: true,
        task: {
          select: {
            taskNo: true,
            acceptance: {
              select: {
                status: true,
                version: true,
                signatures: { where: { role: 'customer', actorId: req.user.sub }, select: { version: true } }
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    })
    return success({
      items: items.map(({ task, ...intake }) => ({
        ...intake,
        task: {
          taskNo: task.taskNo,
          acceptance: task.acceptance && { status: task.acceptance.status, version: task.acceptance.version }
        },
        signed: task.acceptance?.signatures.some((s) => s.version === task.acceptance?.version) ?? false
      }))
    })
  })
}
