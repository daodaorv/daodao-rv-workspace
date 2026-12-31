import { hasPlatformStaffPermission } from '../src/routes/admin-helpers.js'
import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { issueTestCustomerToken } from './helpers/customer-session.js'
import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
vi.mock('../src/services/online-payment-gateway.js', async importOriginal => ({
  ...await importOriginal<typeof import('../src/services/online-payment-gateway.js')>(),
  submitOnlineRefund: vi.fn(async () => ({ provider: 'wechat', channelRefundNo: 'test-channel-refund', status: 'PROCESSING' }))
}))
import { randomUUID } from 'node:crypto'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword } from '../src/lib/auth.js'
import { submitOnlineRefund } from '../src/services/online-payment-gateway.js'
import { settleUnifiedBusinessPayment, settleUnifiedBusinessRefund } from '../src/services/unified-business-payment-service.js'

let app: Awaited<ReturnType<typeof createApp>>
const key = randomUUID(), fundsOwnerId = `funds-owner-${key}`, pcWorkerId = `pc-worker-${key}`, ownerId = `owner-${key}`, workerId = `worker-${key}`, nearId = `near-${key}`, farId = `far-${key}`, offId = `off-${key}`, planId = `plan-${key}`
const custodyPlate = '测C' + key.slice(0, 5).toUpperCase()
let owner = '', worker = '', pcWorker = '', admin = '', applicationId = '', vehicleId = '', libraryVehicleId = ''
const api = '/api/v1/hosting/static-parking', pc = '/api/admin/v1/hosting/static-parking', ops = '/api/ops/v1/hosting/static-parking'
const headers = (token: string) => ({ authorization: `Bearer ${token}` })
async function staffToken(id: string, phone: string, currentStoreId: string | null) {
  const session = await prisma.session.create({ data: { accountId: id, currentStoreId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 600000) } })
  return app.jwt.sign({ sub: id, phone, sessionId: session.id, userType: 'staff', roles: [] })
}
async function expectParkingDenied(request: () => PromiseLike<{ statusCode: number }>) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: workerId } })
  const state = async () => ({
    application: await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: applicationId } }),
    records: await prisma.staticParkingRecord.findMany({ where: { vehicle: { applicationId } }, include: { updates: true }, orderBy: { id: 'asc' } }),
    assets: await prisma.fileAsset.count({ where: { uploadedBy: workerId } }),
    objects: memoryOss.keys(),
    audits: await prisma.adminAuditLog.count({ where: { actorId: workerId, action: { not: 'system.permission.denied' } } })
  })
  try {
    await prisma.account.update({ where: { id: workerId }, data: { roles: [] } })
    const before = await state()
    expect((await request()).statusCode).toBe(403)
    expect(await state()).toEqual(before)
  } finally {
    await prisma.account.update({ where: { id: workerId }, data: { roles: account.roles ?? [] } })
  }
}
beforeAll(async () => {
  app = await createApp()
  await assertIsolatedContractApp(app)
  const manager = await prisma.account.findFirstOrThrow({ where: { phone: '13900000000', userType: 'staff', staffScope: 'headquarters' } })
  admin = await staffToken(manager.id, manager.phone, null)
  const template = await prisma.store.findFirstOrThrow()
  for (const [id, latitude, outdoor] of [[nearId, 31, true], [farId, 32, true], [offId, 30, false]] as const) {
    await prisma.store.create({ data: { id, cityId: template.cityId, name: id, address: '测试地址', phone: '13800000000', businessHours: '全天', images: [], facilities: [], services: [], status: 'active', latitude, longitude: 121, staticParkingOutdoor: outdoor, staticParkingIndoor: false } })
  }
  for (const [id, userType] of [[ownerId, 'customer'], [workerId, 'staff']]) await prisma.account.create({ data: { id, phone: id, passwordHash: 'unused', nickname: id, roles: [], userType, balance: 1000000, ...(id === workerId ? { roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }], staffScope: 'store', staffStores: { create: [{ storeId: nearId }, { storeId: farId }] } } : {}) } })
  owner = await issueTestCustomerToken(app, ownerId)
  await prisma.account.update({ where: { id: ownerId }, data: { paymentPasswordHash: await hashPassword('123456') } })
  worker = await staffToken(workerId, workerId, nearId)
  await prisma.account.create({ data: { id: pcWorkerId, phone: pcWorkerId, passwordHash: 'unused', nickname: '门店验车员工', roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }], userType: 'staff', staffScope: 'store', staffStores: { create: [{ storeId: nearId }, { storeId: farId }] } } })
  pcWorker = await staffToken(pcWorkerId, pcWorkerId, nearId)
  libraryVehicleId = `static-library-${key}`
  await prisma.vehicle.create({ data: {
    id: libraryVehicleId,
    storeId: nearId,
    name: '测试房车',
    brand: '测试品牌',
    model: '测试车型',
    vehicleType: 'rv',
    status: 'available',
    seats: 4,
    beds: 2,
    transmission: 'automatic',
    fuelType: 'diesel',
    image: '',
    images: [],
    features: [],
    parameters: {},
    dimensions: {},
    tags: [],
    licensePlate: custodyPlate,
    businessForms: []
  } })
  await prisma.staticParkingPlan.create({ data: { id: planId, code: planId, name: '现场测试季套餐', packageFee: 179400, months: 3, vehicleType: '测试车型', parkingType: 'outdoor', benefits: ['月度清洁'] } })
})
afterAll(async () => {
  const recordIds = (await prisma.staticParkingRecord.findMany({ where: { vehicle: { application: { accountId: ownerId } } }, select: { id: true } })).map(r => r.id)
  await prisma.staticParkingRecordUpdate.deleteMany({ where: { recordId: { in: recordIds } } })
  await prisma.staticParkingRecord.deleteMany({ where: { id: { in: recordIds } } })
  await prisma.staticParkingVehicle.deleteMany({ where: { application: { accountId: ownerId } } })
  await prisma.staticParkingApplication.deleteMany({ where: { accountId: { in: [ownerId, fundsOwnerId] } } })
  await prisma.financialPostingLedger.deleteMany({ where: { accountId: { in: [ownerId, fundsOwnerId] } } })
  await prisma.businessOnlineRefund.deleteMany({ where: { accountId: { in: [ownerId, fundsOwnerId] } } })
  await prisma.businessOnlinePayment.deleteMany({ where: { accountId: { in: [ownerId, fundsOwnerId] } } })
  await prisma.notificationMessage.deleteMany({ where: { storeId: { in: [nearId, farId, offId] } } })
  await prisma.walletTransaction.deleteMany({ where: { accountId: { in: [ownerId, fundsOwnerId] } } })
  await prisma.walletFundingMovement.deleteMany({ where: { accountId: { in: [ownerId, fundsOwnerId] } } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId: { in: [ownerId, fundsOwnerId] } } })
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: [applicationId, vehicleId, ...recordIds] } } })
  await prisma.account.deleteMany({ where: { id: { in: [ownerId, workerId, fundsOwnerId, pcWorkerId] } } })
  await prisma.vehicle.deleteMany({ where: { id: libraryVehicleId } })
  await prisma.store.deleteMany({ where: { id: { in: [nearId, farId, offId] } } })
  await prisma.staticParkingPlan.deleteMany({ where: { id: planId } })
  const files = await prisma.fileAsset.findMany({ where: { kind: { startsWith: 'static-parking-' }, uploadedBy: workerId } })
  for (const f of files) if (f.objectKey) await memoryOss.delete(f.objectKey)
  await prisma.fileAsset.deleteMany({ where: { id: { in: files.map(f => f.id) } } })
  await app.close()
})
it('recommends only capable active stores and rejects incomplete location or unsupported delivery', async () => {
  const response = await app.inject({ url: `${api}/stores?parkingType=outdoor&latitude=31&longitude=121` })
  expect(response.statusCode).toBe(200)
  const list = response.json().data as { id: string; distanceKm: number }[]
  expect(list.find(s => s.id === nearId)?.distanceKm).toBe(0)
  expect(list.findIndex(s => s.id === nearId)).toBeLessThan(list.findIndex(s => s.id === farId))
  expect(list.some(s => s.id === offId)).toBe(false)
  const indoorStores = async () => (await app.inject({ url: `${api}/stores?parkingType=indoor` })).json().data as { id: string }[]
  const configure = (token: string, indoor: boolean) => app.inject({
    method: 'PUT', url: `${pc}/stores/${nearId}`, headers: headers(token),
    payload: { staticParkingOutdoor: true, staticParkingIndoor: indoor }
  })
  expect(await indoorStores()).not.toContainEqual(expect.objectContaining({ id: nearId }))
  expect((await configure(owner, true)).statusCode).toBe(403)
  expect((await configure(admin, true)).statusCode).toBe(200)
  expect(await indoorStores()).toContainEqual(expect.objectContaining({ id: nearId }))
  expect((await configure(admin, false)).statusCode).toBe(200)
  expect((await app.inject({ url: `${api}/stores?parkingType=outdoor&latitude=31` })).statusCode).toBe(400)
  const delivery = { planId, storeId: offId, ownerName: '车主', contactPhone: '13800000000', licensePlate: custodyPlate, vehicleName: '测试房车' }
  expect((await app.inject({ method: 'POST', url: `${api}/apply`, headers: headers(owner), payload: delivery })).statusCode).toBe(400)
  const applied = await app.inject({ method: 'POST', url: `${api}/apply`, headers: headers(owner), payload: { ...delivery, storeId: nearId } })
  expect(applied.statusCode).toBe(200)
  applicationId = applied.json().data.id
  expect(await prisma.staticParkingVehicle.count({ where: { applicationId } })).toBe(0)
  const another = await app.inject({ method: 'POST', url: `${api}/apply`, headers: headers(owner), payload: { ...delivery, storeId: nearId } })
  expect(another.statusCode, another.body).toBe(200)
  const rejectedId = another.json().data.id
  const review = (decision: string) => app.inject({ method: 'POST', url: `${pc}/${rejectedId}/review`, headers: headers(admin), payload: { decision } })
  expect((await review('REJECTED')).statusCode).toBe(200)
  expect((await review('APPROVED')).statusCode).toBe(409)
  expect(await prisma.staticParkingApplication.findUnique({ where: { id: rejectedId }, include: { vehicle: true, payments: true } }))
    .toMatchObject({ status: 'REJECTED', paymentStatus: 'UNPAID', vehicle: null, payments: [] })
})
it('allows actual in-scope operators without assignment and enforces paid status, verified media and rental restrictions', async () => {
  expect((await app.inject({ url: `${ops}/workbench`, headers: headers(worker) })).json().data).not.toContainEqual(expect.objectContaining({ id: applicationId }))
  const list = () => app.inject({ url: `${ops}/applications`, headers: headers(worker) })
  expect((await list()).statusCode).toBe(403)
  await prisma.account.update({ where: { id: workerId }, data: { staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] } })
  try {
    const response = await list()
    expect(response.statusCode, response.body).toBe(200)
    const row = response.json().data.find((item: { id: string }) => item.id === applicationId)
    const results = await Promise.all([
      app.inject({ method: 'POST', url: `${pc}/${applicationId}/review`, headers: headers(admin), payload: { decision: 'APPROVED' } }),
      app.inject({ method: 'POST', url: `${ops}/${applicationId}/review`, headers: headers(worker), payload: { decision: 'APPROVED', expectedUpdatedAt: row.updatedAt } })
    ])
    expect(results.map(result => result.statusCode).sort(), results.map(result => result.body).join('\n')).toEqual([200, 409])
    expect(await prisma.staticParkingReview.count({ where: { applicationId } })).toBe(1)
    const retiredAssignment = await app.inject({ method: 'POST', url: `${ops}/${applicationId}/assign`, headers: headers(worker), payload: { assigneeId: workerId } })
    expect(retiredAssignment.statusCode).toBe(404)
  } finally {
    await prisma.account.update({ where: { id: workerId }, data: { staffScope: 'store', roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }] } })
  }
  expect((await list()).statusCode).toBe(403)
  const intake = { vehicleId: libraryVehicleId, licensePlate: custodyPlate, vehicleName: '测试房车', mileage: 123, signerName: '车主', description: '车身无新增损伤，水电及设备正常', mediaIds: ['unknown'] }
  expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/intake`, headers: headers(worker), payload: intake })).statusCode).toBe(409)
  await prisma.staticParkingApplication.update({ where: { id: applicationId }, data: { assigneeId: null } })
  const payment = await app.inject({ method: 'POST', url: `${api}/${applicationId}/pay`, headers: headers(owner), payload: { method: 'balance', paymentPassword: '123456' } })
  expect(payment.statusCode, payment.body).toBe(200)
  expect(await prisma.notificationMessage.count({ where: { storeId: nearId, type: 'static_parking_paid', metadata: { path: '$.applicationId', equals: applicationId } } })).toBe(1)
  const notices = await app.inject({ url: '/api/ops/v1/handoff-notifications', headers: headers(worker) })
  expect(notices.statusCode, notices.body).toBe(200)
  const notificationApplicationNo = (await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: applicationId } })).applicationNo
  expect(notices.json().data.items).toContainEqual(expect.objectContaining({
    metadata: expect.objectContaining({ applicationId }), content: expect.stringContaining(notificationApplicationNo)
  }))
  const pcTasks = await app.inject({ url: `${pc}/workbench`, headers: headers(pcWorker) })
  expect(pcTasks.statusCode, pcTasks.body).toBe(200)
  expect(pcTasks.json().data).toContainEqual(expect.objectContaining({ id: applicationId }))
  expect((await app.inject({ url: `${pc}/plans`, headers: headers(pcWorker) })).statusCode).toBe(403)
  const pcCandidates = await app.inject({ url: `${pc}/workbench/vehicles?applicationId=${applicationId}`, headers: headers(pcWorker) })
  expect(pcCandidates.statusCode, pcCandidates.body).toBe(200)
  expect(pcCandidates.json().data).toContainEqual(expect.objectContaining({ id: libraryVehicleId }))
  const invalidMedia = await app.inject({ method: 'POST', url: `${pc}/${applicationId}/intake`, headers: headers(pcWorker), payload: intake })
  expect(invalidMedia.statusCode).toBe(400)
  await prisma.session.updateMany({ where: { accountId: pcWorkerId }, data: { currentStoreId: farId } })
  expect((await app.inject({ method: 'POST', url: `${pc}/${applicationId}/intake`, headers: headers(pcWorker), payload: intake })).statusCode).toBe(404)
  await prisma.session.updateMany({ where: { accountId: workerId }, data: { currentStoreId: farId } })
  expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/intake`, headers: headers(worker), payload: intake })).statusCode).toBe(404)
  await prisma.session.updateMany({ where: { accountId: workerId }, data: { currentStoreId: nearId } })
  await prisma.account.update({ where: { id: workerId }, data: { status: 'disabled' } })
  expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/intake`, headers: headers(worker), payload: intake })).statusCode).toBe(401)
  await prisma.account.update({ where: { id: workerId }, data: { status: 'active' } })
  expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/intake`, headers: headers(worker), payload: intake })).statusCode).toBe(400)
  expect((await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: applicationId } })).status).toBe('APPROVED')
  const image = await upload('image/png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64'))
  expect(image.statusCode).toBe(200)
  const fake = await upload('image/png', Buffer.from('<html>not an image</html>'))
  expect(fake.statusCode).toBe(400)
  const prepaidRenewal = await app.inject({ method: 'POST', url: `${api}/${applicationId}/renew`, headers: { ...headers(owner), 'idempotency-key': `before-intake-${key}` }, payload: { months: 3, confirmedAmount: 179400, method: 'balance', paymentPassword: '123456' } })
  expect(prepaidRenewal.statusCode).toBe(200)
  const submitIntake = () => app.inject({ method: 'POST', url: `${ops}/${applicationId}/intake`, headers: headers(worker), payload: { ...intake, mediaIds: [image.json().data.id] } })
  await prisma.vehicle.update({ where: { id: libraryVehicleId }, data: { status: 'retired' } })
  expect((await submitIntake()).statusCode).toBe(409)
  await prisma.vehicle.update({ where: { id: libraryVehicleId }, data: { status: 'available', businessForms: ['rental'] } })
  expect((await submitIntake()).statusCode).toBe(409)
  expect(await prisma.staticParkingVehicle.count({ where: { applicationId } })).toBe(0)
  await prisma.vehicle.update({ where: { id: libraryVehicleId }, data: { businessForms: [] } })
  await prisma.account.update({ where: { id: workerId }, data: { staffScope: 'headquarters' } })
  const candidates = () => app.inject({ url: `${ops}/workbench/vehicles?applicationId=${applicationId}`, headers: headers(worker) })
  await expectParkingDenied(candidates)
  const vehicles = await candidates()
  expect(vehicles.statusCode, vehicles.body).toBe(200)
  expect(vehicles.json().data).toContainEqual(expect.objectContaining({ id: libraryVehicleId }))
  const officeIntake = await submitIntake()
  expect(officeIntake.statusCode, officeIntake.body).toBe(403)
  await prisma.account.update({ where: { id: workerId }, data: { staffScope: 'store' } })
  const result = await submitIntake()
  expect(result.statusCode, result.body).toBe(200)
  expect(result.json().data.inspectorId).toBe(workerId)
  expect((await app.inject({ method: 'POST', url: `${api}/${applicationId}/cancel`, headers: headers(owner) })).statusCode).toBe(409)
  vehicleId = result.json().data.id
  expect((await prisma.staticParkingVehicle.findUniqueOrThrow({ where: { id: vehicleId } })).libraryVehicleId).toBe(libraryVehicleId)
  const saved = await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: applicationId } })
  expect(saved.status).toBe('ACTIVE')
  expect(saved.startAt).not.toBeNull()
  expect(saved.endAt!.getTime() - saved.startAt!.getTime()).toBeGreaterThan(170 * 86400000)
  expect((await app.inject({ method: 'POST', url: `${pc}/${applicationId}/intake`, headers: headers(admin), payload: { ...intake, mediaIds: [image.json().data.id] } })).statusCode).toBe(409)

  const another = await parkingApplication('APPROVED')
  await prisma.staticParkingApplication.update({ where: { id: another.id }, data: { paymentStatus: 'PAID' } })
  const anotherImage = await upload('image/png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64'), another.id)
  expect(anotherImage.statusCode, anotherImage.body).toBe(200)
  const occupied = await app.inject({
    method: 'POST', url: `${ops}/${another.id}/intake`, headers: headers(worker), payload: { ...intake, mediaIds: [anotherImage.json().data.id] }
  })
  expect(occupied.statusCode, occupied.body).toBe(409)
  expect(occupied.json().message).toContain('已有在场托管记录')
  expect(await prisma.staticParkingVehicle.count({ where: { libraryVehicleId, status: 'parked' } })).toBe(1)
})

