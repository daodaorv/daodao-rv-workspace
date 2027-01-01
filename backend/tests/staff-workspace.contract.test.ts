import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { memoryOss } from './fixtures/oss-config-mock.js'
import sharp from 'sharp'
import { notifyParkingStorePaid } from '../src/services/static-parking-lifecycle.js'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { canOperateMobileTask } from '../src/services/rental-handoff-scope.js'
import { createOrReusePickupTaskForOrder } from '../src/services/order-fulfillment-service.js'
import { notifyRentalTaskCreated } from '../src/services/rental-task-notifications.js'
import { readAcceptanceSnapshot } from '../src/services/acceptance-context.js'
import { emptyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'

let app: Awaited<ReturnType<typeof createApp>>
beforeAll(async () => {
  app = await createApp()
  await assertIsolatedContractApp(app)
})
afterAll(async () => { await app?.close() })

it('双端门店独立，解绑收回工作范围，退出和停用使旧员工令牌失效', async () => {
  const template = await app.prisma.store.findFirstOrThrow()
  const createStore = (id: string) => app.prisma.store.create({ data: { id, cityId: template.cityId, name: id, address: '测试地址', phone: '10000', latitude: 0, longitude: 0, businessHours: '全天', images: [], facilities: [], services: [] } })
  const [a, b] = await Promise.all([createStore('workspace-pickup'), createStore('workspace-return')])
  const account = await app.prisma.account.create({ data: { phone: '139' + Date.now().toString().slice(-8), passwordHash: await hashPassword('Workspace-Test-123'), nickname: '跨店员工', userType: 'staff', roles: [], staffScope: 'store', staffStores: { create: [{ storeId: a.id }, { storeId: b.id }] } } })
  const issue = async () => {
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: account.phone, password: 'Workspace-Test-123' } })
    expect(login.statusCode).toBe(200)
    return login.json().data as { token: string; refreshToken: string }
  }
  const [pc, mobile] = await Promise.all([issue(), issue()])
  const workspace = (token: string, storeId?: string) => app.inject({ method: storeId ? 'PUT' : 'GET', url: '/api/v1/auth/workspace', headers: { authorization: 'Bearer ' + token }, ...(storeId ? { payload: { storeId } } : {}) })
  expect((await workspace(pc.token, a.id)).statusCode).toBe(200)
  expect((await workspace(mobile.token, b.id)).statusCode).toBe(200)
  const intakeStores = (token: string) => app.inject({ url: '/api/ops/v1/vehicles/intake-stores', headers: { authorization: 'Bearer ' + token } })
  expect((await intakeStores(pc.token)).statusCode).toBe(403)
  const vehicleRole = { id: 991, code: 'workspace_vehicle_operator', type: 'admin', name: '车辆入场员工' }
  await app.prisma.adminRolePermission.create({ data: { roleCode: vehicleRole.code, roleType: vehicleRole.type, roleName: vehicleRole.name, permissions: ['vehicles.manage'] } })
  await app.prisma.account.update({ where: { id: account.id }, data: { roles: [vehicleRole] } })
  const visibleStoreIds = async (token: string) => {
    const response = await intakeStores(token)
    expect(response.statusCode, response.body).toBe(200)
    return response.json().data.stores.map((store: { id: string }) => store.id)
  }
  expect(await visibleStoreIds(pc.token)).toEqual([a.id])
  expect(await visibleStoreIds(mobile.token)).toEqual([b.id])
  await app.prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: account.id, storeId: b.id } } })
  expect((await intakeStores(mobile.token)).statusCode).toBe(403)
  expect(await visibleStoreIds(pc.token)).toEqual([a.id])
  await app.prisma.staffStoreBinding.create({ data: { accountId: account.id, storeId: b.id } })
  expect((await workspace(mobile.token, b.id)).statusCode).toBe(200)
  const notice = await app.prisma.notificationMessage.create({ data: { storeId: b.id, title: '还车提醒', content: '请准备收车', type: 'rental_cross_store_pickup_completed' } })
  const markRead = (token: string) => app.inject({ method: 'PUT', url: `/api/ops/v1/handoff-notifications/${notice.id}/read`, headers: { authorization: 'Bearer ' + token }, payload: {} })
  expect((await markRead(pc.token)).statusCode).toBe(404)
  expect((await markRead(mobile.token)).statusCode).toBe(404)
  const noticeRole = { id: 11, code: 'store_customer_service', name: '门店客服', type: 'admin' }
  await app.prisma.account.update({ where: { id: account.id }, data: { roles: [noticeRole] } })
  const listedNotice = async (token: string) => {
    const response = await app.inject({ url: '/api/ops/v1/handoff-notifications', headers: { authorization: 'Bearer ' + token } })
    expect(response.statusCode, response.body).toBe(200)
    return response.json().data.items.find((item: { id: string }) => item.id === notice.id)
  }
  expect((await workspace(pc.token, b.id)).statusCode).toBe(200)
  expect(await listedNotice(mobile.token)).toMatchObject({ type: notice.type, readAt: null })
  const firstRead = await markRead(pc.token)
  expect(firstRead.statusCode).toBe(200)
  expect(firstRead.json().data.readAt).toEqual(expect.any(String))
  expect((await workspace(pc.token, a.id)).statusCode).toBe(200)
  expect(await listedNotice(pc.token)).toBeUndefined()
  expect((await listedNotice(mobile.token)).readAt).toBe(firstRead.json().data.readAt)
  expect((await markRead(mobile.token)).json().data.readAt).toBe(firstRead.json().data.readAt)
  expect(await app.prisma.staffNoticeRead.count({ where: { messageId: notice.id } })).toBe(1)
  expect((await app.prisma.notificationMessage.findUniqueOrThrow({ where: { id: notice.id } })).readAt).toBeNull()
  await app.prisma.account.update({ where: { id: account.id }, data: { roles: [vehicleRole] } })
  expect((await markRead(mobile.token)).statusCode).toBe(404)
  const { sessionId } = app.jwt.decode<{ sessionId: string }>(mobile.token)!
  const returnTask = { taskType: 'return', assigneeId: null, order: { pickupStoreId: a.id, returnStoreId: b.id } }
  const canReturn = () => canOperateMobileTask(app.prisma, account.id, returnTask, sessionId)
  expect(await canReturn()).toBe(false)
  await app.prisma.account.update({ where: { id: account.id }, data: { roles: [{ id: 11, code: 'store_customer_service', name: '门店客服', type: 'admin' }] } })
  expect(await canReturn()).toBe(true)
  expect(await canOperateMobileTask(app.prisma, account.id, { ...returnTask, taskType: 'pickup' }, sessionId)).toBe(false)
  const customerLogin = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13800000000', password: 'Passw0rd!' } })
  expect(customerLogin.statusCode).toBe(200)
  const deniedWorkbench = await app.inject({ url: '/api/ops/v1/workbench', headers: { authorization: 'Bearer ' + customerLogin.json().data.token } })
  expect(deniedWorkbench.statusCode).toBe(403)
  expect(deniedWorkbench.json().message).toBe('请使用员工账号')
  const loadWorkbench = () => app.inject({ url: '/api/ops/v1/workbench', headers: { authorization: 'Bearer ' + mobile.token } })
  expect((await loadWorkbench()).statusCode).toBe(200)
  expect((await workspace(pc.token)).json().data.currentStoreId).toBe(a.id)
  // 跨店还车会变更车辆属店并创建待整备任务，不能借用其他套件的种子车辆。
  const vehicle = await app.prisma.vehicle.create({ data: {
    id: 'workspace-' + account.id, storeId: a.id, name: '工作台跨店验收专车', brand: '测试', model: '测试',
    vehicleType: 'motorhome_c', status: 'rented', seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel',
    image: '', images: [], features: [], tags: [], businessForms: ['rental']
  } })
  const customer = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const order = await app.prisma.order.create({ data: {
    orderNo: 'workspace-' + account.id, accountId: customer.id, vehicleId: vehicle.id,
    pickupStoreId: a.id, returnStoreId: b.id, pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000),
    status: 'in_use', totalAmount: 1000, actualAmount: 1000, contactName: '测试客户', contactPhone: account.phone
  } })
  await app.prisma.account.create({ data: { passwordHash: account.passwordHash, nickname: '只读员工', phone: '138' + Date.now().toString().slice(-8), userType: 'staff', staffScope: 'store', roles: [], staffStores: { create: { storeId: a.id } } } })
  const createPickup = () => app.prisma.$transaction(tx => createOrReusePickupTaskForOrder(tx, { orderId: order.id, pickupTime: order.pickupTime, operatorId: account.id }))
  expect((await createPickup()).created).toBe(true)
  expect((await createPickup()).created).toBe(false)
  const notices = await app.prisma.notificationMessage.findMany({ where: { storeId: a.id, type: 'rental_task_created', metadata: { path: '$.orderId', equals: order.id } } })
  expect(notices.map(item => item.recipientAccountId)).toEqual([account.id])
  const task = await app.prisma.fulfillmentTask.create({ data: { taskNo: 'return-' + account.id, orderId: order.id, taskType: 'return' } })
  const submit = () => app.inject({ method: 'PUT', url: `/api/ops/v1/tasks/${task.id}/status`, headers: { authorization: 'Bearer ' + mobile.token }, payload: { status: 'in_progress' } })
  expect((await submit()).statusCode).toBe(200)
  const beforeRevocation = await app.prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: { logs: true, order: true } })
  await app.prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: account.id, storeId: b.id } } })
  expect(await canReturn()).toBe(false)
  expect((await submit()).statusCode).toBe(403)
  expect(await app.prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: { logs: true, order: true } })).toEqual(beforeRevocation)
  const coordinator = await app.prisma.account.create({ data: { phone: '136' + Date.now().toString().slice(-8), passwordHash: account.passwordHash, nickname: '总部调度', userType: 'staff', staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '总部管理员', type: 'admin' }] } })
  await app.prisma.$transaction(tx => notifyRentalTaskCreated(tx, { id: task.id, orderId: order.id, taskType: 'return' }))
  const hqLogin = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: coordinator.phone, password: 'Workspace-Test-123' } })
  expect(hqLogin.statusCode).toBe(200)
  const headers = { authorization: 'Bearer ' + hqLogin.json().data.token }
  const delegationPath = `/api/admin/v1/handoff-delegations/${task.id}`
  const png = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#eeeeee' } }).png().toBuffer()
  const uploadProof = (actor = headers, url = delegationPath + '/evidence') => app.inject({ method: 'POST', url, headers: { ...actor, 'content-type': 'multipart/form-data; boundary=proof' }, payload: Buffer.concat([Buffer.from('--proof\r\nContent-Disposition: form-data; name="file"; filename="handoff.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from('\r\n--proof--\r\n')]) })
  const evidence = await uploadProof()
  expect(evidence.statusCode, evidence.body).toBe(200)
  const requiredProof = { onsitePerson: '现场测试人员', reason: '现场工作机故障', assetIds: [evidence.json().data.id] }
  for (const invalid of [{ onsitePerson: ' ' }, { reason: ' ' }, { assetIds: [] }]) {
    const rejected = await app.inject({ method: 'POST', url: delegationPath, headers, payload: { ...requiredProof, ...invalid } })
    expect(rejected.statusCode, rejected.body).toBe(400)
  }
  expect(await app.prisma.fulfillmentTaskLog.count({ where: { taskId: task.id, action: 'delegation_requested' } })).toBe(0)
  const application = await app.inject({ method: 'POST', url: delegationPath, headers, payload: requiredProof })
  expect(application.statusCode, application.body).toBe(200)
  const pending = application.json().data
  expect(pending.status).toBe('pending_review')
  const reviewPath = `/v1/handoff-delegations/${task.id}/${pending.id}/review`
  const reviewBody = { decision: 'approved', note: '核验现场凭证' }
  for (const prefix of ['/api/admin', '/api/ops']) {
    expect((await app.inject({ method: 'POST', url: prefix + reviewPath, headers, payload: reviewBody })).statusCode).toBe(403)
  }
  const secondSession = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: coordinator.phone, password: 'Workspace-Test-123' } })
  expect(secondSession.statusCode).toBe(200)
  const selfReview = await app.inject({ method: 'POST', url: '/api/ops' + reviewPath, headers: { authorization: 'Bearer ' + secondSession.json().data.token }, payload: reviewBody })
  expect(selfReview.statusCode, selfReview.body).toBe(403)
  expect(await app.prisma.fulfillmentTaskLog.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'pending_review', operatorId: coordinator.id })
  const reviewer = await app.prisma.account.create({ data: { phone: '133' + Date.now().toString().slice(-8), passwordHash: coordinator.passwordHash, nickname: '总部复核员', userType: 'staff', staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '总部管理员', type: 'admin' }] } })
  const reviewerLogin = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: reviewer.phone, password: 'Workspace-Test-123' } })
  const reviewerHeaders = { authorization: 'Bearer ' + reviewerLogin.json().data.token }
  const pendingPath = delegationPath + '/pending'
  const queuePath = '/api/ops/v1/handoff-delegations'
  const queue = await app.inject({ url: queuePath, headers: reviewerHeaders })
  expect(queue.statusCode, queue.body).toBe(200)
  const listed = { id: pending.id, taskId: task.id, orderNo: order.orderNo, taskType: 'return' }
  expect(queue.json().data).toContainEqual(listed)
  const storeQueue = await app.inject({ url: queuePath, headers: { authorization: 'Bearer ' + pc.token } })
  expect(storeQueue.statusCode, storeQueue.body).toBe(403)
  const pendingReview = await app.inject({ url: pendingPath, headers: reviewerHeaders })
  expect(pendingReview.statusCode, pendingReview.body).toBe(200)
  expect(pendingReview.json().data).toMatchObject({ id: pending.id, onsitePerson: '现场测试人员', reason: '现场工作机故障', assetIds: [evidence.json().data.id], canReview: true })
  expect((await app.inject({ url: pendingPath, headers })).json().data.canReview).toBe(false)
  const assetId = evidence.json().data.id
  for (const prefix of ['/api/admin', '/api/ops']) {
    const proofPath = `${prefix}/v1/handoff-delegations/${task.id}/${pending.id}/evidence/${assetId}`
    const original = await app.inject({ url: proofPath, headers: reviewerHeaders })
    expect(original.statusCode, original.body).toBe(200)
    expect(original.rawPayload).toEqual(png)
    expect(original.headers['cache-control']).toBe('private, no-store')
    const denied = await app.inject({ url: proofPath, headers: { authorization: 'Bearer ' + pc.token } })
    expect(denied.statusCode, denied.body).toBe(403)
    const mismatched = await app.inject({ url: `${prefix}/v1/handoff-delegations/${task.id}/other-application/evidence/${assetId}`, headers: reviewerHeaders })
    expect(mismatched.statusCode, mismatched.body).toBe(404)
  }
  const review = () => app.inject({ method: 'POST', url: '/api/ops' + reviewPath, headers: reviewerHeaders, payload: reviewBody })
  expect((await Promise.all([review(), review()])).map(response => response.statusCode).sort()).toEqual([200, 409])
  expect((await app.inject({ url: pendingPath, headers: reviewerHeaders })).json().data).toBeNull()
  const afterReview = await app.inject({ url: queuePath, headers: reviewerHeaders })
  expect(afterReview.statusCode, afterReview.body).toBe(200)
  expect(afterReview.json().data.map((row: { id: string }) => row.id)).not.toContain(pending.id)
  expect(await app.prisma.vehicleAcceptanceSignature.count({ where: { acceptance: { taskId: task.id } } })).toBe(0)
  const incomplete = await app.inject({ method: 'PUT', url: `/api/ops/v1/tasks/${task.id}/status`, headers, payload: { status: 'completed', delegationId: pending.id } })
  expect(incomplete.statusCode, incomplete.body).toBe(409)
  expect(incomplete.body).toContain('统一验收')
  expect(await app.prisma.fulfillmentTaskLog.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'approved' })
  expect(await app.prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: 'in_progress', completedAt: null })
  const acceptance = '/api/ops/v1/tasks/' + task.id + '/acceptance'
  const content = emptyAcceptanceContent()
  const otherStoreHeaders = { authorization: 'Bearer ' + pc.token }
  const acceptanceSnapshot = async () => ({
    task: await app.prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: {
      logs: { orderBy: { id: 'asc' } }, acceptance: { include: { revisions: true, signatures: true } }
    } }),
    assets: await app.prisma.fileAsset.count(), objects: memoryOss.keys()
  })
  const expectHidden = async (request: () => ReturnType<typeof uploadProof>) => {
    const before = await acceptanceSnapshot()
    const denied = await request()
    expect(denied.statusCode, denied.body).toBe(404)
    expect(denied.json().message).toBe('未找到可验收的订单执行节点')
    expect(await acceptanceSnapshot()).toEqual(before)
  }
  const saveAndFreeze = async (storeHeaders: typeof headers, expectedVersion: number, storeId: string) => {
    const current = await app.inject({ url: acceptance, headers: storeHeaders })
    expect(current.statusCode, current.body).toBe(200)
    expect(current.json().data.context.storeId).toBe(storeId)
    const save = (actor: typeof headers) => app.inject({ method: 'PUT', url: acceptance, headers: actor, payload: {
      expectedVersion, expectedContextToken: current.json().data.contextToken, content
    } })
    if (storeId === b.id) await expectHidden(() => save(otherStoreHeaders))
    const saved = await save(storeHeaders)
    expect(saved.statusCode, saved.body).toBe(200)
    const freeze = (actor: typeof headers) => app.inject({ method: 'POST', url: acceptance + '/freeze', headers: actor, payload: { expectedVersion: saved.json().data.version } })
    if (storeId === b.id) await expectHidden(() => freeze(otherStoreHeaders))
    const frozen = await freeze(storeHeaders)
    expect(frozen.statusCode, frozen.body).toBe(200)
    const record = await app.prisma.vehicleAcceptance.findUniqueOrThrow({ where: { taskId: task.id } })
    expect(frozen.json().data.contentHash).toBe(record.contentHash)
    return record
  }
  // Historical pickup and billing data are read by the real return freeze.
  const pickup = await app.prisma.fulfillmentTask.findFirstOrThrow({ where: { orderId: order.id, taskType: 'pickup' } })
  await app.prisma.fulfillmentTask.update({ where: { id: pickup.id }, data: { status: 'completed', completedAt: new Date() } })
  await app.prisma.fulfillmentTaskCompletionResult.create({ data: { taskId: pickup.id, taskType: 'pickup', metrics: { vehicleId: vehicle.id }, checklist: [], attachments: [], issueReports: [] } })
  await app.prisma.vehicleAcceptance.create({ data: { taskId: pickup.id, status: 'completed', content: { ...emptyAcceptanceContent(), mileage: 12345 }, createdById: account.id, updatedById: account.id } })
  await app.prisma.rentalAdditionalCharge.create({ data: { orderId: order.id, reason: '冻结补油费', amount: 2599, status: 'paid', createdById: account.id, feeSnapshot: { stage: 'return', taskId: task.id } } })
  const contract = await app.prisma.electronicContract.create({ data: { businessType: 'rental', businessId: order.id, accountId: customer.id, storeId: a.id, templateId: 'rental-pdf-v1', version: 1, title: '代办还车测试合同', html: '{}', contentHash: order.orderNo, signers: [], createdBy: account.id } })
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'true')
  const originalHeaders = { authorization: 'Bearer ' + mobile.token }
  await app.prisma.staffStoreBinding.create({ data: { accountId: account.id, storeId: b.id } })
  expect((await workspace(mobile.token, b.id)).statusCode).toBe(200)
  const initialFreeze = async () => {
    content.mileage = 12500
    content.fuelPercent = 80
    content.urea = 'full'
    content.handoverAt = new Date().toISOString()
    content.conclusion = 'normal'
    content.acknowledgements.inspection = content.acknowledgements.terms = true
    content.checks.forEach(item => { item.result = 'normal' })
    content.inventory.forEach(item => { item.quantity = 1; item.state = '完好' })
    for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard'] as const) {
      const photoUrl = acceptance + '/photos?source=album&label=' + position + '&requestKey=' + position
      if (position === 'front') await expectHidden(() => uploadProof(otherStoreHeaders, photoUrl))
      const photo = await uploadProof(originalHeaders, photoUrl)
      expect(photo.statusCode, photo.body).toBe(200)
      content.photos.push({ assetId: photo.json().data.id, position, remark: '' })
    }
    return saveAndFreeze(originalHeaders, 0, b.id)
  }
  let unsigned = await initialFreeze()
  await app.prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: account.id, storeId: b.id } } })
  expect(await app.prisma.vehicleAcceptanceRevision.count({ where: { acceptanceId: unsigned.id, version: 1 } })).toBe(1)
  expect(await app.prisma.fulfillmentTaskLog.count({ where: { taskId: task.id, action: 'acceptance_draft_saved' } })).toBe(1)
  const missingSignature = await app.inject({ method: 'PUT', url: `/api/admin/v1/fulfillment/tasks/${task.id}/status`, headers, payload: { status: 'completed', delegationId: pending.id } })
  expect(missingSignature.statusCode, missingSignature.body).toBe(409)
  expect(missingSignature.body).toContain('尚未完成必要角色确认')
  expect(await app.prisma.vehicleAcceptanceSignature.count({ where: { acceptanceId: unsigned.id } })).toBe(0)
  expect(await app.prisma.fulfillmentTaskLog.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'approved' })
  expect(await app.prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: 'in_progress', completedAt: null })
  try {
    const minePath = `/api/admin/v1/handoff-delegations/${task.id}/mine`
    const delegationPath = `/api/admin/v1/fulfillment/tasks/${task.id}/acceptance/delegations/${pending.id}`
    const mine = await app.inject({ url: minePath, headers })
    expect(mine.statusCode, mine.body).toBe(200)
    expect(mine.json().data).toEqual({ id: pending.id, status: 'approved' })
    const duplicate = await app.inject({ method: 'POST', url: minePath.replace(/\/mine$/, ''), headers,
      payload: requiredProof })
    expect(duplicate.statusCode, duplicate.body).toBe(409)
    expect(duplicate.body).toContain('已有待签署代办申请')
    expect((await app.inject({ url: delegationPath, headers: reviewerHeaders })).statusCode).toBe(403)
    const read = await app.inject({ url: delegationPath, headers })
    expect(read.statusCode, read.body).toBe(200)
    expect(read.json().data).toMatchObject({ version: unsigned.version, contentHash: unsigned.contentHash, html: expect.stringContaining('验收') })
    const sign = (path = delegationPath, actor = headers) => app.inject({ method: 'POST', url: `${path}/sign`, headers: actor, payload: {
      expectedVersion: unsigned.version, contentHash: unsigned.contentHash, confirmed: true,
      strokes: [Array.from({ length: 12 }, (_, i) => ({ x: i / 12, y: (i % 4) / 4 }))]
    } })
    await app.prisma.order.update({ where: { id: order.id }, data: { returnStoreId: a.id } })
    const changed = await sign()
    expect(changed.statusCode, changed.body).toBe(409)
    expect(changed.body).toContain('重新申请代办')
    const proof = await uploadProof()
    expect(proof.statusCode, proof.body).toBe(200)
    const replacement = await app.inject({ method: 'POST', url: pendingPath.replace('/pending', ''), headers,
      payload: { ...requiredProof, assetIds: [proof.json().data.id] } })
    expect(replacement.statusCode, replacement.body).toBe(200)
    const newId = replacement.json().data.id
    expect(await app.prisma.fulfillmentTaskLog.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'expired' })
    expect((await sign()).statusCode).toBe(403)
    const approved = await app.inject({ method: 'POST', url: '/api/ops' + reviewPath.replace(pending.id, newId), headers: reviewerHeaders, payload: reviewBody })
    expect(approved.statusCode, approved.body).toBe(200)
    const newPath = delegationPath.replace(pending.id, newId)
    const revoke = () => app.inject({ method: 'POST', url: '/api/ops' + reviewPath.replace(pending.id, newId), headers: reviewerHeaders,
      payload: { decision: 'revoke', note: '原申请人已失去总部代办资格' } })
    expect((await sign(newPath, reviewerHeaders)).statusCode).toBe(403)
    expect((await revoke()).statusCode).toBe(409)
    for (const change of [{ status: 'disabled' }, { staffScope: 'store' }, { roles: [] }]) {
      await app.prisma.account.update({ where: { id: coordinator.id }, data: { status: 'active', staffScope: 'headquarters', ...change } })
      expect((await app.inject({ url: pendingPath, headers: reviewerHeaders })).json().data).toMatchObject({ id: newId, revokeOnly: true })
    }
    expect((await sign(newPath)).statusCode).toBe(403)
    expect((await app.inject({ url: queuePath, headers: reviewerHeaders })).json().data).toContainEqual({ ...listed, id: newId })
    const revoked = await Promise.all([revoke(), revoke()])
    expect(revoked.map(r => r.statusCode)).toEqual([200, 200])
    expect(revoked[0].json().data).toEqual(revoked[1].json().data)
    expect(await app.prisma.fulfillmentTaskLog.findMany({ where: { taskId: task.id, action: 'delegation_revoked' } })).toEqual([
      expect.objectContaining({ operatorId: reviewer.id, metadata: { requestId: newId, applicantId: coordinator.id } })
    ])
    await app.prisma.account.update({ where: { id: coordinator.id }, data: { roles: reviewer.roles as object } })
    expect((await sign(newPath)).statusCode).toBe(403)
    const freshProof = await uploadProof(reviewerHeaders)
    const fresh = await app.inject({ method: 'POST', url: pendingPath.replace('/pending', ''), headers: reviewerHeaders,
      payload: { ...requiredProof, assetIds: [freshProof.json().data.id] } })
    expect(fresh.statusCode, fresh.body).toBe(200)
    const freshId = fresh.json().data.id
    const freshPath = delegationPath.replace(pending.id, freshId)
    expect((await sign(freshPath, reviewerHeaders)).statusCode).toBe(403)
    const reapproved = await app.inject({ method: 'POST', url: '/api/ops' + reviewPath.replace(pending.id, freshId), headers, payload: reviewBody })
    expect(reapproved.statusCode, reapproved.body).toBe(200)
    const stale = await sign(freshPath, reviewerHeaders)
    expect(stale.statusCode, stale.body).toBe(409)
    expect(stale.body).toContain('更正验收版本')
    const original = unsigned
    const storeHeaders = { authorization: 'Bearer ' + pc.token }
    const reopen = () => app.inject({ method: 'POST', url: acceptance + '/reopen', headers: storeHeaders,
      payload: { expectedVersion: original.version, reason: '还车门店已变更，重新核对' } })
    const beforeReopen = await acceptanceSnapshot()
    const deniedReopen = await reopen()
    expect(deniedReopen.statusCode, deniedReopen.body).toBe(403)
    expect(deniedReopen.json().message).toBe('当前员工无权更正此验收版本')
    expect(await acceptanceSnapshot()).toEqual(beforeReopen)
    await app.prisma.account.update({ where: { id: account.id }, data: { roles: [{ id: 14, code: 'store_manager', name: '门店经理', type: 'admin' }] } })
    const printUrl = acceptance + '/print?format=a4&version=1'
    await expectHidden(() => app.inject({ url: printUrl, headers: originalHeaders }))
    const printed = await app.inject({ url: printUrl, headers: storeHeaders })
    const delegated = await app.inject({ url: freshPath, headers: reviewerHeaders })
    expect(printed.statusCode, printed.body).toBe(200)
    expect(delegated.statusCode, delegated.body).toBe(200)
    const html = delegated.json().data.html
    expect(html).toEqual(printed.json().data.html)
    for (const value of ['冻结补油费', '25.99', '交车里程 12345', '发动机舱', contract.id, b.name]) expect(html).toContain(value)
    const reopened = await reopen()
    expect(reopened.statusCode, reopened.body).toBe(200)
    expect(reopened.json().data).toEqual({ version: 2, status: 'draft' })
    unsigned = await saveAndFreeze(storeHeaders, 2, a.id)
    expect(unsigned.version).toBe(3)
    expect(unsigned.content).toEqual(original.content)
    expect(unsigned.contentHash).not.toBe(original.contentHash)
    const previous = await readAcceptanceSnapshot(app.prisma, task.id, original.version)
    const latest = await readAcceptanceSnapshot(app.prisma, task.id, unsigned.version)
    expect(previous?.context).toMatchObject({ storeId: b.id, storeName: b.name })
    expect(latest).toEqual({ ...previous, context: { ...(previous?.context as object), storeId: a.id, storeName: a.name } })
    const refreshed = await app.inject({ url: freshPath, headers: reviewerHeaders })
    expect(refreshed.statusCode, refreshed.body).toBe(200)
    expect(refreshed.json().data.html).toContain(a.name)
    const signed = await sign(freshPath, reviewerHeaders)
    expect(signed.statusCode, signed.body).toBe(200)
    expect(signed.json().data.status).toBe('awaiting_signatures')
    expect((await sign(freshPath, reviewerHeaders)).statusCode).toBe(200)
    expect(await app.prisma.vehicleAcceptanceSignature.findMany({ where: { acceptanceId: unsigned.id }, select: { role: true, actorId: true } })).toEqual([{ role: 'staff', actorId: reviewer.id }])
    const confirmReturn = () => app.inject({ method: 'POST', url: `/api/v1/vehicle-acceptances/${task.id}/sign`, headers: { authorization: 'Bearer ' + customerLogin.json().data.token }, payload: {
      expectedVersion: unsigned.version, contentHash: unsigned.contentHash, confirmed: true,
      strokes: [Array.from({ length: 16 }, (_, i) => ({ x: i / 16, y: (i % 8) / 8 }))]
    } })
    const missingContract = await confirmReturn()
    expect(missingContract.statusCode).toBe(409)
    expect(missingContract.body).toContain('主合同尚未完成签署')
    expect(await app.prisma.vehicleAcceptanceSignature.count({ where: { acceptanceId: unsigned.id, role: 'customer' } })).toBe(0)
    await app.prisma.electronicContract.update({ where: { id: contract.id }, data: { status: 'signed' } })
    for (const response of await Promise.all([confirmReturn(), confirmReturn()])) {
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data.status).toBe('completed')
    }
    expect(await app.prisma.fulfillmentTaskLog.count({ where: { taskId: task.id, action: 'acceptance_completed' } })).toBe(1)
    expect(await app.prisma.fulfillmentTaskCompletionResult.count({ where: { taskId: task.id } })).toBe(1)
    expect(await app.prisma.vehicleAcceptanceSignature.count({ where: { acceptanceId: unsigned.id, role: 'customer', actorId: customer.id } })).toBe(1)
    expect(await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: 'completed' })
  } finally { vi.unstubAllEnvs() }
  const hqWorkbench = await app.inject({ url: '/api/ops/v1/workbench', headers })
  expect(hqWorkbench.statusCode).toBe(200)
  const alert = hqWorkbench.json().data.notifications.find((item: { metadata: { taskId: string } }) => item.metadata.taskId === task.id)
  expect(alert?.title).toBe('门店缺少可办理员工')
  const readPath = `/api/ops/v1/handoff-notifications/${alert.id}/read`
  expect((await app.inject({ method: 'PUT', url: readPath, headers, payload: {} })).statusCode).toBe(200)
  await app.prisma.account.update({ where: { id: coordinator.id }, data: { roles: [] } })
  expect((await app.inject({ method: 'PUT', url: readPath, headers, payload: {} })).statusCode).toBe(404)

  expect((await workspace(mobile.token)).json().data.currentStoreId).toBeNull()
  const revokedWorkbench = await loadWorkbench()
  expect(revokedWorkbench.statusCode).toBe(200)
  expect(revokedWorkbench.json().data).toMatchObject({ summary: { total: 0 }, recentTasks: [], notifications: [] })
  expect((await workspace(mobile.token, b.id)).statusCode).toBe(403)
  expect((await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { authorization: 'Bearer ' + pc.token } })).statusCode).toBe(200)
  expect((await workspace(pc.token)).statusCode).toBe(401)
  expect((await workspace(mobile.token)).statusCode).toBe(200)
  await app.prisma.account.update({ where: { id: account.id }, data: { status: 'disabled' } })
  expect((await workspace(mobile.token)).statusCode).toBe(401)
})

