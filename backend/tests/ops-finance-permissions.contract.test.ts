import * as financeAudit from '../src/routes/finance/shared.js'
import { createHttpError } from '../src/routes/admin-helpers.js'
import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { createWechatMerchantTransfer, queryOnlineRefund, submitOnlineRefund } from '../src/services/online-payment-gateway.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
vi.mock('../src/services/online-payment-gateway.js', async original => ({
  ...await original<typeof import('../src/services/online-payment-gateway.js')>(),
  wechatConfig: async () => ({ appId: 'finance25' }),
  prepareWechatMerchantTransfer: () => ({}),
  createWechatMerchantTransfer: vi.fn(async () => ({ state: 'PROCESSING' })),
  queryOnlineRefund: vi.fn(async (_provider: string, refundNo: string) => ({ refundNo, status: 'PROCESSING' })),
  submitOnlineRefund: vi.fn(async () => { throw new Error('本用例禁止提交退款') })
}))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const customer = `customer${key}`
const reviewer = `reviewer${key}`
const cashier = `cashier${key}`
const ids = [customer, reviewer, cashier]
const orderId = `order${key}`
const paymentNo = `pay${key}`
const proofKey = `private/payments/${orderId}/transfer-proof/test.png`
const bytes = Buffer.from('finance25')
const view = 'finance.view'
const campaigns = 'finance.wallet_campaigns.manage'
const withdraw = 'wallet.withdrawals.review'
const parking = 'hosting.operations.manage'
const guarantee = 'finance.guarantees.manage'
const settle = 'finance.invite_rewards.settle'
const internal: string[] = []
let app: Awaited<ReturnType<typeof createApp>>
let verified = false
let token: string
let secondToken: string
let storeId: string