it('rejects another business refund at both parking review entries and allows a parking rejection', async () => {
  const payment = await prisma.businessOnlinePayment.create({ data: { paymentNo: randomUUID(), accountId: ownerId, businessType: 'wallet', businessId: ownerId, provider: 'wechat', amount: 100, status: 'paid' } })
  const fixture = { paymentId: payment.id, accountId: ownerId, businessId: applicationId, provider: 'wechat', amount: 100, reason: '退款范围测试' }
  try {
    const wrong = await prisma.businessOnlineRefund.create({ data: { ...fixture, refundNo: randomUUID(), idempotencyKey: randomUUID(), businessType: 'wallet' } })
    const parking = await prisma.businessOnlineRefund.create({ data: { ...fixture, refundNo: randomUUID(), idempotencyKey: randomUUID(), businessType: 'static_parking_renewal' } })
    await prisma.account.update({ where: { id: workerId }, data: { staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] } })
    const review = (base: string, token: string, refundNo: string, secondConfirmText = '确认驳回退款审核') => app.inject({ method: 'PATCH', url: `${base}/refunds/${refundNo}/review`, headers: headers(token), payload: { decision: 'REJECTED', secondConfirmText } })
    expect((await review(pc, admin, wrong.refundNo)).statusCode).toBe(409)
    expect((await review(ops, worker, wrong.refundNo)).statusCode).toBe(409)
    expect((await prisma.businessOnlineRefund.findUniqueOrThrow({ where: { id: wrong.id } })).status).toBe('PENDING_REVIEW')
    expect((await review(ops, worker, parking.refundNo, '')).statusCode).toBe(400)
    const refundState = async () => ({
      refund: await prisma.businessOnlineRefund.findUniqueOrThrow({ where: { id: parking.id } }),
      payment: await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { id: payment.id } }),
      submissions: vi.mocked(submitOnlineRefund).mock.calls.length
    })
    for (const permission of ['hosting.operations.manage', 'finance.refunds.review']) {
      const role = { id: 9881, code: 'parking_review_contract', name: '单项审批测试', type: 'admin' }
      await prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, roleType: role.type, permissions: [permission] } })
      try {
        await prisma.account.update({ where: { id: workerId }, data: { roles: [role] } })
        expect(await hasPlatformStaffPermission(prisma, workerId, permission)).toBe(true)
        const missing = permission === 'hosting.operations.manage' ? 'finance.refunds.review' : 'hosting.operations.manage'
        expect(await hasPlatformStaffPermission(prisma, workerId, missing)).toBe(false)
        const before = await refundState()
        expect(before.refund.status).toBe('PENDING_REVIEW')
        expect((await review(ops, worker, parking.refundNo)).statusCode).toBe(403)
        expect(await refundState()).toEqual(before)
      } finally {
        await prisma.adminRolePermission.delete({ where: { roleCode: role.code } })
      }
    }
    await prisma.account.update({ where: { id: workerId }, data: { roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] } })
    const reviewed = await review(ops, worker, parking.refundNo)
    expect(reviewed.statusCode, reviewed.body).toBe(200)
    expect(reviewed.json().data.status).toBe('REJECTED')
  } finally {
    await prisma.account.update({ where: { id: workerId }, data: { staffScope: 'store', roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }] } })
    await prisma.businessOnlineRefund.deleteMany({ where: { paymentId: payment.id } })
    await prisma.businessOnlinePayment.delete({ where: { id: payment.id } })
  }
})
it('shares maintenance evidence only with the owner and appends incident resolution history', async () => {
  const uploadVideo = () => upload('video/mp4', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)]))
  await expectParkingDenied(uploadVideo)
  const video = await uploadVideo()
  expect(video.statusCode).toBe(200)
  expect(video.json().data.id).toBeTruthy()
  const maintenance = { kind: 'maintenance', category: 'battery', description: '电瓶检查及充电', occurredAt: new Date().toISOString(), mediaIds: [video.json().data.id] }
  const addRecord = () => app.inject({ method: 'POST', url: `${ops}/${applicationId}/records`, headers: headers(worker), payload: maintenance })
  await expectParkingDenied(addRecord)
  const saved = await addRecord()
  expect(saved.statusCode).toBe(200)
  expect(await prisma.staticParkingRecord.findUniqueOrThrow({ where: { id: saved.json().data.id } })).toMatchObject({ vehicleId, authorId: workerId, kind: 'maintenance', description: maintenance.description })
  const incident = await app.inject({ method: 'POST', url: `${pc}/${applicationId}/records`, headers: headers(admin), payload: { ...maintenance, kind: 'incident', category: 'weather', description: '强降雨检查', mediaIds: [] } })
  expect(incident.statusCode).toBe(200)
  const recordId = incident.json().data.id
  for (const status of ['processing', 'resolved']) {
    const update = () => app.inject({ method: 'POST', url: `${ops}/${applicationId}/records/${recordId}/updates`, headers: headers(worker), payload: { status, description: status === 'processing' ? '进行防水检查' : '确认无渗漏，处理完成', mediaIds: [] } })
    await expectParkingDenied(update)
    expect((await update()).statusCode).toBe(200)
    expect((await prisma.staticParkingRecord.findUniqueOrThrow({ where: { id: recordId } })).status).toBe(status)
  }
  expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/records/${recordId}/updates`, headers: headers(worker), payload: { status: 'processing', description: '再次处理' } })).statusCode).toBe(409)
  expect((await app.inject({ url: `${api}/vehicles/${vehicleId}/records`, headers: headers(worker) })).statusCode).toBe(404)
  const timeline = await app.inject({ url: `${api}/vehicles/${vehicleId}/records`, headers: headers(owner) })
  expect(timeline.statusCode).toBe(200)
  const entries = timeline.json().data
  expect(entries.find((r: {id:string}) => r.id === recordId).updates).toHaveLength(2)
  expect(entries.find((r: {kind:string}) => r.kind === 'maintenance').media[0].type).toBe('video')
  const image = entries.find((r: {kind:string}) => r.kind === 'intake').media[0]
  expect(image.type).toBe('image')
  const photo = `/api/v1/media-assets/${image.assetId}/content`
  const downloaded = await app.inject({ url: photo, headers: headers(owner) })
  expect(downloaded.statusCode, downloaded.body).toBe(200)
  expect(downloaded.headers['cache-control']).toBe('private, no-store')
  expect(downloaded.headers['content-type']).toContain('image/png')
  expect((await app.inject({ url: photo, headers: headers(worker) })).statusCode).toBe(403)
  expect((await app.inject({ url: photo })).statusCode).toBe(401)
  await prisma.account.update({ where: { id: ownerId }, data: { status: 'disabled' } })
  try {
    expect((await app.inject({ url: photo, headers: headers(owner) })).statusCode).toBe(401)
  } finally {
    await prisma.account.update({ where: { id: ownerId }, data: { status: 'active' } })
  }
})
function upload(mime: string, buffer: Buffer, targetApplicationId = applicationId) {
  const boundary = `boundary-${key}`
  return app.inject({ method: 'POST', url: `${ops}/${targetApplicationId}/media`, headers: { ...headers(worker), 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence"\r\nContent-Type: ${mime}\r\n\r\n`), buffer, Buffer.from(`\r\n--${boundary}--\r\n`)]) })
}