it('两端评价审核按总部归属和实时岗位授权，不以终端或角色名代替权限', async () => {
  const role = { id: 9988, code: 'workspace_rating_reviewer', type: 'admin', name: '评价审核员' }
  await app.prisma.adminRolePermission.create({ data: { roleCode: role.code, roleType: role.type, roleName: role.name, permissions: ['content.ratings.review'] } })
  const account = await app.prisma.account.create({ data: { phone: '13980009888', passwordHash: await hashPassword('Workspace-Test-123'), nickname: '评价审核测试', userType: 'staff', staffScope: 'headquarters', roles: [role] } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: account.phone, password: 'Workspace-Test-123' } })
  expect(login.statusCode).toBe(200)
  const statuses = () => Promise.all(['admin', 'ops'].map(async prefix => (await app.inject({ url: `/api/${prefix}/v1/ratings`, headers: { authorization: `Bearer ${login.json().data.token}` } })).statusCode))
  expect(await statuses()).toEqual([200, 200])
  await app.prisma.account.update({ where: { id: account.id }, data: { roles: [] } })
  expect(await statuses()).toEqual([403, 403])
  await app.prisma.account.update({ where: { id: account.id }, data: { roles: [role], staffScope: 'store' } })
  expect(await statuses()).toEqual([403, 403])
})

