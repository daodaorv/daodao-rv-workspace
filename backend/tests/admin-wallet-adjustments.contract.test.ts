import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { createWalletRecharge } from '../src/services/wallet-service.js'
import { consumeWalletFunds } from '../src/services/wallet-funding-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let accountId = ''
const initialBalance = 0
const cleanup = async () => {
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId } })
  await prisma.walletTransaction.deleteMany({ where: { accountId } })
  await prisma.account.update({ where: { id: accountId }, data: { balance: initialBalance } })
}
async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

beforeAll(async () => {
  app = await createApp(); await app.ready()
  const account = await prisma.account.create({ data: {
    phone: '13800009664', passwordHash: 'unused-by-this-test', nickname: '钱包调整测试',
    userType: 'customer', status: 'active', balance: initialBalance, roles: []
  } })
  accountId = account.id
  token = await login('13900000000')
})
beforeEach(cleanup)
afterAll(async () => {
  if (accountId) {
    await cleanup()
    await prisma.account.delete({ where: { id: accountId } })
  }
  await app.close()
})

describe('admin wallet recharge and reversal', () => {
  it('credits once by idempotency key, audits the entry, and reverses only the original recharge', async () => {
    const recharge = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/recharges', headers: { authorization: `Bearer ${token}` }, payload: { accountId, amount: 12.34, reason: '人工补录充值', idempotencyKey: 'wallet-recharge-test-1' } })
    expect(recharge.statusCode, recharge.body).toBe(200)
    const first = recharge.json().data
    expect(first).toMatchObject({ source: 'RECHARGE_ADMIN', type: 'INCOME', amount: 12.34, balance: initialBalance / 100 + 12.34 })
    const repeat = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/recharges', headers: { authorization: `Bearer ${token}` }, payload: { accountId, amount: 12.34, reason: '人工补录充值', idempotencyKey: 'wallet-recharge-test-1' } })
    expect(repeat.statusCode).toBe(200); expect(repeat.json().data.id).toBe(first.id)
    const conflict = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/recharges', headers: { authorization: `Bearer ${token}` }, payload: { accountId, amount: 1, reason: '改金额', idempotencyKey: 'wallet-recharge-test-1' } })
    expect(conflict.statusCode).toBe(409)
    const reversal = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/reversals', headers: { authorization: `Bearer ${token}` }, payload: { transactionId: first.id, reason: '充值误入账冲正', idempotencyKey: 'wallet-reversal-test-1' } })
    expect(reversal.statusCode).toBe(200); expect(reversal.json().data).toMatchObject({ source: 'RECHARGE_REVERSAL', type: 'EXPENSE', amount: 12.34, balance: initialBalance / 100 })
    const repeatedReversal = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/reversals', headers: { authorization: `Bearer ${token}` }, payload: { transactionId: first.id, reason: '充值误入账冲正', idempotencyKey: 'wallet-reversal-test-1' } })
    expect(repeatedReversal.statusCode).toBe(200); expect(repeatedReversal.json().data.id).toBe(reversal.json().data.id)
    expect(await prisma.walletTransaction.count({ where: { accountId, relatedType: 'wallet_recharge_reversal' } })).toBe(1)
    const auditEntries = await prisma.adminAuditLog.findMany({
      where: {
        module: 'wallet',
        targetType: 'wallet_transaction',
        targetId: { in: [first.id, reversal.json().data.id] },
        action: { in: ['wallet.recharge.create', 'wallet.recharge.reverse'] }
      },
      select: { action: true, targetId: true },
      orderBy: { action: 'asc' }
    })
    expect(auditEntries).toEqual([
      { action: 'wallet.recharge.create', targetId: first.id },
      { action: 'wallet.recharge.reverse', targetId: reversal.json().data.id }
    ])
  })

  it('rejects missing permissions, invalid original sources, and reversal when balance is insufficient', async () => {
    const denied = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/recharges', headers: { authorization: `Bearer ${await login('13800000000')}` }, payload: { accountId, amount: 1, reason: '越权', idempotencyKey: 'wallet-denied-1' } })
    expect(denied.statusCode).toBe(403)
    const nonRecharge = await prisma.walletTransaction.create({ data: { accountId, type: 'INCOME', source: 'INVITE_REWARD', status: 'success', amount: 100, balanceAfter: initialBalance + 100, description: '奖励' } })
    const invalid = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/reversals', headers: { authorization: `Bearer ${token}` }, payload: { transactionId: nonRecharge.id, reason: '不应冲正', idempotencyKey: 'wallet-reversal-invalid' } })
    expect(invalid.statusCode).toBe(409)
    const headers = { authorization: `Bearer ${token}` }
    const online = await prisma.$transaction(tx => createWalletRecharge(tx, { accountId, amount: 500, paymentMethod: 'wechat' }))
    const onlineReversal = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/reversals', headers,
      payload: { transactionId: online.transactionId, reason: '渠道充值须走原路退款', idempotencyKey: 'wallet-reversal-online' } })
    expect(onlineReversal.statusCode, onlineReversal.body).toBe(409)
    expect(onlineReversal.json().message).toContain('不可冲正')

    await cleanup()
    const manual = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/recharges', headers,
      payload: { accountId, amount: 10, reason: '部分耗用测试', idempotencyKey: 'wallet-manual-spent' } })
    expect(manual.statusCode, manual.body).toBe(200)
    await prisma.$transaction(tx => consumeWalletFunds(tx, { accountId, amount: 100, relatedType: 'test', relatedId: 'spent', description: '测试扣款' }))
    const insufficient = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/wallet/reversals', headers,
      payload: { transactionId: manual.json().data.id, reason: '原批次余额不足冲正', idempotencyKey: 'wallet-reversal-insufficient' } })
    expect(insufficient.statusCode, insufficient.body).toBe(409)
    expect(insufficient.json().message).toContain('原资金批次余额不足')
    expect((await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance).toBe(900)
  })
})
