import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
let app: Awaited<ReturnType<typeof createApp>>
let authorization: string, adminId: string
const prefix = '/api/admin/v1/commission'
const batches = `${prefix}/settlement-batches`
const planIds: string[] = [], batchIds: string[] = []
let saleId = '', vehicleId = '', workOrderId = '', directoryId = '', packageId = ''

async function login(phone: string) {
  const result = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(result.statusCode).toBe(200)
  return `Bearer ${result.json().data.token}`
}

beforeAll(async () => {
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
  app = await createApp()
  const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(name).toMatch(/^daodao_test_run_[a-f0-9]{24}$/)
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(name)
  console.info('销售服务核名', name)
  authorization = await login('13900000000')
  adminId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })).id
})

afterAll(async () => {
  try {
    if (adminId) await app.prisma.$transaction(async tx => {
      await tx.commissionAllocation.deleteMany({ where: { planId: { in: planIds } } })
      await tx.commissionSettlementBatch.deleteMany({ where: { id: { in: batchIds } } })
      await tx.fileAsset.deleteMany({ where: { kind: { in: batchIds.map(id => 'commission-settlement-' + id) } } })
      if (saleId) {
        await tx.salesTransactionFinancialEvent.deleteMany({ where: { orderId: saleId } })
        await tx.salesTransactionOrder.delete({ where: { id: saleId } })
      }
      if (vehicleId) await tx.vehicle.delete({ where: { id: vehicleId } })
      if (workOrderId) {
        await tx.supplierSettlement.deleteMany({ where: { sourceId: workOrderId } })
        await tx.serviceWorkOrder.delete({ where: { id: workOrderId } })
      }
      if (directoryId) await tx.serviceExecutorDirectory.delete({ where: { id: directoryId } })
      if (packageId) await tx.servicePackage.delete({ where: { id: packageId } })
      await tx.commissionPlanScope.deleteMany({ where: { planId: { in: planIds } } })
      await tx.commissionPlan.deleteMany({ where: { id: { in: planIds } } })
    })
  } finally { vi.unstubAllEnvs(); await app?.close() }
})

async function post(url: string, payload: Record<string, unknown> = {}, token = authorization) {
  const result = await app.inject({ method: 'POST', url, headers: { authorization: token }, payload })
  const data = result.json().data
  console.info(url, result.statusCode, data?.status, data?.approvedAt, data?.reviewedAt)
  expect(result.statusCode, result.body).toBe(200)
  return data
}

async function sale() {
  const buyerAccountId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const { dimensions: _dims, richContent: _rich, cooperationTerms: _terms, ...template } = await app.prisma.vehicle.findFirstOrThrow()
  vehicleId = `sale-${randomUUID()}`
  await app.prisma.vehicle.create({ data: { ...template, id: vehicleId, brandModelProfileId: null, licensePlate: null,
    telematicsDeviceId: null, businessForms: ['used_vehicle_sale'], images: [], features: [], parameters: {}, dimensions: {}, tags: [] } })
  const base = '/api/admin/v1/sales-orders'
  saleId = (await post(base, { businessType: 'used_vehicle_sale', buyerAccountId, resourceId: vehicleId, totalAmountCents: 1000,
    resourceSnapshot: {}, feeSnapshot: [{ id: 'sale', feeType: 'sale_total', name: '成交价', amountCents: 1000, excludeFromCommission: false }] })).id
  await post(`${base}/${saleId}/status`, { status: 'pending_payment', message: '测试冻结方案' })
  await post(`${base}/${saleId}/payment`, { reference: randomUUID(), amountCents: 1000, evidence: { channel: 'manual_test' } })
  return saleId
}

