import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import { getConfig } from '../src/config.js'

let app: Awaited<ReturnType<typeof buildApp>>

describe('cors contract', () => {
  beforeAll(async () => {
    app = await buildApp(getConfig())
  })

  afterAll(async () => {
    await app.close()
  })

  it('allows browser preflight for admin PUT endpoints used by the console', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/api/admin/v1/fulfillment/tasks/task-test/assign',
      headers: {
        origin: 'http://127.0.0.1:5173',
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'authorization,content-type'
      }
    })

    expect(response.statusCode).toBe(204)
    expect(response.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5173')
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
})
