import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'
import { cooperationExecutionReady, frozenHandoverAmount, hasHandoverService } from './cooperation-parking.js'

export const cooperationIntakeFields = z.object({
  cooperationServiceId: z.string().trim().min(1).optional(),
  cooperationServiceVersion: z.number().int().positive().optional()
}).passthrough().refine(value => Boolean(value.cooperationServiceId) === Boolean(value.cooperationServiceVersion), '请同时提供服务单和版本')

const intakeDisposition = z.object({
  serviceBooking: z.literal(true),
  vehicleCase: z.literal('outside_library'),
  disposition: z.literal('intake_to_store')
})

export async function getCooperationIntakeStore(db: Prisma.TransactionClient, actorId: string) {
  const actor = await db.account.findFirst({
    where: { id: actorId, userType: 'mobile_admin', status: 'active' },
    select: { adminStoreId: true }
  })
  if (!actor?.adminStoreId) throw createBusinessHttpError(403, '仅执行门店员工可为本申请入库')
  return actor.adminStoreId
}

export async function completeCooperationVehicleIntake(tx: Prisma.TransactionClient, input: {
  id: string
  version: number
  actorId: string
  acceptanceTaskId?: string
  vehicle: { id: string; storeId: string; licensePlate: string | null; name: string; vehicleType: string }
}) {
  const { id, version, actorId, vehicle } = input
  await tx.$queryRaw`SELECT id FROM CooperationServiceOrder WHERE id = ${id} FOR UPDATE`
  const activeIntake = await tx.vehicleIntake.findFirst({where:{scene:'cooperation_service',sourceId:id},orderBy:{attempt:'desc'},select:{taskId:true}})
  if (activeIntake && activeIntake.taskId !== input.acceptanceTaskId) throw createBusinessHttpError(409, '该服务单已有现场验收记录，请从该记录完成入库')
  const service = await tx.cooperationServiceOrder.findFirst({
    where: { id, storeId: vehicle.storeId },
    include: { tasks: true, parking: true }
  })
  if (!service) throw createBusinessHttpError(404, '本门店服务单不存在')
  if (service.version !== version || service.status !== 'pending_intake' || service.vehicleId
    || !intakeDisposition.safeParse(service.ruleSnapshot).success || !cooperationExecutionReady(service)) {
    throw createBusinessHttpError(409, '服务单尚不能直接入库，请刷新待办')
  }
  if (service.licensePlate !== vehicle.licensePlate) {
    throw createBusinessHttpError(409, '入库车牌须与合作商服务申请一致')
  }
  const now = new Date()
  const result = await tx.cooperationServiceOrder.updateMany({
    where: { id, version, storeId: vehicle.storeId, status: 'pending_intake', vehicleId: null },
    data: {
      vehicleId: vehicle.id, vehicleName: vehicle.name, vehicleType: vehicle.vehicleType,
      status: 'completed', version: { increment: 1 }, updatedById: actorId,
      ...(hasHandoverService(service.services) ? {
        handoverAmountCents: frozenHandoverAmount(service.ruleSnapshot), handoverChargedAt: now
      } : {})
    }
  })
  if (!result.count) throw createBusinessHttpError(409, '服务单已更新，请刷新待办')
  await tx.vehicleOperationRecord.create({ data: {
    vehicleId: vehicle.id, title: '合作服务车辆直接入库', recordType: 'cooperation_storage', occurredAt: now,
    attachments: [], createdById: actorId, description: service.serviceNo
  } })
  await tx.adminAuditLog.create({ data: {
    module: 'cooperation', action: 'cooperation.storage', actorId, targetType: 'cooperation_service', targetId: id,
    after: { vehicleId: vehicle.id, disposition: 'intake_to_store', version: version + 1 }
  } })
}