async function employee(id: string, roleId: number, passwordHash: string) {
  const role = { id: roleId, code: id, name: `财务测试${roleId}`, type: 'admin' }
  const phone = `139${randomInt(10000000, 100000000)}`
  await db.adminRolePermission.create({ data: { roleCode: id, roleName: role.name, roleType: role.type, permissions: [withdraw] } })
  await db.account.create({ data: { id, phone, passwordHash, nickname: role.name, userType: 'staff', staffScope: 'headquarters', roles: [role] } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Finance25-Test!' } })
  expect(login.statusCode).toBe(200)
  expect(login.json().data.token).toBeTruthy()
  return login.json().data.token as string
}

beforeAll(async () => {
  const url = new URL(process.env.TEST_DATABASE_URL ?? '')
  expect(url.protocol).toBe('mysql:')
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(url.hostname)
  expect(url.pathname).toMatch(/^\/daodao_test_run_[a-z0-9][a-z0-9-]{2,47}$/)
  expect(process.env.DATABASE_URL === process.env.TEST_DATABASE_URL).toBe(true)
  expect(process.env.ISOLATED_TEST_TOKEN).toBeTruthy()
  app = await createApp()
  app.addHook('onRequest', async req => {
    req.log.error = () => { internal.push(req.url) }
  })
  app.addHook('onError', async (req, _reply, error) => {
    if ((error.statusCode ?? 500) >= 500) internal.push(req.url)
  })
  app.addHook('onResponse', async (req, reply) => {
    if (reply.statusCode >= 500) internal.push(req.url)
  })
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(url.pathname.slice(1))
  verified = true
  const passwordHash = await hashPassword('Finance25-Test!')
  token = await employee(reviewer, 971, passwordHash)
  secondToken = await employee(cashier, 972, passwordHash)
  const phone = `138${randomInt(10000000, 100000000)}`
  await db.account.create({ data: { id: customer, phone, passwordHash, userType: 'customer', nickname: '资金测试', roles: [] } })
  await db.customerIdentity.create({ data: { accountId: customer, channel: 'wechat', externalId: key, metadata: { appId: 'finance25' } } })
  storeId = (await db.store.findFirstOrThrow({ where: { status: 'active' } })).id
  const vehicle = await db.vehicle.findFirstOrThrow()
  await db.order.create({ data: { id: orderId, orderNo: orderId, accountId: customer, vehicleId: vehicle.id,
    pickupStoreId: storeId, returnStoreId: storeId, pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000),
    totalAmount: 100, actualAmount: 100, status: 'pending', contactName: '测试', contactPhone: phone } })
  await db.payment.create({ data: { id: paymentNo, paymentNo, orderId, orderNo: orderId, paymentMethod: 'bank_transfer', amount: 100, status: 'pending' } })
  await memoryOss.put(proofKey, bytes)
  await db.fileAsset.create({ data: { id: key, kind: 'image', url: proofKey, path: proofKey, filename: 'test.png', mimeType: 'image/png', size: bytes.length, storageProvider: 'oss', objectKey: proofKey } })
  await db.transferProof.create({ data: { id: key, orderNo: orderId, paymentId: paymentNo, assetIds: [key] } })
  await db.orderGuaranteeLedger.create({ data: { id: key, guaranteeNo: key, orderId, orderNo: orderId, accountId: customer, guaranteeType: 'rental_deposit', amount: 100, frozenAmount: 100, status: 'refund_pending', reason: '测试' } })
  const common = { businessType: 'order_guarantee', businessId: key, accountId: customer, provider: 'wechat' }
  await db.businessOnlinePayment.create({ data: { ...common, id: key, paymentNo: key, amount: 100, status: 'success' } })
  for (const status of ['PENDING_REVIEW', 'PROCESSING']) {
    const refundNo = `${key}${status}`
    await db.businessOnlineRefund.create({ data: { ...common, refundNo, paymentId: key, amount: 50, reason: '测试', idempotencyKey: refundNo, status } })
  }
})

afterEach(async () => {
  await new Promise<void>(resolve => setImmediate(resolve))
  expect(internal.splice(0)).toEqual([])
  expect(submitOnlineRefund).not.toHaveBeenCalled()
})

afterAll(async () => {
  try {
    if (!verified) return
    const owner = { accountId: customer }
    await db.$transaction([
      db.adminAuditLog.deleteMany({ where: { actorId: { in: ids } } }),
      db.staticParkingReview.deleteMany({ where: { applicationId: key } }),
      db.staticParkingApplication.deleteMany({ where: owner }),
      db.staticParkingPlan.deleteMany({ where: { name: key } }),
      db.walletRechargeCampaign.deleteMany({ where: { createdById: reviewer } }),
      db.walletTransfer.deleteMany({ where: owner }), db.walletWithdrawal.deleteMany({ where: owner }),
      db.inviteRewardRecovery.deleteMany({ where: { rewardLedger: { inviterAccountId: customer } } }),
      db.inviteRewardLedger.deleteMany({ where: { inviterAccountId: customer } }),
      db.walletTransaction.deleteMany({ where: owner }), db.walletFundingMovement.deleteMany({ where: owner }), db.walletFundingLot.deleteMany({ where: owner }),
      db.businessOnlineRefund.deleteMany({ where: owner }), db.businessOnlinePayment.deleteMany({ where: owner }),
      db.orderGuaranteeLedger.deleteMany({ where: { orderId } }), db.transferProof.deleteMany({ where: { id: key } }),
      db.fileAsset.deleteMany({ where: { id: key } }), db.payment.deleteMany({ where: { orderId } }),
      db.orderStatusLog.deleteMany({ where: { orderId } }), db.order.deleteMany({ where: { id: orderId } }),
      db.customerIdentity.deleteMany({ where: owner }), db.session.deleteMany({ where: { accountId: { in: ids } } }),
      db.account.deleteMany({ where: { id: { in: ids } } }), db.adminRolePermission.deleteMany({ where: { roleCode: { in: [reviewer, cashier] } } })
    ])
    expect(await db.account.count({ where: { id: { in: ids } } })).toBe(0)
    expect(await db.adminRolePermission.count({ where: { roleCode: { in: [reviewer, cashier] } } })).toBe(0)
  } finally {
    memoryOss.clear()
    await app?.close()
  }
})

function grant(permissions: string[], roleCode = reviewer) {
  return db.adminRolePermission.update({ where: { roleCode }, data: { permissions } })
}

type Method = 'GET' | 'POST' | 'PATCH'
function request(method: Method, path: string, payload?: Record<string, unknown>, bearer = token) {
  return app.inject({ method, url: `/api/ops/v1/${path}`, headers: { authorization: `Bearer ${bearer}` }, ...(payload ? { payload } : {}) })
}

async function denied(method: Method, path: string, permissions: string[], payload?: Record<string, unknown>) {
  await grant(permissions)
  const response = await request(method, path, payload)
  expect(response.statusCode, response.body).toBe(403)
  expect(response.json()).toMatchObject({ code: 403, data: null, message: path.startsWith('payments/') ? 'admin action permission required' : '当前账号没有平台操作权限' })
}

async function allowed(method: Method, path: string, permissions: string[], payload?: Record<string, unknown>) {
  await grant(permissions)
  const response = await request(method, path, payload)
  expect(response.statusCode, response.body).toBe(200)
  expect(response.json().code).toBe(0)
  return response.json().data
}

async function read(path: string, permission: string, expected: unknown) {
  expect(await allowed('GET', path, [permission])).toEqual(expected)
  // 复用登录令牌，撤销必要权限后再次请求相同资源。
  await denied('GET', path, [permission === view ? withdraw : view])
}

const list = expect.any(Array)
it('GET payments/transfer-proof-assets/:id/content', async () => {
  const path = `payments/transfer-proof-assets/${key}/content`
  await grant(['payment.review'])
  const response = await request('GET', path)
  expect(response.statusCode).toBe(200)
  expect(response.rawPayload).toEqual(bytes)
  expect(response.headers['cache-control']).toBe('private, no-store')
  await denied('GET', path, [view])
})
it('GET wallet/withdrawals', () => read('wallet/withdrawals', 'wallet.withdrawals.view', expect.objectContaining({ withdrawals: list })))
it('GET payments/review', () => read(`payments/review?orderNo=${orderId}`, 'payment.review', expect.objectContaining({ proofs: [expect.objectContaining({ id: key })] })))
it('GET finance/wallet-recharge-refunds', () => read('finance/wallet-recharge-refunds', view, expect.objectContaining({ refunds: list })))
it('GET finance/wallet-recharge-campaigns', () => read('finance/wallet-recharge-campaigns', view, list))
it('GET finance/payments/:idOrNo', () => read(`finance/payments/${paymentNo}`, view, expect.objectContaining({ payment: expect.objectContaining({ paymentNo }) })))
it('GET finance/wallet-transactions', () => read('finance/wallet-transactions', view, expect.objectContaining({ transactions: list })))
it('GET finance/operating-report', () => read('finance/operating-report?from=2026-01-01&to=2026-01-02', view, expect.objectContaining({ period: { from: '2026-01-01', to: '2026-01-02' } })))
it('GET finance/invite-rewards', () => read('finance/invite-rewards', view, expect.objectContaining({ rewards: list })))
it('GET finance/invite-reward-recoveries', () => read('finance/invite-reward-recoveries', view, expect.objectContaining({ items: list })))
it('GET finance/guarantees', () => read(`finance/guarantees?orderNo=${orderId}`, view, expect.objectContaining({ guarantees: [expect.objectContaining({ id: key })] })))
it('GET enterprise-bookings/stores', () => read('enterprise-bookings/stores', 'enterprise.bookings.manage', expect.arrayContaining([expect.objectContaining({ id: storeId })])))
it('GET hosting/static-parking/plans', () => read('hosting/static-parking/plans', parking, list))
it('GET hosting/static-parking/refunds', async () => {
  const path = 'hosting/static-parking/refunds'
  expect(await allowed('GET', path, [parking, 'finance.refunds.review'])).toEqual(list)
  await denied('GET', path, [parking])
  await denied('GET', path, ['finance.refunds.review'])
})

it('POST wallet/withdrawals/:id/review', async () => {
  const row = await db.walletWithdrawal.create({ data: { accountId: customer, withdrawalNo: key, amount: 100, accountType: 'wechat', accountInfo: '模拟' } })
  const path = `wallet/withdrawals/${row.id}/review`
  const payload = { action: 'approve', secondConfirmText: '确认通过提现审核' }
  await denied('POST', path, [view, 'wallet.withdrawals.view'], payload)
  expect(await db.walletWithdrawal.findUniqueOrThrow({ where: { id: row.id } })).toEqual(row)
  expect(await db.adminAuditLog.count({ where: { targetId: row.id, action: 'wallet.withdrawal.approve' } })).toBe(0)
  expect(await allowed('POST', path, [withdraw], payload)).toMatchObject({ id: row.id, status: 'approved' })
  expect(await db.walletWithdrawal.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ reviewedById: reviewer, status: 'approved' })
})

