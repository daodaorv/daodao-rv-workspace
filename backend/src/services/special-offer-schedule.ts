import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { rentalWindowLock } from './rental-inventory.js'

const labels: Record<string, string> = {
  available: '可租', rented: '出租中', maintenance: '维修或待整备', offline: '已下线', retired: '已退役',
  pending: '待处理', accepted: '已接单', in_progress: '进行中', confirmed: '已确认', paid: '已支付',
  in_use: '使用中', suspended: '暂停履约', completed: '已完成', refunded: '已退款', cancelled: '已取消',
  pending_payment: '待支付', pending_pickup: '待取车', pending_return: '待还车', reserved: '已预订'
}
export async function specialOfferSchedule(db: Prisma.TransactionClient, id: string) {
  const offer = await db.specialOfferProduct.findUnique({ where: { id }, select: { vehicle: { select: { id: true, status: true, store: { select: { name: true } } } } } })
  if (!offer) throw createBusinessHttpError(404, '套餐不存在')
  const vehicleId = offer.vehicle.id
  const storeName = offer.vehicle.store.name
  const [orders, locks, transfers, cleaning] = await Promise.all([
    db.order.findMany({ where: { vehicleId }, select: { id: true, orderNo: true, specialOfferId: true, status: true, pickupTime: true, returnTime: true, pickupStore: { select: { name: true } }, returnStore: { select: { name: true } } } }),
    db.vehicleLock.findMany({ where: { vehicleId, ...rentalWindowLock(new Date(), new Date(0), new Date('9999-12-31T23:59:59.999Z')) } }),
    db.vehicleTransferRecord.findMany({ where: { vehicleId }, include: { fromStore: true, toStore: true } }),
    db.fulfillmentTask.findMany({ where: { order: { vehicleId }, taskType: 'cleaning', status: { in: ['pending', 'accepted', 'in_progress'] } }, include: { order: { select: { orderNo: true, specialOfferId: true } } } })
  ])
  const empty = { orderId: null, orderNo: null, offerId: null }
  const items = [
    ...orders.map(o => ({ kind: o.specialOfferId ? '特惠租赁' : '普通租赁', status: labels[o.status] ?? '请查看订单', start: o.pickupTime, end: o.returnTime, from: o.pickupStore.name, to: o.returnStore.name, orderId: o.id, orderNo: o.orderNo, offerId: o.specialOfferId })),
    ...locks.filter(l => !l.orderNo || !orders.some(o => o.orderNo === l.orderNo)).map(l => ({ ...empty, kind: '档期锁定', status: '占用中', start: l.startDate, end: l.endDate, from: storeName, to: storeName })),
    ...transfers.map(t => {
      const scheduledAt = t.scheduledAt ?? t.transferredAt
      const performedEarly = t.transferredAt < scheduledAt
      return { ...empty, kind: '车辆调拨', status: '已调拨', start: performedEarly ? t.transferredAt : scheduledAt, end: performedEarly ? scheduledAt : t.transferredAt, from: t.fromStore.name, to: t.toStore.name }
    }),
    ...cleaning.map(t => ({ kind: '清洁整备', status: labels[t.status], start: t.startedAt ?? t.createdAt, end: null, dueAt: t.dueAt, from: storeName, to: storeName, orderId: t.orderId, orderNo: t.order?.orderNo, offerId: t.order?.specialOfferId }))
  ].sort((a,b) => b.start.getTime() - a.start.getTime())
  return { vehicleId, storeName, status: labels[offer.vehicle.status] ?? '请核对车辆状态', items }
}
