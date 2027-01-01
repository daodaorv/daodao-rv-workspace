import { salesFinance } from './fixtures/sales-staff.js'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { createApp } from '../src/app.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
let finance: Awaited<ReturnType<typeof salesFinance>>
let app: Awaited<ReturnType<typeof createApp>>
let authorization: string, adminId: string
const prefix = '/api/admin/v1/commission'
const batches = `${prefix}/settlement-batches`
const planIds: string[] = [], batchIds: string[] = []
const sales: string[] = [], vehicles: string[] = []
const earlierOrders: { workOrderId: string; directoryId: string; packageId: string }[] = []
let workOrderId = '', directoryId = '', packageId = ''

async function login(phone: string) {
  const result = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(result.statusCode).toBe(200)
  return `Bearer ${result.json().data.token}`
}

beforeAll(async () => {
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
  app = await createApp()
  finance = await salesFinance(app)
  const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(name).toMatch(/^daodao_test_run_[a-f0-9]{24}$/)
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(name)
  console.info('销售服务核名', name)
  authorization = await login('13900000000')
  adminId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })).id
})

afterAll(async () => { vi.unstubAllEnvs(); await finance?.remove(); await app?.close() })

afterEach(async () => {
  try {
    if (adminId) await app.prisma.$transaction(async tx => {
      const ids = [...earlierOrders.map(row => row.workOrderId), workOrderId].filter(Boolean)
      const receipts = await tx.serviceRefundReceipt.findMany({ where: { workOrderId: { in: ids } } })
      await tx.serviceRefundReceipt.deleteMany({ where: { workOrderId: { in: ids } } })
      await tx.fileAsset.deleteMany({ where: { id: { in: receipts.map(row => row.assetId) } } })
      await tx.commissionAdjustment.deleteMany({ where: { orderId: { in: [...sales, ...ids] } } })
      await tx.commissionAllocation.deleteMany({ where: { planId: { in: planIds } } })
      await tx.commissionSettlementBatch.deleteMany({ where: { id: { in: batchIds } } })
      await tx.fileAsset.deleteMany({ where: { kind: { in: batchIds.map(id => 'commission-settlement-' + id) } } })
      if (sales.length) {
        await tx.salesTransactionFinancialEvent.deleteMany({ where: { orderId: { in: sales } } })
        await tx.salesTransactionOrder.deleteMany({ where: { id: { in: sales } } })
      }
      await tx.vehicle.deleteMany({ where: { id: { in: vehicles } } })
      for (const item of earlierOrders) {
        await tx.supplierSettlement.deleteMany({ where: { sourceId: item.workOrderId } })
        await tx.serviceWorkOrder.delete({ where: { id: item.workOrderId } })
        await tx.serviceExecutorDirectory.delete({ where: { id: item.directoryId } })
        await tx.servicePackage.delete({ where: { id: item.packageId } })
      }
      if (workOrderId) {
        await tx.supplierSettlement.deleteMany({ where: { sourceId: workOrderId } })
        await tx.serviceWorkOrder.delete({ where: { id: workOrderId } })
      }
      if (directoryId) await tx.serviceExecutorDirectory.delete({ where: { id: directoryId } })
      if (packageId) await tx.servicePackage.delete({ where: { id: packageId } })
      await tx.commissionPlanScope.deleteMany({ where: { planId: { in: planIds } } })
      await tx.commissionPlan.deleteMany({ where: { id: { in: planIds } } })
    })
  } finally {
    earlierOrders.length = 0
    memoryOss.clear()
    expect(memoryOss.keys()).toEqual([])
    sales.length = vehicles.length = 0
    workOrderId = directoryId = packageId = ''
    planIds.length = batchIds.length = 0
  }
})

async function post(url: string, payload: Record<string, unknown> = {}, token = authorization) {
  const result = await app.inject({ method: 'POST', url, headers: { authorization: url.includes('/sales-orders/') && url.endsWith('/payment') ? finance.payment : token }, payload })
  const data = result.json().data
  console.info(url, result.statusCode, data?.status, data?.approvedAt, data?.reviewedAt)
  expect(result.statusCode, result.body).toBe(200)
  return data
}

async function sale(amount = 1000) {
  const buyerAccountId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const { dimensions: _dims, richContent: _rich, cooperationTerms: _terms, ...template } = await app.prisma.vehicle.findFirstOrThrow()
  const vehicleId = `sale-${randomUUID()}`
  await app.prisma.vehicle.create({ data: { ...template, id: vehicleId, brandModelProfileId: null, licensePlate: null,
    telematicsDeviceId: null, businessForms: ['used_vehicle_sale'], images: [], features: [], parameters: {}, dimensions: {}, tags: [] } })
  vehicles.push(vehicleId)
  const base = '/api/admin/v1/sales-orders'
  const saleId = (await post(base, { businessType: 'used_vehicle_sale', buyerAccountId, resourceId: vehicleId, totalAmountCents: amount,
    resourceSnapshot: {}, feeSnapshot: [{ id: 'sale', feeType: 'sale_total', name: '成交价', amountCents: amount, excludeFromCommission: false }] })).id
  sales.push(saleId)
  await post(`${base}/${saleId}/status`, { status: 'pending_payment', message: '测试冻结方案' })
  await post(`${base}/${saleId}/payment`, { reference: randomUUID(), amountCents: amount, evidence: { channel: 'manual_test' } })
  return saleId
}

