import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildTestApp } from './helpers/test-app.js'
import { prisma } from '../src/lib/prisma.js'

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('platform login identity contract', () => {
  it('creates one real identity under concurrent login without a fabricated phone', async () => {
    vi.stubEnv('WECHAT_MINIPROGRAM_APP_ID', 'wx-contract-login')
    vi.stubEnv('WECHAT_MINIPROGRAM_APP_SECRET', 'contract-only-secret')
    const openid = `contract-openid-${Date.now()}`
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ openid, unionid: 'contract-union' }))))
    const app = await buildTestApp()
    let accountId: string | undefined
    try {
      const responses = []
      for (let i = 0; i < 4; i += 1) responses.push(await app.inject({ method: 'POST', url: '/api/v1/auth/wechat-login', payload: { code: `login-code-${i}` } }))
      for (const response of responses) expect(response.statusCode).toBe(200)
      const users = responses.map(response => response.json().data.user)
      accountId = users[0].id
      expect(new Set(users.map(user => user.id)).size).toBe(1)
      expect(users[0].phone).toMatch(/^wechat_[a-f0-9]{24}$/)
      expect(responses.filter(response => response.json().data.isNewUser)).toHaveLength(1)
      const identity = await prisma.customerIdentity.findUnique({ where: { channel_externalId: { channel: 'wechat', externalId: openid } } })
      expect(identity?.metadata).toMatchObject({ appId: 'wx-contract-login', unionId: 'contract-union' })
      const account = await prisma.account.findUnique({ where: { id: accountId } })
      expect(account?.phone).toBe(users[0].phone)
    } finally {
      await prisma.customerIdentity.deleteMany({ where: { channel: 'wechat', externalId: openid } })
      if (accountId) { await prisma.session.deleteMany({ where: { accountId } }); await prisma.account.delete({ where: { id: accountId } }) }
      await app.close()
    }
  })

  it('requires authentication to bind a phone instead of returning fake success', async () => {
    const app = await buildTestApp()
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/bind-phone', payload: { phone: '13800138999', code: '123456' } })
      expect(response.statusCode).toBe(401)
    } finally { await app.close() }
  })

  it('returns a diagnosable 503 when the WeChat upstream cannot be reached', async () => {
    vi.stubEnv('WECHAT_MINIPROGRAM_APP_ID', 'wx-contract-login')
    vi.stubEnv('WECHAT_MINIPROGRAM_APP_SECRET', 'contract-only-secret')
    vi.stubGlobal('fetch', vi.fn(async () => { throw Object.assign(new Error('connect EACCES'), { code: 'EACCES' }) }))
    const app = await buildTestApp()
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/wechat-login', payload: { code: 'login-code-network-error' } })
      expect(response.statusCode).toBe(503)
      expect(response.json()).toEqual({ code: 503, message: '微信服务暂时不可达，请稍后重试', data: null })
    } finally {
      await app.close()
    }
  })
})
