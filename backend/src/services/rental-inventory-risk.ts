import type { PrismaClient } from '@prisma/client'
import { checkRentalInventory } from './rental-inventory.js'

const pendingPickup = ['pending', 'paid', 'ready']
const type = 'rental_schedule_risk'

export async function reconcileRentalScheduleRisk(db: PrismaClient, orderId: string, now = new Date()) {
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
    const order = await tx.order.findUnique({ where: { id: orderId } })
    const open = { type, status: 'sent', metadata: { path: '$.orderId', equals: orderId } }
    const result = order && pendingPickup.includes(order.status) ? await checkRentalInventory(tx, {
      vehicleId: order.vehicleId, pickupStoreId: order.pickupStoreId, returnStoreId: order.returnStoreId,
      pickupTime: order.pickupTime, returnTime: order.returnTime, excludeOrderId: orderId, excludeOrderNo: order.orderNo, now
    }) : null
    if (!order || !result || result.available) {
      await tx.notificationMessage.updateMany({ where: open, data: { status: 'resolved' } })
      return
    }
    const data = {
      storeId: order.pickupStoreId, type, title: '取车排期风险待处理',
      content: `订单 ${order.orderNo}，${result.message}。请核对车辆位置、整备和调拨安排。`,
      metadata: { orderId, vehicleId: order.vehicleId, reason: result.reason, dueAt: order.pickupTime.toISOString() }
    }
    const existing = await tx.notificationMessage.findFirst({ where: open })
    if (existing && existing.storeId === data.storeId && existing.content === data.content &&
        (existing.metadata as { vehicleId: string; dueAt: string }).vehicleId === order.vehicleId &&
        (existing.metadata as { dueAt: string }).dueAt === data.metadata.dueAt) return
    if (existing) await tx.notificationMessage.updateMany({ where: open, data: { status: 'resolved' } })
    await tx.notificationMessage.create({ data: { ...data, sentAt: now } })
  })
}

export async function reviewRentalSchedule(db: PrismaClient, now = new Date()) {
  const orders = await db.order.findMany({ where: { status: { in: pendingPickup } }, select: { id: true } })
  const notices = await db.notificationMessage.findMany({ where: { type, status: 'sent' }, select: { metadata: true } })
  const ids = new Set(orders.map(order => order.id))
  for (const notice of notices) {
    const id = (notice.metadata as { orderId?: string } | null)?.orderId
    if (id) ids.add(id)
  }
  for (const id of ids) await reconcileRentalScheduleRisk(db, id, now)
}