it('POST wallet/withdrawals/:id/transfer', async () => {
  const row = await db.walletWithdrawal.create({ data: { accountId: customer, withdrawalNo: `T${key}`, amount: 100, accountType: 'wechat', accountInfo: '模拟', status: 'approved', reviewedById: reviewer, reviewedAt: new Date() } })
  const path = `wallet/withdrawals/${row.id}/transfer`
  await grant([view, 'wallet.withdrawals.view'], cashier)
  const revoked = await request('POST', path, undefined, secondToken)
  expect(revoked.statusCode).toBe(403)
  expect(revoked.json()).toMatchObject({ code: 403, message: '当前账号没有平台操作权限', data: null })
  await grant([withdraw])
  const same = await request('POST', path)
  expect(same.statusCode).toBe(403)
  expect(same.json().message).toBe('审核与出金必须由不同人员操作')
  expect(await db.walletWithdrawal.findUniqueOrThrow({ where: { id: row.id } })).toEqual(row)
  expect(await db.walletTransfer.count({ where: { withdrawalId: row.id } })).toBe(0)
  expect(await db.adminAuditLog.count({ where: { targetId: row.id, action: 'wallet.withdrawal.transfer' } })).toBe(0)
  expect(createWechatMerchantTransfer).not.toHaveBeenCalled()
  await grant([withdraw], cashier)
  const paid = await request('POST', path, undefined, secondToken)
  expect(paid.statusCode, paid.body).toBe(200)
  expect(paid.json()).toMatchObject({ code: 0, data: { withdrawalId: row.id, status: 'PROCESSING' } })
  expect(createWechatMerchantTransfer).toHaveBeenCalledTimes(1)
  expect(await db.adminAuditLog.count({ where: { actorId: cashier, targetId: row.id, action: 'wallet.withdrawal.transfer' } })).toBe(1)
})

