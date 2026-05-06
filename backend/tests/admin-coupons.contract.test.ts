import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerId = ''

const COUPON_ID = 'admin_coupon_v1'

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function cleanupCouponFixture() {
  await prisma.userCoupon.deleteMany({
    where: {
      OR: [{ couponId: COUPON_ID }, { accountId: customerId }]
    }
  })

  await prisma.coupon.deleteMany({
    where: { id: COUPON_ID }
  })
}

async function createCouponFixture() {
  await cleanupCouponFixture()

  await prisma.coupon.create({
    data: {
      id: COUPON_ID,
      name: '房车租赁满300减30',
      type: 'discount',
      amount: 30_00,
      minAmount: 300_00,
      scope: '适用于房车租赁订单',
      description: '适用于房车租赁订单，满300元可减30元。',
      stackRule: '不可与其他满减券叠加使用',
      specialLimit: '',
      price: 0,
      stock: 50,
      limitPerUser: 1,
      claimedCount: 1,
      validFrom: new Date('2026-05-01T00:00:00.000Z'),
      validTo: new Date('2026-12-31T23:59:59.000Z'),
      badge: '热销',
      isNew: true,
      isVip: false,
      isHot: true,
      categoryCode: 'discount',
      categoryName: '满减券',
      applicableProducts: ['vehicle'],
      status: 'active'
    }
  })

  await prisma.userCoupon.create({
    data: {
      accountId: customerId,
      couponId: COUPON_ID,
      status: 'available',
      claimedAt: new Date('2026-05-02T09:00:00.000Z')
    }
  })
}

beforeAll(async () => {
  const customer = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!customer) {
    throw new Error('seeded customer missing')
  }

  customerId = customer.id
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await createCouponFixture()
})

afterAll(async () => {
  await cleanupCouponFixture()
  await app.close()
})

describe('admin coupon contract', () => {
  it('lists coupons and exposes stock summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/coupons?keyword=房车&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        coupons: expect.arrayContaining([
          expect.objectContaining({
            id: COUPON_ID,
            name: '房车租赁满300减30',
            categoryCode: 'discount',
            categoryName: '满减券',
            amount: 30,
            minAmount: 300,
            stock: 50,
            claimedCount: 1,
            availableStock: 49,
            claimedUserCount: 1,
            status: 'active',
            applicableProducts: ['vehicle']
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('returns coupon detail and updates status', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/coupons/${COUPON_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: COUPON_ID,
        status: 'active'
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/coupons/${COUPON_ID}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'inactive'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: COUPON_ID,
        status: 'inactive',
        previousStatus: 'active'
      }
    })
  })
})
