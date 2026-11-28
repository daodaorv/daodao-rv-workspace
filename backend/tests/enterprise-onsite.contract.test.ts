import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { fulfillEnterpriseSubOrder, getOnsiteEnterpriseOrder, listOnsiteEnterpriseOrders } from '../src/services/enterprise-onsite-service.js'

it('按门店读取企业子单并串行汇总同一主单的并发履约', async () => {
  const app = await createApp()
  const db = app.prisma
  const tag = randomUUID()
  try {
    const [pickup, dropoff, unrelated] = await db.store.findMany({ take: 3, orderBy: { id: 'asc' } })
    const account = await db.account.findFirstOrThrow()
    const vehicle = await db.vehicle.findFirstOrThrow()
    const linkedOrder = await db.order.create({ data: {
      orderNo: tag, accountId: account.id, vehicleId: vehicle.id, pickupStoreId: dropoff.id, returnStoreId: dropoff.id,
      pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready', totalAmount: 0, actualAmount: 0,
      contactName: '测试', contactPhone: '13700000000',
    } })
    const booking = await db.enterpriseBookingRequest.create({ data: {
      requestNo: tag, accountId: account.id, companyName: '隔离验证', contactName: '测试', contactPhone: '13700000000',
      businessScenario: 'rental', vehicleCount: 2, attendeeCount: 2, startTime: new Date(), endTime: new Date(Date.now() + 86400000),
      pickupStoreId: pickup.id, returnStoreId: dropoff.id,
    } })
    const master = await db.enterpriseMasterOrder.create({ data: { masterOrderNo: tag, accountId: account.id, enterpriseRequestId: booking.id,
      subOrders: { create: [1, 2].map(i => ({ subOrderNo: `${tag}-${i}`, inventoryStatus: 'confirmed', orderId: i === 2 ? linkedOrder.id : null })) },
    }, include: { subOrders: true } })
    const [first, second] = master.subOrders
    const staff = await db.account.create({ data: {
      id: tag, phone: tag, passwordHash: account.passwordHash, nickname: '企业现场验证', roles: [], userType: 'mobile_admin', adminStoreId: pickup.id
    } })
    const url = '/api/ops/v1/enterprise-master-orders'
    const token = app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'mobile_admin', roles: [] })
    const get = (path: string, bearer = token) => app.inject({ method: 'GET', url: path, headers: { authorization: `Bearer ${bearer}` } })
    const fulfill = () => app.inject({ method: 'POST', url: `/api/ops/v1/enterprise-sub-orders/${first.id}/fulfill`, headers: { authorization: `Bearer ${token}` } })
    expect((await fulfill()).statusCode).toBe(404)
    const customerToken = app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'customer', roles: [] })
    expect((await get(url, customerToken)).statusCode).toBe(403)
    const list = await get(`${url}?page=1&pageSize=50&storeId=${dropoff.id}`)
    expect(list.statusCode, list.body).toBe(200)
    const listedMaster = list.json().data.items.find((item: { id: string }) => item.id === master.id)
    expect(listedMaster.subOrders).toEqual([
      expect.objectContaining({ subOrderNo: `${tag}-1`, canFulfill: false })
    ])
    expect((await get(`${url}/${master.id}`)).json().data.subOrders).toEqual(listedMaster.subOrders)
    expect((await get(`${url}?pageSize=51`)).statusCode).toBe(400)
    await db.account.update({ where: { id: staff.id }, data: { adminStoreId: dropoff.id } })
    const returnView = (await get(`${url}/${master.id}`)).json().data
    expect(returnView.subOrders).toHaveLength(2)
    expect(returnView.subOrders.every((sub: { canFulfill: boolean }) => sub.canFulfill)).toBe(true)
    expect((await fulfill()).statusCode).toBe(200)
    await db.account.update({ where: { id: staff.id }, data: { adminStoreId: unrelated.id } })
    expect((await fulfill()).statusCode).toBe(404)
    expect((await get(`${url}/${master.id}`)).statusCode).toBe(404)
    await db.account.update({ where: { id: staff.id }, data: { adminStoreId: null } })
    expect((await get(url)).statusCode).toBe(403)
    await db.account.update({ where: { id: staff.id }, data: { adminStoreId: pickup.id, status: 'disabled' } })
    expect((await get(url)).statusCode).toBe(403)
    const detail = await getOnsiteEnterpriseOrder(db, pickup.id, true, master.id)
    expect(detail.subOrders.map(sub => sub.subOrderNo)).toEqual([`${tag}-1`])
    expect(detail.subOrders.every(sub => !sub.canFulfill)).toBe(true)
    expect(detail).not.toHaveProperty('accountId')
    expect((await getOnsiteEnterpriseOrder(db, dropoff.id, false, master.id)).subOrders.every(sub => !sub.canFulfill)).toBe(true)
    expect((await listOnsiteEnterpriseOrders(db, 'unrelated', true, 1, 20)).items).toEqual([])
    await expect(fulfillEnterpriseSubOrder(db, first.id, account.id, pickup.id)).rejects.toMatchObject({ statusCode: 404 })
    await Promise.all([first, second].map(sub => fulfillEnterpriseSubOrder(db, sub.id, account.id, dropoff.id)))
    await fulfillEnterpriseSubOrder(db, first.id, account.id, dropoff.id)
    expect((await db.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: master.id } })).status).toBe('fulfilled')
    expect(await db.adminAuditLog.count({ where: { targetId: { in: [first.id, second.id] }, action: 'enterprise.suborder.fulfill' } })).toBe(2)
  } finally {
    const children = await db.enterpriseRentalSubOrder.findMany({ where: { masterOrder: { masterOrderNo: tag } }, select: { id: true } })
    await db.adminAuditLog.deleteMany({ where: { action: 'enterprise.suborder.fulfill', targetId: { in: children.map(sub => sub.id) } } })
    await db.enterpriseMasterOrder.deleteMany({ where: { masterOrderNo: tag } })
    await db.order.deleteMany({ where: { orderNo: tag } })
    await db.enterpriseBookingRequest.deleteMany({ where: { requestNo: tag } })
    await db.account.deleteMany({ where: { id: tag } })
    await app.close()
  }
})
