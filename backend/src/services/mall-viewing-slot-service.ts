import type { Prisma, PrismaClient } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'

const HOUR = 3600000
const DAY = 24 * HOUR
const OFFSET = 8 * HOUR
type Client = PrismaClient | Prisma.TransactionClient

export function viewingIntervals(businessHours: string, now = new Date()) {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(businessHours.trim())
  if (!match) throw createHttpError(409, '门店营业时间尚未规范配置，请联系门店')
  const [startHour, startMinute, endHour, endMinute] = match.slice(1).map(Number)
  if (startHour > 23 || endHour > 24 || startMinute > 59 || endMinute > 59 || (endHour === 24 && endMinute !== 0)) throw createHttpError(409, '门店营业时间配置无效')
  const start = startHour * 60 + startMinute
  const end = endHour * 60 + endMinute
  if (end <= start) throw createHttpError(409, '门店营业时间暂不支持跨日预约，请联系门店')
  const midnight = Math.floor((now.getTime() + OFFSET) / DAY) * DAY - OFFSET
  const intervals: Array<{ startsAt: Date; endsAt: Date }> = []
  for (let day = 0; day < 7; day++) {
    for (let minute = start; minute + 60 <= end; minute += 60) {
      const startsAt = midnight + day * DAY + minute * 60000
      if (startsAt >= now.getTime() + 2 * HOUR) intervals.push({ startsAt: new Date(startsAt), endsAt: new Date(startsAt + HOUR) })
    }
  }
  return intervals
}

export async function listingViewingStore(tx: Client, listingId: string) {
  const listing = await tx.salesListing.findFirst({ where: { id: listingId, status: 'published' }, select: { storeId: true } })
  if (!listing) throw createHttpError(404, '商城车源不存在或已下架')
  const store = listing.storeId ? await tx.store.findUnique({ where: { id: listing.storeId } }) : null
  if (!store || store.status !== 'active') throw createHttpError(409, '车源尚未配置可预约门店')
  return store
}

export async function listViewingSlots(prisma: PrismaClient, listingId: string) {
  const store = await listingViewingStore(prisma, listingId)
  const intervals = viewingIntervals(store.businessHours)
  if (!intervals.length) return { storeId: store.id, timezone: 'Asia/Shanghai', items: [] }
  await prisma.mallViewingSlot.createMany({ data: intervals.map(interval => ({ storeId: store.id, ...interval })), skipDuplicates: true })
  const [slots, appointments] = await Promise.all([
    prisma.mallViewingSlot.findMany({ where: { storeId: store.id, startsAt: { in: intervals.map(interval => interval.startsAt) } }, orderBy: { startsAt: 'asc' } }),
    prisma.vehicleViewingAppointment.findMany({ where: { storeId: store.id, status: { in: ['requested', 'confirmed'] }, startsAt: { lt: intervals.at(-1)!.endsAt }, endsAt: { gt: intervals[0].startsAt } }, select: { startsAt: true, endsAt: true } })
  ])
  const items = slots.map(slot => {
    const occupied = appointments.filter(appointment => appointment.startsAt < slot.endsAt && appointment.endsAt > slot.startsAt).length
    return { id: slot.id, startsAt: slot.startsAt, endsAt: slot.endsAt, capacity: store.mallViewingCapacity, remaining: Math.max(0, store.mallViewingCapacity - occupied) }
  })
  return { storeId: store.id, timezone: 'Asia/Shanghai', items }
}

export async function validateViewingSlot(tx: Prisma.TransactionClient, slotId: string, listingId: string) {
  const store = await listingViewingStore(tx, listingId)
  const slot = await tx.mallViewingSlot.findUnique({ where: { id: slotId } })
  if (!slot || slot.storeId !== store.id) throw createHttpError(400, '请选择车源所在门店的看车时段')
  const valid = viewingIntervals(store.businessHours).some(interval => interval.startsAt.getTime() === slot.startsAt.getTime() && interval.endsAt.getTime() === slot.endsAt.getTime())
  if (!valid) throw createHttpError(409, '该时段已过期或营业时间已变化，请重新选择')
  return { store, slot }
}