let serviceDay = 0
let executorToken: string | undefined
async function service(amount = 1000, executorFee = amount === 1000 ? 6000 : 0) {
  const db = app.prisma
  if (workOrderId) earlierOrders.push({ workOrderId, directoryId, packageId })
  const date = '2097-08-' + String(++serviceDay).padStart(2, '0')
  const executor = executorToken ??= await login('13700000000')
  const storeId = 'store_hz_001'
  const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: executor }, payload: { storeId } })
  expect(workspace.statusCode).toBe(200)
  const account = await db.account.findUniqueOrThrow({ where: { phone: '13700000000' } })
  const catalog = await db.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'cleaning' } })
  directoryId = (await db.serviceExecutorDirectory.create({ data: { name: '合成执行方', subjectType: 'account', accountId: account.id,
    status: 'active', createdById: adminId, types: { create: [{ serviceCatalogItemId: catalog.id }] }, stores: { create: [{ storeId }] } } })).id
  packageId = (await db.servicePackage.create({ data: { packageNo: randomUUID(), serviceCode: 'cleaning', name: '合成套餐', version: 1,
    storeScopeMode: 'all_stores', storeIds: [], fixedAmountCents: executorFee, items: [{ code: 'clean', name: '基础清洁', required: true }],
    evidenceRules: {}, createdById: adminId, updatedById: adminId } })).id
  const base = '/api/admin/v1/service-work-orders'
  workOrderId = (await post(base, { serviceType: 'cleaning', packageId, storeId, publishedAmountCents: executorFee + amount, executorAmountCents: executorFee,
    platformFeeCents: amount, vehicleId: 'vehicle_001', inventoryStartAt: date + 'T10:00:00Z', inventoryEndAt: date + 'T12:00:00Z' })).id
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

async function setupPlan(businessType: string, share = 3000) {
  const db = app.prisma
  const partner = await db.cooperationPartner.create({ data: { partnerNo: randomUUID(), name: '合成运营方', entityType: 'company',
    entityName: '合成主体', contactName: '测试', contactPhone: '测试', status: 'active', createdById: adminId, updatedById: adminId,
    roles: { create: { role: 'operator' } }, settlementAccounts: { create: { accountType: 'bank', accountName: '合成主体',
      accountNumber: 'TEST-' + randomUUID(), bankName: '模拟银行', isDefault: true } } } })
  const plan = await post(`${prefix}/plans`, { businessType, planNo: randomUUID(), basisType: 'order_fee_items',
    settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', refundWindowDays: 0,
    scopes: [{ resourceType: 'product_line', resourceId: businessType }], participants: [
      { partyId: 'platform', role: 'platform', basisPoints: 10000 - share }, { partyId: partner.id, role: 'partner', basisPoints: share }] })
  planIds.push(plan.id)
  await post(`${prefix}/plans/${plan.id}/approve`, { reason: '合成分润方案审批' })
  return { db, partner, plan }
}

