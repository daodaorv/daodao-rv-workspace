import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'

let app: Awaited<ReturnType<typeof createApp>>

beforeAll(async () => {
  app = await createApp()
  const identity = await app.inject({
    url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN }
  })
  const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(name).toMatch(/^daodao_test_run_/)
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(name)
  console.info('契约测试写前身份已核对', name)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await app?.close()
})

it('核验车辆入库权限、版本及车牌，在车辆库登记事务内完结服务单', async () => {
  vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'true')
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'true')
  const db = app.prisma
  const id = randomUUID()
  const storeId = 'store_sh_001'
  const role = { id: 93, code: `intake-${id}`, name: '车辆档案测试', type: 'admin' }
  await db.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, permissions: ['vehicles.manage'] } })
  const actor = await db.account.create({ data: {
    phone: '13900889944', nickname: '车辆管理员', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', roles: [role], staffScope: 'store', staffStores: { create: [storeId, 'store_hz_001'].map(storeId => ({ storeId })) }
  } })
  const partner = await db.cooperationPartner.create({ data: {
    partnerNo: id, name: '测试合作方', entityType: 'company', entityName: '测试主体', status: 'active',
    contactName: '测试联系人', contactPhone: '', createdById: actor.id, updatedById: actor.id
  } })
  const plate = '沪' + id.slice(0, 7).toUpperCase()
  const service = await db.cooperationServiceOrder.create({ data: {
    id, serviceNo: id, partnerId: partner.id, storeId, source: 'partner', orderType: 'external',
    externalOrderNo: id, status: 'pending_intake', vehicleName: '', licensePlate: plate, vehicleType: '',
    contactName: '测试租客', contactPhone: '13900000000', expectedStartAt: new Date(), expectedEndAt: new Date(),
    services: ['handover'], payer: {}, partnerSnapshot: {}, createdById: actor.id, updatedById: actor.id,
    ruleSnapshot: {
      serviceBooking: true, vehicleCase: 'outside_library', disposition: 'intake_to_store', id, version: 1,
      config: { businessType: 'temporary', handoverPairCents: 21300, parkingDayCents: 700, longStayRule: 'calendar_boundary_eight_hours' }
    },
    tasks: { create: ['cooperation_pickup', 'cooperation_return'].map(taskType => ({
      taskType, taskNo: `${id}-${taskType}`, status: 'completed'
    })) }
  } })
  const profile = await db.brandModelProfile.create({ data: {
    brand: id, model: '入库车型', vehicleType: 'motorhome_c', rentalBasePriceCents: 30000, images: [], features: []
  } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: actor.phone, password: 'Passw0rd!' } })
  expect(login.statusCode, login.body).toBe(200)
  const token = login.json().data.token
  const headers = { authorization: `Bearer ${token}` }
  const selectStore = async (storeId: string) => {
    const result = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId } })
    expect(result.statusCode, result.body).toBe(200)
  }
  const pending = () => app.inject({ url: `/api/ops/v1/vehicles/cooperation-intakes/${id}`, headers })
  await selectStore('store_hz_001')
  expect((await pending()).statusCode).toBe(404)
  await selectStore(storeId)
  const intake = await pending()
  expect(intake.statusCode, intake.body).toBe(200)
  expect(intake.json().data).toMatchObject({ id, storeId, status: 'pending_intake' })
  const body = {
    id: `vehicle-${id}`, storeId, name: '真实车辆档案', brandModelProfileId: profile.id,
    brand: profile.brand, model: profile.model, vehicleType: profile.vehicleType, licensePlate: plate,
    businessForms: ['rental'], reason: '合作服务车辆入库',
    cooperationServiceId: service.id, cooperationServiceVersion: service.version
  }
  const post = (payload = body) => app.inject({
    method: 'POST', url: '/api/ops/v1/vehicles', headers: { authorization: `Bearer ${token}` }, payload
  })

  await db.account.update({ where: { id: actor.id }, data: { roles: [] } })
  expect((await post()).statusCode).toBe(403)
  await db.account.update({ where: { id: actor.id }, data: { roles: [role] } })
  expect((await post({ ...body, storeId: 'store_hz_001' })).statusCode).toBe(403)
  expect((await post({ ...body, licensePlate: '沪错误' })).statusCode).toBe(409)
  expect((await post({ ...body, cooperationServiceVersion: service.version + 1 })).statusCode).toBe(409)
  expect(await db.vehicle.findUnique({ where: { id: body.id } })).toBeNull()
  expect(await db.cooperationServiceOrder.findUnique({ where: { id } })).toMatchObject({ status: 'pending_intake', vehicleId: null })

  const saved = await post()
  expect(saved.statusCode, saved.body).toBe(200)
  expect(await db.cooperationServiceOrder.findUnique({ where: { id } })).toMatchObject({
    status: 'completed', version: service.version + 1, vehicleId: body.id, handoverAmountCents: 21300
  })
  expect(await db.vehicle.findUnique({ where: { id: body.id } })).toMatchObject({
    storeId, licensePlate: plate, name: body.name, intakeAt: expect.any(Date)
  })
  expect(await db.vehicleOperationRecord.count({ where: { vehicleId: body.id, recordType: 'cooperation_storage' } })).toBe(1)
  expect((await pending()).statusCode).toBe(404)
})