it('POST payments/review', async () => {
  const payload = { orderNo: orderId, paymentNo, action: 'reject' }
  const state = () => Promise.all([
    db.payment.findUniqueOrThrow({ where: { paymentNo } }), db.transferProof.findUniqueOrThrow({ where: { id: key } }),
    db.order.findUniqueOrThrow({ where: { id: orderId } }), db.orderStatusLog.count({ where: { orderId } })
  ])
  const before = await state()
  await denied('POST', 'payments/review', [view], payload)
  expect(await state()).toEqual(before)
  expect(await allowed('POST', 'payments/review', ['payment.review'], payload)).toMatchObject({ paymentNo, paymentStatus: 'failed', reviewedProofCount: 1 })
  expect(await db.transferProof.findUniqueOrThrow({ where: { id: key } })).toMatchObject({ reviewStatus: 'rejected', reviewedById: reviewer })
})

// 当前契约允许仅有 finance.view 的员工创建、发布充值活动。
it('POST finance/wallet-recharge-campaigns', async () => {
  const path = 'finance/wallet-recharge-campaigns'
  const payload = { name: key, thresholdCents: 100, rewardType: 'fixed', rewardCents: 10, startsAt: '2099-01-01T00:00:00Z' }
  await denied('POST', path, [view], payload)
  await denied('POST', path, ['finance.wallet.adjust'], payload)
  expect(await db.walletRechargeCampaign.count({ where: { name: key } })).toBe(0)
  expect(await allowed('POST', path, [campaigns], payload)).toMatchObject({ name: key, createdById: reviewer, status: 'draft' })
})

