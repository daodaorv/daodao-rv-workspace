import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import { getConfig } from '../src/config.js'

let app: Awaited<ReturnType<typeof buildApp>>
const consoleOrigin = 'http://127.0.0.1:5175'

describe('cors contract', () => {
  beforeAll(async () => {
    app = await buildApp({ ...getConfig(), corsAllowedOrigins: [consoleOrigin] })
  })

  afterAll(async () => {
    await app.close()
  })

  it('allows browser preflight for admin PUT endpoints used by the console', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/api/admin/v1/fulfillment/tasks/task-test/assign',
      headers: {
        origin: consoleOrigin,
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'authorization,content-type'
      }
    })

    expect(response.statusCode).toBe(204)
    expect(response.headers['access-control-allow-origin']).toBe(consoleOrigin)
    expect(response.headers['access-control-allow-credentials']).toBe('true')
    expect(response.headers['access-control-allow-headers']).toContain('authorization')
    expect(response.headers['access-control-allow-headers']).toContain('content-type')
    expect(response.headers['access-control-allow-methods']).toContain('PUT')
    expect(response.headers['access-control-allow-methods']).toContain('DELETE')
  })

  it('limits repeated login attempts', async () => {
    const responses = await Promise.all(
      Array.from({ length: 11 }, () => app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { phone: '13800000000', password: 'wrong-password' }
      }))
    )

    expect(responses.some((response) => response.statusCode === 429)).toBe(true)
  })

  it('only grants production browser access to the configured origin', async () => {
    const productionApp = await buildApp({ ...getConfig(), nodeEnv: 'production', jwtSecret: 'production-test-only-secret-at-least-32-characters', corsAllowedOrigins: ['https://admin.example.test'] })
    try {
      for (const origin of ['https://admin.example.test', 'https://untrusted.example.test']) {
        const response = await productionApp.inject({
          method: 'OPTIONS', url: '/api/admin/v1/orders',
          headers: { origin, 'access-control-request-method': 'GET' }
        })
        if (origin === 'https://admin.example.test') {
          expect(response.headers['access-control-allow-origin']).toBe(origin)
          expect(response.headers['access-control-allow-credentials']).toBe('true')
        } else {
          expect(response.headers['access-control-allow-origin']).toBeUndefined()
        }
      }
    } finally {
      await productionApp.close()
    }
  })
  it('rejects unsafe production config even when buildApp is called directly', async () => {
    await expect(buildApp({ ...getConfig(), nodeEnv: 'production', jwtSecret: 'short', corsAllowedOrigins: ['https://admin.example.test'] })).rejects.toThrow('JWT_SECRET')
    await expect(buildApp({ ...getConfig(), nodeEnv: 'production', jwtSecret: 'production-test-only-secret-at-least-32-characters', corsAllowedOrigins: [] })).rejects.toThrow('CORS_ALLOWED_ORIGINS')
  })
})

