import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>
let headers: { authorization: string }
const previous = process.env.COMMISSION_MANAGEMENT_ENABLED
beforeAll(async () => {
  process.env.COMMISSION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  headers = { authorization: `Bearer ${login.json().data.token}` }
})
afterAll(async () => {
  if (previous === undefined) delete process.env.COMMISSION_MANAGEMENT_ENABLED
  else process.env.COMMISSION_MANAGEMENT_ENABLED = previous
  await app?.close()
})
async function fixture(accountType = 'bank') {
  const partner = await app.prisma.cooperationPartner.create({ data: { partnerNo: randomUUID(), name: '银行分润合作方', entityType: 'company', entityName: '银行分润合作方', contactName: '财务', contactPhone: '13800000000', status: 'active', createdById: 'test', updatedById: 'test' } })
  const bank = await app.prisma.cooperationSettlementAccount.create({ data: { partnerId: partner.id, accountType, accountName: '银行分润合作方', accountNumber: '622200001234', bankName: '测试银行', isDefault: true } })
  const allocation = await allocationFor(partner.id)
  return { partner, bank, allocation }
}
async function allocationFor(partyId: string, partyRole = 'distributor', amountCents = 1234) {
  return app.prisma.commissionAllocation.create({ data: { orderId: randomUUID(), orderNo: randomUUID(), planId: 'bank-test-plan', planVersion: 1, partyId, partyRole, basisCents: 10000, basisPoints: 1000, amountCents, adjustmentCents: 34, status: 'approved', feeSnapshot: [], planSnapshot: {} } })
}
function post(url: string, payload?: Record<string, unknown>) { return app.inject({ method: 'POST', url: `/api/admin/v1/commission/${url}`, headers, payload }) }
async function batchFor(allocationId: string) {
  const response = await post('settlement-batches', { allocationIds: [allocationId] })
  expect(response.statusCode, response.body).toBe(200)
  const batch = response.json().data
  expect((await post(`settlement-batches/${batch.id}/review`)).statusCode).toBe(200)
  const proof = await app.prisma.fileAsset.create({ data: { kind: `commission-settlement-${batch.id}`, url: '/private-proof', path: '/test-proof', filename: 'proof.png', mimeType: 'image/png', size: 10 } })
  return { batch, payload: { paymentReference: `BANK-${randomUUID()}`, paymentProofAssetIds: [proof.id] } }
}
describe('合作方银行分润结算', () => {
  it('keeps user and distributor wallets while platform entries stay internal', async () => {
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    for (const role of ['user', 'distributor']) {
      const allocation = await allocationFor(account.id, role)
      const list = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations?orderId=${allocation.orderId}`, headers })
      expect(list.json().data.items[0].settlementMethod).toBe('wallet')
    }
    const platform = await allocationFor('platform', 'platform')
    const list = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations?orderId=${platform.orderId}`, headers })
    expect(list.json().data.items[0].settlementMethod).toBe('internal')
    expect((await post(`allocations/${platform.id}/settle`)).statusCode).toBe(409)
    expect((await post('settlement-batches', { allocationIds: [platform.id] })).statusCode).toBe(409)
  })
  it('serializes concurrent bank batch creation and audits one statement', async () => {
    const { allocation } = await fixture()
    const attempts = await Promise.all([1, 2].map(() => post('settlement-batches', { allocationIds: [allocation.id] })))
    expect(attempts.map(r => r.statusCode).sort()).toEqual([200, 409])
    const id = attempts.find(r => r.statusCode === 200)!.json().data.id
    expect(await app.prisma.adminAuditLog.count({ where: { targetId: id, action: 'commission.settlement_batch.create' } })).toBe(1)
  })
  it('classifies by persisted partner identity and blocks direct wallet settlement', async () => {
    const { partner, allocation } = await fixture()
    const list = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations?partyId=${partner.id}`, headers })
    expect(list.json().data.items[0].settlementMethod).toBe('bank_transfer')
    const response = await post(`allocations/${allocation.id}/settle`)
    expect(response.statusCode).toBe(409)
    expect(response.json().message).toContain('结算单')
  })
  it.each(['wechat', 'alipay'])('rejects %s as partner settlement bank account', async type => {
    const { allocation } = await fixture(type)
    expect((await post('settlement-batches', { allocationIds: [allocation.id] })).statusCode).toBe(409)
  })
  it('records offline bank payment without a login binding or wallet mutations exactly once', async () => {
    const { allocation, bank } = await fixture()
    const { batch, payload } = await batchFor(allocation.id)
    expect(batch.settlementAccountId).toBe(bank.id)
    const balances = await app.prisma.account.findMany({ select: { id: true, balance: true }, orderBy: { id: 'asc' } })
    const wallets = await app.prisma.walletTransaction.count()
    const responses = await Promise.all([post(`settlement-batches/${batch.id}/pay`, payload), post(`settlement-batches/${batch.id}/pay`, payload)])
    expect(responses.map(r => r.statusCode).sort()).toEqual([200, 409])
    expect(await app.prisma.account.findMany({ select: { id: true, balance: true }, orderBy: { id: 'asc' } })).toEqual(balances)
    expect(await app.prisma.walletTransaction.count()).toBe(wallets)
    expect(await app.prisma.commissionAllocation.findUnique({ where: { id: allocation.id } })).toMatchObject({ status: 'settled', settledAt: expect.any(Date) })
    expect(await app.prisma.commissionSettlementBatch.findUnique({ where: { id: batch.id } })).toMatchObject({ status: 'paid', paymentReference: payload.paymentReference, paymentProofAssetIds: payload.paymentProofAssetIds })
    expect(await app.prisma.adminAuditLog.count({ where: { targetId: batch.id, action: 'commission.settlement_batch.pay' } })).toBe(1)
    expect(await app.prisma.adminAuditLog.count({ where: { targetId: batch.id, action: 'commission.settlement_batch.review' } })).toBe(1)
    const historical = await app.prisma.commissionAllocation.findUniqueOrThrow({ where: { id: allocation.id } })
    expect((await post(`allocations/${allocation.id}/settle`)).statusCode).toBe(409)
    expect(await app.prisma.commissionAllocation.findUniqueOrThrow({ where: { id: allocation.id } })).toEqual(historical)
  })
  it('requires bank reference and at least one proof belonging to the batch', async () => {
    const { allocation } = await fixture()
    const { batch, payload } = await batchFor(allocation.id)
    for (const invalid of [{ ...payload, paymentReference: ' ' }, { ...payload, paymentProofAssetIds: [] }, { ...payload, paymentProofAssetIds: ['foreign-proof'] }]) {
      expect((await post(`settlement-batches/${batch.id}/pay`, invalid)).statusCode).toBe(400)
    }
    expect((await app.prisma.commissionSettlementBatch.findUniqueOrThrow({ where: { id: batch.id } })).status).toBe('approved')
  })
  it.each(['inactive-bank', 'foreign-bank', 'wrong-type', 'inactive-partner', 'zero', 'foreign-party', 'wrong-role', 'adjusted'])('rejects stale or invalid payment: %s', async scenario => {
    const { allocation, partner, bank } = await fixture()
    const { batch, payload } = await batchFor(allocation.id)
    if (scenario === 'inactive-bank') await app.prisma.cooperationSettlementAccount.update({ where: { id: bank.id }, data: { status: 'inactive' } })
    if (scenario === 'foreign-bank') await app.prisma.cooperationSettlementAccount.update({ where: { id: bank.id }, data: { partnerId: (await fixture()).partner.id } })
    if (scenario === 'wrong-type') await app.prisma.cooperationSettlementAccount.update({ where: { id: bank.id }, data: { accountType: 'wechat' } })
    if (scenario === 'inactive-partner') await app.prisma.cooperationPartner.update({ where: { id: partner.id }, data: { status: 'paused' } })
    if (scenario === 'zero') {
      await app.prisma.commissionAllocation.update({ where: { id: allocation.id }, data: { adjustmentCents: 1234 } })
      await app.prisma.commissionSettlementBatch.update({ where: { id: batch.id }, data: { totalCents: 0 } })
    }
    if (scenario === 'foreign-party') await app.prisma.commissionAllocation.update({ where: { id: allocation.id }, data: { partyId: 'foreign' } })
    if (scenario === 'wrong-role') await app.prisma.commissionAllocation.update({ where: { id: allocation.id }, data: { partyRole: 'user' } })
    if (scenario === 'adjusted') await app.prisma.commissionAllocation.update({ where: { id: allocation.id }, data: { status: 'adjusted' } })
    expect((await post(`settlement-batches/${batch.id}/pay`, payload)).statusCode).toBe(409)
  })
})
