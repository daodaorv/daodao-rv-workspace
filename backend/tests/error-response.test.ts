import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import responsePlugin from '../src/plugins/response.js'
import { z } from 'zod'
import { Writable } from 'node:stream'
import { safeLoggerOptions } from '../src/lib/safe-logger.js'
import { createBusinessHttpError } from '../src/lib/http-error.js'

describe('错误响应安全契约', () => {
  it('将Zod及Fastify校验统一为400，保留响应结构并返回独立请求标识', async () => {
    const app = Fastify()
    await app.register(responsePlugin)
    app.get('/zod', () => z.object({ count: z.number() }).parse({ count: 'private-value' }))
    app.post('/schema', { schema: { body: { type: 'object', required: ['count'], properties: { count: { type: 'number' } } } } }, () => ({ ok: true }))
    app.get('/success', () => ({ code: 0, message: '成功', data: null }))
    app.get('/rate', () => { throw Object.assign(new Error('private limiter key'), { statusCode: 429 }) })
    app.get('/invalid-status', () => { throw Object.assign(new Error('private'), { statusCode: 200 }) })
    try {
      const zod = await app.inject('/zod')
      const schema = await app.inject({ method: 'POST', url: '/schema', payload: {} })
      for (const result of [zod, schema]) {
        expect(result.statusCode).toBe(400)
        expect(result.json()).toEqual({ code: 400, message: '请求参数不符合要求', data: null })
        expect(result.headers['x-request-id']).toBeTruthy()
        expect(result.body).not.toContain('private')
      }
      const success = await app.inject('/success')
      expect(success.headers['x-request-id']).toBeTruthy()
      expect(success.headers['x-request-id']).not.toBe(zod.headers['x-request-id'])
      const rate = await app.inject('/rate')
      expect(rate.statusCode).toBe(429)
      expect(rate.json().message).toBe('请求过于频繁，请稍后再试')
      expect(rate.headers['retry-after']).toBe('60')
      expect((await app.inject('/invalid-status')).statusCode).toBe(500)
    } finally { await app.close() }
  })

  it('请求和异常日志不泄露URL查询、头、请求体或原始异常', async () => {
    const chunks: string[] = []
    const stream = new Writable({ write(chunk, _encoding, done) { chunks.push(String(chunk)); done() } })
    const app = Fastify({ logger: { ...safeLoggerOptions, level: 'info', stream } })
    await app.register(responsePlugin)
    app.post('/private/:id', () => { throw new Error('sql-secret stack-secret password-secret') })
    try {
      const result = await app.inject({ method: 'POST', url: '/private/path-secret?token=query-secret', headers: { authorization: 'Bearer auth-secret', cookie: 'session=cookie-secret' }, payload: { password: 'body-secret' } })
      expect(result.statusCode).toBe(500)
      const logs = chunks.join('')
      for (const secret of ['sql-secret', 'stack-secret', 'password-secret', 'path-secret', 'query-secret', 'auth-secret', 'cookie-secret', 'body-secret']) expect(logs).not.toContain(secret)
      expect(logs).toContain(String(result.headers['x-request-id']))
      expect(logs).toContain('请求处理失败')
    } finally { await app.close() }
  })

  it('隐藏内部异常并保留明确业务状态码', async () => {
    const app = Fastify()
    await app.register(responsePlugin)
    app.get('/internal', () => { throw new Error('SQL secret password and internal path') })
    app.get('/forbidden', () => { throw createBusinessHttpError(403, '无权访问该门店') })
    try {
      const internal = await app.inject('/internal')
      expect(internal.statusCode).toBe(500)
      expect(internal.json()).toEqual({ code: 500, message: '服务器处理请求失败', data: null })
      expect(internal.body).not.toContain('SQL')
      const forbidden = await app.inject('/forbidden')
      expect(forbidden.statusCode).toBe(403)
      expect(forbidden.json().message).toBe('无权访问该门店')
    } finally { await app.close() }
  })

  it('只公开标记业务异常；伪造4xx不泄露原消息', async () => {
    const app = Fastify()
    await app.register(responsePlugin)
    for (const status of [400, 401, 403, 404, 409, 503]) {
      app.get(`/untrusted/${status}`, () => { throw Object.assign(new Error('SQL password private-path'), { statusCode: status }) })
    }
    app.get('/trusted-503', () => { throw createBusinessHttpError(503, 'private provider config') })
    try {
      for (const status of [400, 401, 403, 404, 409, 503]) {
        const response = await app.inject(`/untrusted/${status}`)
        expect(response.statusCode).toBe(status)
        expect(response.body).not.toContain('SQL')
        expect(response.body).not.toContain('password')
        expect(response.body).not.toContain('private-path')
      }
      expect((await app.inject('/trusted-503')).json().message).toBe('服务暂不可用，请稍后再试')
    } finally { await app.close() }
  })
})
