import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import { getConfig } from '../src/config.js'

let app: Awaited<ReturnType<typeof buildApp>>

describe('auth and stores contracts', () => {
  beforeAll(async () => {
    app = await buildApp(getConfig())
  })

  afterAll(async () => {
    await app.close()
  })

  it('returns wrapped city list', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/stores/cities'
    })

    expect(response.statusCode).toBe(200)
    const payload = response.json()
    expect(payload.code).toBe(0)
    expect(Array.isArray(payload.data)).toBe(true)
  })
})
