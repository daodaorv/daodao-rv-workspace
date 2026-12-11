import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let staffId = '',
  customerId = '',
  authorization = ''
const roles = [{ id: 6, code: 'finance_admin', type: 'admin', name: '财务管理员' }]
const base = '/api/ops/v1/finance/'
beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
  const staff = await prisma.account.create({
    data: {
      nickname: '平台财务',
      phone: '13800009672',
      passwordHash,
      userType: 'staff',
      staffScope: 'headquarters',
      status: 'active',
      roles
    }
  })
  staffId = staff.id
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: staff.phone, password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  authorization = 'Bearer ' + login.json().data.token
  const customer = await prisma.account.create({
    data: {
      nickname: '客户',
      phone: '13800009673',
      passwordHash: 'unused',
      userType: 'customer',
      status: 'active',
      roles: []
    }
  })
  customerId = customer.id
})
afterAll(async () => {
  await app.close()
})

it('员工充值、幂等重试和原交易冲正均记入操作审计', async () => {
  const headers = { authorization }
  const recharge = {
    method: 'POST' as const,
    url: base + 'wallet/recharges',
    headers,
    payload: {
      accountId: customerId,
      amount: 10,
      reason: '余额补录',
      idempotencyKey: 'ops-finance-test-create'
    }
  }
  const first = await app.inject(recharge)
  expect(first.statusCode, first.body).toBe(200)
  const transactionId = first.json().data.id
  expect((await app.inject(recharge)).json().data.id).toBe(transactionId)
  const reversal = await app.inject({
    method: 'POST',
    url: base + 'wallet/reversals',
    headers,
    payload: { transactionId, reason: '余额冲正', idempotencyKey: 'ops-finance-test-reverse' }
  })
  expect(reversal.statusCode, reversal.body).toBe(200)
  expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, module: 'wallet' } })).toBe(2)
  expect((await prisma.account.findUniqueOrThrow({ where: { id: customerId } })).balance).toBe(0)
})

it('员工导出产生可下载文件和审计，账号撤权即时生效', async () => {
  const headers = { authorization }
  const result = await app.inject({
    method: 'GET',
    url: base + 'reconciliation/export?from=2026-01-01&to=2026-01-02',
    headers
  })
  expect(result.statusCode, result.body).toBe(200)
  const file = result.json().data.file
  expect(file.downloadUrl).toBe(base + 'reconciliation/files/' + file.id + '/download')
  expect((await app.inject({ method: 'GET', url: file.downloadUrl, headers })).statusCode).toBe(200)
  expect(
    await prisma.adminAuditLog.count({
      where: { actorId: staffId, action: 'finance.reconciliation.export', targetId: file.id }
    })
  ).toBe(1)
  const compare = await app.inject({
    method: 'POST',
    url: base + 'reconciliation/channel-diffs',
    headers,
    payload: {
      provider: 'balance',
      internalFileId: file.id,
      channelStatementCsv: 'trade_no,amount,status\nMOBILE_CHANNEL_ONLY,55.00,SUCCESS'
    }
  })
  expect(compare.statusCode, compare.body).toBe(200)
  const { batch, differences } = compare.json().data
  const history = await app.inject({
    method: 'GET',
    url: base + 'reconciliation/batches/' + batch.id + '/differences',
    headers
  })
  expect(history.json().data.items[0].id).toBe(differences[0].id)
  const path = base + 'reconciliation/channel-differences/' + differences[0].id
  const review = {
    method: 'PATCH' as const,
    url: path + '/review',
    headers,
    payload: { action: 'resolve', remark: '已核对渠道凭证' }
  }
  expect(
    (await Promise.all([app.inject(review), app.inject(review)])).map((r) => r.statusCode).sort()
  ).toEqual([200, 409])
  const adjustment = {
    method: 'POST' as const,
    url: path + '/adjustment',
    headers,
    payload: { remark: '渠道调整', secondConfirmText: '确认生成渠道对账调整凭证' }
  }
  expect(
    (await app.inject({ ...adjustment, payload: { ...adjustment.payload, secondConfirmText: '错误确认' } }))
      .statusCode
  ).toBe(400)
  expect(
    (await Promise.all([app.inject(adjustment), app.inject(adjustment)])).map((r) => r.statusCode).sort()
  ).toEqual([200, 409])
  await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
  expect((await app.inject({ method: 'GET', url: file.downloadUrl, headers })).statusCode).toBe(403)
  await prisma.account.update({ where: { id: staffId }, data: { roles } })
  const pcToken = app.jwt.sign({ sub: staffId, phone: '13800009672', userType: 'pc_admin', roles })
  expect(
    (
      await app.inject({
        method: 'GET',
        url: base + 'payments',
        headers: { authorization: 'Bearer ' + pcToken }
      })
    ).statusCode
  ).toBe(401)
  await prisma.account.update({ where: { id: staffId }, data: { status: 'disabled' } })
  expect((await app.inject({ method: 'GET', url: base + 'payments', headers })).statusCode).toBe(401)
  await prisma.account.update({ where: { id: staffId }, data: { status: 'active' } })
  const store = await prisma.store.findFirstOrThrow()
  await prisma.account.update({ where: { id: staffId }, data: { staffScope: 'store', adminStoreId: store.id } })
  expect((await app.inject({ method: 'GET', url: base + 'payments', headers })).statusCode).toBe(403)
})