it.each(['used_vehicle_sale', 'service'])('%s 正常计提的合作方经审批复核可凭证付款一次', async businessType => {
  const { db, partner, plan } = await setupPlan(businessType)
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

async function request(url: string, payload?: Record<string, unknown>, token = authorization) {
  const response = await app.inject({ method: payload ? 'POST' : 'GET', url, headers: { authorization: url.includes('/sales-orders/') && url.endsWith('/refund') ? finance.refund : token }, payload })
  const { data, message } = response.json()
  console.info('请求', url, response.statusCode, message, data?.created)
  return { code: response.statusCode, data, message }
}

for (const business of ['used_vehicle_sale', 'service']) {
  it(`${business} 两笔合计超额不得追加冲减`, async () => {
    await setupPlan(business, 3300)
    const manual = business === 'service'
    const orderId = manual ? await service(100) : await sale(100)
    const refund = (amount: number) => manual
      ? request(`/api/admin/v1/service-work-orders/${orderId}/commission-refund-adjustment`, { refundId: randomUUID(), refundCents: amount, reason: '合成累计超额' })
      : request(`/api/admin/v1/sales-orders/${orderId}/refund`, { reference: randomUUID(), amountCents: amount, evidence: { channel: 'manual_test' } })
    const rows = () => app.prisma.commissionAdjustment.findMany({ where: { orderId }, orderBy: { id: 'asc' } })
    expect((await refund(50)).code).toBe(200)
    const before = await rows()
    const excess = await refund(51)
    const after = await rows()
    console.info('累计超额', business, excess.code, before.map(a => a.amountCents), after.map(a => a.amountCents))
    expect.soft(excess.code).toBe(400)
    expect.soft(after).toEqual(before)
  })

  for (const state of ['paid', 'draft', 'approved']) {
    for (const mode of ['partial', 'split', 'full']) {
      it(`${business} ${state} ${mode} 银行分润退款对账`, async () => {
        const { db, partner, plan } = await setupPlan(business, 3300)
        const manual = business === 'service'
        const paid = state === 'paid'
        const orderId = manual ? await service(100) : await sale(100)
        const allocations = () => db.commissionAllocation.findMany({ where: { orderId, planId: plan.id }, orderBy: { partyRole: 'asc' } })
        const initial = await allocations()
        expect(initial).toMatchObject([{ partyId: partner.id, basisCents: 100, amountCents: 33, settledAt: null }, { partyRole: 'platform', amountCents: 67 }])
        const allocationId = initial[0]!.id
        await post(`${prefix}/allocations/${allocationId}/approve`)
        const batch = await post(batches, { allocationIds: [allocationId] })
        batchIds.push(batch.id)
        const url = `${batches}/${batch.id}`
        const review = { expectedTotalCents: 33 }
        const original = state === 'draft' ? batch : await post(url + '/review', review)
        const oldPay = state === 'draft' ? undefined : await payment(batch.id, original)
        const before = paid ? await post(url + '/pay', oldPay) : original
        expect(before).toMatchObject({ status: state, totalCents: 33, paidAt: paid ? expect.any(String) : null })
        const refundUrl = manual ? `/api/admin/v1/service-work-orders/${orderId}/commission-refund-adjustment` : `/api/admin/v1/sales-orders/${orderId}/refund`
        const refund = (reference: string, cents: number) => request(refundUrl, manual
          ? { refundId: reference, refundCents: cents, reason: '合成工单人工冲减' }
          : { reference, amountCents: cents, evidence: { channel: 'manual_test' } })
        expect((await refund(randomUUID(), 101)).code).toBe(400)
        const expected = new Map<string, number>()
        const adjustments = () => db.commissionAdjustment.findMany({ where: { orderId }, orderBy: { id: 'asc' } })
        expect(await adjustments()).toHaveLength(0)
        const steps = mode === 'split' ? [50, 50] : mode === 'full' ? [100] : [50]
        let cumulative = 0
        for (const amount of steps) {
          const ref = randomUUID()
          const delta = Math.floor((cumulative + amount) * 33 / 100) - Math.floor(cumulative * 33 / 100)
          cumulative += amount
          expect((await refund(ref, amount)).code).toBe(200)
          const rows = await adjustments()
          const repeated = await refund(ref, amount)
          expect.soft(repeated.code).toBe(manual ? 200 : 409)
          if (manual) expect.soft(repeated.data?.created).toBe(false)
          expect.soft(await adjustments()).toEqual(rows)
          const current = await allocations()
          const recover = paid && !manual
          if (recover) expected.set(ref, delta)
          const detail = (await request(url)).data
          const filter = `${batches}?partyId=${partner.id}&partyRole=partner&status=${detail.status}&pageSize=1`
          const pages = await Promise.all([1, 2].map(async page => (await request(filter + '&page=' + page)).data))
          const total = [...expected.values()].reduce((sum, value) => sum + value, 0)
          console.info('实测', JSON.stringify({ business, state, mode, cumulative, ref, batch: batch.id, status: detail.status, total: detail.totalCents, reviewed: detail.reviewedAt, paid: detail.paidAt, entries: current.map(a => [a.status, a.adjustmentCents, a.settledAt]), deltas: rows.filter(a => a.sourceReference === ref).map(a => [a.allocationId, a.amountCents, a.recoveryRefundNo, a.pendingRecoveryCents]), detail: detail.pendingRecoveries, totals: pages.map(p => p.pendingRecoveryTotalCents) }))
          expect.soft(current.map(a => a.adjustmentCents)).toEqual([Math.floor(cumulative * 33 / 100), Math.floor(cumulative * 67 / 100)])
          expect.soft(current[0]?.settlementBatchId).toBe(batch.id)
          expect.soft(current[0]?.settledAt?.toISOString() ?? null).toBe(before.paidAt)
          expect.soft(rows.filter(a => a.sourceReference === ref)).toHaveLength(2)
          expect.soft(rows.find(a => a.sourceReference === ref && a.allocationId === allocationId)).toMatchObject({ amountCents: delta, recoveryBatchId: recover ? batch.id : null, recoveryRefundNo: recover ? ref : null, pendingRecoveryCents: recover ? delta : null })
          expect.soft(rows.filter(a => a.allocationId !== allocationId).every(a => !a.recoveryBatchId && !a.pendingRecoveryCents)).toBe(true)
          expect.soft(detail).toMatchObject({ statementNo: batch.statementNo, paidAt: before.paidAt, totalCents: paid ? 33 : cumulative === 100 ? 0 : 17, status: paid ? 'paid' : cumulative === 100 ? 'no_payment_required' : 'draft', reviewedAt: paid ? before.reviewedAt : null, pendingRecoveryCents: total })
          expect.soft(detail.pendingRecoveries).toHaveLength(expected.size)
          for (const [refundNo, amountCents] of expected) expect.soft(detail.pendingRecoveries).toContainEqual(expect.objectContaining({ orderId, settlementBatchId: batch.id, allocationId, refundNo, amountCents }))
          for (const page of pages) expect.soft(page).toMatchObject({ total: 1, pendingRecoveryTotalCents: total })
          expect.soft(pages[0].items).toMatchObject([{ id: batch.id, pendingRecoveryCents: total }])
          expect.soft(pages[1].items).toEqual([])
          expect.soft((await request(filter + '&to=2000-01-01')).data.pendingRecoveryTotalCents).toBe(0)
          expect.soft(await db.walletTransaction.count({ where: { relatedId: { in: [allocationId, ...rows.map(a => a.id)] } } })).toBe(0)
        }
        const audits = (action: string) => db.adminAuditLog.count({ where: { targetId: batch.id, action: 'commission.settlement_batch.' + action } })
        expect.soft(await audits('review')).toBe(state === 'draft' ? 0 : 1)
        if (oldPay) expect.soft((await request(url + '/pay', oldPay)).code).toBe(409)
        expect.soft(await audits('pay')).toBe(paid ? 1 : 0)
        if (paid) return
        expect.soft((await request(url + '/review', review)).code).toBe(409)
        expect.soft(await audits('review')).toBe(state === 'draft' ? 0 : 1)
        if (mode === 'partial') {
          const fresh = await request(url + '/review', { expectedTotalCents: 17 })
          expect.soft(fresh.code).toBe(200)
          if (fresh.code === 200) {
            if (oldPay) expect.soft((await request(url + '/pay', oldPay)).code).toBe(409)
            const body = await payment(batch.id, fresh.data)
            expect.soft((await request(url + '/pay', body)).code).toBe(200)
            expect.soft((await request(url + '/pay', body)).code).toBe(409)
          }
          expect.soft((await request(url)).data).toMatchObject({ status: 'paid', totalCents: 17, paidAt: expect.any(String) })
          expect.soft(await audits('pay')).toBe(1)
        } else {
          expect.soft((await request(url)).data).toMatchObject({ status: 'no_payment_required', totalCents: 0, paidAt: null })
          expect.soft(await audits('pay')).toBe(0)
        }
      })
    }
  }
}

async function payment(batchId: string, snapshot: { totalCents: number; reviewedAt: string }) {
  const asset = await app.prisma.fileAsset.create({ data: { kind: 'commission-settlement-' + batchId, url: '', path: 'test/fixture.pdf', filename: 'fixture.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  return { expectedTotalCents: snapshot.totalCents, expectedReviewedAt: snapshot.reviewedAt, paymentReference: randomUUID(), paymentProofAssetIds: [asset.id] }
}

async function salesBatch(count = 1) {
  const entries = []
  for (let i = 0; i < count; i++) {
    const orderId = await sale(100)
    const row = await app.prisma.commissionAllocation.findFirstOrThrow({ where: { orderId, partyRole: 'partner' } })
    await post(`${prefix}/allocations/${row.id}/approve`)
    entries.push(row)
  }
  const batch = await post(batches, { allocationIds: entries.map(row => row.id) })
  batchIds.push(batch.id)
  const url = `${batches}/${batch.id}`
  const approved = await post(url + '/review', { expectedTotalCents: 33 * count })
  const body = await payment(batch.id, approved)
  return { entries, url, batch, pay: () => request(url + '/pay', body) }
}

const salesRefund = (orderId: string, amountCents: number, reference = randomUUID()) =>
  request(`/api/admin/v1/sales-orders/${orderId}/refund`, { reference, amountCents, evidence: { channel: 'manual_test' } })

it('银行已付跨批分页保留筛选总额，同号并发和零分不重复追偿', async () => {
  const { partner } = await setupPlan('used_vehicle_sale', 3300)
  const rows = [await salesBatch(), await salesBatch()]
  for (const row of rows) {
    expect((await row.pay()).code).toBe(200)
    const id = row.entries[0]!.orderId
    const tiny = randomUUID()
    expect((await salesRefund(id, 1, tiny)).code).toBe(200)
    expect((await salesRefund(id, 1, tiny)).code).toBe(409)
    expect((await request(row.url)).data.pendingRecoveries).toEqual([])
    const reference = randomUUID()
    const results = await Promise.all([salesRefund(id, 99, reference), salesRefund(id, 99, reference)])
    expect(results.map(item => item.code).sort()).toEqual([200, 409])
    expect((await request(row.url)).data.pendingRecoveries).toMatchObject([{ refundNo: reference, amountCents: 33 }])
  }
  const filter = `${batches}?partyId=${partner.id}&status=paid&pageSize=1`
  const pages = await Promise.all([1, 2, 3].map(async page => (await request(filter + '&page=' + page)).data))
  for (const page of pages) expect(page).toMatchObject({ total: 2, pendingRecoveryTotalCents: 66 })
  expect(pages.flatMap(page => page.items.map((row: { id: string }) => row.id)).sort()).toEqual(rows.map(row => row.batch.id).sort())
  expect(pages[2].items).toEqual([])
})

it('同批两单并发退款后，已全退行不付款，另一行按重审净额付一次', async () => {
  await setupPlan('used_vehicle_sale', 3300)
  const row = await salesBatch(2)
  const results = await Promise.all([salesRefund(row.entries[0]!.orderId, 100), salesRefund(row.entries[1]!.orderId, 50)])
  expect(results.map(item => item.code)).toEqual([200, 200])
  expect((await request(row.url)).data).toMatchObject({ status: 'draft', totalCents: 17, reviewedAt: null })
  const reviewed = await post(row.url + '/review', { expectedTotalCents: 17 })
  expect((await row.pay()).code).toBe(409)
  const paid = await post(row.url + '/pay', await payment(row.batch.id, reviewed))
  expect(paid.allocations).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: row.entries[0]!.id, settledAt: null }),
    expect.objectContaining({ id: row.entries[1]!.id, settledAt: paid.paidAt })
  ]))
})