it('PATCH finance/wallet-recharge-campaigns/:id/status', async () => {
  const row = await db.walletRechargeCampaign.create({ data: { name: `发布${key}`, thresholdAmount: 100, rewardType: 'fixed', rewardAmount: 10, startsAt: new Date('2099-01-01'), createdById: reviewer } })
  const path = `finance/wallet-recharge-campaigns/${row.id}/status`
  const payload = { status: 'published' }
  await denied('PATCH', path, [view], payload)
  await denied('PATCH', path, ['finance.wallet.adjust'], payload)
  expect(await db.walletRechargeCampaign.findUniqueOrThrow({ where: { id: row.id } })).toEqual(row)
  expect(await allowed('PATCH', path, [campaigns], payload)).toMatchObject({ id: row.id, status: 'published', approvedById: reviewer })
})

async function funds() {
  const where = { accountId: customer }
  return Promise.all([db.account.findUniqueOrThrow({ where: { id: customer }, select: { balance: true } }),
    db.walletTransaction.count({ where }), db.walletFundingMovement.count({ where }), db.walletFundingLot.findMany({ where, orderBy: { id: 'asc' } })])
}

it('POST finance/invite-rewards/:id/settle', async () => {
  const row = await db.inviteRewardLedger.create({ data: { inviterAccountId: customer, invitedAccountId: reviewer, rewardAmount: 100 } })
  const path = `finance/invite-rewards/${row.id}/settle`
  const payload = { reason: '测试结算' }
  const before = await funds()
  await denied('POST', path, [view], payload)
  expect(await funds()).toEqual(before)
  expect(await db.inviteRewardLedger.findUniqueOrThrow({ where: { id: row.id } })).toEqual(row)
  expect(await allowed('POST', path, [settle], payload)).toMatchObject({ rewardStatus: 'granted' })
  expect((await funds())[0].balance).toBe(before[0].balance + 100)
  expect(await db.walletTransaction.count({ where: { accountId: customer, relatedId: row.id } })).toBe(1)
})

it('POST finance/invite-reward-recoveries/:id/recover', async () => {
  const ledger = await db.inviteRewardLedger.create({ data: { inviterAccountId: customer, invitedAccountId: cashier, rewardAmount: 100, rewardStatus: 'granted' } })
  await db.walletFundingLot.create({ data: { accountId: customer, fundingType: 'commission', sourceType: 'invite_reward', sourceId: ledger.id, originalAmount: 100, remainingAmount: 100, withdrawableAmount: 100 } })
  await db.account.update({ where: { id: customer }, data: { balance: { increment: 100 } } })
  const row = await db.inviteRewardRecovery.create({ data: { rewardLedgerId: ledger.id, orderType: 'rental', orderId, orderNo: orderId, refundReference: key, refundAmountCents: 100, orderPaidAmountCents: 100, rewardGrantedAmountCents: 100, recoverableAmountCents: 100, reason: '测试追回' } })
  const path = `finance/invite-reward-recoveries/${row.id}/recover`
  const before = await funds()
  await denied('POST', path, [view])
  expect(await funds()).toEqual(before)
  expect(await db.inviteRewardRecovery.findUniqueOrThrow({ where: { id: row.id } })).toEqual(row)
  expect(await allowed('POST', path, [settle])).toMatchObject({ status: 'recovered', recoveredAmountCents: 100, reviewedById: reviewer })
  expect((await funds())[0].balance).toBe(before[0].balance - 100)
})

