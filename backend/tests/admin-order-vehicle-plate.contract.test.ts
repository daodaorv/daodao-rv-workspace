import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'

describe('订单交付车牌补录', () => {
  const fixtureId = randomUUID()
  let app: Awaited<ReturnType<typeof createApp>>
  let token: string
  let orderId: string
  const vehicleId = `plate-${fixtureId}`

  beforeAll(async () => {
    app = await createApp()
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    expect(response.statusCode).toBe(200)
    token = response.json().data.token
    const customer = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    await app.prisma.vehicle.create({ data: {
      id: vehicleId, storeId: 'store_hz_001', name: '测试车辆', brand: '测试品牌', model: '测试车型', status: 'available',
      seats: 4, beds: 2, transmission: '自动', fuelType: '汽油', image: '', images: [], features: [], tags: []
    } })
    const order = await app.prisma.order.create({ data: {
      orderNo: `PLATE-${fixtureId}`, accountId: customer.id, vehicleId, pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_002',
      pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready',
      totalAmount: 100, actualAmount: 100, contactName: '测试联系人', contactPhone: '13800000000'
    } })
    orderId = order.id
  })

  afterAll(async () => {
    if (!app) return
    await app.prisma.adminAuditLog.deleteMany({ where: { targetId: vehicleId } })
    if (orderId) await app.prisma.order.deleteMany({ where: { id: orderId } })
    await app.prisma.vehicle.deleteMany({ where: { id: vehicleId } })
    await app.close()
  })

  it('仅补录当前下单车辆，重复请求不重复审计，详情读取持久化车牌', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const submit = (licensePlate: string, currentId = vehicleId) => app.inject({
      method: 'PATCH', url: `/api/admin/v1/orders/${orderId}/vehicle-license-plate`, headers,
      payload: { vehicleId: currentId, licensePlate }
    })
    const licensePlate = `浙A${fixtureId.replaceAll('-', '').slice(0, 5)}`
    expect((await submit(licensePlate, 'stale-vehicle')).statusCode).toBe(409)
    const first = await submit(licensePlate)
    expect(first.statusCode, first.body).toBe(200)
    expect(first.json().data).toEqual({ vehicleId, licensePlate: licensePlate.toUpperCase() })
    expect((await submit(licensePlate)).statusCode).toBe(200)
    expect((await submit('浙A98765')).statusCode).toBe(409)
    const persisted = await app.inject({ method: 'GET', url: `/api/admin/v1/orders/${orderId}`, headers })
    expect(persisted.json().data.vehicle.licensePlate).toBe(licensePlate.toUpperCase())
    expect(await app.prisma.adminAuditLog.count({ where: { targetId: vehicleId, action: 'orders.vehicle_license_plate.register' } })).toBe(1)
  })

  it('员工仅可在有权限的取车门店补录；微信、PC 并发使用相同车辆和审计', async () => {
    const db = app.prisma
    const roleCode = `plate-role-${fixtureId}`
    const staffId = `plate-staff-${fixtureId}`
    const roles = [{ id: 99, code: roleCode, name: '现场车牌测试', type: 'admin' }]
    const mobileHeaders = { authorization: '' }
    const selectStore = async (storeId: string) => {
      const result = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: mobileHeaders, payload: { storeId } })
      expect(result.statusCode, result.body).toBe(200)
    }
    const detail = () => app.inject({ method: 'GET', url: `/api/ops/v1/rental-orders/${orderId}`, headers: mobileHeaders })
    const plate = `粤B${fixtureId.slice(0, 5).toUpperCase()}`
    const submit = (vehicle = vehicleId) => app.inject({ method: 'PATCH', url: `/api/ops/v1/rental-orders/${orderId}/vehicle-license-plate`, headers: mobileHeaders, payload: { vehicleId: vehicle, licensePlate: plate } })
    try {
      await db.vehicle.update({ where: { id: vehicleId }, data: { licensePlate: null } })
      await db.adminRolePermission.create({ data: { roleCode, roleName: '车牌补录测试', permissions: ['orders.decision.review'] } })
      const { passwordHash } = await db.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
      const phone = '13900009684'
      await db.account.create({ data: { id: staffId, phone, nickname: '现场员工', passwordHash, userType: 'staff', staffScope: 'store', roles: [], staffStores: { create: [{ storeId: 'store_hz_001' }, { storeId: 'store_hz_002' }] } } })
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
      expect(login.statusCode, login.body).toBe(200)
      mobileHeaders.authorization = `Bearer ${login.json().data.token}`
      await selectStore('store_hz_001')
      const read = async () => { const response = await detail(); expect(response.statusCode, response.body).toBe(200); return response.json().data }
      expect((await read()).canRegisterVehiclePlate).toBe(false)
      expect((await submit()).statusCode).toBe(403)
      await db.account.update({ where: { id: staffId }, data: { roles } })
      await selectStore('store_hz_002')
      expect((await read()).canRegisterVehiclePlate).toBe(false)
      expect((await submit()).statusCode).toBe(404)
      await selectStore('store_hz_001')
      await db.account.update({ where: { id: staffId }, data: { status: 'disabled' } })
      expect((await submit()).statusCode).toBe(401)
      await db.account.update({ where: { id: staffId }, data: { status: 'active' } })
      for (const blocked of [{ status: 'completed' }, { status: 'ready', archivedAt: new Date() }, { archivedAt: null, cancellationRequestStatus: 'pending' }]) {
        await db.order.update({ where: { id: orderId }, data: blocked })
        expect((await read()).canRegisterVehiclePlate).toBe(false)
        expect((await submit()).statusCode).toBe(409)
      }
      await db.order.update({ where: { id: orderId }, data: { cancellationRequestStatus: null } })
      await db.vehicle.update({ where: { id: vehicleId }, data: { storeId: 'store_hz_002' } })
      expect((await read()).canRegisterVehiclePlate).toBe(false)
      expect((await submit()).statusCode).toBe(409)
      await db.vehicle.update({ where: { id: vehicleId }, data: { storeId: 'store_hz_001' } })
      expect(await read()).toMatchObject({ canRegisterVehiclePlate: true, vehicle: { id: vehicleId, licensePlate: null } })
      expect((await submit('stale-id')).statusCode).toBe(409)
      const pc = () => app.inject({ method: 'PATCH', url: `/api/admin/v1/orders/${orderId}/vehicle-license-plate`, headers: { authorization: `Bearer ${token}` }, payload: { vehicleId, licensePlate: plate } })
      const countAudit = () => db.adminAuditLog.count({ where: { targetId: vehicleId, action: 'orders.vehicle_license_plate.register' } })
      const previousCount = await countAudit()
      const both = await Promise.all([submit(), pc()])
      for (const response of both) expect(response.statusCode, response.body).toBe(200)
      expect(await countAudit()).toBe(previousCount + 1)
      expect(await read()).toMatchObject({ canRegisterVehiclePlate: false, vehicle: { id: vehicleId, licensePlate: plate } })
    } finally {
      await db.account.deleteMany({ where: { id: staffId } })
      await db.adminRolePermission.deleteMany({ where: { roleCode } })
    }
  })
})
