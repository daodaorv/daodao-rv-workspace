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
})