function refundState() {
  return Promise.all([db.orderGuaranteeLedger.findUniqueOrThrow({ where: { id: key } }),
    db.businessOnlineRefund.findMany({ where: { paymentId: key }, orderBy: { id: 'asc' } })])
}

it('PATCH finance/guarantees/:id/refunds/:refundNo/review', async () => {
  const refundNo = `${key}PENDING_REVIEW`
  const path = `finance/guarantees/${key}/refunds/${refundNo}/review`
  const payload = { action: 'reject', remark: '测试拒绝' }
  const before = await refundState()
  await denied('PATCH', path, [view, 'finance.refunds.review'], payload)
  expect(await refundState()).toEqual(before)
  expect(await allowed('PATCH', path, [guarantee], payload)).toMatchObject({ refundNo, status: 'REJECTED', reviewedById: reviewer })
  expect((await refundState())[0].status).toBe('manual_refund_review')
})

it('POST finance/guarantees/:id/refunds/:refundNo/refresh', async () => {
  const refundNo = `${key}PROCESSING`
  const path = `finance/guarantees/${key}/refunds/${refundNo}/refresh`
  const before = await refundState()
  await denied('POST', path, [view, 'finance.refunds.review'])
  expect(await refundState()).toEqual(before)
  expect(queryOnlineRefund).not.toHaveBeenCalled()
  expect(await allowed('POST', path, [guarantee])).toMatchObject({ refundNo, status: 'PROCESSING' })
  expect(queryOnlineRefund).toHaveBeenCalledWith('wechat', refundNo, key)
})

it('POST hosting/static-parking/:id/review', async () => {
  const plan = await db.staticParkingPlan.create({ data: { id: key, code: key, name: key, vehicleType: 'trailer_d', months: 12, parkingType: 'indoor', packageFee: 100, benefits: [], active: false } })
  const row = await db.staticParkingApplication.create({ data: { id: key, applicationNo: key, accountId: customer, planId: plan.id, months: plan.months, totalFee: 100, storeId } })
  const path = `hosting/static-parking/${key}/review`
  const payload = { decision: 'REJECTED', expectedUpdatedAt: row.updatedAt.toISOString() }
  await denied('POST', path, [view, 'finance.refunds.review'], payload)
  expect(await db.staticParkingApplication.findUniqueOrThrow({ where: { id: key } })).toEqual(row)
  expect(await db.staticParkingReview.count({ where: { applicationId: key } })).toBe(0)
  expect(await allowed('POST', path, [parking], payload)).toMatchObject({ id: key, status: 'REJECTED' })
  expect(await db.staticParkingReview.count({ where: { applicationId: key, reviewerId: reviewer, decision: 'REJECTED' } })).toBe(1)
})

it('POST hosting/static-parking/plans', async () => {
  const path = 'hosting/static-parking/plans'
  const payload = { name: key, vehicleType: 'trailer_c', months: 3, parkingType: 'indoor', packageFee: 100, benefits: [], active: false }
  const count = () => db.staticParkingPlan.count({ where: { name: key, vehicleType: 'trailer_c' } })
  await denied('POST', path, [view], payload)
  expect(await count()).toBe(0)
  expect(await allowed('POST', path, [parking], payload)).toMatchObject(payload)
  expect(await count()).toBe(1)
})

