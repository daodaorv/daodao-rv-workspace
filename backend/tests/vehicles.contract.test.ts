import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerAccountId = ''
let accessToken = ''

async function login() {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone: '13800000000',
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const account = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!account) {
    throw new Error('seeded customer account missing')
  }

  customerAccountId = account.id
  accessToken = await login()
})

beforeEach(async () => {
  await prisma.vehicleFavorite.deleteMany({
    where: { accountId: customerAccountId }
  })

  await prisma.vehicleLock.deleteMany({
    where: { accountId: customerAccountId }
  })

  await prisma.vehicle.update({
    where: { id: 'vehicle_001' },
    data: {
      status: 'available',
      storeId: 'store_hz_001'
    }
  })
})

afterAll(async () => {
  await app.close()
})

describe('vehicles contract', () => {
  it('returns vehicle list and detail using miniprogram-compatible fields', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles?cityId=330100&storeId=store_hz_001&page=1&pageSize=10'
    })

    expect(listResponse.statusCode).toBe(200)
    const listPayload = listResponse.json()
    expect(listPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: expect.any(Array),
        total: expect.any(Number),
        page: 1,
        pageSize: 10
      }
    })
    expect(listPayload.data.total).toBeGreaterThan(0)

    const noMatch = await app.inject({ method: 'GET', url: '/api/v1/vehicles?storeId=unmatched-store&page=1&pageSize=10' })
    expect(noMatch.statusCode).toBe(200)
    expect(noMatch.json().data).toMatchObject({ list: [], total: 0 })
    expect((await app.inject({ method: 'GET', url: '/api/v1/vehicles/unmatched-vehicle' })).statusCode).toBe(404)

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles/vehicle_001'
    })

    expect(detailResponse.statusCode).toBe(200)
    const detailJson = detailResponse.json()
    expect(detailJson).toMatchObject({ code: 0, message: 'success' })
    const detailData = detailJson.data
    expect(detailData).toMatchObject({
      id: 'vehicle_001',
      name: expect.any(String),
      price: null,
      priceUnavailable: true,
      storeName: expect.any(String),
      store: {
        id: expect.any(String),
        name: expect.any(String)
      },
      features: expect.any(Array),
      images: expect.any(Array),
      richContent: expect.any(Object)
    })
    expect(detailData).not.toHaveProperty('detailHtml')
  })

  it('stores the requested favorite state across retries and hides withdrawn vehicle details', async () => {
    const headers = { authorization: `Bearer ${accessToken}` }
    const url = '/api/v1/vehicles/vehicle_001/favorite'
    const setFavorite = (favorited: boolean) => app.inject({ method: 'PUT', url, headers, payload: { favorited } })
    const list = () => app.inject({ method: 'GET', url: '/api/v1/vehicles/favorites?page=1&pageSize=10', headers })
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401)
    const staffHeaders = { authorization: `Bearer ${app.jwt.sign({ sub: 'staff-favorite-test', userType: 'pc_admin', phone: '13800009998', roles: [] })}` }
    expect((await app.inject({ method: 'GET', url, headers: staffHeaders })).statusCode).toBe(403)
    expect((await app.inject({ method: 'PUT', url, headers: staffHeaders, payload: { favorited: true } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/v1/vehicles/favorites', headers: staffHeaders })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url, headers })).json().data.favorited).toBe(false)
    for (const response of await Promise.all([setFavorite(true), setFavorite(true)])) {
      expect(response.statusCode).toBe(200)
      expect(response.json().data).toEqual({ vehicleId: 'vehicle_001', favorited: true })
    }
    const otherToken = app.jwt.sign({ sub: 'other-favorite-reader', userType: 'customer', phone: '13800009999', roles: [] })
    const otherHeaders = { authorization: `Bearer ${otherToken}` }
    expect((await app.inject({ method: 'GET', url, headers: otherHeaders })).json().data.favorited).toBe(false)
    expect((await app.inject({ method: 'PUT', url, headers: otherHeaders, payload: { favorited: false } })).statusCode).toBe(200)
    expect((await list()).json().data).toMatchObject({
      list: [{ vehicleId: 'vehicle_001', vehicle: { id: 'vehicle_001', name: expect.any(String) } }],
      total: 1, page: 1, pageSize: 10
    })
    await prisma.vehicle.update({ where: { id: 'vehicle_001' }, data: { status: 'maintenance' } })
    const listed = await app.inject({ method: 'GET', url: '/api/v1/vehicles?storeId=store_hz_001&pageSize=50' })
    expect(listed.statusCode).toBe(200)
    expect(listed.json().data.list).not.toContainEqual(expect.objectContaining({ id: 'vehicle_001' }))
    expect((await list()).json().data.list[0]).toMatchObject({ vehicleId: 'vehicle_001', vehicle: null })
    expect((await app.inject({ method: 'GET', url: '/api/v1/vehicles/vehicle_001' })).statusCode).toBe(404)
    expect((await setFavorite(true)).statusCode).toBe(404)
    for (const response of await Promise.all([setFavorite(false), setFavorite(false)])) {
      expect(response.statusCode).toBe(200)
      expect(response.json().data.favorited).toBe(false)
    }
    expect((await list()).json().data.total).toBe(0)
  })

  it('creates and releases a vehicle lock', async () => {
    const slot = { vehicleId: 'vehicle_001', startDate: '2039-04-20', endDate: '2039-04-22' }
    const unrelatedOrder = await app.inject({
      method: 'POST', url: '/api/v1/vehicles/lock',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { ...slot, orderNo: 'LOCK_TEST_001' }
    })
    expect(unrelatedOrder.statusCode).toBe(403)
    const lockResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/vehicles/lock',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: slot
    })

    expect(lockResponse.statusCode, lockResponse.body).toBe(200)
    const lockPayload = lockResponse.json()
    expect(lockPayload).toMatchObject({
      code: 0,
      data: {
        lockId: expect.any(String),
        expiresAt: expect.any(String)
      }
    })

    const other = app.jwt.sign({ sub: 'other-lock-owner', userType: 'customer', phone: '13800009999', roles: [] })
    const release = (token: string) => app.inject({
      method: 'POST', url: '/api/v1/vehicles/unlock', headers: { authorization: `Bearer ${token}` },
      payload: { lockId: lockPayload.data.lockId }
    })
    expect((await release(other)).statusCode).toBe(404)
    expect(await prisma.vehicleLock.findUnique({ where: { id: lockPayload.data.lockId } })).toMatchObject({ releasedAt: null })

    const unlockResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/vehicles/unlock',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        lockId: lockPayload.data.lockId
      }
    })

    expect((await release(accessToken)).json()).toEqual(unlockResponse.json())
    expect(unlockResponse.statusCode).toBe(200)
    expect(unlockResponse.json()).toMatchObject({
      code: 0,
      data: {
        lockId: lockPayload.data.lockId,
        unlocked: true,
        unlockedAt: expect.any(String)
      }
    })
  })
})
