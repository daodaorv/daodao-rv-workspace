import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>

beforeAll(async () => {
  app = await createApp()
  await app.ready()
})

afterAll(async () => {
  await app.close()
})

describe('home content contract', () => {
  it('returns miniprogram banners for the homepage hero carousel', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/miniprogram/banners'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: [
        {
          id: expect.any(String),
          image: expect.any(String),
          link: expect.any(String)
        }
      ]
    })
  })

  it('returns miniprogram notices for the homepage notice banner', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/miniprogram/notices'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: [
        {
          id: expect.any(String),
          content: expect.any(String)
        }
      ]
    })
  })
})
