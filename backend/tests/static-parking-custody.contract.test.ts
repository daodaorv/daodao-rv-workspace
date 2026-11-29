import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { randomUUID } from 'node:crypto'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword } from '../src/lib/auth.js'

let app: Awaited<ReturnType<typeof createApp>>
const key = randomUUID(), ownerId = `owner-${key}`, workerId = `worker-${key}`, nearId = `near-${key}`, farId = `far-${key}`, offId = `off-${key}`, planId = `plan-${key}`
let owner = '', worker = '', admin = '', applicationId = '', vehicleId = '', libraryVehicleId = ''
const api = '/api/v1/hosting/static-parking', pc = '/api/admin/v1/hosting/static-parking', ops = '/api/ops/v1/hosting/static-parking'
const headers = (token: string) => ({ authorization: `Bearer ${token}` })
beforeAll(async () => {
  app = await createApp()
  const manager = await prisma.account.findFirstOrThrow({ where: { phone: '13900000000', userType: 'pc_admin' } })
  admin = app.jwt.sign({ sub: manager.id, phone: manager.phone, userType: 'pc_admin', roles: [] })
  const template = await prisma.store.findFirstOrThrow()
  for (const [id, latitude, outdoor] of [[nearId, 31, true], [farId, 32, true], [offId, 30, false]] as const) {
    await prisma.store.create({ data: { id, cityId: template.cityId, name: id, address: '测试地址', phone: '13800000000', businessHours: '全天', images: [], facilities: [], services: [], status: 'active', latitude, longitude: 121, staticParkingOutdoor: outdoor, staticParkingIndoor: false } })
  }
  for (const [id, userType] of [[ownerId, 'customer'], [workerId, 'mobile_admin']]) await prisma.account.create({ data: { id, phone: id, passwordHash: 'unused', nickname: id, roles: [], userType, balance: 1000000, ...(id === workerId ? { adminStoreId: nearId } : {}) } })
  owner = app.jwt.sign({ sub: ownerId, phone: ownerId, userType: 'customer', roles: [] })
  await prisma.account.update({ where: { id: ownerId }, data: { paymentPasswordHash: await hashPassword('123456') } })
  worker = app.jwt.sign({ sub: workerId, phone: workerId, userType: 'mobile_admin', roles: [] })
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
    licensePlate: '测B12345',
    businessForms: []
  } })
  await prisma.staticParkingPlan.create({ data: { id: planId, code: planId, name: '现场测试季套餐', packageFee: 179400, months: 3, vehicleType: '测试车型', parkingType: 'outdoor', benefits: ['月度清洁'] } })
})
afterAll(async () => {
  const recordIds = (await prisma.staticParkingRecord.findMany({ where: { vehicle: { application: { accountId: ownerId } } }, select: { id: true } })).map(r => r.id)
  await prisma.staticParkingRecordUpdate.deleteMany({ where: { recordId: { in: recordIds } } })
  await prisma.staticParkingRecord.deleteMany({ where: { id: { in: recordIds } } })
  await prisma.staticParkingVehicle.deleteMany({ where: { application: { accountId: ownerId } } })
  await prisma.staticParkingApplication.deleteMany({ where: { accountId: ownerId } })
  await prisma.walletTransaction.deleteMany({ where: { accountId: ownerId } })
  await prisma.walletFundingMovement.deleteMany({ where: { accountId: ownerId } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId: ownerId } })
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: [applicationId, vehicleId, ...recordIds] } } })
  await prisma.account.deleteMany({ where: { id: { in: [ownerId, workerId] } } })
  await prisma.vehicle.deleteMany({ where: { id: libraryVehicleId } })
  await prisma.store.deleteMany({ where: { id: { in: [nearId, farId, offId] } } })
  await prisma.staticParkingPlan.deleteMany({ where: { id: planId } })
  const files = await prisma.fileAsset.findMany({ where: { kind: `static-parking-${applicationId}` } })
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
  const delivery = { planId, storeId: offId, ownerName: '车主', contactPhone: '13800000000', licensePlate: '测B12345', vehicleName: '测试房车' }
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
it('enforces assignment, verified media and paid intake without making a rental vehicle', async () => {
  expect((await app.inject({ url: `${ops}/${applicationId}/records`, headers: headers(worker) })).statusCode).toBe(404)
  const list = () => app.inject({ url: `${ops}/applications`, headers: headers(worker) })
  expect((await list()).statusCode).toBe(403)
  await prisma.account.update({ where: { id: workerId }, data: { roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] } })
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
    const assign = (expectedUpdatedAt: string) => app.inject({ method: 'POST', url: `${ops}/${applicationId}/assign`, headers: headers(worker), payload: { assigneeId: workerId, expectedUpdatedAt } })
    expect((await assign(row.updatedAt)).statusCode).toBe(409)
    const approved = await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: applicationId } })
    const assigned = await assign(approved.updatedAt.toISOString())
    expect(assigned.statusCode, assigned.body).toBe(200)
  } finally {
    await prisma.account.update({ where: { id: workerId }, data: { roles: [] } })
  }
  expect((await list()).statusCode).toBe(403)
  const intake = { vehicleId: libraryVehicleId, licensePlate: '测B12345', vehicleName: '测试房车', mileage: 123, signerName: '车主', description: '车身无新增损伤，水电及设备正常', mediaIds: ['unknown'] }
  expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/intake`, headers: headers(worker), payload: intake })).statusCode).toBe(409)
  await prisma.staticParkingApplication.update({ where: { id: applicationId }, data: { assigneeId: null } })
  const payment = await app.inject({ method: 'POST', url: `${api}/${applicationId}/pay`, headers: headers(owner), payload: { method: 'balance', paymentPassword: '123456' } })
  expect(payment.statusCode, payment.body).toBe(200)
  const unassigned = await app.inject({ method: 'POST', url: `${pc}/${applicationId}/intake`, headers: headers(admin), payload: intake })
  expect(unassigned.statusCode).toBe(409)
  expect(unassigned.json().message).toContain('分派')
  await prisma.staticParkingApplication.update({ where: { id: applicationId }, data: { assigneeId: workerId } })
  await prisma.account.update({ where: { id: workerId }, data: { adminStoreId: farId } })
  const transferred = await app.inject({ method: 'POST', url: `${pc}/${applicationId}/intake`, headers: headers(admin), payload: intake })
  expect(transferred.statusCode).toBe(409)
  expect(transferred.json().message).toContain('调离')
  await prisma.account.update({ where: { id: workerId }, data: { adminStoreId: nearId } })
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
  const result = await app.inject({ method: 'POST', url: `${ops}/${applicationId}/intake`, headers: headers(worker), payload: { ...intake, mediaIds: [image.json().data.id] } })
  expect(result.statusCode).toBe(200)
  vehicleId = result.json().data.id
  expect((await prisma.staticParkingVehicle.findUniqueOrThrow({ where: { id: vehicleId } })).libraryVehicleId).toBe(libraryVehicleId)
  const saved = await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: applicationId } })
  expect(saved.status).toBe('ACTIVE')
  expect(saved.startAt).not.toBeNull()
  expect(saved.endAt!.getTime() - saved.startAt!.getTime()).toBeGreaterThan(170 * 86400000)
  expect((await app.inject({ method: 'POST', url: `${pc}/${applicationId}/intake`, headers: headers(admin), payload: { ...intake, mediaIds: [image.json().data.id] } })).statusCode).toBe(409)
})

it('rejects another business refund at both parking review entries and allows a parking rejection', async () => {
  const payment = await prisma.businessOnlinePayment.create({ data: { paymentNo: randomUUID(), accountId: ownerId, businessType: 'wallet', businessId: ownerId, provider: 'wechat', amount: 100, status: 'paid' } })
  const fixture = { paymentId: payment.id, accountId: ownerId, businessId: applicationId, provider: 'wechat', amount: 100, reason: '退款范围测试' }
  try {
    const wrong = await prisma.businessOnlineRefund.create({ data: { ...fixture, refundNo: randomUUID(), idempotencyKey: randomUUID(), businessType: 'wallet' } })
    const parking = await prisma.businessOnlineRefund.create({ data: { ...fixture, refundNo: randomUUID(), idempotencyKey: randomUUID(), businessType: 'static_parking_renewal' } })
    await prisma.account.update({ where: { id: workerId }, data: { roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] } })
    const review = (base: string, token: string, refundNo: string, secondConfirmText = '确认驳回退款审核') => app.inject({ method: 'PATCH', url: `${base}/refunds/${refundNo}/review`, headers: headers(token), payload: { decision: 'REJECTED', secondConfirmText } })
    expect((await review(pc, admin, wrong.refundNo)).statusCode).toBe(409)
    expect((await review(ops, worker, wrong.refundNo)).statusCode).toBe(409)
    expect((await prisma.businessOnlineRefund.findUniqueOrThrow({ where: { id: wrong.id } })).status).toBe('PENDING_REVIEW')
    expect((await review(ops, worker, parking.refundNo, '')).statusCode).toBe(400)
    const reviewed = await review(ops, worker, parking.refundNo)
    expect(reviewed.statusCode, reviewed.body).toBe(200)
    expect(reviewed.json().data.status).toBe('REJECTED')
  } finally {
    await prisma.account.update({ where: { id: workerId }, data: { roles: [] } })
    await prisma.businessOnlineRefund.deleteMany({ where: { paymentId: payment.id } })
    await prisma.businessOnlinePayment.delete({ where: { id: payment.id } })
  }
})
it('shares maintenance evidence only with the owner and appends incident resolution history', async () => {
  const video = await upload('video/mp4', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)]))
  expect(video.statusCode).toBe(200)
  const maintenance = { kind: 'maintenance', category: 'battery', description: '电瓶检查及充电', occurredAt: new Date().toISOString(), mediaIds: [video.json().data.id] }
  expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/records`, headers: headers(worker), payload: maintenance })).statusCode).toBe(200)
  const incident = await app.inject({ method: 'POST', url: `${pc}/${applicationId}/records`, headers: headers(admin), payload: { ...maintenance, kind: 'incident', category: 'weather', description: '强降雨检查', mediaIds: [] } })
  expect(incident.statusCode).toBe(200)
  const recordId = incident.json().data.id
  for (const status of ['processing', 'resolved']) expect((await app.inject({ method: 'POST', url: `${ops}/${applicationId}/records/${recordId}/updates`, headers: headers(worker), payload: { status, description: status === 'processing' ? '进行防水检查' : '确认无渗漏，处理完成', mediaIds: [] } })).statusCode).toBe(200)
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
  expect((await app.inject({ url: photo, headers: headers(owner) })).statusCode).toBe(403)
  await prisma.account.update({ where: { id: ownerId }, data: { status: 'active' } })
})
function upload(mime: string, buffer: Buffer) {
  const boundary = `boundary-${key}`
  return app.inject({ method: 'POST', url: `${ops}/${applicationId}/media`, headers: { ...headers(worker), 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence"\r\nContent-Type: ${mime}\r\n\r\n`), buffer, Buffer.from(`\r\n--${boundary}--\r\n`)]) })
}

