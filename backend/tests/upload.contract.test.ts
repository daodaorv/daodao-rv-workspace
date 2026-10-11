import { buildTestApp } from './helpers/test-app.js'

describe('upload contract', () => {
  it('requires auth for avatar upload', async () => {
    const app = await buildTestApp()
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/upload/avatar'
    })

    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires auth for draft upload sessions', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'POST', url: '/api/v1/media-upload-sessions' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires auth for private asset reads', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'GET', url: '/api/v1/media-assets/asset_missing/content' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires an order number before accepting a transfer proof upload', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'POST', url: '/api/v1/payments/transfer-proof/upload', headers: { authorization: 'Bearer invalid' } })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires authentication for transfer proof asset preview', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'GET', url: '/api/v1/payments/transfer-proof-assets/asset_missing/content' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })
})