it('销售退款与旧付款并发仅允许先付后追或先退后重审', async () => {
  await setupPlan('used_vehicle_sale', 3300)
  const row = await salesBatch()
  const [pay, refund] = await Promise.all([row.pay(), salesRefund(row.entries[0]!.orderId, 50)])
  expect(refund.code).toBe(200)
  expect([200, 409]).toContain(pay.code)
  const detail = (await request(row.url)).data
  expect(detail).toMatchObject(pay.code === 200 ? { status: 'paid', totalCents: 33, pendingRecoveryCents: 16 }
    : { status: 'draft', totalCents: 17, paidAt: null, pendingRecoveryCents: 0 })
})

it('工单同号并发零冲减只记一次，换号仍累计限额且补齐尾差', async () => {
  const { db } = await setupPlan('service', 3300)
  const id = await service(100)
  const refund = (refundId: string, refundCents: number) => request(`/api/admin/v1/service-work-orders/${id}/commission-refund-adjustment`, { refundId, refundCents, reason: '合成工单冲减' })
  const tiny = randomUUID()
  const results = await Promise.all([refund(tiny, 1), refund(tiny, 1)])
  expect(results.map(r => r.code)).toEqual([200, 200])
  expect(await db.commissionAdjustment.count({ where: { orderId: id } })).toBe(0)
  expect(await db.adminAuditLog.count({ where: { targetId: id, action: 'service_work_order.refund_adjustment' } })).toBe(1)
  const rest = await Promise.all([refund(randomUUID(), 99), refund(randomUUID(), 99)])
  expect(rest.map(r => r.code).sort()).toEqual([200, 400])
  const entries = await db.commissionAllocation.findMany({ where: { orderId: id }, orderBy: { partyRole: 'asc' } })
  expect(entries.map(row => row.adjustmentCents)).toEqual([33, 67])
})