it.each(['admin', 'ops'])('%s 充值奖励方案实时鉴权、幂等流转与审计回滚', async prefix => {
  const url = `/api/${prefix}/v1/finance/wallet-recharge-campaigns`
  const name = `${prefix}-${key}`
  const body = { name, thresholdCents: 100, rewardType: 'fixed', rewardCents: 10, startsAt: '2099-01-01T00:00:00Z' }
  const headers = { authorization: `Bearer ${token}` }
  const create = (authenticated = true) => app.inject({ method: 'POST', url, payload: body, headers: authenticated ? headers : {} })
  const change = (id: string, status: string, authenticated = true) => app.inject({
    method: 'PATCH', url: `${url}/${id}/status`, payload: { status }, headers: authenticated ? headers : {}
  })
  const audits = { actorId: reviewer, targetType: 'wallet_recharge_campaign' }
  const initialCount = await db.adminAuditLog.count({ where: audits })
  await grant([campaigns])
  expect((await app.inject({ url, headers })).statusCode).toBe(403)
  const created = await create()
  expect(created.statusCode, created.body).toBe(200)
  const { id } = created.json().data
  const draft = await db.walletRechargeCampaign.findUniqueOrThrow({ where: { id } })
  expect(draft).toMatchObject({ status: 'draft', createdById: reviewer })
  const deniedWrites = async (expected: number, authenticated = true) => {
    expect((await create(authenticated)).statusCode).toBe(expected)
    expect((await change(id, 'published', authenticated)).statusCode).toBe(expected)
  }
  await deniedWrites(401, false)
  await db.account.update({ where: { id: reviewer }, data: { staffScope: 'store', staffStores: { create: { storeId } } } })
  try {
    await deniedWrites(403)
  } finally {
    await db.account.update({ where: { id: reviewer }, data: { staffScope: 'headquarters', staffStores: { deleteMany: {} } } })
  }
  for (const permissions of [[], ['finance.wallet.adjust'], [view]]) {
    await grant(permissions)
    await deniedWrites(403)
  }
  expect((await app.inject({ url, headers })).statusCode).toBe(200)
  await grant([campaigns])
  expect((await change(id, 'ended')).statusCode).toBe(409)
  expect((await change(`missing-${key}`, 'published')).statusCode).toBe(404)
  const write = financeAudit.writeFinanceAuditLog
  const spy = vi.spyOn(financeAudit, 'writeFinanceAuditLog').mockImplementation(async (tx, input) => {
    await write(tx, input)
    throw createHttpError(409, '模拟审计写入失败')
  })
  try {
    expect((await create()).statusCode).toBe(409)
    expect((await change(id, 'published')).statusCode).toBe(409)
    expect(spy).toHaveBeenCalledTimes(2)
  } finally {
    spy.mockRestore()
  }
  expect(await db.walletRechargeCampaign.count({ where: { name } })).toBe(1)
  expect(await db.walletRechargeCampaign.findUniqueOrThrow({ where: { id } })).toEqual(draft)
  expect(await db.adminAuditLog.count({ where: audits })).toBe(initialCount + 1)
  const where = { ...audits, targetId: id, module: 'finance' }
  expect(await db.adminAuditLog.findFirstOrThrow({ where })).toMatchObject({
    action: 'wallet.recharge_campaign.create', before: { status: null }, after: { status: 'draft' }
  })
  let previous = 'draft'
  for (const status of ['published', 'paused', 'published', 'paused', 'ended']) {
    const result = await change(id, status)
    expect(result.statusCode, result.body).toBe(200)
    expect(result.json().data).toMatchObject({ id, status, approvedById: reviewer })
    const replay = await change(id, status)
    expect(replay.statusCode).toBe(200)
    expect(replay.json().data).toEqual(result.json().data)
    expect(await db.adminAuditLog.findMany({ where })).toContainEqual(expect.objectContaining({
      action: `wallet.recharge_campaign.${status}`, before: { status: previous }, after: { status }
    }))
    previous = status
  }
  expect((await change(id, 'published')).statusCode).toBe(409)
  expect(await db.adminAuditLog.count({ where })).toBe(6)
})
