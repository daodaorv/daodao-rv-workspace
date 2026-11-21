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

  it('toggles favorite and returns favorites list', async () => {
    const favoriteResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/vehicles/vehicle_001/favorite',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(favoriteResponse.statusCode).toBe(200)
    expect(favoriteResponse.json()).toMatchObject({
      code: 0,
      data: {
        favorited: true
      }
    })

    const favoritesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles/favorites?page=1&limit=10',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(favoritesResponse.statusCode).toBe(200)
    expect(favoritesResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          {
            vehicleId: 'vehicle_001',
            vehicle: {
              id: 'vehicle_001',
              name: expect.any(String)
            }
          }
        ],
        total: 1,
        page: 1,
        limit: 10
      }
    })

    const unfavoriteResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/vehicles/vehicle_001/favorite',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(unfavoriteResponse.statusCode).toBe(200)
    expect(unfavoriteResponse.json()).toMatchObject({
      code: 0,
      data: {
        favorited: false
      }
    })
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
