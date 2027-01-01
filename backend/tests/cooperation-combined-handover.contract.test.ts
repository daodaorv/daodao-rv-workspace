import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { hashPassword } from '../src/lib/auth.js'
import { completeCooperationParkingAcceptance, cooperationVehicleLockId } from '../src/services/cooperation-parking.js'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>

beforeAll(async () => {
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'true')
  app = await createApp()
  await assertIsolatedContractApp(app)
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
  const password: string = randomUUID()
  const passwordHash = await hashPassword(password)
  const makeAccount = (userType: 'customer' | 'staff') => prisma.account.create({ data: {
    phone: '139' + randomInt(10_000_000, 99_999_999), passwordHash,
    nickname: '代交接测试账号', userType, roles: [], ...(userType === 'staff' ? { staffScope: 'store', staffStores: { create: { storeId: store.id } } } : {})
  } })
  const [partnerUser, otherUser, worker] = await Promise.all([makeAccount('customer'), makeAccount('customer'), makeAccount('staff')])
  const loginHeaders = async (phone: string, secret = password) => {
    const result = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: secret } })
    expect(result.statusCode, result.body).toBe(200)
    return { authorization: 'Bearer ' + result.json().data.token }
  }
  const scopes = { partner: await loginHeaders(partnerUser.phone), unrelated: await loginHeaders(otherUser.phone), worker: await loginHeaders(worker.phone) }
  expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: scopes.worker, payload: { storeId: store.id } })).statusCode).toBe(200)
  const admin = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
  const adminHeaders = await loginHeaders(admin.phone, 'Passw0rd!')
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
  const bindings = '/api/admin/v1/cooperation/partners/' + partner.id + '/account-bindings'
  const existing = await prisma.cooperationPartnerAccountBinding.findUniqueOrThrow({ where: { accountId: partnerUser.id } })
  try {
    await prisma.account.update({ where: { id: partnerUser.id }, data: { phone: 'wechat_cooperation_placeholder' } })
    await prisma.account.update({ where: { id: otherUser.id }, data: { phone: 'alipay_cooperation_placeholder' } })
    const batch = await app.inject({ method: 'POST', url: bindings + '/batch', headers: adminHeaders, payload: { accountIds: [otherUser.id] } })
    expect(batch.statusCode, batch.body).toBe(400)
    expect(batch.json().message).toBe('该账号未绑定手机号，请先让对方绑定手机号')
    expect(await prisma.cooperationPartnerAccountBinding.count({ where: { accountId: otherUser.id } })).toBe(0)
    const disabled = await app.inject({ method: 'PATCH', url: bindings + '/' + existing.id, headers: adminHeaders, payload: { status: 'inactive' } })
    expect(disabled.statusCode, disabled.body).toBe(200)
    const restore = await app.inject({ method: 'PATCH', url: bindings + '/' + existing.id, headers: adminHeaders, payload: { status: 'active' } })
    expect(restore.statusCode, restore.body).toBe(400)
    expect(restore.json().message).toBe('该账号未绑定手机号，请先让对方绑定手机号')
    for (const [method, url] of [
      ['GET', customerApi], ['GET', '/api/v1/cooperation/parking-services'], ['POST', '/api/v1/handoff-services/partner/session']
    ] as const) {
      const response = await app.inject({ method, url, headers: scopes.partner })
      expect(response.statusCode, response.body).toBe(403)
      expect(response.json().message).toBe('该账号未绑定手机号，请先让对方绑定手机号')
    }
  } finally {
    await prisma.account.update({ where: { id: partnerUser.id }, data: { phone: partnerUser.phone } })
    await prisma.account.update({ where: { id: otherUser.id }, data: { phone: otherUser.phone } })
    await prisma.cooperationPartnerAccountBinding.update({ where: { id: existing.id }, data: { status: 'active' } })
  }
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
  vi.stubEnv('HANDOFF_SERVICES_ENABLED','true')
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_STORE_ID',store.id)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_PARTNER_ID','')
  const legacySubmit = () => app.inject({method:'POST',url:partnerApi,headers:portalHeaders,payload:body})
  const pcRequestId=randomUUID()
  const pcSubmit=()=>app.inject({method:'POST',url:pcApi,headers:adminHeaders,payload:{requestId:pcRequestId,orderType:'external',externalOrderNo:'pc-'+reference,vehicleId:vehicle.id,storeId:store.id,serviceCode:'handover',expectedStartAt:body.expectedStartAt}})
  await prisma.vehicle.update({where:{id:vehicle.id},data:{sourceType:'partner',sourceOwnerId:partner.id}})
  expect((await pcSubmit()).statusCode).toBe(409)
  expect((await legacySubmit()).statusCode).toBe(409)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_PARTNER_ID',partner.id)
  expect((await pcSubmit()).statusCode).toBe(409)
  expect(await prisma.cooperationServiceOrder.count({where:{id:'cs-'+pcRequestId}})).toBe(0)
  expect((await legacySubmit()).statusCode).toBe(409)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_PARTNER_ID','other-pilot-partner')
  await prisma.vehicle.update({where:{id:vehicle.id},data:{sourceType:'self_operated',sourceOwnerId:null}})
  const created = await legacySubmit()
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
  const listPc = (filters: string) => app.inject({ url: pcApi + '?partnerId=' + partner.id + '&' + filters, headers: adminHeaders })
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
    method: 'PATCH', url: pcApi + '/' + data.id, headers: adminHeaders,
    payload: { expectedVersion: 1, expectedStartAt: body.expectedStartAt, expectedEndAt: body.expectedEndAt, remark: '更新交接说明' }
  })
  expect(updated.statusCode, updated.body).toBe(200)
  expect(updated.json().data).toMatchObject({ version: 2, remark: '更新交接说明', ruleId: rule.id, externalOrderNo: body.externalOrderNo })
  const staleUpdate = await app.inject({
    method: 'PATCH', url: pcApi + '/' + data.id, headers: adminHeaders,
    payload: { expectedVersion: 1, expectedStartAt: body.expectedStartAt, expectedEndAt: body.expectedEndAt, remark: '过期更新' }
  })
  expect(staleUpdate.statusCode).toBe(409)
  const assignment = await app.inject({
    method: 'POST', url: pcApi + '/' + data.id + '/confirm-handover', headers: adminHeaders,
    payload: { expectedVersion: 2, signerPhone: partnerUser.phone, assigneePhone: worker.phone, authorizationRef: '测试授权档案', checkedAuthorization: true }
  })
  expect(assignment.statusCode, assignment.body).toBe(200)
  expect(assignment.json().data).toMatchObject({ serviceMode: 'combined', status: 'confirmed' })
  const awaiting = await app.inject({ url: opsApi + '?stage=pickup', headers: scopes.worker })
  expect(awaiting.statusCode, awaiting.body).toBe(200)
  expect(awaiting.json().data.items).toMatchObject([{ id: data.id, externalOrderNo: body.externalOrderNo }])
  const unassigned = await loginHeaders((await makeAccount('staff')).phone)
  expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: unassigned, payload: { storeId: store.id } })).statusCode).toBe(200)
  const performAssignedAction = async (id: string, action: string, payload: object) => {
    const snapshot = () => prisma.cooperationServiceOrder.findUniqueOrThrow({
      where: { id }, include: { tasks: { orderBy: { id: 'asc' }, include: { logs: true } }, parking: true }
    })
    const before = await snapshot()
    expect(before.assigneeId).toBe(worker.id)
    const submit = (headers: typeof scopes.worker) => app.inject({ method: 'POST', url: opsApi + '/' + id + '/' + action, headers, payload })
    const denied = await submit(unassigned)
    expect(denied.statusCode, denied.body).toBe(404)
    expect(denied.json().message).toBe('服务单不存在')
    expect(await snapshot()).toEqual(before)
    return submit(scopes.worker)
  }
  const pickup = await performAssignedAction(data.id, 'handover-actions', {
    requestId: randomUUID(), expectedVersion: 3, action: 'pickup', confirmedOnSite: true
  })
  expect(pickup.statusCode, pickup.body).toBe(200)
  const task = await prisma.fulfillmentTask.findFirstOrThrow({ where: { cooperationServiceId: data.id, taskType: 'cooperation_pickup' } })
  await prisma.account.update({ where: { id: partnerUser.id }, data: { phone: 'wechat_cooperation_placeholder' } })
  try {
    const portal = await app.inject({ url: partnerApi, headers: portalHeaders })
    expect(portal.statusCode, portal.body).toBe(403)
    expect(portal.json().message).toBe('该账号未绑定手机号，请先让对方绑定手机号')
    const direct = await app.inject({ url: '/api/v1/vehicle-acceptances/' + task.id, headers: scopes.partner })
    expect(direct.statusCode, direct.body).toBe(403)
    expect(direct.json().message).toBe('该账号未绑定手机号，请先让对方绑定手机号')
  } finally {
    await prisma.account.update({ where: { id: partnerUser.id }, data: { phone: partnerUser.phone } })
  }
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
  const physicallyReturned = await performAssignedAction(outsideId, 'partner-handover', {
    expectedVersion: 2, confirmedPhysicalHandover: true
  })
  expect(physicallyReturned.statusCode, physicallyReturned.body).toBe(200)
  expect(physicallyReturned.json().data).toMatchObject({ status: 'completed', vehicleId: null })
  expect(await prisma.cooperationServiceOrder.findUnique({ where: { id: outsideId } })).toMatchObject({ handoverAmountCents: config.handoverPairCents })
  expect(await prisma.vehicle.findUnique({ where: { licensePlate: outsideOrder.licensePlate.toUpperCase() } })).toBeNull()

  await prisma.vehicle.update({where:{id:vehicle.id},data:{sourceType:'partner',sourceOwnerId:partner.id}})
  const pcCreated=await pcSubmit()
  expect(pcCreated.statusCode,pcCreated.body).toBe(200)
  expect(pcCreated.json().data.partnerId).toBe(partner.id)
  const otherStore=await prisma.store.findFirstOrThrow({where:{id:{not:store.id},status:'active'}})
  const rental=await prisma.order.create({data:{orderNo:'cut-'+reference.slice(0,16),accountId:partnerUser.id,vehicleId:vehicle.id,pickupStoreId:store.id,returnStoreId:store.id,pickupTime:new Date(body.expectedStartAt),returnTime:new Date(body.expectedEndAt),status:'ready',totalAmount:100,actualAmount:100,contactName:body.contactName,contactPhone:body.contactPhone}})
  const platformRequest=randomUUID()
  const submitPlatform=(orderId=rental.id,requestId=platformRequest)=>app.inject({method:'POST',url:pcApi,headers:adminHeaders,payload:{requestId,orderType:'platform',orderId,vehicleId:vehicle.id,storeId:store.id,serviceCode:'handover',expectedStartAt:body.expectedStartAt}})
  vi.stubEnv('HANDOFF_PLATFORM_PILOT_STORE_ID',store.id)
  vi.stubEnv('HANDOFF_SERVICES_CUTOVER_AT',rental.createdAt.toISOString())
  expect((await submitPlatform()).statusCode).toBe(409)
  expect(await prisma.cooperationServiceOrder.count({where:{id:'cs-'+platformRequest}})).toBe(0)
  await prisma.order.update({where:{id:rental.id},data:{returnStoreId:otherStore.id}})
  const planned=await prisma.handoffServiceOrder.create({data:{source:'platform',platformOrderId:rental.id,vehiclePlate:vehicle.licensePlate!,creatorId:admin.id,requestKey:randomUUID(),requestHash:'a'.repeat(64)}})
  const duplicate=await submitPlatform()
  expect(duplicate.statusCode,duplicate.body).toBe(409)
  expect(duplicate.json().message).toContain('已有取还车服务单')
  expect(await prisma.cooperationServiceOrder.count({where:{orderId:rental.id}})).toBe(0)
  await prisma.handoffServiceOrder.delete({where:{id:planned.id}})
  try {
    await prisma.store.update({where:{id:store.id},data:{ownerPartnerId:partner.id}})
    const nonPilot=await submitPlatform()
    expect(nonPilot.statusCode,nonPilot.body).toBe(200)
    expect(nonPilot.json().data.orderId).toBe(rental.id)
    const historical=await prisma.order.create({data:{orderNo:'old-'+reference.slice(0,16),accountId:partnerUser.id,vehicleId:vehicle.id,pickupStoreId:store.id,returnStoreId:store.id,pickupTime:rental.pickupTime,returnTime:rental.returnTime,status:'ready',totalAmount:100,actualAmount:100,contactName:body.contactName,contactPhone:body.contactPhone,createdAt:new Date(rental.createdAt.getTime()-1000)}})
    const legacy=await submitPlatform(historical.id,randomUUID())
    expect(legacy.statusCode,legacy.body).toBe(200)
    expect(legacy.json().data.orderId).toBe(historical.id)
  } finally { await prisma.store.update({where:{id:store.id},data:{ownerPartnerId:store.ownerPartnerId}}) }
  await prisma.cooperationPartnerAccountBinding.update({ where: { accountId: partnerUser.id }, data: { status: 'inactive' } })
  for (const url of [partnerApi, partnerApi + '/options', partnerApi + '/' + data.id]) {
    expect((await app.inject({ url, headers: portalHeaders })).statusCode).toBe(403)
  }
  expect((await app.inject({ method: 'POST', url: partnerApi, headers: portalHeaders, payload: body })).statusCode).toBe(403)
})
