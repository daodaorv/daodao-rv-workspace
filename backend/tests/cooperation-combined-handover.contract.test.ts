import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>

beforeAll(async () => {
  app = await createApp()
  const identity = await app.inject({
    url: '/ready/identity',
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN }
  })
  expect(identity.statusCode).toBe(200)
  const databaseName = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(databaseName)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await app?.close()
})

it('creates one frozen combined external service, scopes the list and requires authorization and signatures', async () => {
  const customerApi = '/api/v1/cooperation/my-handover'
  const pcApi = '/api/admin/v1/cooperation/services'
  const opsApi = '/api/ops/v1/cooperation/parking-services'
  const prisma = app.prisma
  const reference = randomUUID()
  const store = await prisma.store.findFirstOrThrow({ where: { status: 'active' } })
  const makeAccount = (userType: 'customer' | 'mobile_admin') => prisma.account.create({ data: {
    phone: '139' + randomInt(10_000_000, 99_999_999), passwordHash: 'unused-test-only',
    nickname: '代交接测试账号', userType, roles: [], ...(userType === 'mobile_admin' ? { adminStoreId: store.id } : {})
  } })
  const [partnerUser, otherUser, worker] = await Promise.all([makeAccount('customer'), makeAccount('customer'), makeAccount('mobile_admin')])
  const actorHeaders = (actor: { id: string; phone: string; userType: string }) => ({
    authorization: 'Bearer ' + app.jwt.sign({ sub: actor.id, phone: actor.phone, userType: actor.userType, roles: [] })
  })
  const scopes = { partner: actorHeaders(partnerUser), unrelated: actorHeaders(otherUser), worker: actorHeaders(worker) }
  const admin = await prisma.account.findFirstOrThrow({ where: { phone: '13900000000', userType: 'pc_admin', status: 'active' } })
  const partner = await prisma.cooperationPartner.create({ data: {
    partnerNo: reference, name: '代交接测试合作方', entityType: 'company', entityName: '测试主体',
    contactName: '测试联系人', contactPhone: '', status: 'active', storeScopeMode: 'all_stores', createdById: admin.id, updatedById: admin.id,
    accountBindings: { create: { accountId: partnerUser.id, createdById: admin.id, updatedById: admin.id } }
  } })
  const vehicle = await prisma.vehicle.create({ data: {
    id: 'cs-test-' + reference, storeId: store.id, name: '测试车辆', brand: '测试品牌', model: '测试型号', status: 'offline',
    seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [],
    licensePlate: '测' + reference.slice(0, 7), sourceType: 'partner', sourceOwnerId: partner.id, intakeAt: new Date()
  } })
  const config = { businessType: 'temporary', handoverPairCents: 21300, parkingDayCents: 700, longStayRule: 'calendar_boundary_eight_hours' }
  const rule = await prisma.cooperationBusinessRule.create({ data: {
    businessType: 'temporary', name: '取还与停车测试规则', version: randomInt(10000, 2000000000), config,
    status: 'approved', approvedAt: new Date(), createdById: admin.id
  } })
  await prisma.serviceCatalogItem.upsert({
    where: { serviceCode: 'handover' }, update: {},
    create: { serviceCode: 'handover', name: '取还', category: 'cooperation', customerVisible: true }
  })
  const body = {
    requestId: randomUUID(), vehicleId: vehicle.id, externalOrderNo: '测试外部单-' + reference,
    services: ['handover', 'parking'],
    expectedStartAt: '2026-12-10T11:15:00+08:00', expectedEndAt: '2026-12-11T18:45:00+08:00'
  }

  vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'true')
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'false')
  expect((await app.inject({ method: 'POST', url: customerApi, headers: scopes.partner, payload: body })).statusCode).toBe(503)
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'true')
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
  expect((await app.inject({ url: customerApi, headers: scopes.unrelated })).statusCode).toBe(403)
  expect((await app.inject({ method: 'POST', url: customerApi, headers: scopes.partner, payload: { ...body, orderId: 'test-main-order' } })).statusCode).toBe(400)
  const created = await app.inject({ method: 'POST', url: customerApi, headers: scopes.partner, payload: body })
  expect(created.statusCode, created.body).toBe(200)
  const data = created.json().data
  expect((await app.inject({ method: 'POST', url: customerApi, headers: scopes.partner, payload: body })).json().data.id).toBe(data.id)
  expect(await prisma.cooperationServiceOrder.count({ where: { partnerId: partner.id } })).toBe(1)
  expect(await prisma.cooperationServiceOrder.findUnique({ where: { id: data.id } })).toMatchObject({
    orderId: null, orderType: 'external', settlementDirection: 'receivable', services: body.services, ruleId: rule.id, status: 'pending', handoverAmountCents: null
  })
  const listPc = (filters: string) => app.inject({ url: pcApi + '?partnerId=' + partner.id + '&' + filters, headers: actorHeaders(admin) })
  const conflicting = await listPc('service=external&orderType=platform')
  expect(conflicting.statusCode, conflicting.body).toBe(200)
  expect(conflicting.json().data).toMatchObject({ total: 0, items: [] })
  const external = await listPc('service=external&orderType=external')
  expect(external.json().data.items).toMatchObject([{ id: data.id }])
  await prisma.cooperationServiceOrder.update({ where: { id: data.id }, data: { services: ['pickup', 'return'] } })
  const legacy = await listPc('service=handover&orderType=external')
  expect(legacy.json().data.items).toMatchObject([{ id: data.id }])
  await prisma.cooperationServiceOrder.update({ where: { id: data.id }, data: { services: body.services } })
  const listing = await app.inject({ url: customerApi, headers: scopes.partner })
  expect(listing.statusCode, listing.body).toBe(200)
  expect(listing.json().data).toMatchObject({ items: [{ id: data.id, frozenRates: { handoverPairCents: 21300, parkingDayCents: 700 } }] })
  const updated = await app.inject({
    method: 'PATCH', url: pcApi + '/' + data.id, headers: actorHeaders(admin),
    payload: { expectedVersion: 1, expectedStartAt: body.expectedStartAt, expectedEndAt: body.expectedEndAt, remark: '更新交接说明' }
  })
  expect(updated.statusCode, updated.body).toBe(200)
  expect(updated.json().data).toMatchObject({ version: 2, remark: '更新交接说明', ruleId: rule.id, externalOrderNo: body.externalOrderNo })
  const staleUpdate = await app.inject({
    method: 'PATCH', url: pcApi + '/' + data.id, headers: actorHeaders(admin),
    payload: { expectedVersion: 1, expectedStartAt: body.expectedStartAt, expectedEndAt: body.expectedEndAt, remark: '过期更新' }
  })
  expect(staleUpdate.statusCode).toBe(409)
  const assignment = await app.inject({
    method: 'POST', url: pcApi + '/' + data.id + '/confirm-handover', headers: actorHeaders(admin),
    payload: { expectedVersion: 2, signerPhone: partnerUser.phone, assigneePhone: worker.phone, authorizationRef: '测试授权档案', checkedAuthorization: true }
  })
  expect(assignment.statusCode, assignment.body).toBe(200)
  expect(assignment.json().data).toMatchObject({ serviceMode: 'combined', status: 'confirmed' })
  const awaiting = await app.inject({ url: opsApi + '?stage=pickup', headers: scopes.worker })
  expect(awaiting.statusCode, awaiting.body).toBe(200)
  expect(awaiting.json().data.items).toMatchObject([{ id: data.id, externalOrderNo: body.externalOrderNo }])
  const earlyStorage = await app.inject({ method: 'POST', url: opsApi + '/' + data.id + '/storage', headers: scopes.worker,
    payload: { expectedVersion: 3, disposition: 'standby', confirmedInStorage: true } })
  expect(earlyStorage.statusCode).toBe(409)
})
