import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { checkRentalInventory, hasSpecialOfferRentalWindow, rentalPickupVehicleFilter } from '../src/services/rental-inventory.js'
import { reconcileRentalScheduleRisk } from '../src/services/rental-inventory-risk.js'
import { releaseFinishedHandoffLock } from '../src/services/handoff-inventory-release.js'

it.each(['return', 'pickup', 'before_pickup_48h'])('外部 %s 完工且停车退出后恢复普通和特惠库存', async trigger => {
  const stamp = randomUUID()
  const day = 86_400_000
  const now = new Date()
  const from = new Date(now.getTime() - 2 * day)
  const to = new Date(now.getTime() - day)
  const pickupTime = new Date(now.getTime() + day)
  const returnTime = new Date(now.getTime() + 2 * day)
  const accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const { id: vehicleId, storeId } = await prisma.vehicle.findFirstOrThrow({ where: { status: 'available', businessForms: { array_contains: 'rental' }, orders: { none: {} } } })
  const order = await prisma.handoffServiceOrder.create({ data: { source: 'external', vehiclePlate: stamp, creatorId: accountId, requestKey: stamp, requestHash: stamp, plannedPickupAt: from, plannedReturnAt: trigger === 'return' ? to : null } })
  const orderNo = `HANDOFF:${order.id}`
  const projectCode = `handoff-${stamp}`
  const dueAt = trigger === 'before_pickup_48h' ? new Date(from.getTime() - 2 * day) : trigger === 'pickup' ? from : to
  try {
    await prisma.handoffProject.create({ data: { code: projectCode, currentVersion: 1, revisions: { create: { version: 1, name: '收车验收', acceptance: '', unit: 'occurrence', trigger, externalCents: 0, storeCents: 0, actorId: accountId } } } })
    const line = await prisma.handoffServiceLine.create({ data: { serviceOrderId: order.id, projectCode, projectVersion: 1, storeId, dueAt, status: 'in_progress' } })
    const parking = await prisma.handoffParkingInterval.create({ data: { serviceOrderId: order.id, storeId, enteredBy: accountId, enteredAt: from, entryKey: stamp, openPlate: stamp } })
    const lock = await prisma.vehicleLock.create({ data: { vehicleId, accountId, orderNo, lockType: 'handoff_external', startDate: new Date(Math.min(from.getTime(), dueAt.getTime())), endDate: to, expiresAt: to } })
    const ordinary = () => checkRentalInventory(prisma, { vehicleId, pickupTime, returnTime, pickupStoreId: storeId, returnStoreId: storeId, now })
    const storeWindow = { id: storeId, open: 0, close: 1440 }
    const special = () => hasSpecialOfferRentalWindow(prisma, { vehicleId, pickupMidnight: pickupTime, lastPickupMidnight: pickupTime, rentalDays: 1, pickup: storeWindow, destinations: [storeWindow], turnaroundMinutes: null })
    await prisma.$transaction(tx => releaseFinishedHandoffLock(tx, order.id))
    expect(await ordinary()).toMatchObject({ reason: 'locked' })
    expect(await special()).toBe(false)
    await prisma.handoffServiceLine.update({ where: { id: line.id }, data: { status: 'completed', completedAt: now } })
    await prisma.$transaction(tx => releaseFinishedHandoffLock(tx, order.id))
    expect(await ordinary()).toMatchObject({ reason: 'locked' })
    expect(await special()).toBe(false)
    await prisma.handoffParkingInterval.update({ where: { id: parking.id }, data: { exitedAt: now, openPlate: null } })
    await Promise.all([1, 2].map(() => prisma.$transaction(tx => releaseFinishedHandoffLock(tx, order.id))))
    expect((await prisma.vehicleLock.findUniqueOrThrow({ where: { id: lock.id } })).releasedAt).not.toBeNull()
    expect(await ordinary()).toMatchObject({ available: true })
    expect(await special()).toBe(true)
  } finally {
    await prisma.vehicleLock.deleteMany({ where: { orderNo } })
    await prisma.handoffParkingInterval.deleteMany({ where: { serviceOrderId: order.id } })
    await prisma.handoffServiceLine.deleteMany({ where: { serviceOrderId: order.id } })
    await prisma.handoffServiceOrder.delete({ where: { id: order.id } })
    await prisma.handoffProjectRevision.deleteMany({ where: { projectCode } })
    await prisma.handoffProject.deleteMany({ where: { code: projectCode } })
  }
})

