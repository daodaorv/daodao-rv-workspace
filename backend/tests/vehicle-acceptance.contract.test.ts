import sharp from 'sharp'
import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword } from '../src/lib/auth.js'
import { acceptanceContentHash, emptyAcceptanceContent, legacyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'
import { acceptanceMediaKind } from '../src/services/acceptance-media.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = '', pcStoreToken = '', opsToken = '', otherStoreToken = '', customerToken = ''
let taskId = '', unassignedTaskId = '', orderId = ''
const fixtureStaffIds: string[] = []
let originalVehicleStatus = ''
let originalVehiclePlate: string | null = null
const prefix = `TEST-ACCEPTANCE-${randomUUID()}`
const previousEnabled = process.env.UNIFIED_ACCEPTANCE_ENABLED
async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}
async function createStoreStaff(storeId: string) {
  const staff = await prisma.account.create({
    data: {
      phone: `139${Date.now().toString().slice(-8)}`,
      passwordHash: await hashPassword('Passw0rd!'),
      nickname: '车辆验收测试员工',
      userType: 'staff', staffScope: 'store',
      roles: [{ id: 11, code: 'store_customer_service', name: '门店客服', type: 'admin' }],
      staffStores: { create: { storeId } }
    }
  })
  fixtureStaffIds.push(staff.id)
  const token = await login(staff.phone)
  const selected = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${token}` }, payload: { storeId } })
  expect(selected.statusCode, selected.body).toBe(200)
  return { id: staff.id, token }
}
beforeAll(async () => {
  process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true'
  app = await createApp()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
  const customer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  // 系统账号套件会更改种子员工的门店，验收使用本套件创建的明确门店身份。
  const ops = await createStoreStaff('store_hz_001')
  opsToken = ops.token
  const pcStaff = await prisma.account.findUniqueOrThrow({ where: { id: ops.id } })
  pcStoreToken = await login(pcStaff.phone)
  expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${pcStoreToken}` }, payload: { storeId: 'store_hz_001' } })).statusCode).toBe(200)
  otherStoreToken = (await createStoreStaff('store_hz_002')).token
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
  originalVehicleStatus = vehicle.status
  originalVehiclePlate = vehicle.licensePlate
  await prisma.vehicle.update({ where: { id: vehicle.id }, data: { licensePlate: '浙A8V726' } })
  const order = await prisma.order.create({ data: { orderNo: prefix, accountId: customer.id, vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001', pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready', totalAmount: 0, actualAmount: 0, contactName: '测试验收', contactPhone: '13800000000' } })
  orderId = order.id
  await prisma.order.update({ where: { id: orderId }, data: { pricingSnapshot: { guarantees: { vehicleDepositCents: 1000000, violationDepositCents: 500000 } } } })
  await prisma.orderGuaranteeLedger.createMany({ data: [
    { guaranteeNo: `${prefix}-G1`, orderId, orderNo: prefix, accountId: customer.id, guaranteeType: 'rental_deposit', status: 'frozen', amount: 1000000, frozenAmount: 1000000, reason: '验收测试保证金' },
    { guaranteeNo: `${prefix}-G2`, orderId, orderNo: prefix, accountId: customer.id, guaranteeType: 'violation_deposit', status: 'frozen', amount: 500000, frozenAmount: 500000, reason: '验收测试保证金' }
  ] })
  const guarantees = await prisma.orderGuaranteeLedger.findMany({ where: { orderId } })
  await prisma.businessOnlinePayment.createMany({ data: guarantees.map((item) => ({ paymentNo: `${prefix}-${item.guaranteeType}`, businessType: 'order_guarantee', businessId: item.id, accountId: customer.id, provider: 'wechat', amount: item.amount, status: 'success' })) })
  await prisma.electronicContract.create({ data: { businessType: 'rental', businessId: orderId, accountId: customer.id, storeId: 'store_hz_001', templateId: 'rental-pdf-v1', version: 1, title: '验收测试租赁主合同', html: '{}', contentHash: `${prefix}-contract`, signers: [], status: 'signed', createdBy: ops.id } })
  const task = await prisma.fulfillmentTask.create({ data: { taskNo: `${prefix}-1`, orderId, taskType: 'pickup', status: 'pending', assigneeId: ops.id } })
  taskId = task.id
  const other = await prisma.fulfillmentTask.create({ data: { taskNo: `${prefix}-2`, orderId, taskType: 'pickup', status: 'pending' } })
  unassignedTaskId = other.id
})