for (const mode of ['全额虚报', '分次越界', '并发越界', '合法边界']) {
  it(`工单排除费用${mode}按剩余额度核验`, async () => {
    const { db, partner } = await setupPlan('service', 3300)
    const excluded = mode === '全额虚报' ? 0 : 20
    const orderId = await service(100, excluded)
    const entry = await db.commissionAllocation.findFirstOrThrow({ where: { orderId, partyId: partner.id } })
    expect(entry).toMatchObject({ amountCents: 33, basisCents: 100 })
    await post(`${prefix}/allocations/${entry.id}/approve`)
    const batch = await post(batches, { allocationIds: [entry.id] })
    batchIds.push(batch.id)
    const url = `${batches}/${batch.id}`
    const approved = await post(url + '/review', { expectedTotalCents: 33 })
    const oldPay = await payment(batch.id, approved)
    const refund = (refundId: string, refundCents: number, commissionableRefundCents: number) => request(
      `/api/admin/v1/service-work-orders/${orderId}/commission-refund-adjustment`,
      { refundId, refundCents, commissionableRefundCents, reason: '合成收费项核验' })
    const audits = () => db.adminAuditLog.count({ where: { targetId: orderId, action: 'service_work_order.refund_adjustment' } })
    let retry = randomUUID()
    let remaining = 100
    if (!excluded) {
      const invalid = await refund(retry, 100, 0)
      expect.soft(invalid.code).toBe(400)
      if (invalid.code === 200) expect((await request(url + '/pay', oldPay)).code).toBe(409)
    } else if (mode === '并发越界') {
      const ids = [randomUUID(), randomUUID()]
      const responses = await Promise.all(ids.map(id => refund(id, 15, 0)))
      expect(responses.map(r => r.code).sort()).toEqual([200, 400])
      retry = ids[responses.findIndex(r => r.code === 400)]!
      remaining = 105
    } else {
      const first = randomUUID()
      expect((await refund(first, 20, 0)).code).toBe(200)
      expect((await refund(first, 20, 0)).data.created).toBe(false)
      if (mode === '分次越界') expect((await refund(retry, 100, 99)).code).toBe(400)
    }
    expect(await audits()).toBe(excluded ? 1 : 0)
    expect(await db.commissionAdjustment.count({ where: { orderId } })).toBe(0)
    expect((await request(url)).data).toMatchObject({ status: 'approved', reviewedAt: approved.reviewedAt, totalCents: 33, paidAt: null })
    expect((await refund(retry, remaining, 100)).code).toBe(200)
    expect((await refund(retry, remaining, 100)).data.created).toBe(false)
    expect(await audits()).toBe(excluded ? 2 : 1)
    expect((await request(url + '/pay', oldPay)).code).toBe(409)
    expect((await request(url)).data).toMatchObject({ status: 'no_payment_required', totalCents: 0, paidAt: null, pendingRecoveries: [] })
    expect(await db.adminAuditLog.count({ where: { targetId: batch.id, action: 'commission.settlement_batch.pay' } })).toBe(0)
    expect(await db.commissionAllocation.findUniqueOrThrow({ where: { id: entry.id } })).toMatchObject({ adjustmentCents: 33, settledAt: null })
  })
}

