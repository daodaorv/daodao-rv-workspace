import { randomBytes, randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { buildTestApp } from './helpers/test-app.js'
import { prisma } from '../src/lib/prisma.js'
import { migrateSystemConfig, openSystemConfig, sealSystemConfig } from '../src/services/system-settings-service.js'
import { submitWalletWechatTransfer } from '../src/services/wechat-transfer-service.js'
import { createWechatMerchantTransfer, paymentError } from '../src/services/online-payment-gateway.js'

vi.mock('../src/services/online-payment-gateway.js', async importOriginal => ({
  ...await importOriginal<typeof import('../src/services/online-payment-gateway.js')>(),
  wechatConfig: async () => ({ appId: 's5-test', callbackOrigin: 'https://mock.invalid' }),
  createWechatMerchantTransfer: vi.fn(async () => ({ state: 'PROCESSING' }))
}))

it('隔离库配置迁移可重跑，拒绝明文、错钥和跨字段密文', async () => {
  const value = { appSecret: 'fixture-secret', appId: 'test' }
  const prior = await prisma.systemConfig.findUnique({ where: { category: 'contract' } })
  const where = { category: 'contract' }
  try {
    await prisma.systemConfig.upsert({ where, create: { ...where, value }, update: { value } })
    expect(() => openSystemConfig('contract', value)).toThrow()
    expect(await migrateSystemConfig(prisma)).toBe(1)
    const row = await prisma.systemConfig.findUniqueOrThrow({ where })
    const sealed = row.value as Record<string, unknown>
    expect(JSON.stringify(row.value)).not.toContain(value.appSecret)
    expect(await migrateSystemConfig(prisma)).toBe(0)
    expect(openSystemConfig('contract', row.value)).toEqual(value)
    expect(sealSystemConfig('contract', value)).not.toEqual(sealed)
    expect(() => openSystemConfig('wechat', sealed)).toThrow()
    const envelope = sealed.appSecret as { v: number; data: string }
    const changed = Buffer.from(envelope.data, 'base64')
    changed[12] ^= 1
    expect(() => openSystemConfig('contract', { appSecret: { v: 1, data: changed.toString('base64') } })).toThrow()
    vi.stubEnv('SYSTEM_CONFIG_KEY', randomBytes(32).toString('base64'))
    expect(() => openSystemConfig('contract', sealed)).toThrow()
    vi.stubEnv('SYSTEM_CONFIG_KEY', '')
    expect(() => sealSystemConfig('contract', value)).toThrow()
  } finally {
    vi.unstubAllEnvs()
    if (prior) await prisma.systemConfig.update({ where, data: { value: prior.value as object, updatedAt: prior.updatedAt } })
    else await prisma.systemConfig.deleteMany({ where })
  }
})

it('管理端仅用受信来源 Cookie 轮换与退出，移动端保留原契约', async () => {
  const app = await buildTestApp()
  try {
    const headers = { origin: 'http://127.0.0.1:5183', 'x-pc-session': '1' }
    const payload = { phone: '13900000000', password: 'Passw0rd!' }
    const url = '/api/v1/auth/login'
    const login = await app.inject({ method: 'POST', url, headers, payload })
    expect(login.statusCode).toBe(200)
    expect(login.json().data.refreshToken).toBeUndefined()
    expect(login.headers['set-cookie']).toContain('HttpOnly; SameSite=Strict')
    const cookie = String(login.headers['set-cookie']).split(';')[0]
    const refresh = (origin: string, value: string) => app.inject({ method: 'POST', url: '/api/v1/auth/refresh-token', headers: { ...headers, origin, cookie: value } })
    expect((await refresh('https://invalid.example', cookie)).statusCode).toBe(403)
    const mismatch = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh-token', headers: { ...headers, cookie, 'x-pc-account': 'another-user' } })
    expect(mismatch.statusCode).toBe(401)
    const next = await refresh(headers.origin, cookie)
    expect(next.statusCode).toBe(200)
    expect(next.json().data.refreshToken).toBeUndefined()
    expect((await refresh(headers.origin, cookie)).statusCode).toBe(401)
    const rotated = String(next.headers['set-cookie']).split(';')[0]
    const logout = await app.inject({ method: 'POST', url: '/api/v1/auth/pc-logout', headers: { ...headers, cookie: rotated } })
    expect(logout.headers['set-cookie']).toContain('Max-Age=0')
    expect((await refresh(headers.origin, rotated)).statusCode).toBe(401)
    const mobile = await app.inject({ method: 'POST', url, payload })
    expect(mobile.json().data.refreshToken).toBeTruthy()
    expect(mobile.headers['set-cookie']).toBeUndefined()
  } finally { await app.close() }
})

it.each([['false', '1000'], ['true', '  ']])('转账开关 %s 场景 %s 配置错误不占位，修正后仅允许异人出金一次', async (enabled, scene) => {
  vi.mocked(createWechatMerchantTransfer).mockClear()
  const reviewer = await prisma.account.findUniqueOrThrow({ where: { phone: '13700000000' } })
  const customer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const actor = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
  const app = await buildTestApp()
  const identity = await prisma.customerIdentity.create({ data: { channel: 'wechat', externalId: randomUUID(), accountId: customer.id, metadata: { appId: 's5-test' } } })
  const row = await prisma.walletWithdrawal.create({ data: { withdrawalNo: randomUUID(), accountId: customer.id, amount: 100, accountType: 'wechat', accountInfo: '模拟', reviewedById: reviewer.id, status: 'approved' } })
  const submit = (actorId: string) => submitWalletWechatTransfer({ actorId, withdrawalId: row.id })
  try {
    await expect(submit(reviewer.id)).rejects.toMatchObject({ statusCode: 403 })
    const login = async (phone: string) => (await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })).json().data.token
    const transfer = (token: string) => app.inject({ method: 'POST', url: '/api/admin/v1/wallet/withdrawals/' + row.id + '/transfer', headers: { authorization: 'Bearer ' + token } })
    expect((await transfer(await login(customer.phone))).statusCode).toBe(403)
    const admin = await login(actor.phone)
    vi.stubEnv('WECHAT_TRANSFER_ENABLED', enabled)
    vi.stubEnv('WECHAT_TRANSFER_SCENE_ID', scene)
    expect((await transfer(admin)).statusCode).toBe(503)
    expect.soft(await prisma.walletTransfer.findUnique({ where: { withdrawalId: row.id }, select: { status: true } })).toBeNull()
    expect.soft(await prisma.adminAuditLog.count({ where: { targetId: row.id, action: 'wallet.withdrawal.transfer' } })).toBe(0)
    expect.soft(createWechatMerchantTransfer).not.toHaveBeenCalled()
    vi.stubEnv('WECHAT_TRANSFER_ENABLED', 'true')
    vi.stubEnv('WECHAT_TRANSFER_SCENE_ID', '1000')
    if (enabled === 'true') vi.mocked(createWechatMerchantTransfer).mockRejectedValueOnce(paymentError('模拟渠道超时', 502))
    const results = await Promise.all([transfer(admin), transfer(admin)])
    expect(results.map(result => result.statusCode).sort()).toEqual(enabled === 'true' ? [409, 502] : [200, 409])
    expect(await prisma.walletTransfer.findUnique({ where: { withdrawalId: row.id } })).toMatchObject({ status: 'PROCESSING' })
    await expect(submit(actor.id)).rejects.toMatchObject({ statusCode: 409 })
    expect(createWechatMerchantTransfer).toHaveBeenCalledTimes(1)
    expect(await prisma.adminAuditLog.count({ where: { targetId: row.id, actorId: actor.id, action: 'wallet.withdrawal.transfer' } })).toBe(1)
  } finally {
    vi.unstubAllEnvs()
    await prisma.adminAuditLog.deleteMany({ where: { targetId: row.id } })
    await prisma.walletTransfer.deleteMany({ where: { withdrawalId: row.id } })
    await prisma.walletWithdrawal.delete({ where: { id: row.id } })
    await prisma.customerIdentity.delete({ where: { id: identity.id } })
    await app.close()
  }
})