afterAll(async () => {
  if (previousEnabled === undefined) delete process.env.UNIFIED_ACCEPTANCE_ENABLED
  else process.env.UNIFIED_ACCEPTANCE_ENABLED = previousEnabled
  if (taskId || unassignedTaskId) {
    const ids = (await prisma.fulfillmentTask.findMany({ where: { orderId }, select: { id: true } })).map(task => task.id)
    const mediaKinds = ids.map(id => acceptanceMediaKind(id))
    const uploaded = await prisma.fileAsset.findMany({ where: { kind: { in: mediaKinds } } })
    for (const asset of uploaded) if (asset.path !== 'test-only-no-physical-file') await unlink(asset.path).catch(() => undefined)
    await prisma.vehicleAcceptanceSignature.deleteMany({ where: { acceptance: { taskId: { in: ids } } } })
    await prisma.fileAsset.deleteMany({ where: { kind: { in: mediaKinds } } })
    await prisma.vehicleAcceptanceRevision.deleteMany({ where: { acceptance: { taskId: { in: ids } } } })
    await prisma.vehicleAcceptance.deleteMany({ where: { taskId: { in: ids } } })
    await prisma.fulfillmentTaskLog.deleteMany({ where: { taskId: { in: ids } } })
    await prisma.fulfillmentTaskCompletionResult.deleteMany({ where: { taskId: { in: ids } } })
    await prisma.fulfillmentTask.deleteMany({ where: { id: { in: ids } } })
  }
  if (orderId) {
    const guarantees = await prisma.orderGuaranteeLedger.findMany({ where: { orderId }, select: { id: true } })
    const guaranteeScope = { businessType: 'order_guarantee', businessId: { in: guarantees.map(({ id }) => id) } }
    const payments = await prisma.businessOnlinePayment.findMany({
      where: guaranteeScope,
      include: { refunds: { select: { id: true } } }
    })
    await prisma.financialPostingLedger.deleteMany({
      where: { relatedId: { in: payments.flatMap(payment => [payment.id, ...payment.refunds.map(refund => refund.id)]) } }
    })
    await prisma.businessOnlineRefund.deleteMany({ where: guaranteeScope })
    await prisma.businessOnlinePayment.deleteMany({ where: guaranteeScope })
    await prisma.orderGuaranteeLedger.deleteMany({ where: { orderId } })
    await prisma.electronicContract.deleteMany({ where: { businessType: 'rental', businessId: orderId } })
    await prisma.orderStatusLog.deleteMany({ where: { orderId } })
    await prisma.order.delete({ where: { id: orderId } })
    await prisma.vehicle.update({ where: { id: 'vehicle_001' }, data: { status: originalVehicleStatus, licensePlate: originalVehiclePlate } })
  }
  await prisma.account.deleteMany({ where: { id: { in: fixtureStaffIds } } })
  await app?.close(); await prisma.$disconnect()
})
const path = () => `/api/admin/v1/fulfillment/tasks/${taskId}/acceptance`
const headers = () => ({ authorization: `Bearer ${pcStoreToken}` })
const opsPath = (id = taskId) => `/api/ops/v1/tasks/${id}/acceptance`
const opsHeaders = () => ({ authorization: `Bearer ${opsToken}` })

