import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { salesFinance } from './fixtures/sales-staff.js'
import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from '../src/lib/auth.js'
import { createApp } from '../src/app.js'
import { randomUUID } from 'node:crypto'

let finance: Awaited<ReturnType<typeof salesFinance>>
let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let listingId = ''
let reviewerToken = ''
let reviewerId = ''
const viewingStoreId = `viewing-mall-${randomUUID()}`
let viewingSlots: Array<{ id: string; startsAt: string }> = []

async function loginStaff(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json().data.token as string
}

function proofUpload(url: string, authorization: string, filename: string, mimeType: string, bytes: Buffer) {
  const boundary = 'isolated-mall-proof'
  return app.inject({ method: 'POST', url, headers: { authorization, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]) })
}

async function expectDeniedWithoutRoles(accountId: string, request: () => PromiseLike<{ statusCode: number; body: string }>, state: () => Promise<unknown>) {
  const { roles } = await app.prisma.account.findUniqueOrThrow({ where: { id: accountId } })
  await app.prisma.account.update({ where: { id: accountId }, data: { roles: [] } })
  try {
    const before = await state()
    const denied = await request()
    expect(denied.statusCode, denied.body).toBe(403)
    expect(await state()).toEqual(before)
  } finally {
    await app.prisma.account.update({ where: { id: accountId }, data: { roles: JSON.parse(JSON.stringify(roles)) } })
  }
}

async function mandateState(id: string) {
  return {
    mandate: await app.prisma.consignmentMandate.findUniqueOrThrow({ where: { id } }),
    references: await app.prisma.fileAssetReference.count({ where: { ownerId: id } }),
    assets: await app.prisma.fileAsset.count({ where: { kind: { in: ['mall-consignment-authorization-' + id, 'mall-consignment-settlement-' + id] } } }),
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)
  finance = await salesFinance(app)
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  token = login.json().data.token
  const reviewer = await app.prisma.account.create({ data: { phone: '13900560001', passwordHash: await hashPassword('Passw0rd!'), nickname: '商城独立审核测试人员', userType: 'staff', staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: 'PC管理员', type: 'admin' }] } })
  reviewerId = reviewer.id
  reviewerToken = await loginStaff(reviewer.phone)
  listingId = `mall-test-${randomUUID()}`
  const store = await app.prisma.store.create({
    data: {
      id: viewingStoreId, cityId: '310000', name: '商城预约测试门店', address: '测试地址',
      phone: '13800000000', latitude: 31, longitude: 121, status: 'active',
      businessHours: '09:00-18:00', mallViewingCapacity: 1, images: [], facilities: [], services: []
    }
  })
  await app.prisma.salesListing.create({ data: { id: listingId, storeId: store.id, listingType: 'new_preorder', status: 'published', title: '测试预售房车', publicSnapshot: { description: '测试车源', ownerPhone: 'PRIVATE-PHONE', cost: 123, commissionFloor: 456 }, media: [{ url: '/public/car.jpg', ownerPhone: 'PRIVATE-PHONE' }], createdById: 'test' } })
  const quote = await app.prisma.salesListingQuote.create({ data: { listingId, version: 1, amountCents: 12000000, snapshot: { amountCents: 12000000 }, status: 'published', createdById: 'test' } })
  await app.prisma.salesListing.update({ where: { id: listingId }, data: { currentQuoteId: quote.id } })
  const slots = await app.inject({ method: 'GET', url: `/api/v1/mall/listings/${listingId}/viewing-slots` })
  expect(slots.statusCode, slots.body).toBe(200)
  viewingSlots = slots.json().data.items
})
afterAll(async () => {
  if (!app) return
  try {
    await app.prisma.vehicleViewingAppointment.deleteMany({ where: { listingId } })
    await app.prisma.salesLead.deleteMany({ where: { listingId } })
    await app.prisma.salesListingQuote.deleteMany({ where: { listingId } })
    await app.prisma.salesListing.deleteMany({ where: { id: listingId } })
    await app.prisma.mallViewingSlot.deleteMany({ where: { storeId: viewingStoreId } })
    await app.prisma.store.deleteMany({ where: { id: viewingStoreId } })
    if (reviewerId) await app.prisma.account.delete({ where: { id: reviewerId } })
  } finally {
    await finance?.remove(); await app.close()
  }
})