const receiptApi = '/api/admin/v1/finance/service-refund-receipts'
async function withReceiptPermissions(run: (grant: (...actions: string[]) => Promise<void>, verifier: string, verifierId: string) => Promise<void>) {
  const roles = app.prisma.adminRolePermission
  const where = { roleCode: 'pc_admin' }
  const original = await roles.findUniqueOrThrow({ where })
  const grant = async (...actions: string[]) => {
    await roles.update({ where, data: { permissions: [...original.permissions as string[], ...actions.map(a => `finance.service_refunds.${a}`)] } })
  }
  const recorder = await app.prisma.account.findUniqueOrThrow({ where: { id: adminId } })
  const other = await app.prisma.account.create({ data: {
    phone: '13988572381', nickname: '合成核验财务', userType: 'staff', staffScope: 'headquarters', status: 'active',
    passwordHash: recorder.passwordHash, roles: recorder.roles as { code: string; name: string; type: string }[]
  } })
  try { await run(grant, await login(other.phone!), other.id) } finally {
    await grant()
    await app.prisma.session.deleteMany({ where: { accountId: other.id } })
    await app.prisma.account.delete({ where: { id: other.id } })
  }
}

const receiptImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO0BzZkAAAAASUVORK5CYII=', 'base64')
async function receiptBatch(paid: boolean) {
  const proofMarker = randomUUID()
  const id = await service(100)
  const { workOrderNo } = await app.prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id } })
  const line = await app.prisma.commissionAllocation.findFirstOrThrow({ where: { orderId: id, partyRole: 'partner' } })
  await post(`${prefix}/allocations/${line.id}/approve`)
  const batch = await post(batches, { allocationIds: [line.id] })
  batchIds.push(batch.id)
  const url = `${batches}/${batch.id}`
  const pay = async (expectedTotalCents: number) => {
    const snapshot = await post(url + '/review', { expectedTotalCents })
    const proof = await app.inject({ method: 'POST', url: url + '/payment-proofs', headers: { authorization, 'content-type': 'multipart/form-data; boundary=proof' },
      payload: Buffer.concat([Buffer.from('--proof\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n'), receiptImage, Buffer.from(proofMarker + '\r\n--proof--\r\n')]) })
    expect(proof.statusCode, proof.body).toBe(200)
    await post(url + '/pay', { expectedTotalCents, expectedReviewedAt: snapshot.reviewedAt, paymentReference: randomUUID(), paymentProofAssetIds: [proof.json().data.id] })
  }
  if (paid) await pay(33)
  const adjust = async (refundCents: number) => {
    const refundId = randomUUID()
    await post(`/api/admin/v1/service-work-orders/${id}/commission-refund-adjustment`, { refundId, refundCents, reason: '合成客户银行退款' })
    return { workOrderId: id, refundId, refundCents, bankReference: randomUUID() }
  }
  return { id, line, batch, url, pay, adjust, proofMarker, list: `${receiptApi}?workOrderNo=${workOrderNo}` }
}