async function getContextToken(url = path(), author = headers()): Promise<string> {
  const response = await app.inject({ method: 'GET', url, headers: author })
  expect(response.statusCode, response.body).toBe(200)
  return response.json().data.contextToken
}
describe('订单驱动统一验收草稿', () => {
  it('合作服务入场验收要求本人绑定有效手机号，普通入场验收不受影响', async () => {
    const signer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const intakeTaskIds: string[] = []
    const content = emptyAcceptanceContent()
    const contentHash = acceptanceContentHash(content)
    const makeIntake = async (scene: 'cooperation_service' | 'showroom') => {
      const task = await prisma.fulfillmentTask.create({ data: {
        taskNo: `${prefix}-${scene}`, taskType: 'vehicle_intake', status: 'in_progress'
      } })
      intakeTaskIds.push(task.id)
      await prisma.vehicleIntake.create({ data: {
        taskId: task.id, scene, sourceId: `${prefix}-${scene}`, storeId: 'store_hz_001', signerAccountId: signer.id, details: {}
      } })
      await prisma.vehicleAcceptance.create({ data: {
        taskId: task.id, status: 'awaiting_signatures', content, contentHash, createdById: signer.id, updatedById: signer.id
      } })
      return `/api/v1/vehicle-acceptances/${task.id}`
    }
    const customerHeaders = { authorization: `Bearer ${customerToken}` }
    try {
      const cooperation = await makeIntake('cooperation_service')
      const ordinary = await makeIntake('showroom')
      const allowed = await app.inject({ method: 'GET', url: cooperation, headers: customerHeaders })
      expect(allowed.statusCode, allowed.body).toBe(200)

      await prisma.account.update({ where: { id: signer.id }, data: { phone: `WX_${randomUUID().slice(0, 8)}` } })
      const cooperationRequests = [
        { method: 'GET', url: cooperation },
        { method: 'GET', url: `${cooperation}/photos/fixture` },
        { method: 'POST', url: `${cooperation}/sign`, payload: {} },
        { method: 'POST', url: `${cooperation}/refuse`, payload: { expectedVersion: 1, contentHash, reason: '需要更正验收内容' } }
      ] as const
      for (const request of cooperationRequests) {
        const rejected = await app.inject({ ...request, headers: customerHeaders })
        expect(rejected.statusCode, rejected.body).toBe(403)
        expect(rejected.body).toContain('该账号未绑定手机号，请先让对方绑定手机号')
      }
      const ordinaryResult = await app.inject({ method: 'GET', url: ordinary, headers: customerHeaders })
      expect(ordinaryResult.statusCode, ordinaryResult.body).toBe(200)
    } finally {
      await prisma.account.update({ where: { id: signer.id }, data: { phone: signer.phone } })
      const taskId = { in: intakeTaskIds }
      await prisma.vehicleAcceptance.deleteMany({ where: { taskId } })
      await prisma.vehicleIntake.deleteMany({ where: { taskId } })
      await prisma.fulfillmentTask.deleteMany({ where: { id: taskId } })
    }
  })
  it('员工和客户的旧纸签路由均未注册', () => {
    for (const prefix of ['/api/admin/v1/fulfillment/tasks/:id', '/api/ops/v1/tasks/:id']) {
      const url = prefix + '/acceptance/paper'
      expect(app.hasRoute({ method: 'GET', url })).toBe(false)
      expect(app.hasRoute({ method: 'POST', url })).toBe(false)
      expect(app.hasRoute({ method: 'POST', url: url + '/photos' })).toBe(false)
      expect(app.hasRoute({ method: 'GET', url: url + '/photos/:assetId' })).toBe(false)
      expect(app.hasRoute({ method: 'POST', url: url + '/:paperId/review' })).toBe(false)
    }
    expect(app.hasRoute({ method: 'GET', url: '/api/v1/vehicle-acceptances/:taskId/paper/:paperId/photos/:assetId' })).toBe(false)
  })
  it('未显式启用时拒绝使用未验收功能', async () => {
    delete process.env.UNIFIED_ACCEPTANCE_ENABLED
    try { expect((await app.inject({ method: 'GET', url: path(), headers: headers() })).statusCode).toBe(503) }
    finally { process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true' }
  })
  it('从真实任务读取标准模板，身份由后端带入', async () => {
    const response = await app.inject({ method: 'GET', url: path(), headers: headers() })
    expect(response.statusCode).toBe(200)
    expect(response.json().data).toMatchObject({ taskId, orderId, vehicleId: 'vehicle_001', action: 'pickup', record: null, editable: true })
    expect(response.json().data.template.checks).toHaveLength(32)
    expect((await app.inject({method:'PUT',url:`/api/admin/v1/fulfillment/tasks/${taskId}/status`,headers:headers(),payload:{status:'completed'}})).statusCode).toBe(403)
    expect((await app.inject({method:'PUT',url:`/api/ops/v1/tasks/${taskId}/status`,headers:opsHeaders(),payload:{status:'completed'}})).statusCode).toBe(409)
    expect((await app.inject({method:'GET',url:`${path()}/print?format=a4&version=1`,headers:headers()})).statusCode).toBe(409)
  })
  it('旧版未冻结单在员工端显示六步提案，仅显式保存升级，冻结过的单据沿用原模板', async () => {
    const { accountId } = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const task = await prisma.fulfillmentTask.create({ data: { taskNo: `${prefix}-legacy`, orderId, taskType: 'pickup', status: 'in_progress' } })
    const asset = await prisma.fileAsset.create({ data: { kind: acceptanceMediaKind(task.id), url: '', path: 'test-only-no-physical-file', filename: '旧照片.png', mimeType: 'image/png', size: 1 } })
    const old = legacyAcceptanceContent()
    old.mileage = 16350
    old.fuelPercent = 48
    old.checks[0] = { code: 'exterior', result: 'abnormal', remark: '前杠划痕' }
    old.damages.push({ id: 'front-mark', position: '前保险杠', description: '表面有划痕', comparison: 'unverified', overviewAssetId: asset.id, detailAssetId: null })
    old.remark = '请交接员工核对'
    const record = await prisma.vehicleAcceptance.create({ data: { taskId: task.id, version: 4, content: old, contentHash: acceptanceContentHash(old), createdById: accountId, updatedById: accountId } })
    const url = opsPath(task.id)
    const reqHeaders = opsHeaders()
    const read = async () => {
      const response = await app.inject({ method: 'GET', url, headers: reqHeaders })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data
    }
    const proposal = await read()
    expect(proposal).toMatchObject({ record: { version: 4, content: old }, legacyReview: { version: 4, remark: old.remark }, draftContent: { mileage: 16350, fuelPercent: 48, remark: old.remark, templateVersion: 'vehicle-acceptance-v2' } })
    expect(proposal.legacyReview.checks[0]).toMatchObject({ label: '车身外观与玻璃', remark: '前杠划痕', result: 'abnormal' })
    expect(proposal.draftContent.checks).toHaveLength(32)
    expect(proposal.draftContent.checks.every((check: { result: string }) => check.result === 'unchecked')).toBe(true)
    expect(proposal.draftContent.photos).toEqual([{ assetId: asset.id, position: 'other', remark: '' }])
    expect(proposal.draftContent.damages[0]).toEqual({ ...old.damages[0], side: null, x: null, y: null, type: null, baselineDamageId: null })
    expect(await prisma.vehicleAcceptanceRevision.count({ where: { acceptanceId: record.id } })).toBe(0)
    const put = (token: string) => app.inject({ method: 'PUT', url, headers: reqHeaders, payload: { expectedVersion: 4, expectedContextToken: token, content: proposal.draftContent } })
    expect((await put('0'.repeat(64))).statusCode).toBe(409)
    const freeze = await prisma.fulfillmentTaskLog.create({ data: { taskId: task.id, action: 'acceptance_frozen', metadata: { version: 3 } } })
    expect((await read()).draftContent).toBeNull()
    expect((await put(proposal.contextToken)).statusCode).toBe(409)
    await prisma.fulfillmentTaskLog.delete({ where: { id: freeze.id } })
    const saved = await put(proposal.contextToken)
    expect(saved.statusCode, saved.body).toBe(200)
    expect(saved.json().data).toMatchObject({ version: 5, content: proposal.draftContent })
    expect(saved.json().data.readiness).toContain('请核对损伤front-mark的车身标点及类型')
    expect((await put(proposal.contextToken)).json().data.version).toBe(5)
    const updated = await read()
    expect(updated.legacyReview).toEqual(proposal.legacyReview)
    expect(updated.draftContent).toBeNull()
    expect(await prisma.vehicleAcceptanceRevision.findUniqueOrThrow({ where: { acceptanceId_version: { acceptanceId: record.id, version: 4 } } })).toMatchObject({ content: old, contentHash: acceptanceContentHash(old) })
  })
  it('草稿即时展示本次交接的费用，排除其他交接和已取消费用', async () => {
    const returned = await prisma.fulfillmentTask.create({ data: {
      taskNo: `${prefix}-fees`, orderId, taskType: 'return', status: 'pending'
    } })
    const marker = `${prefix}-fee-`
    const lines = [
      { stage: 'pickup', taskId, status: 'pending_confirmation', amount: 1500 },
      { stage: 'return', taskId: returned.id, status: 'pending_confirmation', amount: 500 },
      { stage: 'return', taskId: returned.id, status: 'cancelled', amount: 100 },
      { stage: 'return', taskId: 'other-handoff', status: 'pending_confirmation', amount: 200 }
    ]
    try {
      await prisma.rentalAdditionalCharge.createMany({ data: lines.map(({ amount, status, ...source }, index) => ({
        amount, status, orderId, reason: `${marker}${index}`, createdById: 'test', feeSnapshot: { ...source, quantity: 1 }
      })) })
      for (const [target, amount] of [[taskId, 1500], [returned.id, 500]] as const) {
        const detail = await app.inject({ method: 'GET', url: `/api/admin/v1/fulfillment/tasks/${target}/acceptance`, headers: headers() })
        expect(detail.statusCode, detail.body).toBe(200)
        expect(detail.json().data.fees).toEqual([expect.objectContaining({ amount, quantity: 1 })])
      }
    } finally {
      await prisma.rentalAdditionalCharge.deleteMany({ where: { orderId, reason: { startsWith: marker } } })
      await prisma.fulfillmentTask.delete({ where: { id: returned.id } })
    }
  })
  it('登录与门店权限不可绕过', async () => {
    expect((await app.inject({ method: 'GET', url: path() })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: path(), headers: { authorization: `Bearer ${customerToken}` } })).statusCode).toBe(403)
    const opsUrl = opsPath(unassignedTaskId)
    const outsideHeaders = { authorization: `Bearer ${otherStoreToken}` }
    expect((await app.inject({ method: 'GET', url: opsUrl, headers: outsideHeaders })).statusCode).toBe(404)
    const response = await app.inject({ method: 'GET', url: opsUrl, headers: opsHeaders() })
    expect(response.statusCode, response.body).toBe(200)
    const draft = await app.inject({ method: 'PUT', url: opsUrl, headers: opsHeaders(), payload: { expectedVersion: 0, expectedContextToken: await getContextToken(opsUrl, opsHeaders()), content: emptyAcceptanceContent() } })
    expect(draft.statusCode, draft.body).toBe(200)
    expect(draft.json().data.version).toBe(1)
    expect(await prisma.fulfillmentTaskLog.findFirstOrThrow({ where: { taskId: unassignedTaskId, action: 'acceptance_draft_saved' } })).toMatchObject({ operatorSource: 'mobile_admin' })
  })
  it('保存并跨端读取，重复请求不新增版本，订单状态不变', async () => {
    const payload = { expectedVersion: 0, expectedContextToken: await getContextToken(), content: emptyAcceptanceContent() }
    const first = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload })
    expect(first.statusCode, first.body).toBe(200)
    expect(await prisma.fulfillmentTaskLog.findFirstOrThrow({ where: { taskId, action: 'acceptance_draft_saved' } })).toMatchObject({ operatorSource: 'admin_console' })
    const retry = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload })
    expect(retry.statusCode, retry.body).toBe(200)
    expect(retry.json().data.version).toBe(1)
    const read = await app.inject({ method: 'GET', url: opsPath(), headers: opsHeaders() })
    expect(read.statusCode, read.body).toBe(200)
    expect(read.json().data).toMatchObject({ context: { contractNo: expect.any(String), vehicleImage: expect.any(String) }, record: { content: payload.content, customerSigned: false, staffSigned: false } })
    expect(await prisma.vehicleAcceptanceRevision.count({ where: { acceptanceId: first.json().data.id } })).toBe(1)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('ready')
  })
  it('旧版本与并发更新不能覆盖新版本', async () => {
    const expectedContextToken = await getContextToken()
    const content = { ...emptyAcceptanceContent(), mileage: 1200 }
    const stale = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 0, expectedContextToken, content } })
    expect(stale.statusCode).toBe(409)
    const results = await Promise.all([1201, 1202].map(mileage => app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 1, expectedContextToken, content: { ...content, mileage } } })))
    expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
  })
  it('不能夹带订单ID或引用陌生附件', async () => {
    const response = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content: { ...emptyAcceptanceContent(), orderId: 'wrong-order' } } })
    expect(response.statusCode).toBe(400)
    const photo = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, expectedContextToken: await getContextToken(), content: { ...emptyAcceptanceContent(), photos: [{ assetId: 'foreign-photo', position: 'front', remark: '' }] } } })
    expect(photo.statusCode).toBe(403)
  })
  it('订单状态不匹配或任务已结束时拒绝保存', async () => {
    await prisma.order.update({ where: { id: orderId }, data: { status: 'in_use' } })
    expect((await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content: emptyAcceptanceContent() } })).statusCode).toBe(409)
    await prisma.order.update({ where: { id: orderId }, data: { status: 'ready' } })
    await prisma.fulfillmentTask.update({ where: { id: taskId }, data: { status: 'completed' } })
    expect((await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content: emptyAcceptanceContent() } })).statusCode).toBe(409)
  })
  it('冻结内容后双角色签署，防空白、防串角色、防篡改，旧完成接口不能绕过', async () => {
    await prisma.fulfillmentTask.update({ where: { id: taskId }, data: { status: 'pending' } })
    const blocked = await app.inject({ method: 'PUT', url: `/api/ops/v1/tasks/${taskId}/status`, headers: opsHeaders(), payload: { status: 'completed' } })
    expect(blocked.statusCode).toBe(409)
    const content = emptyAcceptanceContent()
    content.handoverAt = new Date().toISOString()
    content.urea = 'full'
    content.fuelPercent = 80
    content.acknowledgements = {inspection:true,terms:true,training:true,trialDrive:true,safety:true}
    content.inventory.forEach(item => {
      item.quantity = 1
      item.state = '完好'
    })
    content.mileage = 100
    content.conclusion = 'normal'
    content.checks.forEach(item => { item.result = 'normal' })
    for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard'] as const) {
      const asset = await prisma.fileAsset.create({ data: { kind: acceptanceMediaKind(taskId), url: '', path: 'test-only-no-physical-file', filename: 'test.png', mimeType: 'image/png', size: 1 } })
      content.photos.push({ assetId: asset.id, position, remark: '' })
    }
    const originalPlate = (await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })).licensePlate
    const oldToken = await getContextToken()
    await prisma.vehicle.update({ where: { id: 'vehicle_001' }, data: { licensePlate: null } })
    try {
      expect(await getContextToken()).not.toBe(oldToken)
      for (const expectedContextToken of [undefined, oldToken]) {
        const stale = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, expectedContextToken, content } })
        expect(stale.statusCode, stale.body).toBe(409)
      }
      expect((await prisma.vehicleAcceptance.findUniqueOrThrow({ where: { taskId } })).version).toBe(2)
    } finally {
      await prisma.vehicle.update({ where: { id: 'vehicle_001' }, data: { licensePlate: originalPlate } })
    }
    const saved = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, expectedContextToken: await getContextToken(), content } })
    expect(saved.statusCode, saved.body).toBe(200)
    const lateCharge = await prisma.rentalAdditionalCharge.create({ data: { orderId, amount: 1000, reason: '保存后新增费用', createdById: 'test' } })
    try {
      const freeze = await app.inject({ method: 'POST', url: `${opsPath()}/freeze`, headers: opsHeaders(), payload: { expectedVersion: 3 } })
      expect(freeze.statusCode, freeze.body).toBe(409)
      expect(freeze.json().message).toContain('重新保存')
    } finally {
      await prisma.rentalAdditionalCharge.delete({ where: { id: lateCharge.id } })
    }
    const frozen = await app.inject({ method: 'POST', url: `${opsPath()}/freeze`, headers: opsHeaders(), payload: { expectedVersion: 3 } })
    expect(frozen.statusCode, frozen.body).toBe(200)
    const frozenEdit = await app.inject({ method: 'PUT', url: opsPath(), headers: opsHeaders(), payload: { expectedVersion: 3, content: { ...content, mileage: 101 } } })
    expect(frozenEdit.statusCode, frozenEdit.body).toBe(409)
    const sign = { expectedVersion: 3, contentHash: frozen.json().data.contentHash, confirmed: true, strokes: [Array.from({length:20},(_,i)=>({x:i/20,y:(i%3)/3}))] }
    const customerPath = `/api/v1/vehicle-acceptances/${taskId}`
    expect((await app.inject({ method: 'GET', url: customerPath, headers: { authorization: `Bearer ${adminToken}` } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: `${path()}/sign`, headers: headers(), payload: { ...sign, strokes: [] } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `${path()}/sign`, headers: headers(), payload: { ...sign, contentHash: '0'.repeat(64) } })).statusCode).toBe(409)
    const staff = await app.inject({ method: 'POST', url: `${opsPath()}/sign`, headers: opsHeaders(), payload: sign })
    expect(staff.statusCode, staff.body).toBe(200)
    expect(staff.json().data.status).toBe('awaiting_signatures')
    const beforeCustomer = await app.inject({ method: 'GET', url: customerPath, headers: { authorization: `Bearer ${customerToken}` } })
    expect(beforeCustomer.json().data).toMatchObject({ staffSigned: true, signed: false })
    const originalContract = await prisma.electronicContract.findFirstOrThrow({
      where: { businessType: 'rental', businessId: orderId },
      select: { accountId: true, storeId: true, templateId: true, createdBy: true }
    })
    const replacement = await prisma.electronicContract.create({ data: {
      ...originalContract, businessType: 'rental', businessId: orderId, version: 2,
      title: '待签新版租赁主合同', html: '{}', contentHash: `${prefix}-contract-v2`, signers: [], status: 'draft'
    } })
    const unsignedContractResponse = await app.inject({ method: 'POST', url: `${customerPath}/sign`, headers: { authorization: `Bearer ${customerToken}` }, payload: sign })
    expect(unsignedContractResponse.statusCode, unsignedContractResponse.body).toBe(409)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('ready')
    expect(await prisma.vehicleAcceptanceSignature.count({ where: { acceptance: { taskId } } })).toBe(1)
    await prisma.electronicContract.update({ where: { id: replacement.id }, data: { status: 'signed' } })
    const currentOrder = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const overdueSpecialOrder = await prisma.order.create({ data: {
      orderNo: `${prefix}-overdue`, accountId: currentOrder.accountId, vehicleId: currentOrder.vehicleId,
      pickupStoreId: currentOrder.pickupStoreId, returnStoreId: currentOrder.returnStoreId,
      specialOfferId: 'offer_hz_qdh_3d', pickupTime: new Date(Date.now() - 2 * 86400000),
      returnTime: new Date(Date.now() - 86400000), status: 'in_use', totalAmount: 0, actualAmount: 0,
      contactName: currentOrder.contactName, contactPhone: currentOrder.contactPhone
    } })
    try {
      const blocked = await app.inject({ method: 'POST', url: `${customerPath}/sign`, headers: { authorization: `Bearer ${customerToken}` }, payload: sign })
      expect(blocked.statusCode, blocked.body).toBe(409)
      expect(blocked.json().message).toContain('未完成还车')
    } finally {
      await prisma.order.delete({ where: { id: overdueSpecialOrder.id } })
    }
    const customer = await app.inject({ method: 'POST', url: `${customerPath}/sign`, headers: { authorization: `Bearer ${customerToken}` }, payload: sign })
    expect(customer.statusCode, customer.body).toBe(200)
    expect(customer.json().data.status).toBe('completed')
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('in_use')
    expect((await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId } })).status).toBe('completed')
    expect(await prisma.fulfillmentTask.count({ where: { orderId, taskType: 'return' } })).toBe(1)
    expect((await app.inject({ method: 'POST', url: `${customerPath}/sign`, headers: { authorization: `Bearer ${customerToken}` }, payload: sign })).statusCode).toBe(200)
    expect(await prisma.vehicleAcceptanceSignature.count({ where: { acceptance: { taskId } } })).toBe(2)
    const readAcceptance = () => prisma.vehicleAcceptance.findUniqueOrThrow({ where: { taskId }, include: { signatures: { orderBy: { id: 'asc' } } } })
    const staffRead = await app.inject({ method: 'GET', url: opsPath(), headers: opsHeaders() })
    expect(staffRead.json().data.record).toMatchObject({ staffSigned: true, customerSigned: true })
    const beforePrinting = await readAcceptance()
    const printed = await app.inject({method:'GET',url:`${path()}/print?format=thermal80&version=3`,headers:headers()})
    expect(printed.statusCode, printed.body).toBe(200)
    expect(printed.json().data.html).toContain('查阅完整电子验收资料')
    expect((await app.inject({method:'GET',url:`${path()}/print?format=thermal80&version=2`,headers:headers()})).statusCode).toBe(409)
    expect((await app.inject({method:'GET',url:`${path()}/print?format=thermal80&version=3`,headers:{authorization:`Bearer ${customerToken}`}})).statusCode).toBe(403)
    expect(await readAcceptance()).toEqual(beforePrinting)
    expect(await prisma.fulfillmentTask.count({ where: { orderId, taskType: 'return' } })).toBe(1)
    expect((await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 3, content } })).statusCode).toBe(409)
  })
  it('照片受任务权限保护，拒绝伪图片和跨任务读取', async () => {
    const completedTaskId = taskId
    taskId = unassignedTaskId
    const boundary = 'acceptance-test-boundary'
    function multipart(bytes: Buffer) { return Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="photo.png"\r\nContent-Type: image/png\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]) }
    const uploadHeaders = { ...opsHeaders(), 'content-type': `multipart/form-data; boundary=${boundary}` }
    expect((await app.inject({method:'POST',url:`${opsPath()}/photos?source=album&label=photo&requestKey=test-1`,headers:uploadHeaders,payload:multipart(Buffer.from('not an image'))})).statusCode).toBe(400)
    const png = await sharp({create:{width:64,height:64,channels:3,background:'white'}}).png().toBuffer()
    const camera = `photos?source=camera&label=photo&requestKey=camera-1&capturedAt=${encodeURIComponent(new Date().toISOString())}`
    const captured = await app.inject({ method: 'POST', url: `${opsPath()}/${camera}`, headers: uploadHeaders, payload: multipart(png) })
    expect(captured.statusCode, captured.body).toBe(200)
    const uploaded = await app.inject({method:'POST',url:`${opsPath()}/photos?source=album&label=photo&requestKey=test-1`,headers:uploadHeaders,payload:multipart(png)})
    expect(uploaded.statusCode,uploaded.body).toBe(200)
    const id=uploaded.json().data.id
    expect(uploaded.json().data.url).toBeUndefined()
    expect((await app.inject({method:'GET',url:`${path()}/photos/${id}`})).statusCode).toBe(401)
    expect((await app.inject({method:'GET',url:`/api/admin/v1/fulfillment/tasks/${completedTaskId}/acceptance/photos/${id}`,headers:headers()})).statusCode).toBe(404)
    const read=await app.inject({method:'GET',url:`${path()}/photos/${id}`,headers:headers()})
    expect(read.statusCode).toBe(200)
    expect((await sharp(read.rawPayload).metadata()).height).toBeGreaterThan(64)
    const original = await app.inject({method:'GET',url:`${path()}/photos/${id}?original=1`,headers:headers()})
    expect(original.rawPayload).toEqual(png)
    const retry = await app.inject({method:'POST',url:`${opsPath()}/photos?source=album&label=photo&requestKey=test-1`,headers:uploadHeaders,payload:multipart(png)})
    expect(retry.json().data.id).toBe(id)
    expect(read.headers['cache-control']).toBe('private, no-store')
    expect((await app.inject({method:'GET',url:`/api/v1/vehicle-acceptances/${taskId}/photos/${id}`,headers:{authorization:`Bearer ${customerToken}`}})).statusCode).toBe(404)
    taskId = completedTaskId
    expect((await app.inject({method:'POST',url:`${opsPath()}/photos?source=album&label=photo&requestKey=test-1`,headers:uploadHeaders,payload:multipart(png)})).statusCode).toBe(409)
  })
  it('还车客户先签、员工后签自动完成订单，重复签署不重复生成整备任务', async ({ onTestFinished }) => {
    const task = await prisma.fulfillmentTask.findFirstOrThrow({ where: { orderId, taskType: 'return' } })
    const legacyStatus = () => app.inject({
      method: 'PUT', url: `/api/ops/v1/tasks/${task.id}/status`, headers: opsHeaders(),
      payload: { status: 'completed' }
    })
    process.env.UNIFIED_ACCEPTANCE_ENABLED = 'false'
    try {
      expect((await legacyStatus()).statusCode).toBe(409)
    } finally {
      process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true'
    }
    const url = `/api/admin/v1/fulfillment/tasks/${task.id}/acceptance`
    const original = await prisma.vehicleAcceptance.findUniqueOrThrow({ where: { taskId } })
    const content = JSON.parse(JSON.stringify(original.content))
    content.photos = []
    for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard']) {
      const asset = await prisma.fileAsset.create({ data: { kind: acceptanceMediaKind(task.id), url: '', path: 'test-only-no-physical-file', filename: 'return.png', mimeType: 'image/png', size: 1 } })
      content.photos.push({ assetId: asset.id, position, remark: '' })
    }
    expect((await app.inject({ method:'PUT', url, headers:headers(), payload:{expectedVersion:0,expectedContextToken:await getContextToken(url),content} })).statusCode).toBe(200)
    const frozen = await app.inject({ method:'POST', url:url+'/freeze', headers:headers(), payload:{expectedVersion:1} })
    expect(frozen.statusCode, frozen.body).toBe(200)
    const sign = { expectedVersion:1, contentHash:frozen.json().data.contentHash, confirmed:true, strokes:[Array.from({length:20},(_,i)=>({x:i/20,y:(i%3)/3}))] }
    const customerHeaders = { authorization:`Bearer ${customerToken}` }
    const customerUrl = `/api/v1/vehicle-acceptances/${task.id}`
    const signed = await app.inject({ method: 'POST', url: customerUrl + '/sign', headers: customerHeaders, payload: sign })
    expect(signed.statusCode, signed.body).toBe(200)
    expect(signed.json().data).toMatchObject({ status: 'awaiting_signatures' })
    const customerRead = await app.inject({ method: 'GET', url: customerUrl, headers: customerHeaders })
    expect(customerRead.statusCode, customerRead.body).toBe(200)
    expect(customerRead.json().data).toMatchObject({ signed: true })
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).status).toBe('in_use')
    const refused = await app.inject({ method: 'POST', url: customerUrl + '/refuse', headers: customerHeaders, payload: { expectedVersion: 1, contentHash: sign.contentHash, reason: '需要更正仪表里程' } })
    expect(refused.statusCode, refused.body).toBe(200)
    expect(refused.json().data).toMatchObject({ status: 'disputed' })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('in_use')
    expect((await app.inject({method:'POST',url:url+'/sign',headers:headers(),payload:sign})).statusCode).toBe(409)
    const reopenPayload = { expectedVersion: 1, reason: '客户异议核实后更正' }
    const opsReopen = await app.inject({ method: 'POST', url: opsPath(task.id) + '/reopen', headers: opsHeaders(), payload: reopenPayload })
    expect(opsReopen.statusCode, opsReopen.body).toBe(403)
    expect((await app.inject({ method: 'POST', url: url + '/reopen', headers: headers(), payload: reopenPayload })).statusCode).toBe(403)
    const reviewer = await createStoreStaff('store_hz_001')
    const role = { id: 9409, code: 'acceptance_test_reviewer', type: 'admin', name: '验收更正人员' }
    const operator = { id: 9410, code: 'acceptance_test_operator', type: 'admin', name: '本店验收人员' }
    await prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, roleType: role.type, permissions: ['rental.handoff.operate', 'fulfillment.acceptance.reopen'] } })
    await prisma.adminRolePermission.create({ data: { roleCode: operator.code, roleName: operator.name, roleType: operator.type, permissions: ['rental.handoff.operate'] } })
    onTestFinished(async () => { await prisma.adminRolePermission.deleteMany({ where: { roleCode: { in: [role.code, operator.code] } } }) })
    await prisma.staffStoreBinding.create({ data: { accountId: reviewer.id, storeId: 'store_hz_002' } })
    await prisma.staffStoreRoleGrant.createMany({ data: [
      { accountId: reviewer.id, storeId: 'store_hz_001', roleCode: operator.code },
      { accountId: reviewer.id, storeId: 'store_hz_002', roleCode: role.code }
    ] })
    await prisma.account.update({ where: { id: reviewer.id }, data: { roles: [role, operator], usesScopedRoleGrants: true } })
    const denied = await app.inject({ method: 'POST', url: url + '/reopen', headers: { authorization: `Bearer ${reviewer.token}` }, payload: reopenPayload })
    expect(denied.statusCode, denied.body).toBe(403)
    await prisma.staffStoreRoleGrant.create({ data: { accountId: reviewer.id, storeId: 'store_hz_001', roleCode: role.code } })
    const reopened = await app.inject({ method: 'POST', url: url + '/reopen', headers: { authorization: `Bearer ${reviewer.token}` }, payload: reopenPayload })
    expect(reopened.statusCode, reopened.body).toBe(200)
    expect(reopened.json().data).toMatchObject({ version: 2, status: 'draft' })
    const history = await app.inject({ method: 'GET', url: url + '/print?format=thermal80&version=1', headers: headers() })
    expect(history.statusCode, history.body).toBe(200)
    expect(history.json().data.html).toContain('历史冻结版本')
    expect(history.json().data.html).toContain(sign.contentHash)
    expect(await prisma.vehicleAcceptanceSignature.count({where:{acceptance:{taskId:task.id},version:1}})).toBe(1)
    expect((await app.inject({method:'POST',url:url+'/freeze',headers:headers(),payload:{expectedVersion:2}})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:customerUrl+'/sign',headers:customerHeaders,payload:sign})).statusCode).toBe(409)
    sign.expectedVersion=2
    expect((await app.inject({method:'POST',url:customerUrl+'/sign',headers:customerHeaders,payload:sign})).statusCode).toBe(200)
    const finish = () => app.inject({ method: 'POST', url: url + '/sign', headers: headers(), payload: sign })
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const guaranteesBefore = await prisma.orderGuaranteeLedger.findMany({ where: { orderId }, orderBy: { id: 'asc' } })
    const latestContract = await prisma.electronicContract.findFirstOrThrow({
      where: { businessType: 'rental', businessId: orderId }, orderBy: [{ createdAt: 'desc' }, { version: 'desc' }]
    })
    await prisma.electronicContract.update({ where: { id: latestContract.id }, data: { status: 'draft' } })
    try {
      const unsigned = await finish()
      expect(unsigned.statusCode, unsigned.body).toBe(409)
      expect(unsigned.json().message).toContain('当前租赁主合同尚未完成签署')
    } finally {
      await prisma.electronicContract.update({ where: { id: latestContract.id }, data: { status: latestContract.status } })
    }
    const incident = await prisma.orderIncidentReport.create({
      data: {
        orderId, reportNo: `${prefix}-open-incident`, reportType: 'breakdown', description: '还车前已申报故障',
        imageUrls: [], contactPhone: '13800000000', address: '测试门店'
      }
    })
    try {
      const blocked = await finish()
      expect(blocked.statusCode, blocked.body).toBe(409)
      expect(blocked.json().message).toContain('待处理异常')
      expect(await prisma.orderGuaranteeLedger.findMany({ where: { orderId }, orderBy: { id: 'asc' } })).toEqual(guaranteesBefore)
    } finally {
      await prisma.orderIncidentReport.delete({ where: { id: incident.id } })
    }
    const completed = await finish()
    expect(completed.statusCode, completed.body).toBe(200)
    expect(completed.json().data).toMatchObject({ status: 'completed' })
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).status).toBe('completed')
    const snapshot = await prisma.hostingOrderCompletionSnapshot.findUniqueOrThrow({ where: { orderId } })
    expect(snapshot).toMatchObject({ orderId, vehicleId: 'vehicle_001' })
    const taskCount = await prisma.fulfillmentTask.count({where:{orderId}})
    expect((await app.inject({method:'POST',url:url+'/sign',headers:headers(),payload:sign})).statusCode).toBe(200)
    expect(await prisma.fulfillmentTask.count({where:{orderId}})).toBe(taskCount)
    expect(await prisma.fulfillmentTaskCompletionResult.count({where:{taskId:task.id}})).toBe(1)
    expect(await prisma.hostingOrderCompletionSnapshot.findUnique({ where: { orderId } })).toEqual(snapshot)
  })
  it('拒绝提车并发重放只取消一次并释放车辆锁', async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    try {
      const task = await prisma.fulfillmentTask.create({
        data: { orderId, taskNo: `${prefix}-refusal`, taskType: 'pickup', status: 'pending' }
      })
      const content = emptyAcceptanceContent()
      const contentHash = acceptanceContentHash(content)
      await prisma.vehicleAcceptance.create({ data: {
        taskId: task.id, version: 1, status: 'awaiting_signatures', content, contentHash,
        createdById: order.accountId, updatedById: order.accountId
      } })
      const lock = await prisma.vehicleLock.create({ data: {
        vehicleId: order.vehicleId, accountId: order.accountId, orderNo: order.orderNo,
        startDate: order.pickupTime, endDate: order.returnTime, expiresAt: order.returnTime, lockType: 'customer_order'
      } })
      try {
        await prisma.order.update({ where: { id: orderId }, data: { status: 'ready' } })
        const refuse = () => app.inject({
          method: 'POST', url: `/api/v1/vehicle-acceptances/${task.id}/refuse`,
          headers: { authorization: `Bearer ${customerToken}` },
          payload: { expectedVersion: 1, contentHash, intent: 'refuse_pickup', reason: '验收发现车况与交付约定不一致' }
        })
        for (const response of await Promise.all([refuse(), refuse()])) {
          expect(response.statusCode, response.body).toBe(200)
        }
        expect(await prisma.order.findUnique({ where: { id: orderId } })).toMatchObject({ status: 'cancelled' })
        expect(await prisma.vehicleLock.findUnique({ where: { id: lock.id } })).toMatchObject({ releasedAt: expect.any(Date) })
        expect(await prisma.fulfillmentTask.findUnique({ where: { id: task.id } })).toMatchObject({ status: 'cancelled' })
        expect(await prisma.fulfillmentTaskLog.count({ where: { taskId: task.id, action: 'acceptance_refused' } })).toBe(1)
      } finally {
        await prisma.vehicleLock.delete({ where: { id: lock.id } })
      }
    } finally {
      await prisma.order.update({ where: { id: orderId }, data: {
        status: order.status, inventoryDecisionStatus: order.inventoryDecisionStatus, inventoryDecisionReason: order.inventoryDecisionReason
      } })
    }
  })

  it.each([
    { label: '原状旧伤', comparison: 'existing', repair: false, expectedTasks: 0 },
    { label: '新伤待核实', comparison: 'new', repair: false, expectedTasks: 0 },
    { label: '新伤转维修', comparison: 'new', repair: true, expectedTasks: 1 }
  ] as const)('还车双签及签署重试按本版处置派工：$label', async ({ comparison, repair, expectedTasks }) => {
    const source = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const task = await prisma.fulfillmentTask.create({ data: {
      orderId, taskNo: `${prefix}-${randomUUID()}`, taskType: 'return', status: 'in_progress'
    } })
    const content = emptyAcceptanceContent()
    content.conclusion = comparison === 'existing' ? 'normal' : 'exception'
    content.remark = '双方已核对本次还车损伤'
    content.damages.push({
      id: '本次损伤', comparison, ...(repair ? { disposition: 'repair' as const } : {}),
      side: 'front', x: 0.5, y: 0.5, type: 'scratch', position: '前保险杠', description: '表面划痕',
      overviewAssetId: 'overview', detailAssetId: 'detail', baselineDamageId: comparison === 'existing' ? '交车旧伤' : null
    })
    const contentHash = acceptanceContentHash(content)
    await prisma.vehicleAcceptance.create({ data: {
      taskId: task.id, version: 1, status: 'awaiting_signatures', content, contentHash,
      createdById: source.accountId, updatedById: source.accountId
    } })
    await prisma.order.update({ where: { id: orderId }, data: { status: 'in_use' } })
    const sign = { expectedVersion: 1, contentHash, confirmed: true, strokes: [Array.from({ length: 20 }, (_, i) => ({ x: i / 20, y: (i % 3) / 3 }))] }
    const repairs = () => prisma.fulfillmentTask.count({ where: { orderId, taskType: 'repair' } })
    const staffSign = () => app.inject({ method: 'POST', url: `/api/admin/v1/fulfillment/tasks/${task.id}/acceptance/sign`, headers: headers(), payload: sign })
    try {
      const owner = await app.inject({ method: 'POST', url: `/api/v1/vehicle-acceptances/${task.id}/sign`, headers: { authorization: `Bearer ${customerToken}` }, payload: sign })
      expect(owner.statusCode, owner.body).toBe(200)
      expect(await repairs()).toBe(0)
      for (const reply of [await staffSign(), await staffSign()]) {
        expect(reply.statusCode, reply.body).toBe(200)
        expect(reply.json().data.status).toBe('completed')
      }
      expect(await repairs()).toBe(expectedTasks)
      const result = await prisma.fulfillmentTaskCompletionResult.findUniqueOrThrow({ where: { taskId: task.id } })
      expect(result.metrics).toMatchObject({ damages: content.damages })
    } finally {
      await prisma.order.update({ where: { id: orderId }, data: { status: source.status } })
    }
  })
})