describe('mall public contracts', () => {
  it('rejects client supplied sell application image URLs', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/mall/sell-applications',
      headers: { authorization: `Bearer ${token}` },
      payload: { brandModelText: '严格媒体契约测试', contact: {}, vehicleInfo: {}, imageUrls: ['https://example.invalid/photo.jpg'] }
    })
    expect(response.statusCode, response.body).toBe(400)
  })

  it('stores a structured consignment assessment with audit fields', async () => {
    const owner = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: owner.id, status: 'submitted', evaluation: {}, authorization: {}, settlement: {} } })
    try {
      const response = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/assessment`, headers: { authorization: `Bearer ${token}` }, payload: { mileage: 42000, conditionGrade: 'A-', estimatedValueCents: 8800000, findings: '车况良好，内饰及底盘已核验', reason: '完成首次寄售评估' } })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data).toMatchObject({ status: 'evaluating', evaluation: { mileage: 42000, conditionGrade: 'A-', estimatedValueCents: 8800000, findings: '车况良好，内饰及底盘已核验', assessedById: expect.any(String) } })
    } finally { await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } }) }
  })

  it('validates sell applications against real vehicles and prevents duplicate pending submissions', async () => {
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const store = await app.prisma.store.findFirstOrThrow()
    const vehicle = await app.prisma.vehicle.create({ data: { id: `mall-sell-${randomUUID()}`, storeId: store.id, name: '测试卖车车辆', brand: '测试品牌', model: '测试车型', status: 'available', seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [], businessForms: ['new_vehicle_sale'], sourceType: 'self_operated' } })
    const headers = { authorization: `Bearer ${token}` }
    const base = { vehicleId: vehicle.id, contact: { name: '卖车客户' }, vehicleInfo: { condition: '良好' } }
    const missing = await app.inject({ method: 'POST', url: '/api/v1/mall/sell-applications', headers, payload: { ...base, vehicleId: 'missing-vehicle' } })
    expect(missing.statusCode, missing.body).toBe(400)
    const submissions = await Promise.all(Array.from({ length: 2 }, () => app.inject({ method: 'POST', url: '/api/v1/mall/sell-applications', headers, payload: base })))
    expect(submissions.map(result => result.statusCode).sort(), submissions.map(result => result.body).join('\n')).toEqual([200, 409])
    const created = submissions.find(result => result.statusCode === 200)!
    const applicationId = created.json().data.id
    try {
      const duplicate = await app.inject({ method: 'POST', url: '/api/v1/mall/sell-applications', headers, payload: base })
      expect(duplicate.statusCode, duplicate.body).toBe(409)
      expect(await app.prisma.vehicleSaleApplication.count({ where: { accountId: account.id, vehicleId: vehicle.id } })).toBe(1)
    } finally {
      await app.prisma.vehicleSaleApplication.delete({ where: { id: applicationId } })
      await app.prisma.vehicle.delete({ where: { id: vehicle.id } })
    }
  })
  it('accepts only owner-bound sell application image uploads', async () => {
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const application = await app.prisma.vehicleSaleApplication.create({ data: { accountId: account.id, brandModelText: '图片上传测试', contact: {}, vehicleInfo: {}, imageAssetIds: [] } })
    const boundary = 'mall-sell-image-boundary'
    const png = Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])
    const payload = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="vehicle.png"\r\nContent-Type: image/png\r\n\r\n`), png, Buffer.from(`\r\n--${boundary}--\r\n`)])
    try {
      const uploaded = await app.inject({ method: 'POST', url: `/api/v1/mall/sell-applications/${application.id}/images`, headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload })
      expect(uploaded.statusCode, uploaded.body).toBe(200)
      expect(uploaded.json().data.applicationId).toBe(application.id)
      expect((await app.prisma.vehicleSaleApplication.findUniqueOrThrow({ where: { id: application.id } })).imageAssetIds).toHaveLength(1)
    } finally { await app.prisma.vehicleSaleApplication.delete({ where: { id: application.id } }); await app.prisma.fileAsset.deleteMany({ where: { kind: `mall-sell-application-${application.id}` } }) }
  })

  it('creates at most one traceable consignment mandate from a sell application', async () => {
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const store = await app.prisma.store.findFirstOrThrow()
    const vehicle = await app.prisma.vehicle.create({ data: { id: `mall-mandate-${randomUUID()}`, storeId: store.id, name: '测试寄售车辆', brand: '测试品牌', model: '测试车型', status: 'available', seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [], businessForms: ['used_vehicle_sale'], sourceType: 'self_operated' } })
    const application = await app.prisma.vehicleSaleApplication.create({ data: { accountId: account.id, vehicleId: vehicle.id, storeId: store.id, contact: {}, vehicleInfo: {}, imageAssetIds: [] } })
    const headers = { authorization: `Bearer ${token}` }
    try {
      const results = await Promise.all(Array.from({ length: 2 }, () => app.inject({ method: 'POST', url: `/api/admin/v1/mall/sell-applications/${application.id}/consignment-mandate`, headers, payload: { reason: '转入寄售评估', storeId: store.id } })))
      expect(results.map(result => result.statusCode).sort(), results.map(result => result.body).join('\n')).toEqual([200, 409])
      const first = results.find(result => result.statusCode === 200)!
      expect(first.json().data.applicationId).toBe(application.id)
      expect(await app.prisma.consignmentMandate.count({ where: { applicationId: application.id } })).toBe(1)
      expect((await app.prisma.vehicleSaleApplication.findUniqueOrThrow({ where: { id: application.id } })).status).toBe('reviewing')
      const duplicate = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/sell-applications/${application.id}/consignment-mandate`, headers, payload: { reason: '重复建立委托', storeId: store.id } })
      expect(duplicate.statusCode, duplicate.body).toBe(409)
    } finally {
      await app.prisma.consignmentMandate.deleteMany({ where: { applicationId: application.id } })
      await app.prisma.vehicleSaleApplication.delete({ where: { id: application.id } })
      await app.prisma.vehicle.delete({ where: { id: vehicle.id } })
    }
  })

  it('requires a controlled private asset for consignment authorization', async () => {
    const store = await app.prisma.store.findFirstOrThrow()
    const owner = await app.prisma.account.create({ data: { phone: `mall-owner-${randomUUID()}`, passwordHash: 'unused', nickname: '寄售车主', userType: 'user', roles: [] } })
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: owner.id, storeId: store.id, status: 'pending_authorization', evaluation: {}, authorization: {}, settlement: {} } })
    const headers = { authorization: `Bearer ${token}` }
    try {
      const external = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/status`, headers, payload: { status: 'authorized', message: '外链不应作为授权凭证', authorization: { method: 'manual_document', reference: 'AUTH-EXT', evidenceUrl: 'https://example.com/authorization.pdf', validUntil: new Date(Date.now() + 86400000).toISOString(), scope: '销售及过户' } } })
      expect(external.statusCode, external.body).toBe(400)
      const asset = await app.prisma.fileAsset.create({ data: { kind: `mall-consignment-authorization-${mandate.id}`, url: '', path: 'private/test.pdf', filename: 'authorization.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: 'another-user' } })
      const wrongOwner = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/status`, headers, payload: { status: 'authorized', message: '非本委托凭证', authorization: { method: 'manual_document', reference: 'AUTH-WRONG', evidenceAssetId: asset.id, validUntil: new Date(Date.now() + 86400000).toISOString(), scope: '销售及过户' } } })
      expect(wrongOwner.statusCode, wrongOwner.body).toBe(403)
    } finally {
      await app.prisma.fileAsset.deleteMany({ where: { kind: `mall-consignment-authorization-${mandate.id}` } })
      await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } })
      await app.prisma.account.delete({ where: { id: owner.id } })
    }
  })
  it('consumes only signed matching consignment agreements with an independent reviewer', async () => {
    const owner = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const store = await app.prisma.store.findFirstOrThrow()
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: owner.id, storeId: store.id, status: 'pending_authorization', evaluation: {}, authorization: {}, settlement: {} } })
    const creator = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const contract = await app.prisma.electronicContract.create({ data: { businessType: 'consignment', businessId: mandate.id, accountId: owner.id, storeId: store.id, templateId: 'consignment-pdf-v1', version: 1, title: '测试授权协议', html: '{}', contentHash: 'test', signers: [], createdBy: creator.id } })
    const payload = { status: 'authorized', message: '核对已签署寄售协议', authorization: { method: 'electronic_contract', signedContractId: contract.id, validUntil: new Date(Date.now() + 86400000).toISOString(), scope: '销售及过户' } }
    const url = `/api/admin/v1/mall/consignment-mandates/${mandate.id}/status`
    try {
      const draft = await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${reviewerToken}` }, payload })
      expect(draft.statusCode, draft.body).toBe(409)
      await app.prisma.electronicContract.update({ where: { id: contract.id }, data: { status: 'signed', businessId: 'another-mandate' } })
      const candidates = () => app.inject({ url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/signed-contracts`, headers: { authorization: `Bearer ${reviewerToken}` } })
      expect((await candidates()).json().data).toEqual([])
      const unrelated = await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${reviewerToken}` }, payload })
      expect(unrelated.statusCode, unrelated.body).toBe(409)
      await app.prisma.electronicContract.update({ where: { id: contract.id }, data: { businessId: mandate.id } })
      expect((await candidates()).json().data).toEqual([{ id: contract.id, title: contract.title, version: contract.version }])
      const selfReview = await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${token}` }, payload })
      expect(selfReview.statusCode, selfReview.body).toBe(403)
      const approved = await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${reviewerToken}` }, payload })
      expect(approved.statusCode, approved.body).toBe(200)
      expect(approved.json().data.authorization.signedContractId).toBe(contract.id)
      expect(approved.json().data.status).toBe('authorized')
    } finally {
      await app.prisma.electronicContract.delete({ where: { id: contract.id } })
      await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } })
    }
  })
  it('calculates, reviews and records consignment settlement evidence with separated duties', async () => {
    const owner = await app.prisma.account.create({ data: { phone: `mall-settlement-owner-${randomUUID()}`, passwordHash: 'unused', nickname: '结算车主', userType: 'user', roles: [] } })
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: owner.id, status: 'sold', evaluation: {}, authorization: { reviewedById: reviewerId }, settlement: {} } })
    const order = await app.prisma.salesTransactionOrder.create({ data: { orderNo: `CONSIGN-SETTLE-${randomUUID()}`, businessType: 'consignment_sale', consignmentMandateId: mandate.id, totalAmountCents: 100000, paidAmountCents: 100000, status: 'delivered', resourceSnapshot: {}, feeSnapshot: [], createdById: 'test' } })
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const employee = await app.prisma.account.create({ data: { phone: '13900560002', passwordHash: await hashPassword('Passw0rd!'), nickname: '微信结算复核员', userType: 'staff', staffScope: 'headquarters', roles } })
    const headers = { authorization: 'Bearer ' + await loginStaff(employee.phone) }
    const payer = await app.prisma.account.create({ data: { phone: '13900560003', passwordHash: await hashPassword('Passw0rd!'), nickname: '微信登记付款员', userType: 'staff', staffScope: 'headquarters', roles } })
    const payerHeaders = { authorization: 'Bearer ' + await loginStaff(payer.phone) }
    try {
      const submit = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/settlement`, headers: { authorization: `Bearer ${token}` }, payload: { commissionPercentBps: 1000, expenseCents: 5000, minimumOwnerCents: 80000, reason: '按已交付订单计算车主应付' } })
      expect(submit.statusCode, submit.body).toBe(200)
      expect(submit.json().data.settlement.ownerCents).toBe(85000)
      const staleReview = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/consignment-mandates/${mandate.id}/settlement/review`, headers, payload: { expectedVersion: 2, approved: true, reason: '版本不符' } })
      expect(staleReview.statusCode).toBe(409)
      const settlementUrl = `/api/ops/v1/mall/consignment-mandates/${mandate.id}/settlement`
      const uploadProof = () => proofUpload(settlementUrl + '/payment-evidence/upload', payerHeaders.authorization, 'proof.png', 'image/png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]))
      expect((await uploadProof()).statusCode).toBe(409)
      const selfReview = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/settlement/review`, headers: { authorization: `Bearer ${token}` }, payload: { expectedVersion: 1, approved: true, reason: '申请人不得复核' } })
      expect(selfReview.statusCode).toBe(403)
      const reviewSettlement = () => app.inject({ method: 'POST', url: `/api/ops/v1/mall/consignment-mandates/${mandate.id}/settlement/review`, headers, payload: { expectedVersion: 1, approved: true, reason: '已核对成交、佣金和费用' } })
      await expectDeniedWithoutRoles(employee.id, reviewSettlement, () => mandateState(mandate.id))
      const review = await reviewSettlement()
      expect(review.statusCode, review.body).toBe(200)
      await expectDeniedWithoutRoles(payer.id, uploadProof, () => mandateState(mandate.id))
      const upload = await uploadProof()
      expect(upload.statusCode, upload.body).toBe(200)
      const { assetId } = upload.json().data
      expect(await app.prisma.fileAssetReference.findFirst({ where: { assetId, ownerType: 'consignment_mandate', ownerId: mandate.id, purpose: 'settlement', visibility: 'private' } })).toMatchObject({ field: 'settlement:1' })
      const selfPayment = await app.inject({ method: 'POST', url: settlementUrl + '/payment-record', headers, payload: { expectedVersion: 1, paymentReference: `PAY-${randomUUID()}`, paymentProofAssetId: assetId, reason: '复核人不能登记付款' } })
      expect(selfPayment.statusCode).toBe(403)
      const paid = await app.inject({ method: 'POST', url: settlementUrl + '/payment-record', headers: payerHeaders, payload: { expectedVersion: 1, paymentReference: `PAY-${randomUUID()}`, paymentProofAssetId: assetId, reason: '登记线下付款凭证' } })
      expect(paid.statusCode, paid.body).toBe(200)
      expect(paid.json().data.status).toBe('settled')
      expect(paid.json().data.settlement.paymentProofAssetId).toBe(assetId)
    } finally {
      await app.prisma.fileAsset.deleteMany({ where: { kind: `mall-consignment-settlement-${mandate.id}` } })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: order.id } })
      await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } })
      await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } })
      await app.prisma.account.delete({ where: { id: employee.id } })
      await app.prisma.account.delete({ where: { id: payer.id } })
      await app.prisma.account.delete({ where: { id: owner.id } })
    }
  })
  it('links appointments to the exact lead and rolls back conflicting reception creation', async () => {
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const lead = await app.prisma.salesLead.create({ data: { accountId: account.id, listingId } })
    const unrelated = await app.prisma.salesLead.create({ data: { accountId: account.id } })
    const payload = { listingId, slotId: viewingSlots[12].id, idempotencyKey: randomUUID(), contact: { name: '看车客户' } }
    const headers = { authorization: `Bearer ${token}` }
    try {
      const wrong = await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...payload, leadId: unrelated.id } })
      expect(wrong.statusCode, wrong.body).toBe(400)
      const response = await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...payload, leadId: lead.id } })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data.leadId).toBe(lead.id)
      expect(response.json().data.accountId).toBeUndefined()
      expect(response.json().data.contact).toBeUndefined()
      const progress = await app.inject({ method: 'GET', url: '/api/v1/mall/me/viewing-appointments', headers })
      const publicRecord = progress.json().data.find((item: any) => item.id === response.json().data.id)
      expect(publicRecord.leadId).toBe(lead.id)
      expect(publicRecord.contact).toBeUndefined()
      const before = await app.prisma.salesLead.count({ where: { accountId: account.id } })
      const conversationsBefore = await app.prisma.conversation.count()
      const conflict = await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...payload, idempotencyKey: randomUUID() } })
      expect(conflict.statusCode, conflict.body).toBe(409)
      expect(await app.prisma.salesLead.count({ where: { accountId: account.id } })).toBe(before)
      expect(await app.prisma.conversation.count()).toBe(conversationsBefore)
      await app.prisma.vehicleViewingAppointment.delete({ where: { id: response.json().data.id } })
      const automatic = await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...payload, idempotencyKey: randomUUID() } })
      expect(automatic.statusCode, automatic.body).toBe(200)
      const created = await app.prisma.salesLead.findUniqueOrThrow({ where: { id: automatic.json().data.leadId } })
      expect(created).toMatchObject({ accountId: account.id, listingId })
      expect(created.inquiryId).toBeTruthy()
      expect(created.customerIdentityId).toBeTruthy()
    } finally {
      await app.prisma.vehicleViewingAppointment.deleteMany({ where: { listingId, slotId: payload.slotId } })
      await app.prisma.salesLead.deleteMany({ where: { id: { in: [lead.id, unrelated.id] } } })
    }
  })
  it('rejects viewing appointments linked to another customer sales lead', async () => {
    const lead = await app.prisma.salesLead.create({ data: { accountId: reviewerId, listingId } })
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers: { authorization: `Bearer ${token}` }, payload: { listingId, leadId: lead.id, slotId: viewingSlots[12].id, idempotencyKey: randomUUID(), contact: { name: '预约客户' } } })
      expect(response.statusCode, response.body).toBe(403)
    } finally { await app.prisma.salesLead.delete({ where: { id: lead.id } }) }
  })
  it('does not expose internal sales assignees in current-user lead progress', async () => {
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const lead = await app.prisma.salesLead.create({ data: { accountId: account.id, listingId, assigneeId: reviewerId, message: '咨询车源' } })
    try {
      const response = await app.inject({ method: 'GET', url: '/api/v1/mall/me/leads', headers: { authorization: `Bearer ${token}` } })
      expect(response.statusCode).toBe(200)
      const result = response.json().data.find((item: any) => item.id === lead.id)
      expect(result).toMatchObject({ id: lead.id, status: 'new', message: '咨询车源' })
      expect(result.assigneeId).toBeUndefined()
      expect(result.accountId).toBeUndefined()
    } finally { await app.prisma.salesLead.delete({ where: { id: lead.id } }) }
  })
  it('keeps the old public price while a replacement quote is reviewed with its display revision', async () => {
    const original = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId }, include: { currentQuote: true } })
    const response = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/quotes`, headers: { authorization: `Bearer ${token}` }, payload: { amountCents: 12500000, reason: '报价重新核定' } })
    expect(response.statusCode, response.body).toBe(200)
    const quoteId = response.json().data.id
    try {
      const read = () => app.inject({ method: 'GET', url: `/api/v1/mall/listings/${listingId}` })
      expect((await read()).json().data.quote.amountCents).toBe(12000000)
      const listing = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })
      const revisionResponse = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/revisions`, headers: { authorization: `Bearer ${token}` }, payload: { title: listing.title, quoteId, expectedVersion: listing.updatedAt.toISOString(), reason: '提交新版报价及资料' } })
      expect(revisionResponse.statusCode, revisionResponse.body).toBe(200)
      const revisionId = revisionResponse.json().data.id
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/revisions/${revisionId}/review`, headers: { authorization: `Bearer ${reviewerToken}` }, payload: { decision: 'approved', reason: '报价复核通过' } })).statusCode).toBe(200)
      expect((await read()).json().data.quote.amountCents).toBe(12000000)
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/publish`, headers: { authorization: `Bearer ${token}` }, payload: { revisionId, reason: '发布新版价格' } })).statusCode).toBe(200)
      expect((await read()).json().data.quote.amountCents).toBe(12500000)
      expect(await app.prisma.salesListingQuote.findUniqueOrThrow({ where: { id: original.currentQuoteId! } })).toEqual(original.currentQuote)
    } finally {
      await app.prisma.salesListing.update({ where: { id: listingId }, data: { currentQuoteId: original.currentQuoteId, publishedRevisionId: null, pendingRevisionId: null } })
      await app.prisma.salesListingRevision.deleteMany({ where: { listingId } })
      await app.prisma.salesListingQuote.delete({ where: { id: quoteId } })
    }
  })
  it('limits authorized store listing operators to their own store for reads and mutations', async () => {
    const stores = await app.prisma.store.findMany({ take: 2 })
    const roleCode = `mall-store-${randomUUID()}`
    const permission = await app.prisma.adminRolePermission.create({ data: { roleCode, roleName: '测试门店车源人员', permissions: ['mall.listings.view', 'mall.listings.edit'] } })
    const account = await app.prisma.account.create({ data: { phone: '13900560004', passwordHash: await hashPassword('Passw0rd!'), nickname: '门店车源测试', userType: 'staff', staffScope: 'store', staffStores: { create: { storeId: stores[0].id } }, roles: [{ id: 30, code: roleCode, name: '测试门店车源人员', type: 'admin' }] } })
    const own = await app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '本店车源', storeId: stores[0].id, media: [], publicSnapshot: {}, createdById: reviewerId } })
    const other = await app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '他店车源', storeId: stores[1].id, media: [], publicSnapshot: {}, createdById: reviewerId } })
    const storeToken = await loginStaff(account.phone)
    expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${storeToken}` }, payload: { storeId: stores[0].id } })).statusCode).toBe(200)
    const headers = { authorization: `Bearer ${storeToken}` }
    try {
      const list = await app.inject({ method: 'GET', url: '/api/admin/v1/mall/listings', headers })
      expect(list.statusCode, list.body).toBe(200)
      expect(list.json().data.items.map((item: any) => item.id)).toContain(own.id)
      expect(list.json().data.items.map((item: any) => item.id)).not.toContain(other.id)
      const edit = (item: typeof own) => app.inject({ method: 'PATCH', url: `/api/admin/v1/mall/listings/${item.id}`, headers, payload: { title: '资料更新', updatedAt: item.updatedAt.toISOString(), reason: '门店资料维护' } })
      expect((await edit(other)).statusCode).toBe(403)
      expect((await edit(own)).statusCode).toBe(200)
      for (const [suffix, payload] of [
        ['status', { status: 'pending_review', message: '跨门店审核提交' }],
        ['quotes', { amountCents: 10000, reason: '跨门店报价' }],
        ['revisions', { title: '跨门店资料', expectedVersion: other.updatedAt.toISOString(), reason: '跨门店编辑' }],
      ] as const) {
        expect((await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${other.id}/${suffix}`, headers, payload })).statusCode).toBe(403)
      }
      expect((await app.inject({ method: 'POST', url: '/api/admin/v1/mall/listings', headers, payload: { listingType: 'new_preorder', title: '跨门店创建', storeId: stores[1].id } })).statusCode).toBe(403)
    } finally {
      await app.prisma.salesListing.deleteMany({ where: { id: { in: [own.id, other.id] } } })
      await app.prisma.account.delete({ where: { id: account.id } })
      await app.prisma.adminRolePermission.delete({ where: { roleCode: permission.roleCode } })
    }
  })
  it('does not grant listing edit access to a finance-only account from stale token roles', async () => {
    const reviewer = await app.prisma.account.findUniqueOrThrow({ where: { id: reviewerId } })
    try {
      await app.prisma.account.update({ where: { id: reviewerId }, data: { roles: [{ id: 6, code: 'finance_admin', name: '财务管理员', type: 'admin' }] } })
      const response = await app.inject({ method: 'POST', url: '/api/admin/v1/mall/listings', headers: { authorization: `Bearer ${reviewerToken}` }, payload: { listingType: 'new_preorder', title: '越权编辑尝试' } })
      expect(response.statusCode).toBe(403)
    } finally { await app.prisma.account.update({ where: { id: reviewerId }, data: { roles: reviewer.roles as any } }) }
  })
  it('preserves the published display while a replacement revision is reviewed and switches only after approval', async () => {
    const listing = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })
    const create = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/revisions`, headers: { authorization: `Bearer ${token}` }, payload: { title: '新版已核验车况', publicSnapshot: { description: '新版描述' }, expectedVersion: listing.updatedAt.toISOString(), reason: '补充车况' } })
    expect(create.statusCode, create.body).toBe(200)
    const revisionId = create.json().data.id
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const staff = await app.prisma.account.create({ data: { phone: '13900560005', passwordHash: await hashPassword('Passw0rd!'), nickname: '商城微信审核人员', userType: 'staff', staffScope: 'headquarters', roles } })
    const headers = { authorization: `Bearer ${await loginStaff(staff.phone)}` }
    const ops = '/api/ops/v1/mall/listings'
    try {
      const candidates = await app.inject({ url: ops + '/options?kind=profile', headers })
      expect(candidates.statusCode, candidates.body).toBe(200)
      const profile = candidates.json().data.items[0]
      expect(profile).toMatchObject({ id: expect.any(String), label: expect.any(String) })
      const createDraft = () => app.inject({ method: 'POST', url: ops, headers, payload: {
        listingType: 'new_preorder', title: '微信预售建档', brandModelProfileId: profile.id
      } })
      await expectDeniedWithoutRoles(staff.id, createDraft, () => app.prisma.salesListing.count())
      const draft = await createDraft()
      expect(draft.statusCode, draft.body).toBe(200)
      expect(draft.json().data).toMatchObject({ status: 'draft', brandModelProfileId: profile.id })
      await app.prisma.salesListing.delete({ where: { id: draft.json().data.id } })
      const read = () => app.inject({ method: 'GET', url: `/api/v1/mall/listings/${listingId}` })
      expect((await read()).json().data.title).toBe(listing.title)
      const publish = () => app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/publish`, headers: { authorization: `Bearer ${token}` }, payload: { revisionId, reason: '发布核对资料' } })
      expect((await publish()).statusCode).toBe(409)
      const selfReview = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/revisions/${revisionId}/review`, headers: { authorization: `Bearer ${token}` }, payload: { decision: 'approved', reason: '自行审核' } })
      expect(selfReview.statusCode).toBe(403)
      const revisionState = async () => ({
        listing: await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } }),
        revision: await app.prisma.salesListingRevision.findUniqueOrThrow({ where: { id: revisionId } }),
      })
      await expectDeniedWithoutRoles(staff.id, () => app.inject({ url: ops, headers }), revisionState)
      const listed = await app.inject({ url: ops, headers })
      expect(listed.statusCode, listed.body).toBe(200)
      expect(listed.json().data.items.find((item: { id: string }) => item.id === listingId)?.pendingRevision).toMatchObject({ id: revisionId, quote: { amountCents: 12000000 } })
      const reviewRevision = () => app.inject({ method: 'POST', url: `${ops}/${listingId}/revisions/${revisionId}/review`, headers, payload: { decision: 'approved', reason: '资料核对通过' } })
      await expectDeniedWithoutRoles(staff.id, reviewRevision, revisionState)
      const review = await reviewRevision()
      expect(review.statusCode, review.body).toBe(200)
      expect((await read()).json().data.title).toBe(listing.title)
      const publishMobile = () => app.inject({ method: 'POST', url: `${ops}/${listingId}/publish`, headers, payload: { revisionId, reason: '发布核对资料' } })
      const result = await Promise.all([publish(), publishMobile()])
      expect(result.map(response => response.statusCode).sort()).toEqual([200, 409])
      expect((await read()).json().data.title).toBe('新版已核验车况')
      expect((await read()).json().data.publicSnapshot.description).toBe('新版描述')
      expect((await read()).json().data.quote.amountCents).toBe(12000000)
      const current = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })
      const next = await app.inject({ method: 'POST', url: '/api/admin/v1/mall/listings/' + listingId + '/revisions', headers: { authorization: 'Bearer ' + token }, payload: { title: '移动端独立发布车况', expectedVersion: current.updatedAt.toISOString(), reason: '更新核验记录' } })
      expect(next.statusCode, next.body).toBe(200)
      const nextId = next.json().data.id
      const approved = await app.inject({ method: 'POST', url: ops + '/' + listingId + '/revisions/' + nextId + '/review', headers, payload: { decision: 'approved', reason: '再次核验通过' } })
      expect(approved.statusCode, approved.body).toBe(200)
      const publishNext = () => app.inject({ method: 'POST', url: ops + '/' + listingId + '/publish', headers, payload: { revisionId: nextId, reason: '发布最新核验记录' } })
      await expectDeniedWithoutRoles(staff.id, publishNext, async () => ({
        listing: await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } }),
        revision: await app.prisma.salesListingRevision.findUniqueOrThrow({ where: { id: nextId } }),
      }))
      const published = await publishNext()
      expect(published.statusCode, published.body).toBe(200)
      expect(published.json().data).toMatchObject({ status: 'published', publishedRevisionId: nextId, pendingRevisionId: null })
      expect((await read()).json().data.title).toBe('移动端独立发布车况')
      await app.prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject({ url: ops + '/options?kind=vehicle', headers })).statusCode).toBe(403)
      expect((await publishMobile()).statusCode).toBe(403)
    } finally {
      await app.prisma.salesListing.update({ where: { id: listingId }, data: { publishedRevisionId: null, pendingRevisionId: null, title: listing.title, media: listing.media as any, publicSnapshot: listing.publicSnapshot as any } })
      await app.prisma.salesListingRevision.deleteMany({ where: { listingId } })
      await app.prisma.account.delete({ where: { id: staff.id } })
    }
  })
  it('permits draft alternatives but only one effective listing per vehicle under concurrent review submission', async () => {
    const vehicle = await app.prisma.vehicle.findFirstOrThrow()
    const drafts = await Promise.all([1, 2].map(index => app.prisma.salesListing.create({ data: { listingType: 'used', vehicleId: vehicle.id, title: `并发上架-${index}`, media: [], publicSnapshot: {}, createdById: 'test' } })))
    try {
      const responses = await Promise.all(drafts.map(item => app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${item.id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'pending_review', message: '核对真实车源并提交审核' } })))
      expect(responses.map(item => item.statusCode).sort()).toEqual([200, 409])
      expect(await app.prisma.salesListing.count({ where: { id: { in: drafts.map(item => item.id) }, status: 'pending_review' } })).toBe(1)
      const active = await app.prisma.salesListing.findFirstOrThrow({ where: { id: { in: drafts.map(item => item.id) }, status: 'pending_review' } })
      const other = drafts.find(item => item.id !== active.id)!
      await expect(app.prisma.salesListing.update({ where: { id: other.id }, data: { status: 'published' } })).rejects.toMatchObject({ code: 'P2002' })
      await app.prisma.salesListing.update({ where: { id: active.id }, data: { status: 'off_shelf' } })
      const retry = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${other.id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'pending_review', message: '原上架已撤回' } })
      expect(retry.statusCode, retry.body).toBe(200)
    } finally { await app.prisma.salesListing.deleteMany({ where: { id: { in: drafts.map(item => item.id) } } }) }
  })
  it('rejects stale revision submission, keeps the old display after rejection and cannot republish a sold vehicle', async () => {
    const listing = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })
    const create = (expectedVersion: string) => app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/revisions`, headers: { authorization: `Bearer ${token}` }, payload: { title: '待审核更新', newQuote: { amountCents: 15900000, depositCents: 100000 }, expectedVersion, reason: '修订资料' } })
    const previousQuotes = await app.prisma.salesListingQuote.count({ where: { listingId } })
    expect((await create(new Date(0).toISOString())).statusCode).toBe(409)
    expect(await app.prisma.salesListingQuote.count({ where: { listingId } })).toBe(previousQuotes)
    const response = await create(listing.updatedAt.toISOString())
    expect(await app.prisma.salesListingQuote.count({ where: { listingId } })).toBe(previousQuotes + 1)
    expect((await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })).currentQuoteId).toBe(listing.currentQuoteId)
    expect(response.statusCode, response.body).toBe(200)
    const revisionId = response.json().data.id
    try {
      const rejected = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/revisions/${revisionId}/review`, headers: { authorization: `Bearer ${reviewerToken}` }, payload: { decision: 'rejected', reason: '证据不充分' } })
      expect(rejected.statusCode).toBe(200)
      expect((await app.inject({ method: 'GET', url: `/api/v1/mall/listings/${listingId}` })).json().data.title).toBe(listing.title)
      await app.prisma.salesListingRevision.update({ where: { id: revisionId }, data: { status: 'approved' } })
      await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: 'sold', pendingRevisionId: revisionId } })
      const publish = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/publish`, headers: { authorization: `Bearer ${token}` }, payload: { revisionId, reason: '尝试重新发布成交车辆' } })
      expect(publish.statusCode).toBe(409)
      expect((await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('sold')
    } finally {
      await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: listing.status, pendingRevisionId: null } })
      await app.prisma.salesListingRevision.deleteMany({ where: { listingId } })
      await app.prisma.salesListingQuote.delete({ where: { id: response.json().data.quoteId } })
    }
  })
  it('does not permit inventing consignment sale or payment completion via status changes', async () => {
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: (await app.prisma.account.findFirstOrThrow()).id, status: 'listed', evaluation: {}, authorization: {}, settlement: {} } })
    try {
      const update = (status: string) => app.inject({ method: 'POST', url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status, message: '尝试绕过交易证据' } })
      expect((await update('sold')).statusCode).toBe(409)
      await app.prisma.consignmentMandate.update({ where: { id: mandate.id }, data: { status: 'settlement_pending' } })
      expect((await update('settled')).statusCode).toBe(409)
    } finally { await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } }) }
  })
  it('rejects publishing a consignment listing with expired authorization without changing its quote', async () => {
    const original = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId }, include: { currentQuote: true } })
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: (await app.prisma.account.findFirstOrThrow()).id, status: 'vehicle_linked', evaluation: {}, authorization: { reviewedById: 'test', validUntil: new Date(0).toISOString() }, settlement: {} } })
    try {
      await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: 'approved', sourceType: 'consignment', consignmentMandateId: mandate.id } })
      const response = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'published', message: '发布前复核授权' } })
      expect(response.statusCode).toBe(409)
      expect((await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('approved')
      expect(await app.prisma.salesListingQuote.findUniqueOrThrow({ where: { id: original.currentQuoteId! } })).toEqual(original.currentQuote)
    } finally {
      await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: original.status, sourceType: original.sourceType, consignmentMandateId: original.consignmentMandateId } })
      await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } })
    }
  })
  it('rejects consignment source without a valid mandate instead of creating an untraceable listing', async () => {
    const vehicle = await app.prisma.vehicle.findFirstOrThrow()
    const title = `未授权寄售-${randomUUID()}`
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/mall/listings', headers: { authorization: `Bearer ${token}` }, payload: { listingType: 'used', sourceType: 'consignment', vehicleId: vehicle.id, title } })
    expect(response.statusCode).toBe(400)
    expect(await app.prisma.salesListing.count({ where: { title } })).toBe(0)
  })
  it('rejects nonexistent consignment owner identities without writing a mandate', async () => {
    const ownerAccountId = `missing-${randomUUID()}`
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/mall/consignment-mandates', headers: { authorization: `Bearer ${token}` }, payload: { ownerAccountId } })
    expect(response.statusCode).toBe(400)
    expect(await app.prisma.consignmentMandate.count({ where: { ownerAccountId } })).toBe(0)
  })
  it('requires authorization evidence and records its reviewer on a consignment mandate', async () => {
    const owner = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: owner.id, status: 'pending_authorization', evaluation: {}, authorization: {}, settlement: {} } })
    const evidence = await app.prisma.fileAsset.create({ data: { kind: `mall-consignment-authorization-${mandate.id}`, url: '', path: 'private/test-document.pdf', filename: 'test-document.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: owner.id } })
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const reviewer = await app.prisma.account.create({ data: { phone: '13900560006', passwordHash: await hashPassword('Passw0rd!'), nickname: '微信授权复核员', userType: 'staff', staffScope: 'headquarters', roles } })
    const mobileBearer = 'Bearer ' + await loginStaff(reviewer.phone)
    try {
      const mandateUrl = `/api/ops/v1/mall/consignment-mandates/${mandate.id}`
      const authorize = (authorization?: Record<string, unknown>) => app.inject({ method: 'POST', url: mandateUrl + '/status', headers: { authorization: mobileBearer }, payload: { status: 'authorized', message: '核对纸质委托协议', authorization } })
      expect((await authorize()).statusCode).toBe(400)
      const response = await authorize({ method: 'manual_document', reference: 'TEST-MANDATE', evidenceAssetId: evidence.id, validUntil: new Date(Date.now() + 86400000).toISOString(), scope: '展示及销售接待' })
      expect(response.statusCode, response.body).toBe(403)
      const uploadAuthorization = () => proofUpload(mandateUrl + '/authorization-asset', mobileBearer, 'contract.pdf', 'application/pdf', Buffer.from('%PDF-1.4\n%%EOF\n'))
      await expectDeniedWithoutRoles(reviewer.id, uploadAuthorization, () => mandateState(mandate.id))
      const uploaded = await uploadAuthorization()
      expect(uploaded.statusCode, uploaded.body).toBe(200)
      const { assetId } = uploaded.json().data
      expect(await app.prisma.fileAssetReference.findFirst({ where: { assetId, ownerId: mandate.id, purpose: 'authorization', visibility: 'private' } })).toBeTruthy()
      const valid = await authorize({ method: 'manual_document', reference: 'TEST-MANDATE-VALID', evidenceAssetId: assetId, validUntil: new Date(Date.now() + 86400000).toISOString(), scope: '展示及销售接待' })
      expect(valid.statusCode, valid.body).toBe(200)
      expect(valid.json().data.authorization.reviewedById).toBeTruthy()
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/mall/consignment-mandates/${mandate.id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'vehicle_linked', message: '尝试跳过车辆关联' } })).statusCode).toBe(409)
    } finally {
      await app.prisma.fileAsset.deleteMany({ where: { kind: `mall-consignment-authorization-${mandate.id}` } })
      await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } })
      await app.prisma.account.delete({ where: { id: reviewer.id } })
    }
  })
  it('does not allow generic listing status changes to invent a reservation or sale', async () => {
    for (const status of ['reserved', 'sold', 'delivered']) {
      const response = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status, message: '尝试绕过销售交易事实' } })
      expect(response.statusCode).toBe(409)
    }
    expect((await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('published')
  })
  it('creates unique concurrent quote versions without changing the published historical quote', async () => {
    const original = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId }, include: { currentQuote: true } })
    await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: 'off_shelf' } })
    try {
      const createQuote = (amountCents: number) => app.inject({ method: 'POST', url: `/api/admin/v1/mall/listings/${listingId}/quotes`, headers: { authorization: `Bearer ${token}` }, payload: { amountCents, reason: '重新评估销售报价' } })
      const responses = await Promise.all([createQuote(13000000), createQuote(14000000)])
      expect(responses.map(item => item.statusCode)).toEqual([200, 200])
      expect(responses.map(item => item.json().data.version).sort()).toEqual([2, 3])
      expect((await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('draft')
      expect(await app.prisma.salesListingQuote.findUniqueOrThrow({ where: { id: original.currentQuoteId! } })).toEqual(original.currentQuote)
    } finally {
      await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: 'published', currentQuoteId: original.currentQuoteId } })
    }
  })
  it('prevents editing a published listing and requires review after editing an off-shelf listing', async () => {
    const current = await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })
    const edit = (updatedAt: Date) => app.inject({ method: 'PATCH', url: `/api/admin/v1/mall/listings/${listingId}`, headers: { authorization: `Bearer ${token}` }, payload: { title: '已核对车况', updatedAt: updatedAt.toISOString(), reason: '车况资料更新' } })
    expect((await edit(current.updatedAt)).statusCode).toBe(409)
    const off = await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: 'off_shelf' } })
    const response = await edit(off.updatedAt)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.status).toBe('draft')
    expect(response.json().data.media).toEqual(off.media)
    expect((await edit(off.updatedAt)).statusCode).toBe(409)
    await app.prisma.salesListing.update({ where: { id: listingId }, data: { status: 'published', title: current.title } })
  })
  it('routes authorized admin mall requests through the existing action permission gate', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/admin/v1/mall/listings', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.items.some((item: { id: string }) => item.id === listingId)).toBe(true)
  })
  it('总部财务不能从商城创建销售订单', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: finance.payment }, payload: {} })
    expect(response.statusCode).toBe(403)
  })

  it('rejects mismatched sales resources without reserving the listing', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: { businessType: 'used_vehicle_sale', resourceId: 'unrelated-vehicle', listingId, totalAmountCents: 12000000, feeSnapshot: [{ id: 'sale', feeType: 'sale_price', name: '成交价', amountCents: 12000000 }] } })
    expect(response.statusCode).toBe(400)
    expect((await app.prisma.salesListing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('published')
  })
  it('returns a whitelisted published listing', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/mall/listings' })
    expect(response.statusCode).toBe(200)
    expect(response.json().data.items[0]).toMatchObject({ id: listingId, listingType: 'new_preorder', title: '测试预售房车' })
  })
  it('requires login for leads and accepts a lead for a published listing', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/v1/mall/leads', payload: { listingId } })).statusCode).toBe(401)
    const response = await app.inject({ method: 'POST', url: '/api/v1/mall/leads', headers: { authorization: `Bearer ${token}` }, payload: { listingId, message: '希望周末看车' } })
    expect(response.statusCode).toBe(200)
    expect(response.json().data.listingId).toBe(listingId)
  })
  it('does not expose internal snapshot or media fields on list or detail', async () => {
    for (const url of ['/api/v1/mall/listings', `/api/v1/mall/listings/${listingId}`]) {
      const response = await app.inject({ method: 'GET', url })
      expect(response.statusCode).toBe(200)
      const serialized = response.body
      expect(serialized).not.toContain('PRIVATE-VIN')
      expect(serialized).not.toContain('PRIVATE-PHONE')
      expect(serialized).not.toContain('commissionFloor')
      expect(serialized).not.toContain('"cost"')
    }
  })
  it('rejects a client supplied store different from the listing', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers: { authorization: `Bearer ${token}` }, payload: { listingId, storeId: 'wrong-store', slotId: viewingSlots[18].id, idempotencyKey: randomUUID(), contact: {} } })
    expect(response.statusCode).toBe(400)
  })
  it('serializes concurrent overlapping bookings and allows cancellation followed by rebooking', async () => {
    const payload = { listingId, slotId: viewingSlots[18].id, idempotencyKey: randomUUID(), contact: {} }
    const book = () => app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers: { authorization: `Bearer ${token}` }, payload: { ...payload, idempotencyKey: randomUUID() } })
    const responses = await Promise.all([book(), book()])
    expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409])
    const appointment = responses.find(response => response.statusCode === 200)!.json().data
    expect((await app.inject({ method: 'POST', url: `/api/v1/mall/me/viewing-appointments/${appointment.id}/cancel`, headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200)
    expect((await book()).statusCode).toBe(200)
  })
})

