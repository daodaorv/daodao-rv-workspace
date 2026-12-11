import { expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { releaseFinishedHandoffLock } from '../src/services/handoff-inventory-release.js'

it('retains stock until actual return and parking exit, then releases only the external order lock', async () => {
  const app = await createApp()
  try {
    const db = app.prisma
    const [account, vehicle, store] = await Promise.all([db.account.findFirstOrThrow(), db.vehicle.findFirstOrThrow(), db.store.findFirstOrThrow()])
    const now = new Date(), later = new Date(now.getTime() + 86400000)
    const createOrder = (key: string, source: string) => db.handoffServiceOrder.create({data: {source, vehiclePlate: 'TEST', creatorId: account.id, requestKey: key, requestHash: '0'.repeat(64), plannedPickupAt: now, plannedReturnAt: later}})
    const order = await createOrder('release-ext', 'external'), platform = await createOrder('release-platform', 'platform')
    const lock = (id: string, lockType: string) => db.vehicleLock.create({data: {vehicleId: vehicle.id, accountId: account.id, orderNo: `HANDOFF:${id}`, lockType, startDate: now, endDate: later, expiresAt: later}})
    const own = await lock(order.id, 'handoff_external'), otherType = await lock(order.id, 'customer_order'), otherOrder = await lock(platform.id, 'handoff_external')
    const release = (id: string) => db.$transaction(tx => releaseFinishedHandoffLock(tx, id))
    const released = async (id: string) => (await db.vehicleLock.findUniqueOrThrow({where:{id}})).releasedAt
    await release(order.id)
    expect(await released(own.id)).toBeNull()
    const code = 'release_return_test'
    await db.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{version:1,name:'return',acceptance:'return',unit:'occurrence',trigger:'return',externalCents:0,storeCents:0,actorId:account.id}}}})
    const line = await db.handoffServiceLine.create({data:{serviceOrderId:order.id,projectCode:code,projectVersion:1,storeId:store.id}})
    await db.handoffServiceLine.update({where:{id:line.id},data:{status:'completed',completedAt:now}})
    // A confirmed return is not sufficient while another service occurrence is pending.
    const remaining = await db.handoffServiceLine.create({data:{serviceOrderId:order.id,projectCode:code,projectVersion:1,storeId:store.id,occurrence:2,status:'pending'}})
    await release(order.id)
    expect(await released(own.id)).toBeNull()
    await db.handoffServiceLine.update({where:{id:remaining.id},data:{status:'cancelled'}})
    const parking = await db.handoffParkingInterval.create({data:{serviceOrderId:order.id,storeId:store.id,enteredAt:now,enteredBy:account.id,entryKey:'release-entry'}})
    await release(order.id)
    expect(await released(own.id)).toBeNull()
    await db.handoffParkingInterval.update({where:{id:parking.id},data:{exitedAt:later}})
    await release(order.id)
    const first = await released(own.id)
    expect(first).toBeInstanceOf(Date)
    await release(order.id)
    expect(await released(own.id)).toEqual(first)
    expect(await released(otherType.id)).toBeNull()
    await db.handoffServiceOrder.update({where:{id:platform.id},data:{plannedPickupAt:null,plannedReturnAt:null}})
    await release(platform.id)
    expect(await released(otherOrder.id)).toBeNull()
  } finally { await app.close() }
})
