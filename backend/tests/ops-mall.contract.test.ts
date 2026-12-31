import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { hashPassword } from '../src/lib/auth.js'
import { createApp } from '../src/app.js'

async function withoutSelectedStore(app: Awaited<ReturnType<typeof createApp>>, accountId: string, check: () => Promise<void>) {
  const session = await app.prisma.session.findFirstOrThrow({ where: { accountId, revokedAt: null } })
  expect(session.currentStoreId).toBeTruthy()
  await app.prisma.session.update({ where: { id: session.id }, data: { currentStoreId: null } })
  try { await check() } finally {
    await app.prisma.session.update({ where: { id: session.id }, data: { currentStoreId: session.currentStoreId } })
  }
}

it('现场人员只读取本人门店的分配预约并登记真实到店结果', async () => {
  const app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)
  const stores = await app.prisma.store.findMany({ where: { status: 'active' }, take: 2 })
  const staff = await app.prisma.account.create({ data: { phone: '13900452988', nickname: '看车接待', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', staffScope: 'store', staffStores: { create: stores.map(({ id }) => ({ storeId: id })) }, roles: [] } })
  const listing = await app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '现场预约', storeId: stores[0].id, media: [], publicSnapshot: {}, createdById: staff.id } })
  const lead = await app.prisma.salesLead.create({ data: { accountId: staff.id, assigneeId: staff.id, listingId: listing.id } })
  const appointment = await app.prisma.vehicleViewingAppointment.create({ data: { accountId: staff.id, leadId: lead.id, listingId: listing.id, storeId: stores[0].id, startsAt: new Date(Date.now()-7200000), endsAt: new Date(Date.now()-3600000), contact: {}, status: 'confirmed' } })
  const login = async (phone: string) => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    expect(response.statusCode, response.body).toBe(200)
    return response.json().data.token as string
  }
  const token = await login(staff.phone)
  const selectStore = async (storeId: string) => {
    const response = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${token}` }, payload: { storeId } })
    expect(response.statusCode, response.body).toBe(200)
  }
  await selectStore(stores[0].id)
  const headers = { authorization: `Bearer ${token}` }
  try {
    const admin = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const adminToken = await login(admin.phone)
    const officeUrl = `/api/ops/v1/mall/leads/${lead.id}/assignees`
    expect((await app.inject({ method: 'GET', url: officeUrl, headers })).statusCode).toBe(403)
    await app.prisma.account.update({ where: { id: staff.id }, data: { roles: JSON.parse(JSON.stringify(admin.roles)) } })
    const office = await app.inject({ method: 'GET', url: officeUrl, headers })
    expect(office.statusCode, office.body).toBe(200)
    expect(office.json().data.map((item: { id: string }) => item.id)).toContain(staff.id)
    await app.prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
    expect((await app.inject({ method: 'GET', url: officeUrl, headers })).statusCode).toBe(403)
    const assignees = await app.inject({ method: 'GET', url: `/api/admin/v1/mall/leads/${lead.id}/assignees`, headers: { authorization: `Bearer ${adminToken}` } })
    expect(assignees.statusCode, assignees.body).toBe(200)
    expect(assignees.json().data.map((item: any)=>item.id)).toContain(staff.id)
    await withoutSelectedStore(app, staff.id, async () => {
      const denied = await app.inject({ method: 'GET', url: '/api/ops/v1/mall/appointments', headers })
      expect(denied.statusCode, denied.body).toBe(403)
    })
    const list = await app.inject({ method: 'GET', url: '/api/ops/v1/mall/appointments', headers })
    expect(list.statusCode, list.body).toBe(200)
    expect(list.json().data.items.map((item: any)=>item.id)).toContain(appointment.id)
    await selectStore(stores[1].id)
    const cross = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/appointments/${appointment.id}/result`, headers, payload: { status: 'completed', expectedVersion: appointment.updatedAt.toISOString(), reason: '到店核验' } })
    expect(cross.statusCode).toBe(404)
    await selectStore(stores[0].id)
    await app.prisma.salesLead.update({ where: { id: lead.id }, data: { assigneeId: null } })
    expect((await app.inject({ method: 'GET', url: '/api/ops/v1/mall/appointments', headers })).json().data.items).toEqual([])
    await app.prisma.salesLead.update({ where: { id: lead.id }, data: { assigneeId: staff.id } })
    const result = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/appointments/${appointment.id}/result`, headers, payload: { status: 'completed', expectedVersion: appointment.updatedAt.toISOString(), reason: '已完成现场看车' } })
    expect(result.statusCode, result.body).toBe(200)
    expect(result.json().data.status).toBe('completed')
    expect(result.json().data.contact).toBeUndefined()
    expect(result.json().data.accountId).toBeUndefined()
  } finally {
    await app.prisma.vehicleViewingAppointment.delete({ where: { id: appointment.id } })
    await app.prisma.salesLead.delete({ where: { id: lead.id } })
    await app.prisma.salesListing.delete({ where: { id: listing.id } })
    await app.prisma.account.delete({ where: { id: staff.id } })
    await app.close()
  }
})

it('交付凭证上传严格绑定当前人员和任务', async () => {
  const app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)
  const store = await app.prisma.store.findFirstOrThrow({ where: { status: 'active' } })
  const staff = await app.prisma.account.create({ data: { phone: '13900452987', nickname: '交付人员', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', staffScope: 'store', staffStores: { create: { storeId: store.id } }, roles: [] } })
  const order = await app.prisma.salesTransactionOrder.create({ data: { orderNo: `OPS-${randomUUID()}`, businessType: 'used_vehicle_sale', buyerAccountId: staff.id, status: 'paid', totalAmountCents: 100, paidAmountCents: 100, resourceSnapshot: {}, feeSnapshot: [], createdById: staff.id } })
  const task = await app.prisma.mallDeliveryTask.create({ data: { orderId: order.id, storeId: store.id, assigneeId: staff.id, status: 'in_progress' } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: staff.phone, password: 'Passw0rd!' } })
  expect(login.statusCode, login.body).toBe(200)
  const token = login.json().data.token
  const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${token}` }, payload: { storeId: store.id } })
  expect(workspace.statusCode, workspace.body).toBe(200)
  const boundary = 'mall-delivery-boundary'
  const textPayload = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="delivery.txt"\r\nContent-Type: text/plain\r\n\r\ndelivery evidence\r\n--${boundary}--\r\n`)
  const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#284766' } }).png().toBuffer()
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="delivery.png"\r\nContent-Type: image/png\r\n\r\n`),
    image,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ])
  try {
    await app.prisma.mallDeliveryTask.update({ where: { id: task.id }, data: { assigneeId: null } })
    const forbidden = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/deliveries/${task.id}/evidence/upload`, headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload })
    expect(forbidden.statusCode, forbidden.body).toBe(404)
    expect(await app.prisma.fileAsset.count({ where: { kind: `mall-transfer-${order.id}` } })).toBe(0)
    await app.prisma.mallDeliveryTask.update({ where: { id: task.id }, data: { assigneeId: staff.id } })
    const rejected = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/deliveries/${task.id}/evidence/upload`, headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: textPayload })
    expect(rejected.statusCode, rejected.body).toBe(400)
    expect(await app.prisma.fileAsset.count({ where: { kind: `mall-transfer-${order.id}` } })).toBe(0)
    const uploaded = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/deliveries/${task.id}/evidence/upload`, headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload })
    expect(uploaded.statusCode, uploaded.body).toBe(200)
    const assetId = uploaded.json().data.assetId
    expect(await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: `mall-transfer-${order.id}`, uploadedBy: staff.id } })).not.toBeNull()
    const submit = () => app.inject({ method: 'POST', url: `/api/ops/v1/mall/deliveries/${task.id}/complete`, headers: { authorization: `Bearer ${token}` }, payload: { expectedVersion: task.expectedVersion.toISOString(), evidenceAssetId: assetId, receiver: '测试接收人', note: '已核对交付凭证' } })
    const state = async () => ({
      task: await app.prisma.mallDeliveryTask.findUniqueOrThrow({ where: { id: task.id } }),
      order: await app.prisma.salesTransactionOrder.findUniqueOrThrow({ where: { id: order.id } }),
      evidence: await app.prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } }),
    })
    await withoutSelectedStore(app, staff.id, async () => {
      const before = await state()
      const denied = await submit()
      expect(denied.statusCode, denied.body).toBe(403)
      expect(await state()).toEqual(before)
    })
    const results = await Promise.all([submit(), submit()])
    expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
    const complete = results.find(result => result.statusCode === 200)!
    expect(complete.statusCode, complete.body).toBe(200)
    expect(complete.json().data.status).toBe('completed')
  } finally { await app.prisma.mallDeliveryTask.delete({ where: { id: task.id } }); await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } }); await app.prisma.fileAsset.deleteMany({ where: { kind: `mall-transfer-${order.id}` } }); await app.prisma.account.delete({ where: { id: staff.id } }); await app.close() }
})