async function parkingApplication(status = 'PENDING_REVIEW', accountId = ownerId) {
  return prisma.staticParkingApplication.create({
    data: {
      id: randomUUID(), applicationNo: randomUUID(), accountId, planId, months: 3, totalFee: 179400, status,
      storeId: nearId, ownerName: '测试车主', contactPhone: '13800000000', licensePlate: custodyPlate, vehicleName: '测试房车'
    }
  })
}

it('allows the owner and management to edit delivery only before payment, with owner scoping and stale-write rejection', async () => {
  const row = await parkingApplication('APPROVED')
  const delivery = { storeId: farId, ownerName: '调整车主', contactPhone: '13900000000', licensePlate: '测B54321', vehicleName: '调整房车' }
  const modify = (base: string, token: string, expectedUpdatedAt: string) => app.inject({
    method: 'PUT', url: `${base}/${row.id}/delivery`, headers: headers(token), payload: { ...delivery, expectedUpdatedAt }
  })
  expect((await modify(api, worker, row.updatedAt.toISOString())).statusCode).toBe(404)
  const saved = await modify(api, owner, row.updatedAt.toISOString())
  expect(saved.statusCode, saved.body).toBe(200)
  expect(saved.json().data).toMatchObject(delivery)
  expect((await modify(pc, admin, row.updatedAt.toISOString())).statusCode).toBe(409)
  const adminSaved = await modify(pc, admin, saved.json().data.updatedAt)
  expect(adminSaved.statusCode, adminSaved.body).toBe(200)
  const balance = await app.inject({
    method: 'POST', url: `${api}/${row.id}/pay`, headers: headers(owner), payload: { method: 'balance', paymentPassword: '123456' }
  })
  expect(balance.statusCode, balance.body).toBe(200)
  for (const [base, token] of [[api, owner], [pc, admin]]) {
    expect((await modify(base, token, balance.json().data.updatedAt)).statusCode).toBe(409)
  }
})

