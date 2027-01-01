import { createHash, randomInt, randomUUID } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { acceptanceMediaKind } from '../src/services/acceptance-media.js'
import { acceptanceContentHash, emptyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const worker = `worker${key}`, applicant = `owner${key}`, reviewer = `review${key}`, customer = `buyer${key}`
const actors = [worker, applicant, reviewer], ids = [...actors, customer]
const pickup = `pick${key}`, back = `back${key}`, entry = `entry${key}`, tasks = [pickup, back, entry]
const photo = `photo${key}`, baseline = `base${key}`, plate = `沪${key.slice(0, 7).toUpperCase()}`
const requestRight = 'rental.handoff.delegation.request', reviewRight = 'rental.handoff.delegation.review'
const operate = 'rental.handoff.operate', dispatch = 'fulfillment.dispatch', custody = 'hosting.parking.intake'
const platformDenied = '当前账号没有平台操作权限', actionDenied = 'admin action permission required'
const hidden = '未找到可验收的订单执行节点', unsigned = '请使用本人已获复核通过的代办申请'
const tokens = new Map<string, string>()
const internal: string[] = []
let app: Awaited<ReturnType<typeof createApp>>
let verified = false
let store: string, other: string, png: Buffer

function grant(roleCode: string, ...permissions: string[]) {
  return db.adminRolePermission.update({ where: { roleCode }, data: { permissions } })
}

async function switchStore(storeId: string) {
  const response = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${tokens.get(worker)}` }, payload: { storeId } })
  expect(response.statusCode, response.body).toBe(200)
  expect(response.json().data.currentStoreId).toBe(storeId)
}

async function asset(id: string, kind: string, objectKey: string) {
  await memoryOss.put(objectKey, png)
  await db.fileAsset.create({ data: { id, kind, objectKey, storageProvider: 'oss', path: objectKey, url: '', filename: 'test.png', mimeType: 'image/png', size: png.length, uploadedBy: worker } })
}

async function accounts() {
  const password = 'Owner21-Test!', passwordHash = await hashPassword(password)
  for (const [index, id] of actors.entries()) {
    const role = { id: 981 + index, code: id, name: `任务归属${index}`, type: 'admin' }
    const phone = `139${randomInt(10000000, 100000000)}`
    await db.adminRolePermission.create({ data: { roleCode: id, roleName: role.name, roleType: role.type, permissions: [id === worker ? operate : requestRight] } })
    await db.account.create({ data: { id, phone, passwordHash, nickname: role.name, userType: 'staff', roles: [role],
      staffScope: id === worker ? 'store' : 'headquarters', ...(id === worker ? { staffStores: { create: [store, other].map(storeId => ({ storeId })) } } : {}) } })
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password } })
    expect(login.statusCode, login.body).toBe(200)
    expect(login.json().data.token).toBeTruthy()
    tokens.set(id, login.json().data.token)
  }
  const phone = `138${randomInt(10000000, 100000000)}`
  await db.account.create({ data: { id: customer, phone, passwordHash, nickname: '租客', userType: 'customer', roles: [] } })
  const vehicle = await db.vehicle.findFirstOrThrow()
  await db.order.create({ data: { id: key, orderNo: key, accountId: customer, vehicleId: vehicle.id, pickupStoreId: store, returnStoreId: store,
    pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), totalAmount: 100, actualAmount: 100, status: 'confirmed', contactName: '租客', contactPhone: phone } })
  await db.fulfillmentTask.createMany({ data: [pickup, back].map(id => ({ id, taskNo: id, orderId: key, taskType: id === pickup ? 'pickup' : 'return', status: 'accepted', assigneeId: worker })) })
}

beforeAll(async () => {
  const url = new URL(process.env.TEST_DATABASE_URL ?? '')
  expect(process.env.NODE_ENV).toBe('test')
  expect(process.env.ALLOW_TEST_DATA_MUTATION).toBe('true')
  expect(url.protocol).toBe('mysql:')
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(url.hostname)
  expect(url.pathname).toMatch(/^\/daodao_test_run_[a-z0-9][a-z0-9-]{2,47}$/)
  expect(process.env.DATABASE_URL === process.env.TEST_DATABASE_URL).toBe(true)
  expect(process.env.ISOLATED_TEST_TOKEN?.trim()).toBeTruthy()
  for (const flag of ['UNIFIED_ACCEPTANCE_ENABLED', 'COOPERATION_MANAGEMENT_ENABLED', 'COMMISSION_MANAGEMENT_ENABLED']) vi.stubEnv(flag, 'true')
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'false')
  vi.stubGlobal('fetch', vi.fn(async () => { internal.push('禁止外联'); throw new Error('禁止外联') }))
  app = await createApp()
  app.addHook('onRequest', async req => {
    // 托管路由也会用 error 记录正常的 403/404。保留内部错误和响应后重复发送的证据。
    req.log.error = (value: unknown) => {
      const item = value as { statusCode?: number; err?: { statusCode?: number; code?: string } } | null
      const status = item?.err?.statusCode ?? item?.statusCode
      if (!status || status >= 500 || item?.err?.code === 'FST_ERR_REP_ALREADY_SENT') internal.push(`${req.url} error ${status ?? ''}`)
    }
    req.log.warn = (...args: unknown[]) => {
      if (args.some(arg => {
        const item = arg as { err?: { code?: string; statusCode?: number }; code?: string; statusCode?: number } | null
        return item?.code === 'FST_ERR_REP_ALREADY_SENT' || item?.err?.code === 'FST_ERR_REP_ALREADY_SENT' || (item?.err?.statusCode ?? item?.statusCode ?? 0) >= 500 || String(arg).includes('FST_ERR_REP_ALREADY_SENT')
      })) internal.push(`${req.url} warn`)
    }
  })
  app.addHook('onError', async (req, _reply, error) => {
    if ((error.statusCode ?? 500) >= 500 || error.code === 'FST_ERR_REP_ALREADY_SENT') internal.push(`${req.url} ${error.statusCode} ${error.message}`)
  })
  app.addHook('onResponse', async (req, reply) => { if (reply.statusCode >= 500) internal.push(req.url) })
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(url.pathname.slice(1))
  verified = true
  const stores = await db.store.findMany({ where: { status: 'active' }, take: 2, orderBy: { id: 'asc' } })
  expect(stores).toHaveLength(2)
  store = stores[0].id
  other = stores[1].id
  png = await sharp({ create: { width: 64, height: 64, channels: 3, background: 'white' } }).png().toBuffer()
  await accounts()
})

async function drain() {
  await setImmediate()
  await setImmediate()
  expect(internal.splice(0)).toEqual([])
}
afterEach(drain)

type Payload = Buffer | Record<string, unknown>
async function call(actor: string, path: string, payload?: Payload) {
  const headers = { authorization: `Bearer ${tokens.get(actor)}`, ...(Buffer.isBuffer(payload) ? { 'content-type': `multipart/form-data; boundary=${key}` } : {}) }
  const response = await app.inject({ method: payload ? 'POST' : 'GET', url: `/api/ops/v1/${path}`, headers, ...(payload ? { payload } : {}) })
  await drain()
  return response
}

async function allowed(actor: string, path: string, payload?: Payload) {
  const response = await call(actor, path, payload)
  expect(response.statusCode, response.body).toBe(200)
  expect(response.json().code).toBe(0)
  return response.json().data
}

async function image(path: string) {
  const response = await call(worker, path)
  expect(response.statusCode).toBe(200)
  expect(response.headers['cache-control']).toBe('private, no-store')
  expect(response.rawPayload.equals(png)).toBe(true)
}

async function denied(actor: string, path: string, status: 403 | 404, message: string, payload?: Payload) {
  const response = await call(actor, path, payload)
  expect(response.statusCode, response.body).toBe(status)
  expect(response.json()).toMatchObject({ code: status, message, data: null })
}

async function rejectWrite(actor: string, path: string, payload: Payload, status: 403 | 404, message: string, snapshot: () => Promise<unknown>) {
  const before = await snapshot()
  await denied(actor, path, status, message, payload)
  expect(await snapshot()).toEqual(before)
}

async function disabled(flag: string, path: string, reason: string) {
  vi.stubEnv(flag, 'false')
  try {
    const url = `/api/ops/v1/${path}`
    const response = await app.inject({ url, headers: { authorization: `Bearer ${tokens.get(worker)}` } })
    await setImmediate()
    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({ code: 503, message: '服务暂不可用，请稍后再试', data: null })
    // 仅消费本次明确预期的开关错误，额外的内部错误或重复响应仍会失败。
    expect(internal.splice(0)).toEqual([`${url} 503 ${reason}`, `${url} error 503`, url])
  } finally {
    vi.stubEnv(flag, 'true')
  }
}

async function handoffState() {
  return {
    task: await db.fulfillmentTask.findUniqueOrThrow({ where: { id: pickup } }),
    logs: await db.fulfillmentTaskLog.findMany({ where: { taskId: pickup }, orderBy: { id: 'asc' } }),
    files: await db.fileAsset.findMany({ where: { uploadedBy: { in: actors } }, include: { references: true }, orderBy: { id: 'asc' } }),
    acceptance: await db.vehicleAcceptance.findUnique({ where: { taskId: pickup }, include: { signatures: true } }),
    objects: memoryOss.keys().sort()
  }
}

it('取还车合同、验收原图、采集证据和冻结基线跟随同一令牌的当前门店', async () => {
  await grant(worker, operate)
  await switchStore(store)
  await db.electronicContract.create({ data: { id: key, businessType: 'rental', businessId: key, accountId: customer, storeId: store, templateId: key,
    version: 1, title: '租赁合同', html: '<p>租赁合同</p>', contentHash: key, signers: [], createdBy: applicant } })
  await asset(photo, acceptanceMediaKind(pickup), `private/${pickup}/photo.png`)
  await asset(baseline, acceptanceMediaKind(pickup), `private/${pickup}/base.png`)
  await db.acceptancePhotoEvidence.create({ data: { assetId: photo, source: 'album', receivedAt: new Date(), label: key, vehicleLabel: '房车', action: 'pickup' } })
  const content = emptyAcceptanceContent()
  content.photos.push({ assetId: baseline, position: 'front', remark: '' })
  await db.vehicleAcceptance.create({ data: { taskId: back, status: 'awaiting_signatures', content: emptyAcceptanceContent(), createdById: worker, updatedById: worker } })
  await db.fulfillmentTaskLog.create({ data: { taskId: back, action: 'acceptance_frozen', metadata: { version: 1, snapshot: { baseline: { taskId: pickup, content } } } } })
  const contracts = `tasks/${pickup}/electronic-contracts`, photos = `tasks/${pickup}/acceptance/photos/${photo}`
  const original = `${photos}?original=1`, prior = `tasks/${back}/acceptance/baseline/photos/${baseline}`, evidence = `${photos}/evidence`
  expect(await allowed(worker, contracts)).toEqual([expect.objectContaining({ id: key, businessId: key })])
  await disabled('UNIFIED_ACCEPTANCE_ENABLED', original, '统一验收功能尚未完成上线验收')
  await image(original)
  await image(prior)
  expect(await allowed(worker, evidence)).toMatchObject({ source: 'album', label: key })
  await switchStore(other)
  await denied(worker, contracts, 404, '未找到可查看的现场记录')
  await denied(worker, original, 404, hidden)
  await denied(worker, prior, 404, hidden)
  await denied(worker, evidence, 404, hidden)
  await switchStore(store)
  await grant(worker, dispatch)
  await denied(worker, contracts, 404, '未找到可查看的现场记录')
})

it('平台申请与复核分权，只有原申请人可查看并签署已批准版本', async () => {
  const base = `handoff-delegations/${pickup}`, upload = `${base}/evidence`, mine = `${base}/mine`, pending = `${base}/pending`
  const multipart = Buffer.concat([Buffer.from(`--${key}\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n`), png, Buffer.from(`\r\n--${key}--\r\n`)])
  await grant(applicant, reviewRight)
  await rejectWrite(applicant, upload, multipart, 403, platformDenied, handoffState)
  await grant(applicant, requestRight)
  const proof = await allowed(applicant, upload, multipart)
  expect(proof).toMatchObject({ id: expect.any(String), mimeType: 'image/png' })
  const body = { onsitePerson: '现场人员', reason: '本人申请代办', assetIds: [proof.id] }
  await grant(applicant, reviewRight)
  await rejectWrite(applicant, base, body, 403, platformDenied, handoffState)
  await grant(applicant, requestRight)
  const record = await allowed(applicant, base, body)
  expect(record).toMatchObject({ id: expect.any(String), status: 'pending_review' })
  expect(await allowed(applicant, mine)).toEqual(record)
  await grant(reviewer, requestRight)
  expect(await allowed(reviewer, mine)).toBeNull()
  await denied(reviewer, pending, 403, platformDenied)
  await grant(reviewer, reviewRight)
  await denied(reviewer, mine, 403, platformDenied)
  expect(await allowed(reviewer, pending)).toMatchObject({ ...body, id: record.id, canReview: true })
  await db.fulfillmentTaskLog.update({ where: { id: record.id }, data: { status: 'approved' } })
  const content = emptyAcceptanceContent(), contentHash = acceptanceContentHash(content)
  await db.vehicleAcceptance.create({ data: { id: key, taskId: pickup, status: 'awaiting_signatures', content, contentHash, createdById: worker, updatedById: worker } })
  const detail = `tasks/${pickup}/acceptance/delegations/${record.id}`, sign = `${detail}/sign`
  const signature = { expectedVersion: 1, contentHash, confirmed: true, strokes: [Array.from({ length: 20 }, (_, i) => ({ x: i / 20, y: (i % 3) / 3 }))] }
  await grant(reviewer, requestRight)
  await denied(reviewer, detail, 403, unsigned)
  await rejectWrite(reviewer, sign, signature, 403, unsigned, handoffState)
  expect(await allowed(applicant, detail)).toMatchObject({ version: 1, contentHash, html: expect.stringContaining(pickup) })
  expect(await allowed(applicant, sign, signature)).toMatchObject({ version: 1, status: 'awaiting_signatures' })
  expect(await db.vehicleAcceptanceSignature.findFirst({ where: { acceptanceId: key } })).toMatchObject({ actorId: applicant, role: 'staff' })
  expect(await db.fulfillmentTaskLog.findUnique({ where: { id: record.id } })).toMatchObject({ status: 'executed' })
})

it('合作停车限当前门店受派人，门店对账要求已选门店', async () => {
  await switchStore(store)
  await db.cooperationPartner.create({ data: { id: key, partnerNo: key, name: '合作方', entityType: 'company', entityName: '合作主体', status: 'active', contactName: '联系人', contactPhone: '', createdById: applicant, updatedById: applicant } })
  await db.cooperationServiceOrder.create({ data: { id: key, serviceNo: key, partnerId: key, storeId: store, status: 'in_progress', version: 1,
    signerAccountId: customer, assigneeId: worker, licensePlate: plate, vehicleType: '房车', vehicleName: '测试车辆', contactName: '租客', contactPhone: '13900000000',
    services: ['handover', 'parking'], expectedStartAt: new Date(), payer: {}, partnerSnapshot: {}, ruleSnapshot: { serviceBooking: true }, createdById: applicant, updatedById: applicant,
    tasks: { create: { id: entry, taskNo: entry, taskType: 'cooperation_pickup', status: 'in_progress', assigneeId: worker } } } })
  const detail = `cooperation/parking-services/${key}`, movements = `${detail}/movements`, reconciliation = 'cooperation/store-reconciliation'
  const movement = { action: 'entry', requestId: randomUUID(), expectedVersion: 1, confirmedPhysicalMovement: true }
  const state = async () => ({
    service: await db.cooperationServiceOrder.findUniqueOrThrow({ where: { id: key }, include: { parking: true, tasks: true } }),
    logs: await db.fulfillmentTaskLog.findMany({ where: { taskId: entry } }),
    audits: await db.adminAuditLog.findMany({ where: { targetId: key, module: 'cooperation' } })
  })
  await disabled('COOPERATION_MANAGEMENT_ENABLED', detail, '合作服务执行尚未启用')
  await disabled('COMMISSION_MANAGEMENT_ENABLED', reconciliation, '分润与结算尚未启用')
  expect(await allowed(worker, detail)).toMatchObject({ id: key, storeId: store, parking: null })
  expect((await allowed(worker, reconciliation)).orders).toContainEqual(expect.objectContaining({ id: key }))
  await denied(applicant, reconciliation, 403, '请选择有权限的办理门店')
  await switchStore(other)
  await denied(worker, detail, 404, '服务单不存在')
  await rejectWrite(worker, movements, movement, 404, '服务单不存在', state)
  expect((await allowed(worker, reconciliation)).orders).not.toContainEqual(expect.objectContaining({ id: key }))
  await switchStore(store)
  await db.cooperationServiceOrder.update({ where: { id: key }, data: { assigneeId: reviewer } })
  await denied(worker, detail, 404, '服务单不存在')
  await rejectWrite(worker, movements, movement, 404, '服务单不存在', state)
  await db.cooperationServiceOrder.update({ where: { id: key }, data: { assigneeId: worker } })
  expect(await allowed(worker, movements, movement)).toMatchObject({ id: key, version: 2, parking: { enteredAt: expect.any(String), exitedAt: null } })
  expect((await state()).service.parking).toMatchObject({ enteredById: worker, entryTaskId: entry, entryRequestId: movement.requestId })
})

it('仅平台维护套餐，门店只能查阅本店适用套餐，撤权后原令牌不能再读取套餐', async () => {
  const path = 'service-packages'
  const body = { serviceCode: 'cleaning', name: key, storeScopeMode: 'selected_stores', storeIds: [store], fixedAmountCents: 100, items: [{ code: 'wash', name: '清洗' }] }
  await switchStore(store)
  await grant(worker, dispatch)
  const packages = () => db.servicePackage.findMany({ where: { name: key }, orderBy: { id: 'asc' } })
  await rejectWrite(worker, path, body, 403, '整备套餐由平台授权人员维护', packages)
  await grant(applicant, dispatch)
  const row = await allowed(applicant, path, body)
  expect(row).toMatchObject({ name: key, storeIds: [store], createdById: applicant, version: 1 })
  expect(await allowed(worker, path)).toContainEqual(expect.objectContaining({ id: row.id }))
  await switchStore(other)
  expect(await allowed(worker, path)).not.toContainEqual(expect.objectContaining({ id: row.id }))
  await grant(worker, operate)
  await denied(worker, path, 403, actionDenied)
})

it('指派与冲减限工单所属门店，未绑定账号的维修执行主体可由本店授权人员代录', async () => {
  const recordable = 'service-work-orders/recordable', assign = `service-work-orders/${key}/assign`, refund = `service-work-orders/${key}/commission-refund-adjustment`
  await db.serviceCatalogItem.create({ data: { id: key, name: '维修', serviceCode: key } })
  await db.serviceExecutorDirectory.create({ data: { id: key, name: '维修师傅', subjectType: 'technician', createdById: applicant,
    types: { create: { serviceCatalogItemId: key } }, stores: { create: { storeId: store } } } })
  await db.serviceWorkOrder.create({ data: { id: key, workOrderNo: key, serviceType: 'repair', serviceCode: key, storeId: store, status: 'draft',
    publishedAmountCents: 1000, executorAmountCents: 0, platformFeeCents: 1000, requirementSnapshot: {}, createdById: applicant } })
  const state = async () => ({
    work: await db.serviceWorkOrder.findUniqueOrThrow({ where: { id: key } }),
    allocations: await db.commissionAllocation.findMany({ where: { orderId: key } }),
    adjustments: await db.commissionAdjustment.findMany({ where: { orderId: key } }),
    audits: await db.adminAuditLog.findMany({ where: { targetType: 'service_work_order', targetId: key }, orderBy: { id: 'asc' } })
  })
  const assignment = { executorDirectoryId: key }, adjustment = { refundId: key, refundCents: 500, reason: '工单部分退款' }
  await grant(worker, dispatch)
  await switchStore(other)
  await rejectWrite(worker, assign, assignment, 404, '服务工单不存在', state)
  await switchStore(store)
  expect(await allowed(worker, assign, assignment)).toMatchObject({ id: key, executorDirectoryId: key, status: 'published' })
  await denied(worker, recordable, 403, '当前账号没有本店工单代录权限')
  await grant(worker, dispatch, 'fulfillment.repair.record')
  expect((await allowed(worker, `${recordable}?pageSize=50`)).items).toContainEqual(expect.objectContaining({ id: key, serviceType: 'repair' }))
  await switchStore(other)
  expect((await allowed(worker, recordable)).items).not.toContainEqual(expect.objectContaining({ id: key }))
  await db.serviceWorkOrder.update({ where: { id: key }, data: { status: 'completed' } })
  await db.commissionAllocation.create({ data: { orderId: key, planId: key, planVersion: 1, partyId: store, partyRole: 'store', basisCents: 1000,
    basisPoints: 1000, amountCents: 100, status: 'approved', feeSnapshot: {}, planSnapshot: {} } })
  await rejectWrite(worker, refund, adjustment, 404, '服务工单不存在', state)
  await switchStore(store)
  expect(await allowed(worker, refund, adjustment)).toEqual({ created: true, adjustmentCount: 1 })
  expect((await state()).adjustments).toMatchObject([{ sourceReference: key, amountCents: 50 }])
})

it('商城仅显示当前门店本人受派的交付任务，总部没有当前门店时拒绝', async () => {
  const path = 'mall/deliveries'
  await db.salesTransactionOrder.create({ data: { id: key, orderNo: key, businessType: 'used_vehicle_sale', buyerAccountId: customer, status: 'paid',
    totalAmountCents: 100, paidAmountCents: 100, resourceSnapshot: {}, feeSnapshot: [], createdById: applicant } })
  await db.mallDeliveryTask.createMany({ data: [worker, reviewer].map(assigneeId => ({ id: assigneeId, orderId: key, storeId: store, assigneeId, status: 'in_progress' })) })
  await switchStore(store)
  expect(await allowed(worker, path)).toMatchObject({ total: 1, items: [{ id: worker, orderId: key, assigneeId: worker }] })
  await switchStore(other)
  expect(await allowed(worker, path)).toMatchObject({ total: 0, items: [] })
  await denied(applicant, path, 403, '请选择有权限的门店')
})

it('静态停放媒体和记录仅对办理门店或获授权平台可见', async () => {
  const media = `hosting/static-parking/${key}/media/${key}`, records = `hosting/static-parking/${key}/records`
  await db.staticParkingPlan.create({ data: { id: key, code: key, name: key, vehicleType: key, packageFee: 100, benefits: [] } })
  await db.staticParkingApplication.create({ data: { id: key, applicationNo: key, accountId: customer, planId: key, months: 1, totalFee: 100, storeId: store } })
  await db.staticParkingVehicle.create({ data: { id: key, applicationId: key, licensePlate: plate, vehicleName: '房车', mileage: 1, inspectorId: worker } })
  await db.staticParkingRecord.create({ data: { id: key, vehicleId: key, kind: 'custody', category: '巡检', description: '正常', occurredAt: new Date(), media: [], authorId: worker } })
  await asset(key, `static-parking-${key}`, `private/static-parking/${key}/custody/test.png`)
  await grant(worker, custody)
  await switchStore(store)
  await image(media)
  expect(await allowed(worker, records)).toMatchObject([{ id: key, vehicleId: key, authorId: worker }])
  await switchStore(other)
  await denied(worker, media, 404, '托管申请不存在或无权访问')
  await denied(worker, records, 404, '托管申请不存在或无权访问')
  await grant(applicant, custody)
  expect(await allowed(applicant, records)).toMatchObject([{ id: key }])
})

afterAll(async () => {
  try {
    if (!verified) return
    const lock = createHash('sha256').update(`cooperation-parking:${plate}`).digest('hex')
    await db.$transaction([
      db.adminAuditLog.deleteMany({ where: { actorId: { in: actors } } }),
      db.staticParkingRecord.deleteMany({ where: { vehicleId: key } }), db.staticParkingVehicle.deleteMany({ where: { id: key } }),
      db.staticParkingApplication.deleteMany({ where: { id: key } }), db.staticParkingPlan.deleteMany({ where: { id: key } }),
      db.mallDeliveryTask.deleteMany({ where: { orderId: key } }), db.salesTransactionOrder.deleteMany({ where: { id: key } }),
      db.commissionAdjustment.deleteMany({ where: { orderId: key } }), db.commissionAllocation.deleteMany({ where: { orderId: key } }),
      db.serviceWorkOrder.deleteMany({ where: { id: key } }), db.serviceExecutorDirectory.deleteMany({ where: { id: key } }),
      db.serviceCatalogItem.deleteMany({ where: { id: key } }), db.servicePackage.deleteMany({ where: { name: key, createdById: { in: actors } } }),
      db.cooperationParkingInterval.deleteMany({ where: { serviceId: key } }), db.runtimeLock.deleteMany({ where: { key: lock } }),
      db.vehicleAcceptanceSignature.deleteMany({ where: { acceptanceId: key } }), db.vehicleAcceptance.deleteMany({ where: { taskId: { in: tasks } } }),
      db.fileAssetReference.deleteMany({ where: { ownerType: 'fulfillment_task', ownerId: pickup } }), db.fileAsset.deleteMany({ where: { uploadedBy: { in: actors } } }),
      db.fulfillmentTaskLog.deleteMany({ where: { taskId: { in: tasks } } }), db.fulfillmentTask.deleteMany({ where: { id: { in: tasks } } }),
      db.cooperationServiceOrder.deleteMany({ where: { id: key } }), db.cooperationPartner.deleteMany({ where: { id: key } }),
      db.electronicContract.deleteMany({ where: { id: key } }), db.order.deleteMany({ where: { id: key } }),
      db.session.deleteMany({ where: { accountId: { in: ids } } }), db.account.deleteMany({ where: { id: { in: ids } } }),
      db.adminRolePermission.deleteMany({ where: { roleCode: { in: actors } } })
    ])
    expect(await db.account.count({ where: { id: { in: ids } } })).toBe(0)
    expect(await db.fileAsset.count({ where: { uploadedBy: { in: actors } } })).toBe(0)
    expect(await db.fulfillmentTask.count({ where: { id: { in: tasks } } })).toBe(0)
  } finally {
    try {
      await app?.close()
      await drain()
    } finally {
      memoryOss.clear()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  }
})