it('前单取消后识别后单缺车，按门店发送一次待办，车辆到店后解除，原订单保持不变', async () => {
  const vehicleId = randomUUID()
  const now = new Date('2031-09-01T00:00:00+08:00')
  const at = (day: number) => new Date(now.getTime() + day * 86400000)
  const a = 'store_hz_001'
  const b = 'store_hz_002'
  const accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const template = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, select: {
    vehicleType: true, brandModelProfileId: true, brand: true, model: true, seats: true, beds: true, transmission: true, fuelType: true, image: true
  } })
  const orderData = { accountId, vehicleId, actualAmount: 100, totalAmount: 100, contactName: '车辆排期测试', contactPhone: '13800000000', status: 'ready' }
  const previous = { ...orderData, orderNo: randomUUID(), pickupTime: at(1), returnTime: at(2), pickupStoreId: a, returnStoreId: b }
  const next = { ...orderData, orderNo: randomUUID(), pickupTime: at(4), returnTime: at(5), pickupStoreId: b, returnStoreId: a }
  const noticeWhere = { type: 'rental_schedule_risk', metadata: { path: '$.vehicleId', equals: vehicleId } }
  try {
    await prisma.vehicle.create({ data: { ...template, storeId: a, id: vehicleId, name: '衔接测试', status: 'available', businessForms: ['rental'], images: [], features: [], tags: [] } })
    const first = await prisma.order.create({ data: previous })
    const later = await prisma.order.create({ data: next })
    const atStore = () => prisma.vehicle.count({ where: { id: vehicleId, ...rentalPickupVehicleFilter(b, now) } })
    const afterReturn = {
      vehicleId, pickupMidnight: at(5), lastPickupMidnight: at(5), rentalDays: 1,
      pickup: { id: a, open: 0, close: 1440 }, destinations: [{ id: b, open: 0, close: 1440 }], turnaroundMinutes: 60
    }
    expect(await atStore()).toBe(1)
    expect(await hasSpecialOfferRentalWindow(prisma, { ...afterReturn, pickupMidnight: at(2), lastPickupMidnight: at(2), pickup: afterReturn.destinations[0]!, turnaroundMinutes: 60 })).toBe(true)
    expect(await hasSpecialOfferRentalWindow(prisma, afterReturn)).toBe(true)
    expect(await hasSpecialOfferRentalWindow(prisma, { ...afterReturn, pickup: { id: b, open: 0, close: 1440 } })).toBe(false)
    await prisma.order.update({ where: { id: first.id }, data: { status: 'cancelled' } })
    expect(await atStore()).toBe(0)
    expect(await checkRentalInventory(prisma, { ...next, excludeOrderId: later.id, now })).toMatchObject({ reason: 'pickup_location' })
    await Promise.all([1, 2].map(() => reconcileRentalScheduleRisk(prisma, later.id, now)))
    const risks = await prisma.notificationMessage.findMany({ where: noticeWhere })
    expect(risks).toHaveLength(1)
    expect(risks[0]).toMatchObject({ status: 'sent', storeId: b, metadata: { orderId: later.id, dueAt: next.pickupTime.toISOString() } })
    await prisma.vehicle.update({ where: { id: vehicleId }, data: { storeId: b } })
    await reconcileRentalScheduleRisk(prisma, later.id, now)
    expect((await prisma.notificationMessage.findUniqueOrThrow({ where: { id: risks[0].id } })).status).toBe('resolved')
    expect(await prisma.order.findUniqueOrThrow({ where: { id: later.id } })).toMatchObject(next)
    await prisma.order.update({ where: { id: later.id }, data: { status: 'in_use', pickupTime: at(-2), returnTime: at(-1) } })
    expect((await checkRentalInventory(prisma, { ...next, now })).reason).toBe('overdue')
    await prisma.order.update({ where: { id: later.id }, data: { status: 'suspended' } })
    expect((await checkRentalInventory(prisma, { ...next, now })).reason).toBe('suspended')
  } finally {
    await prisma.notificationMessage.deleteMany({ where: noticeWhere })
    await prisma.order.deleteMany({ where: { vehicleId } })
    await prisma.vehicle.deleteMany({ where: { id: vehicleId } })
  }
})
