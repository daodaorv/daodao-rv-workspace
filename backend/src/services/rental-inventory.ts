import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { hostingAllowsNewRental } from './hosting-rental-admission.js'

type Db = Prisma.TransactionClient
type Leg = { pickupTime: Date; returnTime: Date; pickupStoreId: string; returnStoreId: string }
type Reservation = Leg & { id: string; status: string }
type Window = { vehicleId: string; pickupTime: Date; returnTime: Date; now?: Date; excludeOrderId?: string; excludeOrderNo?: string; repair?: boolean }
export type RentalInventoryInput = Window & Leg & { extension?: boolean }
const unavailable = (reason: string, message: string, conflictOrderId: string | null = null, availableAt: Date | null = null) =>
  ({ available: false, reason, message, availableAt, conflictOrderId })
const available = { available: true, reason: 'available', message: '可预订', availableAt: null, conflictOrderId: null }

// A transfer record describes a completed move. Its planned time alone cannot prove a future arrival.
export function evaluateRentalSchedule(input: RentalInventoryInput, currentStoreId: string, reservations: Reservation[], turnaroundMinutes: number | null) {
  const now = input.now ?? new Date()
  let previous: Reservation | undefined
  let next: Reservation | undefined
  for (const order of reservations) {
    if (order.id === input.excludeOrderId) continue
    if (order.status === 'suspended') return unavailable('suspended', '车辆异常或调拨尚未处理完成', order.id)
    if (order.status === 'in_use' && order.returnTime <= now) return unavailable('overdue', '车辆已逾期未归还', order.id)
    if (order.pickupTime < input.returnTime && order.returnTime > input.pickupTime) {
      return unavailable('occupied', '车辆在所选租期内已被占用', order.id)
    }
    if (order.returnTime <= input.pickupTime && (!previous || previous.returnTime < order.returnTime)) previous = order
    if (order.pickupTime >= input.returnTime && (!next || next.pickupTime > order.pickupTime)) next = order
  }
  if (!input.extension && (previous?.returnStoreId ?? currentStoreId) !== input.pickupStoreId) {
    return unavailable('pickup_location', '车辆无法按时到达取车门店，请选择其他车辆或日期', previous?.id)
  }
  if (next && input.returnStoreId !== next.pickupStoreId) {
    return unavailable('next_location', '所选还车门店无法衔接后续用车，请更换门店或日期', next.id)
  }
  if (!previous && !next) return available
  if (!turnaroundMinutes || !Number.isSafeInteger(turnaroundMinutes) || turnaroundMinutes < 1) {
    return unavailable('turnaround_missing', '车辆整备时间尚未配置，暂不能连续预订', previous?.id ?? next?.id)
  }
  const buffer = turnaroundMinutes * 60_000
  if (previous && previous.returnTime.getTime() + buffer > input.pickupTime.getTime()) {
    return unavailable('turnaround', '前一租期结束后整备时间不足', previous.id, new Date(previous.returnTime.getTime() + buffer))
  }
  if (next && input.returnTime.getTime() + buffer > next.pickupTime.getTime()) {
    return unavailable('next_turnaround', '还车后没有足够整备时间，请提前还车或更换车辆', next.id)
  }
  return available
}

const activeOrder: Prisma.OrderWhereInput = {
  status: { notIn: ['cancelled', 'refunded', 'completed'] },
  NOT: { status: 'settled_pending_payment', fulfillmentTasks: { some: { taskType: 'return', status: 'completed' } } }
}
const selectLeg = { id: true, status: true, pickupTime: true, returnTime: true, pickupStoreId: true, returnStoreId: true }

export function rentalPickupVehicleFilter(pickupStoreId: string, now: Date): Prisma.VehicleWhereInput {
  return {
    ...hostingAllowsNewRental,
    businessForms: { array_contains: ['rental'] },
    status: { in: ['available', 'rented', 'in_use'] },
    AND: [
      { OR: [
        { status: 'available', storeId: pickupStoreId },
        { orders: { some: { ...activeOrder, returnStoreId: pickupStoreId, returnTime: { gt: now } } } }
      ] },
      { orders: { none: { OR: [{ status: 'suspended' }, { status: 'in_use', returnTime: { lte: now } }] } } },
      { orders: { none: { fulfillmentTasks: { some: { taskType: { in: ['cleaning', 'repair'] }, status: { in: ['pending', 'accepted', 'in_progress'] } } } } } }
    ]
  }
}

