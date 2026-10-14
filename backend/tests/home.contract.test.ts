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
  it('returns the unified home content page with banner and notice blocks', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/content/pages/home'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        blocks: expect.arrayContaining([
          expect.objectContaining({ type: 'banner' }),
          expect.objectContaining({ type: 'notice' })
        ])
      }
    })
  })
})