async function service() {
  const db = app.prisma
  const executor = await login('13700000000')
  const storeId = 'store_hz_001'
  const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: executor }, payload: { storeId } })
  expect(workspace.statusCode).toBe(200)
  const account = await db.account.findUniqueOrThrow({ where: { phone: '13700000000' } })
  const catalog = await db.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'cleaning' } })
  directoryId = (await db.serviceExecutorDirectory.create({ data: { name: '合成执行方', subjectType: 'account', accountId: account.id,
    status: 'active', createdById: adminId, types: { create: [{ serviceCatalogItemId: catalog.id }] }, stores: { create: [{ storeId }] } } })).id
  packageId = (await db.servicePackage.create({ data: { packageNo: randomUUID(), serviceCode: 'cleaning', name: '合成套餐', version: 1,
    storeScopeMode: 'all_stores', storeIds: [], fixedAmountCents: 6000, items: [{ code: 'clean', name: '基础清洁', required: true }],
    evidenceRules: {}, createdById: adminId, updatedById: adminId } })).id
  const base = '/api/admin/v1/service-work-orders'
  workOrderId = (await post(base, { serviceType: 'cleaning', packageId, storeId, publishedAmountCents: 7000, executorAmountCents: 6000,
    platformFeeCents: 1000, vehicleId: 'vehicle_001', inventoryStartAt: '2097-08-01T10:00:00Z', inventoryEndAt: '2097-08-01T12:00:00Z' })).id
  const ops = `/api/ops/v1/service-work-orders/${workOrderId}`
  await post(`${ops}/accept`, {}, executor)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64')
  const upload = await app.inject({ method: 'POST', url: `${ops}/evidence/upload`, headers: { authorization: executor, 'content-type': 'multipart/form-data; boundary=boundary' },
    payload: Buffer.concat([Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="test.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from('\r\n--boundary--\r\n')]) })
  expect(upload.statusCode, upload.body).toBe(200)
  await post(`${ops}/complete`, { assetIds: [upload.json().data.id] }, executor)
  await post(`${base}/${workOrderId}/approve`, { note: '核验整备照片和结果' })
  return workOrderId
}

it.each(['used_vehicle_sale', 'service'])('%s 正常计提的合作方经审批复核可凭证付款一次', async businessType => {
  const db = app.prisma
  const partner = await db.cooperationPartner.create({ data: { partnerNo: randomUUID(), name: '合成运营方', entityType: 'company',
    entityName: '合成主体', contactName: '测试', contactPhone: '测试', status: 'active', createdById: adminId, updatedById: adminId,
    roles: { create: { role: 'operator' } }, settlementAccounts: { create: { accountType: 'bank', accountName: '合成主体',
      accountNumber: 'TEST-' + randomUUID(), bankName: '模拟银行', isDefault: true } } } })
  const plan = await post(`${prefix}/plans`, { businessType, planNo: randomUUID(), basisType: 'order_fee_items',
    settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', refundWindowDays: 0,
    scopes: [{ resourceType: 'product_line', resourceId: businessType }], participants: [
      { partyId: 'platform', role: 'platform', basisPoints: 7000 }, { partyId: partner.id, role: 'partner', basisPoints: 3000 }] })
  planIds.push(plan.id)
  await post(`${prefix}/plans/${plan.id}/approve`, { reason: '合成分润方案审批' })
  const orderId = businessType === 'service' ? await service() : await sale()
  const rows = await db.commissionAllocation.findMany({ where: { orderId, planId: plan.id }, orderBy: { partyRole: 'asc' } })
  const allocation = rows[0]!
  expect(rows).toMatchObject([{ partyId: partner.id, partyRole: 'partner', basisCents: 1000, amountCents: 300, status: 'pending_review' },
    { partyId: 'platform', amountCents: 700, settledAt: expect.any(Date) }])
  const internal = await app.inject({ method: 'POST', url: batches, headers: { authorization }, payload: { allocationIds: [rows[1]!.id] } })
  expect(internal.statusCode).toBe(409)
  expect(internal.json().message).toContain('平台经营分录')
  const inspect = async (stage: string) => {
    const item = await db.commissionAllocation.findUniqueOrThrow({ where: { id: allocation.id } })
    console.info(businessType, stage, item.partyId, item.partyRole, item.status, item.amountCents, item.adjustmentCents, item.createdAt, item.settledAt, item.settlementBatchId)
    return item
  }
  expect((await inspect('计提')).settledAt).toBeNull()
  await post(`${prefix}/allocations/${allocation.id}/approve`)
  expect(await inspect('审批')).toMatchObject({ status: 'approved', settledAt: null })
  const batch = await post(batches, { allocationIds: [allocation.id] })
  batchIds.push(batch.id)
  expect(batch).toMatchObject({ status: 'draft', partyId: partner.id, totalCents: 300, paidAt: null, settlementAccountId: expect.any(String) })
  expect((await inspect('建批')).settlementBatchId).toBe(batch.id)
  const reviewed = await post(`${batches}/${batch.id}/review`, { expectedTotalCents: batch.totalCents })
  expect(reviewed).toMatchObject({ status: 'approved', reviewedAt: expect.any(String), paidAt: null })
  expect((await inspect('复核')).settledAt).toBeNull()
  const expected = { expectedTotalCents: reviewed.totalCents, expectedReviewedAt: reviewed.reviewedAt }
  const failed = await app.inject({ method: 'POST', url: `${batches}/${batch.id}/pay`, headers: { authorization }, payload: { ...expected, paymentReference: 'TEST-' + randomUUID() } })
  expect(failed.statusCode, failed.body).toBe(400)
  expect(failed.json().message).toContain('付款凭证')
  expect(await inspect('缺凭证付款失败')).toMatchObject({ status: 'approved', settledAt: null })
  expect(await db.commissionSettlementBatch.findUniqueOrThrow({ where: { id: batch.id } })).toMatchObject({ status: 'approved', paidAt: null, paymentReference: null })
  const proof = await db.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/fixture.pdf', filename: 'fixture.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  const pay = () => app.inject({ method: 'POST', url: `${batches}/${batch.id}/pay`, headers: { authorization }, payload: {
    ...expected, paymentReference: 'TEST-' + randomUUID(), paymentProofAssetIds: [proof.id] } })
  const result = await pay()
  const retry = await pay()
  const final = await db.commissionSettlementBatch.findUniqueOrThrow({ where: { id: batch.id } })
  const audit = await db.adminAuditLog.count({ where: { action: 'commission.settlement_batch.pay', targetId: batch.id } })
  console.info('付款', result.statusCode, result.json().message, retry.statusCode, final.status, final.totalCents, final.paidAt, final.paymentReference, audit)
  const last = await inspect('付款后')
  expect.soft(retry.statusCode).toBe(409)
  expect.soft(audit).toBe(final.paidAt ? 1 : 0)
  expect.soft(await db.walletTransaction.count({ where: { relatedId: allocation.id } })).toBe(0)
  expect(result.statusCode, result.body).toBe(200)
  expect(final).toMatchObject({ status: 'paid', paidAt: expect.any(Date), paymentProofAssetIds: [proof.id] })
  expect(last.status).toBe('settled')
  expect(last.settledAt).toEqual(final.paidAt)
  expect(audit).toBe(1)
})