export async function unfinishedRentalTask(db: Db, vehicleId: string, repair = false) {
  return db.fulfillmentTask.findFirst({
    where: { ...(repair ? { NOT: { taskType: 'repair', status: 'pending', serviceWorkOrderId: null } } : {}), taskType: { in: ['cleaning', 'repair'] }, status: { in: ['pending', 'accepted', 'in_progress'] }, order: { vehicleId } },
    select: { orderId: true, taskType: true }
  })
}

async function inspectWindow(db: Db, input: Window, adjacent: boolean) {
  const { vehicleId, pickupTime, returnTime, excludeOrderId, excludeOrderNo } = input
  const now = input.now ?? new Date()
  const suspended = input.repair ? await db.order.findMany({
    where: { vehicleId, status: 'suspended' }, select: { orderNo: true }
  }) : []
  const ignored = suspended.map(order => order.orderNo)
  if (excludeOrderNo) ignored.push(excludeOrderNo)
  const [lock, task, reservations, returned] = await Promise.all([
    db.vehicleLock.findFirst({ where: {
      vehicleId, AND: [
        rentalWindowLock(now, pickupTime, returnTime),
        ...(ignored.length ? [{ OR: [{ orderNo: null }, { orderNo: { notIn: ignored } }, { lockType: { not: 'customer_order' } }] }] : [])
      ]
    }, select: { id: true } }),
    unfinishedRentalTask(db, vehicleId, input.repair),
    db.order.findMany({
      where: {
        ...activeOrder, vehicleId, ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
        OR: [
          { status: { in: ['in_use', 'suspended'] } },
          { pickupTime: { lt: returnTime }, returnTime: { gt: pickupTime } },
          ...(adjacent ? [{ returnTime: { gt: now } }] : [])
        ]
      },
      select: selectLeg
    }),
    adjacent ? db.fulfillmentTask.findFirst({
      where: { taskType: 'return', status: 'completed', completedAt: { gt: new Date(now.getTime() - 7 * 86400000) },
        order: { vehicleId, status: { in: ['completed', 'settled_pending_payment'] } } },
      orderBy: { completedAt: 'desc' }, select: { completedAt: true, orderId: true }
    }) : null
  ])
  return { lock, task, reservations, returned }
}

function knownArrival(reservations: Reservation[], now: Date, pickup: Date) {
  return reservations.some(order => ['ready', 'in_use'].includes(order.status) && order.returnTime > now && order.returnTime <= pickup)
}

export function rentalWindowLock(now: Date, pickupTime: Date, returnTime: Date): Prisma.VehicleLockWhereInput {
  return {
    releasedAt: null,
    startDate: { lt: returnTime },
    OR: [
      { expiresAt: { gt: now }, endDate: { gt: pickupTime } },
      { lockType: 'handoff_external', OR: [{ expiresAt: { lte: now } }, { endDate: { lte: now } }] }
    ]
  }
}

// Non-rental workshop and external service reservations have no rental pickup/return leg.
export async function checkRentalWindowOccupancy(db: Db, vehicleId: string, pickupTime: Date, returnTime: Date, now = new Date(), repair = false) {
  const { lock, task, reservations } = await inspectWindow(db, { vehicleId, pickupTime, returnTime, now, repair }, false)
  return !lock && !task && !reservations.some(order => order.status === 'suspended' ? !repair :
    (order.status === 'in_use' && order.returnTime <= now) ||
    (order.pickupTime < returnTime && order.returnTime > pickupTime))
}

// Booking and replacement writers must hold the vehicle row lock until their transaction commits.
export async function checkRentalInventory(db: Db, input: RentalInventoryInput) {
  if (!(input.pickupTime < input.returnTime)) return unavailable('invalid_window', '租期时间无效')
  const [vehicle, window] = await Promise.all([
    db.vehicle.findFirst({
      where: { id: input.vehicleId, ...hostingAllowsNewRental, businessForms: { array_contains: ['rental'] } },
      select: { storeId: true, status: true }
    }),
    inspectWindow(db, input, true)
  ])
  if (window.lock) return unavailable('locked', '车辆库存已锁定')
  if (window.task) return unavailable('preparing', '车辆尚未完成整备入库，暂不能预订', window.task.orderId)
  if (!vehicle || !['available', 'rented', 'in_use'].includes(vehicle.status)) {
    return unavailable('unavailable', '车辆当前不可预订')
  }
  if (vehicle.status !== 'available' && !input.excludeOrderId && !knownArrival(window.reservations, input.now ?? new Date(), input.pickupTime)) {
    return unavailable('unconfirmed_return', '车辆尚未确认还车时间')
  }
  const template = window.reservations.length || window.returned ? await db.specialOfferTemplate.findFirst({
    orderBy: { version: 'desc' }, select: { turnaroundMinutes: true }
  }) : null
  if (window.returned?.completedAt && template?.turnaroundMinutes) {
    const readyAt = new Date(window.returned.completedAt.getTime() + template.turnaroundMinutes * 60000)
    if (input.pickupTime < readyAt) return unavailable('turnaround', '还车后整备时间不足', window.returned.orderId, readyAt)
  }
  return evaluateRentalSchedule(input, vehicle.storeId, window.reservations, template?.turnaroundMinutes ?? null)
}

