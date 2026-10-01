import Fastify from 'fastify'
import jwt from '@fastify/jwt'
import rateLimit from '@fastify/rate-limit'
import { describe, expect, it } from 'vitest'

describe('认证后限流账号隔离', () => {
  it('同IP不同账号独立计数，切换IP不重置账号额度，伪造代理头无效', async () => {
    const app = Fastify()
    await app.register(jwt, { secret: 'isolated-rate-limit-test-secret' })
    await app.register(rateLimit, {
      global: false, hook: 'preHandler',
      keyGenerator: request => `account:${request.user.sub}`
    })
    app.post('/write', {
      preHandler: [async request => { await request.jwtVerify() }],
      config: { rateLimit: { max: 2, timeWindow: '1 minute' } }
    }, () => ({ ok: true }))
    const tokenA = app.jwt.sign({ sub: 'account-a', phone: 'test-a', userType: 'customer', roles: [] })
    const tokenB = app.jwt.sign({ sub: 'account-b', phone: 'test-b', userType: 'customer', roles: [] })
    const send = (token: string, remoteAddress = '127.0.0.1') => app.inject({
      method: 'POST', url: '/write', remoteAddress,
      headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '203.0.113.55' }
    })
    try {
      expect((await send(tokenA)).statusCode).toBe(200)
      expect((await send(tokenA)).statusCode).toBe(200)
      const exceeded = await send(tokenA, '127.0.0.2')
      expect(exceeded.statusCode).toBe(429)
      expect(exceeded.headers['retry-after']).toBeTruthy()
      expect((await send(tokenB)).statusCode).toBe(200)
      expect((await send('invalid')).statusCode).toBe(401)
    } finally { await app.close() }
  })
})
