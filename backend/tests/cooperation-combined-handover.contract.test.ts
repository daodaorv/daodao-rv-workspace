import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { hashPassword } from '../src/lib/auth.js'
import { completeCooperationParkingAcceptance, cooperationVehicleLockId } from '../src/services/cooperation-parking.js'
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
  const partnerApi = '/api/v1/cooperation/partner-applications'
  const loginApi = '/api/v1/cooperation/partner-portal/login'
  const pcApi = '/api/admin/v1/cooperation/services'
  const opsApi = '/api/ops/v1/cooperation/parking-services'
  const prisma = app.prisma
  const reference = randomUUID()
  const store = await prisma.store.findFirstOrThrow({ where: { status: 'active' } })
  const password = randomUUID()
  const passwordHash = await hashPassword(password)
  const makeAccount = (userType: 'customer' | 'mobile_admin') => prisma.account.create({ data: {
    phone: '139' + randomInt(10_000_000, 99_999_999), passwordHash,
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
    contactName: '测试联系人', contactPhone: '', status: 'active', storeScopeMode: 'selected_stores', stores: { create: { storeId: store.id } }, createdById: admin.id, updatedById: admin.id,
    accountBindings: { create: { accountId: partnerUser.id, createdById: admin.id, updatedById: admin.id } }
  } })
  const vehicle = await prisma.vehicle.create({ data: {
    id: 'cs-test-' + reference, storeId: store.id, name: '测试车辆', brand: '测试品牌', model: '测试型号', status: 'available',
    seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [],
    licensePlate: '测' + reference.slice(0, 7), sourceType: 'self_operated'
  } })
  const config = { businessType: 'temporary', handoverPairCents: 21300, parkingDayCents: 700, longStayRule: 'calendar_boundary_eight_hours' }
  const rule = await prisma.cooperationBusinessRule.create({ data: {
    businessType: 'temporary', name: '取还与停车测试规则', version: randomInt(10000, 2000000000), config,
    status: 'approved', approvedAt: new Date(), createdById: admin.id
  } })
  for (const [serviceCode, name] of [['handover', '取还'], ['parking', '停车']]) {
    await prisma.serviceCatalogItem.upsert({
      where: { serviceCode }, update: {},
      create: { serviceCode, name, category: 'cooperation', customerVisible: true }
    })
  }
  const body = {
    requestId: randomUUID(), vehicleId: vehicle.id, storeId: store.id, contactName: '测试租客', contactPhone: '13912345678', externalOrderNo: '测试外部单-' + reference,
    services: ['handover', 'parking'],
    expectedStartAt: new Date().toISOString(), expectedEndAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
  }

  vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'true')
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'false')
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: scopes.partner, payload: body })).statusCode).toBe(503)
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'true')
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
  expect((await app.inject({ url: customerApi, headers: scopes.unrelated })).statusCode).toBe(403)
  expect((await app.inject({ method: 'POST', url: customerApi, headers: scopes.partner, payload: body })).statusCode).toBe(404)
  expect((await app.inject({ url: partnerApi, headers: scopes.partner })).statusCode).toBe(401)
  expect((await app.inject({ method: 'POST', url: loginApi, payload: { phone: otherUser.phone, password } })).statusCode).toBe(403)
  const login = await app.inject({ method: 'POST', url: loginApi, payload: { phone: partnerUser.phone, password } })
  expect(login.statusCode, login.body).toBe(200)
  const portalHeaders = { authorization: 'Bearer ' + login.json().data.accessToken }
  expect((await app.inject({ url: customerApi, headers: portalHeaders })).statusCode).toBe(401)
  expect((await app.inject({ url: opsApi, headers: portalHeaders })).statusCode).toBe(401)
  expect((await app.inject({ url: pcApi, headers: portalHeaders })).statusCode).toBe(401)
  expect((await app.inject({ url: partnerApi + '/options?storeId=' + store.id, headers: portalHeaders })).json().data.vehicles).toEqual(expect.arrayContaining([expect.objectContaining({ id: vehicle.id })]))
  expect((await app.inject({ url: partnerApi + '/options?storeId=unassigned-store', headers: portalHeaders })).statusCode).toBe(403)
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: { ...body, orderId: 'test-main-order' } })).statusCode).toBe(400)
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: { ...body, storeId: 'unassigned-store' } })).statusCode).toBe(403)
  const created = await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: body })
  expect(created.statusCode, created.body).toBe(200)
  const data = created.json().data
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: body })).json().data.id).toBe(data.id)
  expect((await app.inject({ url: partnerApi + '/' + data.id, headers: portalHeaders })).json().data).toMatchObject({
    id: data.id, storeId: store.id, storeName: store.name, vehicleCase: 'in_library', disposition: null, contactName: body.contactName
  })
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
  const pickup = await app.inject({
    method: 'POST', url: opsApi + '/' + data.id + '/handover-actions', headers: scopes.worker,
    payload: { requestId: randomUUID(), expectedVersion: 3, action: 'pickup', confirmedOnSite: true }
  })
  expect(pickup.statusCode, pickup.body).toBe(200)
  expect(await prisma.vehicle.findUnique({ where: { id: vehicle.id } })).toMatchObject({ status: 'available' })
  expect(await prisma.vehicleLock.findUnique({ where: { id: cooperationVehicleLockId(data.id) } })).toMatchObject({
    vehicleId: vehicle.id, lockType: 'cooperation_service', releasedAt: null, endDate: new Date(body.expectedEndAt)
  })
  const outsideOrder = {
    ...body, requestId: randomUUID(), vehicleId: undefined, licensePlate: '测' + reference.slice(9, 16),
    externalOrderNo: '库外-' + reference, disposition: 'return_to_partner', services: ['handover']
  }
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: { ...outsideOrder, disposition: undefined } })).statusCode).toBe(400)
  const externalCreated = await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: outsideOrder })
  expect(externalCreated.statusCode, externalCreated.body).toBe(200)
  const outsideId = externalCreated.json().data.id
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: { ...outsideOrder, disposition: 'intake_to_store' } })).statusCode).toBe(409)

  const earlyHandover = await app.inject({ method: 'POST', url: opsApi + '/' + data.id + '/partner-handover', headers: scopes.worker,
    payload: { expectedVersion: 3, confirmedPhysicalHandover: true } })
  expect(earlyHandover.statusCode).toBe(409)
  await prisma.cooperationServiceOrder.update({ where: { id: outsideId }, data: {
    status: 'in_progress', assigneeId: worker.id,
    tasks: { create: ['cooperation_pickup', 'cooperation_return'].map(taskType => ({
      id: randomUUID(), taskNo: randomUUID(), taskType, status: 'completed', assigneeId: worker.id, createdById: worker.id
    })) }
  } })
  await prisma.$transaction(tx => completeCooperationParkingAcceptance(tx, outsideId, worker.id))
  expect((await prisma.cooperationServiceOrder.findUnique({ where: { id: outsideId } }))?.status).toBe('pending_partner_handover')
  const physicallyReturned = await app.inject({ method: 'POST', url: opsApi + '/' + outsideId + '/partner-handover', headers: scopes.worker,
    payload: { expectedVersion: 2, confirmedPhysicalHandover: true } })
  expect(physicallyReturned.statusCode, physicallyReturned.body).toBe(200)
  expect(physicallyReturned.json().data).toMatchObject({ status: 'completed', vehicleId: null })
  expect(await prisma.cooperationServiceOrder.findUnique({ where: { id: outsideId } })).toMatchObject({ handoverAmountCents: config.handoverPairCents })
  expect(await prisma.vehicle.findUnique({ where: { licensePlate: outsideOrder.licensePlate.toUpperCase() } })).toBeNull()

  await prisma.cooperationPartnerAccountBinding.update({ where: { accountId: partnerUser.id }, data: { status: 'inactive' } })
  for (const url of [partnerApi, partnerApi + '/options', partnerApi + '/' + data.id]) {
    expect((await app.inject({ url, headers: portalHeaders })).statusCode).toBe(403)
  }
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: body })).statusCode).toBe(403)
})