it('closes unpaid applications and atomically restores all paid wallet funds once, including prepaid renewals', async () => {
  const unpaid = await parkingApplication()
  const balance = () => prisma.account.findUniqueOrThrow({ where: { id: ownerId }, select: { balance: true } })
  const initial = await balance()
  const cancel = (id: string, token = owner, payload = {}) => app.inject({
    method: 'POST', url: `${api}/${id}/cancel`, headers: headers(token), payload
  })
  expect((await cancel(unpaid.id, worker)).statusCode).toBe(404)
  expect((await cancel(unpaid.id)).json().data).toMatchObject({ status: 'CANCELLED', paymentStatus: 'UNPAID', refundStatus: 'NONE' })
  expect(await balance()).toEqual(initial)

  const paid = await parkingApplication('APPROVED')
  const first = await app.inject({
    method: 'POST', url: `${api}/${paid.id}/pay`, headers: headers(owner), payload: { method: 'balance', paymentPassword: '123456' }
  })
  expect(first.statusCode, first.body).toBe(200)
  const renewed = await app.inject({
    method: 'POST', url: `${api}/${paid.id}/renew`,
    headers: { ...headers(owner), 'idempotency-key': randomUUID() },
    payload: { method: 'balance', months: 3, confirmedAmount: 179400, paymentPassword: '123456' }
  })
  expect(renewed.statusCode, renewed.body).toBe(200)
  expect((await balance()).balance).toBe(initial.balance - 358800)
  expect((await cancel(paid.id, owner, { amount: 100 })).statusCode).toBe(400)
  const cancelled = await Promise.all([cancel(paid.id), cancel(paid.id)])
  for (const result of cancelled) {
    expect(result.statusCode, result.body).toBe(200)
    expect(result.json().data).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED', refundStatus: 'COMPLETED' })
  }
  expect(await balance()).toEqual(initial)
  const credited = await prisma.walletTransaction.aggregate({
    where: { accountId: ownerId, relatedType: 'static_parking_before_intake' }, _sum: { amount: true }, _count: true
  })
  expect(credited).toMatchObject({ _sum: { amount: 358800 }, _count: 2 })
})

