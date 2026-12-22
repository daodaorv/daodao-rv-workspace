import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verifyIsolatedBackendIdentity } from '../../scripts/run-contract-tests-guard.mjs'

test('企业用车三端 HTTP：申请、报价、私有凭证、退回和收款状态同步', async () => {
  const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL
  await verifyIsolatedBackendIdentity({ baseUrl, testDatabaseUrl: process.env.TEST_DATABASE_URL, token: process.env.ISOLATED_TEST_TOKEN })
  async function call(path, { token, method = 'GET', body, status = 200, image = false } = {}) {
    const headers = token ? { authorization: 'Bearer ' + token } : {}
    if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json'
    const response = await fetch(baseUrl + path, { method, headers, body: body instanceof FormData ? body : JSON.stringify(body) })
    if (image && response.status === status) {
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
      return Buffer.from(await response.arrayBuffer())
    }
    const payload = await response.text()
    assert.equal(response.status, status, method + ' ' + path + ' ' + payload)
    return JSON.parse(payload).data
  }
  const login = async phone => (await call('/v1/auth/login', { method: 'POST', body: { phone, password: 'Passw0rd!' } })).token
  const owner = await login('13800000000'), admin = await login('13900000000')
  const storeStaff = await login('13700000000')
  const booking = await call('/v1/enterprise-bookings', { token: owner, method: 'POST', body: {
    companyName: '隔离企业凭证验收', contactName: '合成经办人', contactPhone: '13800000000',
    businessScenario: 'enterprise_rental', vehicleCount: 2, attendeeCount: 3,
    startTime: '2027-01-01T09:00:00+08:00', endTime: '2027-01-02T09:00:00+08:00',
    settlementMethod: 'offline_bank_transfer', contractRequired: true, creditRequired: true
  } })
  const opsBooking = '/ops/v1/enterprise-bookings/' + booking.id
  const patch = (body, status = 200) => call(opsBooking, { token: admin, method: 'PATCH', body, status })
  const ready = await patch({ status: 'approved', contractStatus: 'ready', creditStatus: 'ready', expectedUpdatedAt: booking.updatedAt, reviewRemark: '资料准备' })
  await call(opsBooking + '/convert', { token: admin, method: 'POST', status: 409 })
  const approved = await patch({ contractStatus: 'signed', creditStatus: 'approved', reviewRemark: '签约与授信已核实', expectedUpdatedAt: ready.updatedAt })
  assert.equal(approved.creditStatus, 'approved')
  const converted = await call(opsBooking + '/convert', { token: admin, method: 'POST' })
  const id = converted.masterOrderId
  assert.ok(id)
  const detailPath = '/v1/enterprise-master-orders/' + id
  const detail = () => call(detailPath, { token: owner })
  const { subOrders } = await detail()
  const price = (prefix, index, amount, isFree, status = 200) => call('/' + prefix + '/v1/enterprise-sub-orders/' + subOrders[index].id + '/requote', {
    token: admin, method: 'POST', body: { amount, isFree, enterpriseConfirmed: true }, status
  })
  await price('admin', 0, 123.45, false)
  assert.equal((await detail()).canPay, false)
  await price('ops', 1, 0, true)
  const listed = await call('/v1/enterprise-master-orders?page=1&pageSize=20', { token: owner })
  const summary = listed.items.find(row => row.id === id)
  assert.equal(summary.actualAmount, 12345)
  assert.equal(summary.subOrderCount, 2)
  const before = await detail()
  assert.equal(before.canSubmitProof, true)
  assert.equal(before.subOrders.find(row => row.id === subOrders[1].id).isFree, true)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const upload = new FormData()
  upload.append('file', new Blob([png], { type: 'image/png' }), 'synthetic.png')
  const uploaded = await call(detailPath + '/transfer-proof/upload', { token: owner, method: 'POST', body: upload })
  assert.ok(uploaded.assetId)
  assert.equal('url' in uploaded, false)
  assert.equal((await detail()).paymentStatus, 'unpaid')
  const submit = confirmedAmount => call(detailPath + '/transfer-proofs', { token: owner, method: 'POST', body: { assetIds: [uploaded.assetId], confirmedAmount } })
  const first = await submit(before.actualAmount)
  const pending = await detail()
  assert.equal(pending.paymentStatus, 'proof_pending')
  assert.equal(pending.canPay, false)
  await price('ops', 0, 100, false, 409)
  const base = prefix => '/' + prefix + '/v1/enterprise-transfer-proofs'
  for (const prefix of ['admin', 'ops']) {
    const list = await call(base(prefix) + '?reviewStatus=pending&page=1&pageSize=20', { token: admin })
    assert.equal(list.items.find(row => row.id === first.id).amount, 12345)
    await call(base(prefix), { token: owner, status: 403 })
    await call(base(prefix), { token: storeStaff, status: 403 })
    const imagePath = base(prefix) + '/' + first.id + '/assets/' + uploaded.assetId + '/content'
    assert.deepEqual(await call(imagePath, { token: admin, image: true }), png)
    await call(imagePath, { token: owner, status: 403 })
    await call(base(prefix) + '/' + first.id + '/assets/missing/content', { token: admin, status: 404 })
  }
  const review = (prefix, proof, body, status = 200) => call(base(prefix) + '/' + proof.id + '/review', { token: admin, method: 'POST', body, status })
  await review('admin', first, { action: 'approve', receivedAmount: 12344, remark: '故意差一分' }, 409)
  await review('ops', first, { action: 'reject', remark: '合成凭证模拟驳回' })
  const rejected = await detail()
  assert.equal(rejected.paidAmount, 0)
  assert.equal(rejected.paymentStatus, 'unpaid')
  assert.equal(rejected.canPay, true)
  await price('ops', 0, 125, false)
  const second = await submit((await detail()).actualAmount)
  await review('admin', second, { action: 'approve', receivedAmount: 12500, remark: '合成流水核对一致' })
  await review('ops', second, { action: 'approve', receivedAmount: 12500, remark: '重复审核检查' }, 409)
  for (const path of [detailPath, '/admin/v1/enterprise-master-orders/' + id, '/ops/v1/enterprise-bookings/master-orders/' + id]) {
    const order = await call(path, { token: path === detailPath ? owner : admin })
    assert.equal(order.paymentStatus, 'paid')
    assert.equal(order.paidAmount, 12500)
    assert.equal(order.canPay, false)
    assert.equal(order.transferProofs.find(row => row.id === second.id).reviewStatus, 'approved')
  }
})
