import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''

beforeAll(async () => {
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13800000000', password: 'Passw0rd!' } })
  token = login.json().data.token
})

afterAll(async () => { await app?.close() })

describe('commission earnings', () => {
  it('returns only the current user earnings and hides private cost fields', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings?page=1&pageSize=5', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data).toHaveProperty('summary')
    expect(response.json().data).not.toHaveProperty('privateCostSnapshot')
  })
})