type RefundInput = Awaited<ReturnType<Awaited<ReturnType<typeof receiptBatch>>['adjust']>>
function recordReceipt(input: RefundInput, marker = randomUUID(), field = 'file', filename = 'receipt.png') {
  const { workOrderId, ...fields } = input
  const parts = Object.entries(fields).map(([key, value]) => `--test\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`).join('')
  return app.inject({ method: 'POST', url: `${receiptApi}/${workOrderId}`, headers: { authorization, 'content-type': 'multipart/form-data; boundary=test' },
    payload: Buffer.concat([Buffer.from(`${parts}--test\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`),
      receiptImage, Buffer.from(`${marker}\r\n--test--\r\n`)]) })
}
async function recordOk(input: RefundInput, marker = randomUUID()) {
  const res = await recordReceipt(input, marker)
  expect(res.statusCode, res.body).toBe(200)
  expect(res.json().data).toMatchObject({ status: 'pending', recordedByMe: true, verifiedAt: null, pendingRecoveryCents: 0 })
  return res.json().data.id as string
}

it('工单客户回单须专权，双权本人不得核验，分次并发只补一次且跨批汇总', async () => {
  const { db, partner } = await setupPlan('service', 3300)
  const first = await receiptBatch(true)
  const a = await first.adjust(50)
  const b = await first.adjust(50)
  expect((await request(first.list)).code).toBe(403)
  expect((await recordReceipt(a)).statusCode).toBe(403)
  await withReceiptPermissions(async (grant, verifier, verifierId) => {
    await grant('record')
    expect((await request(first.list)).data).toHaveLength(2)
    expect((await recordReceipt({ ...a, refundCents: 16 })).statusCode).toBe(400)
    expect((await recordReceipt(a, randomUUID(), 'paymentProofAssetIds')).statusCode).toBe(400)
    const marker = randomUUID()
    expect((await recordReceipt(a, first.proofMarker)).statusCode).toBe(409)
    expect((await recordReceipt({ ...a, bankReference: (await request(first.url)).data.paymentReference })).statusCode).toBe(409)
    const id = await recordOk(a, marker)
    const stored = await db.serviceRefundReceipt.findUniqueOrThrow({ where: { id }, include: { asset: true } })
    expect(memoryOss.object(stored.asset.objectKey!)?.acl).toBe('private')
    expect((await app.inject({ url: '/api/v1/media-assets/' + stored.assetId + '/content', headers: { authorization } })).statusCode).toBe(403)
    const verify = `${receiptApi}/${id}/verify`
    expect((await request(verify, a)).code).toBe(403)
    expect((await request(first.url)).data.pendingRecoveries).toEqual([])
    await grant('verify')
    expect((await recordReceipt(b)).statusCode).toBe(403)
    const image = await app.inject({ url: `${receiptApi}/${id}/content`, headers: { authorization } })
    expect(image.statusCode).toBe(200)
    expect(image.headers['cache-control']).toContain('no-store')
    await grant('record', 'verify')
    const self = await request(verify, a, await login('13900000000'))
    expect(self.code).toBe(403)
    expect(self.message).toBe('不能核验本人录入的回单，请由另一名有核验权限的财务人员核验')
    expect((await request(first.list)).data.find((item: RefundInput) => item.refundId === a.refundId).receipt.recordedByMe).toBe(true)
    expect((await request(first.list, undefined, verifier)).data.find((item: RefundInput) => item.refundId === a.refundId).receipt.recordedByMe).toBe(false)
    await grant('record')
    expect((await request(verify, a, verifier)).code).toBe(403)
    expect(await db.serviceRefundReceipt.findUniqueOrThrow({ where: { id } })).toMatchObject({ verifiedById: null, verifiedAt: null, pendingRecoveryCents: 0 })
    expect(await db.adminAuditLog.count({ where: { targetId: id } })).toBe(1)
    await grant('record', 'verify')
    for (const wrong of [{ refundId: b.refundId }, { refundCents: 40 }, { bankReference: b.bankReference }, { workOrderId: 'other' }]) {
      expect((await request(verify, { ...a, ...wrong }, verifier)).code).toBe(409)
    }
    const results = await Promise.all([request(verify, a, verifier), request(verify, a, verifier)])
    for (const response of results) expect(response.data).toMatchObject({ status: 'verified', recordedByMe: false, pendingRecoveryCents: 16 })
    expect((await request(verify, a)).code).toBe(403)
    expect((await request(verify, a, verifier)).data.pendingRecoveryCents).toBe(16)
    expect((await request(first.url)).data.pendingRecoveries).toHaveLength(1)
    const logs = await db.adminAuditLog.findMany({ where: { targetType: 'service_refund_receipt', targetId: id } })
    expect(logs.map(row => row.action).sort()).toEqual(['service_refund_receipt.record', 'service_refund_receipt.verify'])
    expect(logs.find(row => row.action.endsWith('.record'))?.actorId).toBe(adminId)
    expect(logs.find(row => row.action.endsWith('.verify'))?.actorId).toBe(verifierId)
    expect(await db.serviceRefundReceipt.findUniqueOrThrow({ where: { id } })).toMatchObject({ recordedById: adminId, verifiedById: verifierId, recordedAt: expect.any(Date), verifiedAt: expect.any(Date) })
    const bid = await recordOk(b)
    expect(await post(`${receiptApi}/${bid}/verify`, b, verifier)).toMatchObject({ pendingRecoveryCents: 17 })
    const detail = (await request(first.url)).data
    expect(detail).toMatchObject({ totalCents: 33, status: 'paid', pendingRecoveryCents: 33 })
    expect(detail.pendingRecoveries).toContainEqual(expect.objectContaining({ refundId: a.refundId, refundNo: a.bankReference, amountCents: 16, allocationId: first.line.id }))
    expect(await db.commissionAdjustment.count({ where: { allocationId: first.line.id } })).toBe(2)
    expect((await db.commissionAllocation.findUniqueOrThrow({ where: { id: first.line.id } })).adjustmentCents).toBe(33)
    const second = await receiptBatch(true)
    const c = await second.adjust(100)
    expect((await recordReceipt({ ...c, refundId: a.refundId })).statusCode).toBe(400)
    expect((await recordReceipt({ ...c, bankReference: a.bankReference })).statusCode).toBe(409)
    expect((await recordReceipt(c, marker, 'file', 'renamed.png')).statusCode).toBe(409)
    const attempts = await Promise.all([recordReceipt(c), recordReceipt(c)])
    expect(attempts.map(r => r.statusCode).sort()).toEqual([200, 409])
    const cid = attempts.find(r => r.statusCode === 200)!.json().data.id
    await post(`${receiptApi}/${cid}/verify`, c, verifier)
    expect(memoryOss.keys().filter(key => key.startsWith('private/finance/') && key.includes('/evidence/'))).toHaveLength(3)
    const filter = `${batches}?partyId=${partner.id}&status=paid&pageSize=1`
    for (const page of [1, 2, 3]) expect((await request(`${filter}&page=${page}`)).data).toMatchObject({ total: 2, pendingRecoveryTotalCents: 66 })
    expect((await request(filter + '&to=2000-01-01')).data.pendingRecoveryTotalCents).toBe(0)
    await grant()
    expect((await app.inject({ url: `${receiptApi}/${id}/content`, headers: { authorization } })).statusCode).toBe(403)
  })
})

