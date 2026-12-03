import type { Prisma } from '@prisma/client'
import { quoteCooperationParking } from './cooperation-pricing.js'
import { z } from 'zod'

export const COOPERATION_PARKING_TASKS = ['cooperation_intake', 'cooperation_exit', 'cooperation_pickup', 'cooperation_return'] as const
export const isCooperationParkingTask = (type: string) => (COOPERATION_PARKING_TASKS as readonly string[]).includes(type)

const snapshotSchema = z.object({ id: z.string(), version: z.number().int().positive(), config: z.object({ businessType: z.literal('temporary'), handoverPairCents: z.number().int().nonnegative(), parkingDayCents: z.number().int().nonnegative(), longStayRule: z.literal('calendar_boundary_eight_hours') }) })
// 统一服务目录会把旧的 pickup/return 明细归一为 handover；同时保留旧快照形态，
// 这样既能识别新建订单，也不会把停车与取还车混合单误判为可执行的一组服务。
export const isHandoverPair = (services: Prisma.JsonValue) => Array.isArray(services) && ((services.length === 1 && services[0] === 'handover') || (services.length === 2 && services.includes('pickup') && services.includes('return')))
export const hasParkingService = (services: Prisma.JsonValue) => Array.isArray(services) && services.includes('parking')
export const hasHandoverService = (services: Prisma.JsonValue) => isHandoverPair(services) || (Array.isArray(services) && services.includes('handover') && services.includes('parking'))
export const isCooperationBooking = (snapshot: Prisma.JsonValue) => z.object({ serviceBooking: z.literal(true) }).safeParse(snapshot).success
const vehicleCaseSchema = z.object({
  vehicleCase: z.enum(['in_library', 'outside_library']),
  disposition: z.enum(['return_to_partner', 'intake_to_store']).nullable()
})

export function readCooperationVehicleCase(snapshot: Prisma.JsonValue) {
  const outcome = vehicleCaseSchema.safeParse(snapshot)
  return outcome.success ? outcome.data : { vehicleCase: null, disposition: null }
}

export const cooperationVehicleLockId = (serviceId: string) => 'cvl-' + serviceId

export function statusAfterCooperationExecution(snapshot: Prisma.JsonValue) {
  const { disposition } = readCooperationVehicleCase(snapshot)
  if (disposition === 'return_to_partner') return 'pending_partner_handover'
  if (disposition === 'intake_to_store') return 'pending_intake'
  return 'completed'
}

export function cooperationExecutionReady(service: { services: Prisma.JsonValue; parking: { exitedAt: Date | null } | null; tasks: { taskType: string; status: string }[] }) {
  if (hasParkingService(service.services) && !service.parking?.exitedAt) return false
  const requiredTasks = hasHandoverService(service.services) ? ['cooperation_pickup', 'cooperation_return'] : ['cooperation_intake', 'cooperation_exit']
  return requiredTasks.every(type => service.tasks.some(task => task.taskType === type && task.status === 'completed'))
}

export const isParkingOnly = (services: Prisma.JsonValue) => Array.isArray(services) && services.length === 1 && services[0] === 'parking'
export function frozenHandoverAmount(snapshot: Prisma.JsonValue) {
  return snapshotSchema.parse(snapshot).config.handoverPairCents
}

export function matchesFrozenHandoverAmount(snapshot: Prisma.JsonValue, amountCents: number | null) {
  const result = snapshotSchema.safeParse(snapshot)
  return result.success && amountCents !== null && amountCents === result.data.config.handoverPairCents
}
export function parkingQuoteFromSnapshot(snapshot: Prisma.JsonValue, enteredAt: Date, exitedAt: Date | null) {
  const rule = snapshotSchema.parse(snapshot)
  return quoteCooperationParking({ enteredAt: enteredAt.toISOString(), exitedAt: exitedAt?.toISOString() ?? null, rule: { ...rule.config, version: `${rule.id}:${rule.version}`, approved: true } })
}

/** 签字只完成业务节点，不改写现场记录的物理时间、不生成收款。 */
export async function completeCooperationParkingAcceptance(tx: Prisma.TransactionClient, serviceId: string, actorId: string) {
  await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\` = ${serviceId} FOR UPDATE`
  const service = await tx.cooperationServiceOrder.findUniqueOrThrow({ where: { id: serviceId }, include: { parking: true, tasks: true } })
  if (isCooperationBooking(service.ruleSnapshot)) {
    if (service.status !== 'in_progress' || !cooperationExecutionReady(service)) return
    const nextStatus = statusAfterCooperationExecution(service.ruleSnapshot)
    if (nextStatus === 'completed' && service.vehicleId) {
      await tx.vehicleLock.updateMany({ where: { id: cooperationVehicleLockId(serviceId), releasedAt: null }, data: { releasedAt: new Date() } })
    }
    await tx.cooperationServiceOrder.update({ where: { id: serviceId }, data: {
      status: nextStatus, version: { increment: 1 }, updatedById: actorId,
      ...(nextStatus === 'completed' && hasHandoverService(service.services) ? {
        handoverAmountCents: snapshotSchema.parse(service.ruleSnapshot).config.handoverPairCents, handoverChargedAt: new Date()
      } : {})
    } })
    return
  }
  if (isHandoverPair(service.services) && service.tasks.length === 2 && ['cooperation_pickup','cooperation_return'].every(type => service.tasks.some(task => task.taskType === type && task.status === 'completed')) && service.status !== 'completed') {
    const rule = snapshotSchema.parse(service.ruleSnapshot)
    await tx.cooperationServiceOrder.update({ where: { id: serviceId }, data: { status: 'completed', version: { increment: 1 }, updatedById: actorId, handoverAmountCents: rule.config.handoverPairCents, handoverChargedAt: new Date() } })
    await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.handover.charge', actorId, targetType: 'cooperation_service', targetId: serviceId, after: { amountCents: rule.config.handoverPairCents, unit: 'pickup_return_pair', ruleId: rule.id, ruleVersion: rule.version, taskIds: service.tasks.map(task => task.id), billingStatus: 'pending_reconciliation' } } })
    return
  }
  if (service.parking?.exitedAt && service.tasks.length === 2 && service.tasks.every(task => task.status === 'completed') && service.status !== 'completed') {
    await tx.cooperationServiceOrder.update({ where: { id: serviceId }, data: { status: 'completed', version: { increment: 1 }, updatedById: actorId } })
  }
}
