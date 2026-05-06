import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let accessToken = ''
let customerAccountId = ''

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
  return response.json().data.token as string
}

async function cleanupSpecialOfferOrders(accountId: string) {
  const orders = await prisma.order.findMany({
    where: {
      accountId,
      remarks: {
        contains: '[special-offer]'
      }
    },
    select: {
      id: true,
      orderNo: true
    }
  })

  if (orders.length === 0) {
    return
  }

  const orderIds = orders.map((order) => order.id)
  const orderNos = orders.map((order) => order.orderNo)

  await prisma.orderStatusLog.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })

  await prisma.vehicleLock.deleteMany({
    where: {
      orderNo: {
        in: orderNos
      }
    }
  })

  await prisma.order.deleteMany({
    where: {
      id: {
        in: orderIds
      }
    }
  })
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
  await cleanupSpecialOfferOrders(customerAccountId)
})

afterAll(async () => {
  await cleanupSpecialOfferOrders(customerAccountId)
  await app.close()
})

describe('special offers contract', () => {
  it('lists special offers with miniprogram-compatible payload', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/special-offers?route=hangzhou&page=1&limit=20'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: 'offer_hz_qdh_3d',
            route: {
              from: '杭州',
              to: '千岛湖'
            },
            packagePrice: 1280,
            originalPrice: 1680,
            rentalDays: 3,
            totalQuota: 10
          })
        ]),
        pagination: {
          page: 1,
          limit: 20,
          total: expect.any(Number),
          totalPages: expect.any(Number)
        }
      }
    })
  })

  it('returns offer detail and per-date availability', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/special-offers/offer_hz_qdh_3d'
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: 'offer_hz_qdh_3d',
        route: {
          from: '杭州',
          to: '千岛湖'
        },
        vehicle: {
          id: 'vehicle_001',
          images: expect.any(Array),
          specifications: expect.any(Array)
        },
        pickupStore: {
          id: 'store_hz_001',
          name: '杭州西湖门店'
        },
        returnStore: {
          id: 'store_hz_002',
          name: '千岛湖景区门店'
        },
        packageIncludes: expect.any(Array),
        bookingNotices: expect.any(Array),
        cancellationPolicy: expect.any(Array)
      }
    })

    const availabilityResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/special-offers/offer_hz_qdh_3d/availability?pickupDate=2026-05-20'
    })

    expect(availabilityResponse.statusCode).toBe(200)
    expect(availabilityResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        available: true,
        remainingQuota: expect.any(Number),
        message: '该日期可预订'
      }
    })
  })

  it('calculates special-offer price and creates a real order using existing order tables', async () => {
    const priceResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/calculate-price',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        offerId: 'offer_hz_qdh_3d',
        pickupDate: '2026-05-20',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: []
      }
    })

    expect(priceResponse.statusCode).toBe(200)
    expect(priceResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        packageFee: 1280,
        insuranceFee: 240,
        serviceFee: 0,
        discount: 0,
        totalAmount: 1520,
        breakdown: expect.any(Array),
        rentalDays: 3,
        returnTime: expect.any(String)
      }
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/orders',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        offerId: 'offer_hz_qdh_3d',
        pickupDate: '2026-05-20',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: '',
        contactInfo: {
          name: '张三',
          phone: '13800000000',
          idCard: '330102199001011234',
          driverLicense: 'DL-SPECIAL-0001'
        }
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createPayload = createResponse.json()
    expect(createPayload).toMatchObject({
      code: 0,
      message: '订单创建成功',
      data: {
        orderId: expect.any(String),
        orderNo: expect.stringMatching(/^DD\d{8}[A-Z0-9]{6}$/),
        status: 'pending',
        amount: {
          packageFee: 1280,
          insuranceFee: 240,
          serviceFee: 0,
          discount: 0,
          totalAmount: 1520
        },
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_002',
        pickupTime: expect.any(String),
        returnTime: expect.any(String),
        expireTime: expect.any(String)
      }
    })

    const createdOrderId = createPayload.data.orderId as string
    const createdOrderNo = createPayload.data.orderNo as string

    const persistedOrder = await prisma.order.findUnique({
      where: { id: createdOrderId }
    })

    expect(persistedOrder).toMatchObject({
      orderNo: createdOrderNo,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_002',
      status: 'pending',
      totalAmount: 152000,
      actualAmount: 152000,
      remarks: expect.stringContaining('[special-offer]offer_hz_qdh_3d')
    })

    const createdLock = await prisma.vehicleLock.findFirst({
      where: {
        orderNo: createdOrderNo,
        releasedAt: null
      }
    })

    expect(createdLock).toMatchObject({
      vehicleId: 'vehicle_001',
      orderNo: createdOrderNo
    })
  })
})