it.each([false, true])('automatically refunds the full confirmed gateway payment, payment notice after cancellation: %s', async late => {
  const row = await parkingApplication('APPROVED')
  const paymentNo = randomUUID()
  const payment = await prisma.businessOnlinePayment.create({ data: {
    paymentNo, businessType: 'static_parking', businessId: row.id, accountId: ownerId, provider: 'wechat',
    amount: row.totalFee, status: 'pending', paymentParams: { appId: 'test-app', merchantId: 'test-merchant', payerId: ownerId }
  } })
  const notice = {
    provider: 'wechat' as const, paymentNo, transactionId: randomUUID(), amount: row.totalFee, appId: 'test-app', merchantId: 'test-merchant',
    payerId: ownerId, paidAt: new Date()
  }
  if (!late) expect(await settleUnifiedBusinessPayment(notice)).toBe(true)
  const cancelled = await app.inject({ method: 'POST', url: `${api}/${row.id}/cancel`, headers: headers(owner) })
  expect(cancelled.statusCode, cancelled.body).toBe(200)
  expect(cancelled.json().data).toMatchObject({ status: 'CANCELLED', refundStatus: late ? 'NONE' : 'PROCESSING' })
  if (late) expect(await settleUnifiedBusinessPayment(notice)).toBe(true)
  const refunds = await prisma.businessOnlineRefund.findMany({ where: { paymentId: payment.id } })
  expect(refunds).toEqual([expect.objectContaining({ amount: row.totalFee, status: 'PROCESSING', reviewedById: null })])
  const [refund] = refunds
  expect(submitOnlineRefund).toHaveBeenCalledWith(expect.objectContaining({
    provider: 'wechat', refundNo: refund.refundNo, paymentNo, amount: row.totalFee, totalAmount: row.totalFee
  }))
  const refundNotice = { ...notice, refundNo: refund.refundNo, channelRefundNo: 'test-channel-refund', status: 'SUCCESS' as const }
  expect(await settleUnifiedBusinessRefund(refundNotice)).toBe(true)
  expect(await settleUnifiedBusinessRefund(refundNotice)).toBe(true)
  expect(await prisma.staticParkingApplication.findUnique({ where: { id: row.id } })).toMatchObject({
    status: 'REFUNDED', paymentStatus: 'REFUNDED', refundStatus: 'COMPLETED'
  })
  expect(await prisma.notificationMessage.count({ where: { storeId: nearId, type: 'static_parking_paid', metadata: { path: '$.applicationId', equals: row.id } } })).toBe(late ? 0 : 1)
})