it('静态停放工作台只读当前授权门店，撤销绑定后双端旧会话均被拒绝', async ({ onTestFinished }) => {
  const stores = await app.prisma.store.findMany({ where: { status: 'active' }, take: 2 })
  expect(stores).toHaveLength(2)
  const role = { id: 9987, code: 'workspace_parking', type: 'admin', name: '入场验车员' }
  await app.prisma.adminRolePermission.create({ data: { roleCode: role.code, roleType: role.type, roleName: role.name, permissions: ['hosting.parking.intake'] } })
  const employee = await app.prisma.account.create({ data: { phone: '13980009887', passwordHash: await hashPassword('Workspace-Test-123'), nickname: '入场员工', userType: 'staff', staffScope: 'store', roles: [role], staffStores: { create: { storeId: stores[0].id } } } })
  const plan = await app.prisma.staticParkingPlan.create({ data: { id: employee.id, code: employee.id, name: '测试套餐', packageFee: 100, months: 1, vehicleType: 'motorhome_c', parkingType: 'outdoor', benefits: [] } })
  onTestFinished(async () => {
    await app.prisma.$transaction(async tx => {
      const application = { planId: plan.id }
      await tx.staticParkingRecord.deleteMany({ where: { vehicle: { application } } })
      await tx.staticParkingVehicle.deleteMany({ where: { application } })
      await tx.staticParkingApplication.deleteMany({ where: application })
      await tx.staticParkingPlan.delete({ where: { id: plan.id } })
      await tx.vehicle.deleteMany({ where: { id: 'parking-' + employee.id } })
      await tx.store.update({ where: { id: stores[0].id }, data: { staticParkingOutdoor: stores[0].staticParkingOutdoor } })
    })
  })
  const ids = await Promise.all(stores.map(async store => {
    const id = plan.id + store.id
    await app.prisma.staticParkingApplication.create({ data: { id, applicationNo: id, storeId: store.id, accountId: employee.id, planId: plan.id, months: 1, totalFee: 100, status: 'APPROVED', paymentStatus: 'PAID' } })
    return id
  }))
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: employee.phone, password: 'Workspace-Test-123' } })
  const headers = { authorization: 'Bearer ' + login.json().data.token }
  expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId: stores[0].id } })).statusCode).toBe(200)
  await app.prisma.$transaction(tx => notifyParkingStorePaid(tx, { id: ids[0], applicationNo: ids[0], storeId: stores[0].id }))
  const notices = await app.inject({ url: '/api/ops/v1/handoff-notifications', headers })
  expect(notices.statusCode).toBe(200)
  expect(notices.json().data.items).toContainEqual(expect.objectContaining({ metadata: expect.objectContaining({ applicationId: ids[0] }) }))
  expect(await app.prisma.notificationMessage.count({ where: { type: 'static_parking_needs_staff', metadata: { path: '$.applicationId', equals: ids[0] } } })).toBe(0)
  const emptyStore = await app.prisma.store.create({ data: { id: 'parking-uncovered', cityId: stores[0].cityId, name: '无人办理测试门店', address: '测试地址', phone: '10000', latitude: 0, longitude: 0, businessHours: '全天', images: [], facilities: [], services: [] } })
  const unattended = await app.prisma.staticParkingApplication.create({ data: { id: 'parking-uncovered-application', applicationNo: 'parking-uncovered-application', accountId: employee.id, planId: plan.id, storeId: emptyStore.id, months: 1, totalFee: 100, status: 'APPROVED', paymentStatus: 'PAID' } })
  await app.prisma.$transaction(tx => notifyParkingStorePaid(tx, unattended))
  const hq = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  const alerts = await app.inject({ url: '/api/ops/v1/handoff-notifications', headers: { authorization: 'Bearer ' + hq.json().data.token } })
  expect(alerts.statusCode).toBe(200)
  expect(alerts.json().data.items).toContainEqual(expect.objectContaining({ metadata: expect.objectContaining({ applicationId: unattended.id, storeId: emptyStore.id }) }))
  const pages = ['/api/admin', '/api/ops'].map(prefix => prefix + '/v1/hosting/static-parking/workbench')
  for (const url of pages) {
    const page = await app.inject({ url, headers })
    expect(page.statusCode, page.body).toBe(200)
    const visible = page.json().data.map((row: { id: string }) => row.id)
    expect(visible).toContain(ids[0]); expect(visible).not.toContain(ids[1])
  }
  await app.prisma.store.update({ where: { id: stores[0].id }, data: { staticParkingOutdoor: true } })
  const plate = '测B12345'
  const libraryVehicle = await app.prisma.vehicle.create({ data: { id: 'parking-' + employee.id, storeId: stores[0].id, name: '测试房车', brand: '测试', model: '测试', vehicleType: 'rv', status: 'available', seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], parameters: {}, dimensions: {}, tags: [], licensePlate: plate, businessForms: [] } })
  const base = `/v1/hosting/static-parking/${ids[0]}`
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64')
  const uploaded = await app.inject({ method: 'POST', url: '/api/ops' + base + '/media?purpose=check-in', headers: { ...headers, 'content-type': 'multipart/form-data; boundary=proof' }, payload: Buffer.concat([Buffer.from('--proof\r\nContent-Disposition: form-data; name="file"; filename="parking.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from('\r\n--proof--\r\n')]) })
  expect(uploaded.statusCode, uploaded.body).toBe(200)
  const intake = (prefix: string) => app.inject({ method: 'POST', url: prefix + base + '/intake', headers, payload: { vehicleId: libraryVehicle.id, licensePlate: plate, vehicleName: libraryVehicle.name, mileage: 100, description: '入场检查通过', signerName: '现场交车人', mediaIds: [uploaded.json().data.id] } })
  await app.prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: employee.id, storeId: stores[0].id } } })
  for (const url of pages) expect((await app.inject({ url, headers })).statusCode).toBe(403)
  expect((await intake('/api/ops')).statusCode).toBe(403)
  expect((await app.prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: ids[0] } })).status).toBe('APPROVED')
  await app.prisma.staffStoreBinding.create({ data: { accountId: employee.id, storeId: stores[0].id } })
  expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId: stores[0].id } })).statusCode).toBe(200)
  const attempts = await Promise.all(['/api/admin', '/api/ops'].map(intake))
  expect(attempts.map(response => response.statusCode).sort(), attempts.map(response => response.body).join('\n')).toEqual([200, 409])
  const parked = await app.prisma.staticParkingVehicle.findUniqueOrThrow({ where: { applicationId: ids[0] } })
  expect(parked).toMatchObject({ inspectorId: employee.id, libraryVehicleId: libraryVehicle.id })
  expect(await app.prisma.staticParkingRecord.count({ where: { vehicleId: parked.id, kind: 'intake', authorId: employee.id } })).toBe(1)
})
