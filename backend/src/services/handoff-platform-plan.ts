import { createHash } from 'node:crypto'
import { handoffCutoverDate, handoffIntakePaused } from './handoff-cutover.js'
import type { Order, Prisma } from '@prisma/client'
import { notifyHandoffStore, notifyNewPendingLines } from './handoff-store-notification.js'

const advanceHours: Record<string, number> = {
  before_pickup_48h: 48,
  before_pickup_24h: 24,
  pickup: 0,
  return: 0
}

export async function completePlatformHandoff(tx: Prisma.TransactionClient, orderId:string,
  trigger:'pickup'|'return', executorId:string|null, completedAt:Date) {
  await tx.handoffServiceLine.updateMany({
    where:{serviceOrder:{platformOrderId:orderId},revision:{trigger},status:{in:['scheduled','pending','in_progress']}},
    data:{status:'completed',executorId,completedAt,version:{increment:1}}
  })
}

export async function reschedulePlatformReturn(tx: Prisma.TransactionClient, orderId: string, returnTime: Date) {
  const changed = await tx.handoffServiceOrder.updateMany({
    where: { platformOrderId: orderId, NOT: { plannedReturnAt: returnTime } },
    data: { plannedReturnAt: returnTime, version: { increment: 1 } }
  })
  if (!changed.count) return
  const where = { serviceOrder: { platformOrderId: orderId }, revision: { trigger: 'return' },
    status: { in: ['scheduled', 'pending'] } }
  const sites = await tx.handoffServiceLine.findMany({where, distinct: ['storeId'], select: {storeId:true, serviceOrderId:true}})
  const now = new Date()
  const displayTime = returnTime.toLocaleString('zh-CN', {timeZone:'Asia/Shanghai', hour12:false})
  await tx.handoffServiceLine.updateMany({
    where,
    data: { dueAt: returnTime, status: returnTime.getTime() > Date.now() ? 'scheduled' : 'pending',
      version: { increment: 1 } }
  })
  for (const site of sites) await notifyHandoffStore(tx, site.storeId, {
    type: 'handoff_return_rescheduled', title: '收车时间已调整', content: `预计还车时间已调整为北京时间 ${displayTime}。`, sentAt: now,
    metadata: {orderId:site.serviceOrderId, storeId:site.storeId, plannedReturnAt:returnTime.toISOString()}
  })
}

// Called at the first ready transition while the rental order row is locked.
export async function createPlatformHandoffPlan(tx: Prisma.TransactionClient, order: Order) {
  if (process.env.HANDOFF_SERVICES_ENABLED !== 'true' || handoffIntakePaused()) return
  const pilotStore = process.env.HANDOFF_PLATFORM_PILOT_STORE_ID?.trim()
  if (pilotStore !== undefined && (!pilotStore || order.pickupStoreId !== pilotStore || order.returnStoreId !== pilotStore)) return
  const cutover = handoffCutoverDate()
  if (process.env.HANDOFF_SERVICES_CUTOVER_AT && (!cutover || order.createdAt < cutover)) return
  const existing = await tx.handoffServiceOrder.findUnique({ where: { platformOrderId: order.id }, select: { id: true } })
  if (existing || await tx.cooperationServiceOrder.count({ where: { orderId: order.id } })) return
  const projects = await tx.handoffProject.findMany({
    where: { active: true },
    include: { revisions: { orderBy: { version: 'desc' }, take: 1 } }
  })
  const now = Date.now()
  const lines = projects.flatMap(project => {
    const revision = project.revisions[0]
    if (!revision || !Object.hasOwn(advanceHours, revision.trigger)) return []
    const returning = revision.trigger === 'return'
    const time = returning ? order.returnTime : order.pickupTime
    const dueAt = new Date(time.getTime() - advanceHours[revision.trigger] * 3_600_000)
    return [{ projectCode: project.code, projectVersion: revision.version, dueAt,
      storeId: returning ? order.returnStoreId : order.pickupStoreId,
      status: dueAt.getTime() <= now ? 'pending' : 'scheduled' }]
  })
  if (!lines.length) return
  const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: order.vehicleId }, select: { licensePlate: true } })
  const service = await tx.handoffServiceOrder.create({ select:{id:true}, data: {
    source: 'platform', platformOrderId: order.id, vehiclePlate: vehicle.licensePlate ?? '',
    plannedPickupAt: order.pickupTime, plannedReturnAt: order.returnTime,
    creatorId: 'system:platform', requestKey: order.id,
    requestHash: createHash('sha256').update(order.id).digest('hex'), lines: { create: lines }
  } })
  if (lines.some(line => line.status === 'pending')) await notifyNewPendingLines(tx, service.id)
}