it('returns the exact wallet rights to the original principal and commission lots', async () => {
  await prisma.account.create({ data: {
    id: fundsOwnerId, phone: fundsOwnerId, userType: 'customer', roles: [], balance: 179400,
    nickname: '资金凭证测试', passwordHash: 'unused', paymentPasswordHash: await hashPassword('123456')
  } })
  const token = await issueTestCustomerToken(app, fundsOwnerId)
  const principal = await prisma.walletFundingLot.create({ data: {
    accountId: fundsOwnerId, sourceType: 'wallet_recharge', sourceId: randomUUID(), fundingType: 'recharge_principal',
    originalAmount: 130400, remainingAmount: 130400, refundableAmount: 100000
  } })
  const commission = await prisma.walletFundingLot.create({ data: {
    accountId: fundsOwnerId, sourceType: 'test_commission', sourceId: randomUUID(), fundingType: 'commission',
    originalAmount: 49000, remainingAmount: 49000, withdrawableAmount: 7000
  } })
  const row = await parkingApplication('APPROVED', fundsOwnerId)
  const pay = await app.inject({ method: 'POST', url: `${api}/${row.id}/pay`, headers: headers(token), payload: { method: 'balance', paymentPassword: '123456' } })
  expect(pay.statusCode, pay.body).toBe(200)
  const cancellation = await app.inject({ method: 'POST', url: `${api}/${row.id}/cancel`, headers: headers(token) })
  expect(cancellation.statusCode, cancellation.body).toBe(200)
  expect(await prisma.walletFundingLot.findUnique({ where: { id: principal.id } })).toMatchObject({
    sourceId: principal.sourceId, remainingAmount: 130400, consumedAmount: 0, refundableAmount: 100000, withdrawableAmount: 0
  })
  expect(await prisma.walletFundingLot.findUnique({ where: { id: commission.id } })).toMatchObject({
    sourceId: commission.sourceId, remainingAmount: 49000, consumedAmount: 0, withdrawableAmount: 7000, refundableAmount: 0
  })
})