const minuteMs = 60_000
const dayMs = 24 * 60 * minuteMs
type StoreWindow = { id: string; open: number; close: number }

export async function hasSpecialOfferRentalWindow(db: Db, config: {
  vehicleId: string; pickupMidnight: Date; lastPickupMidnight: Date; rentalDays: number;
  pickup: StoreWindow; destinations: StoreWindow[]; turnaroundMinutes: number | null
}) {
  const { vehicleId, pickupMidnight, lastPickupMidnight, rentalDays, pickup, destinations, turnaroundMinutes } = config
  const now = new Date()
  const start = pickupMidnight.getTime()
  const end = lastPickupMidnight.getTime() + dayMs
  const duration = rentalDays * dayMs
  const horizon = new Date(end + duration)
  const [vehicle, { task, reservations, returned }, locks] = await Promise.all([
    db.vehicle.findFirst({ where: { id: vehicleId, ...rentalPickupVehicleFilter(pickup.id, now) }, select: { storeId: true, status: true } }),
    inspectWindow(db, { vehicleId, pickupTime: pickupMidnight, returnTime: horizon, now }, true),
    db.vehicleLock.findMany({ where: { vehicleId, ...rentalWindowLock(now, pickupMidnight, horizon) }, select: { startDate: true, endDate: true, expiresAt: true, lockType: true } })
  ])
  if (!vehicle || task) return false

  // New gaps begin at opening time or when an existing reservation or lock ends.
  const buffer = (turnaroundMinutes ?? 0) * minuteMs
  const readyAt = returned?.completedAt ? returned.completedAt.getTime() + buffer : 0
  const gapStarts = [now.getTime() + 1, readyAt, ...reservations.map(order => order.returnTime.getTime() + buffer), ...locks.map(lock => lock.endDate.getTime())]
  const firstDay = start + Math.max(0, Math.floor((now.getTime() - start) / dayMs)) * dayMs
  return destinations.some(destination => {
    const open = Math.max(pickup.open, destination.open) * minuteMs
    const close = Math.min(pickup.close, destination.close) * minuteMs
    if (close < open) return false
    const canStart = (time: number) => {
      if (time < readyAt || (vehicle.status !== 'available' && !knownArrival(reservations, now, new Date(time)))) return false
      if (time < start || time >= end || time <= now.getTime()) return false
      const minute = (time - start) % dayMs
      if (minute < open || minute > close || locks.some(lock => lock.startDate.getTime() < time + duration && (
        lock.endDate.getTime() > time || lock.lockType === 'handoff_external' && (lock.expiresAt <= now || lock.endDate <= now)
      ))) return false
      return evaluateRentalSchedule({ vehicleId, pickupStoreId: pickup.id, returnStoreId: destination.id, pickupTime: new Date(time), returnTime: new Date(time + duration), now }, vehicle.storeId, reservations, turnaroundMinutes).available
    }
    if (gapStarts.some(time => canStart(Math.ceil(time / minuteMs) * minuteMs))) return true
    for (let day = firstDay; day < end; day += dayMs) {
      if (canStart(day + open)) return true
    }
    return false
  })
}

export async function assertRenewalWindowAvailable(db: Db, order: {
  id: string; orderNo: string; vehicleId: string; returnTime: Date; returnStoreId: string; pickupStoreId: string
}, newReturnTime: Date) {
  const result = await checkRentalInventory(db, {
    vehicleId: order.vehicleId, pickupTime: order.returnTime, returnTime: newReturnTime,
    pickupStoreId: order.pickupStoreId, returnStoreId: order.returnStoreId,
    excludeOrderId: order.id, excludeOrderNo: order.orderNo, extension: true
  })
  if (!result.available) {
    throw createBusinessHttpError(409, result.reason === 'locked' ? '续租档期已被占用'
      : result.reason === 'occupied' ? '续租区间与后续订单冲突' : result.message)
  }
}