it.each(['未付', '先冲后净付', '零额', '付款审计冲突', '同毫秒冲突'])('工单客户回单%s不追偿', async mode => {
  const { db } = await setupPlan('service', 3300)
  const row = await receiptBatch(mode.endsWith('冲突') || mode === '零额')
  const input = await row.adjust(mode === '零额' ? 1 : 50)
  if (mode === '先冲后净付') await row.pay(17)
  if (mode === '同毫秒冲突') {
    const adjustment = await db.commissionAdjustment.findFirstOrThrow({ where: { allocationId: row.line.id } })
    await db.adminAuditLog.updateMany({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.pay' }, data: { createdAt: adjustment.createdAt } })
  }
  if (mode === '付款审计冲突') await db.adminAuditLog.updateMany({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.pay' }, data: { after: {} } })
  await withReceiptPermissions(async (grant, verifier) => {
    await grant('record', 'verify')
    const id = await recordOk(input)
    const result = await request(`${receiptApi}/${id}/verify`, input, verifier)
    if (mode.endsWith('冲突')) {
      expect(result.code).toBe(409)
      expect((await request(row.list)).data[0].receipt.status).toBe('pending')
    } else expect(result.data).toMatchObject({ status: 'verified', pendingRecoveryCents: 0 })
    expect((await request(row.url)).data.pendingRecoveries).toEqual([])
  })
})

it('同一工单先冲后按净额付款再冲，逆序核验仅补付款后的实际冲减', async () => {
  await setupPlan('service', 3300)
  const row = await receiptBatch(false)
  const early = await row.adjust(50)
  await row.pay(17)
  const later = await row.adjust(50)
  await withReceiptPermissions(async (grant, verifier) => {
    await grant('record', 'verify')
    for (const [input, expected] of [[later, 17], [early, 0]] as const) {
      const id = await recordOk(input)
      expect(await post(`${receiptApi}/${id}/verify`, input, verifier)).toMatchObject({ status: 'verified', pendingRecoveryCents: expected })
    }
    expect((await request(row.url)).data).toMatchObject({ totalCents: 17, pendingRecoveryCents: 17,
      pendingRecoveries: [{ refundId: later.refundId, amountCents: 17 }] })
  })
})
