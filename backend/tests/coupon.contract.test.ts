import { couponValidity } from './helpers/contract-dates.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

import { resolveCouponStatus } from '../src/services/coupon-service.js'

const validity = couponValidity()
let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let isolatedCustomerToken = ''
let customerId = ''
let isolatedCustomerId = ''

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

async function resetCouponFixtures() {
  const couponIds = ['coupon_vehicle_discount_50', 'coupon_vehicle_daily_80', 'coupon_vehicle_service_30', 'coupon_vehicle_special_new', 'coupon_campsite_discount_80']

  await prisma.userCoupon.deleteMany({
    where: {
      OR: [
        { couponId: { in: couponIds } },
        { accountId: { in: [customerId, isolatedCustomerId] } }
      ]
    }
  })

  await prisma.coupon.deleteMany({
    where: {
      id: {
        in: couponIds
      }
    }
  })

  await prisma.coupon.createMany({
    data: [
      {
        id: 'coupon_vehicle_discount_50',
        name: '房车租赁满500减50券',
        type: 'discount',
        amount: 50_00,
        minAmount: 500_00,
        scope: '适用于房车租赁订单',
        description: '适用于房车租赁订单，满500元可减50元。',
        stackRule: '不可与其他满减券叠加使用',
        specialLimit: '',
        price: 0,
        stock: 200,
        limitPerUser: 1,
        claimedCount: 1,
        ...validity,
        badge: '热门',
        isNew: true,
        isVip: false,
        isHot: true,
        categoryCode: 'discount',
        categoryName: '满减券',
        applicableProducts: ['vehicle'],
        status: 'active'
      },
      {
        id: 'coupon_vehicle_daily_80',
        name: '房车日租抵扣80元',
        type: 'daily',
        amount: 80_00,
        minAmount: 800_00,
        scope: '适用于指定房车日租订单',
        description: '适用于指定房车日租订单，满800元可抵扣80元。',
        stackRule: '不可与服务费减免券叠加使用',
        specialLimit: '节假日不可用',
        price: 0,
        stock: 120,
        limitPerUser: 1,
        claimedCount: 1,
        ...validity,
        badge: '日租',
        isNew: false,
        isVip: false,
        isHot: false,
        categoryCode: 'daily',
        categoryName: '日租抵扣',
        applicableProducts: ['vehicle'],
        status: 'active'
      },
      {
        id: 'coupon_vehicle_service_30',
        name: '服务费减免30元券',
        type: 'service',
        amount: 30_00,
        minAmount: 300_00,
        scope: '适用于房车租赁订单服务费',
        description: '适用于房车租赁订单服务费抵扣。',
        stackRule: '以券面说明为准',
        specialLimit: '',
        price: 0,
        stock: 80,
        limitPerUser: 1,
        claimedCount: 0,
        ...validity,
        badge: '',
        isNew: false,
        isVip: true,
        isHot: false,
        categoryCode: 'service',
        categoryName: '服务费减免',
        applicableProducts: ['vehicle'],
        status: 'active'
      },
      {
        id: 'coupon_vehicle_special_new',
        name: '新客首单专享100元券',
        type: 'special',
        amount: 100_00,
        minAmount: 1000_00,
        scope: '适用于房车租赁首单',
        description: '仅限新用户首单使用。',
        stackRule: '不可叠加',
        specialLimit: '仅限新用户首单',
        price: 0,
        stock: 50,
        limitPerUser: 1,
        claimedCount: 0,
        ...validity,
        badge: '新客',
        isNew: true,
        isVip: false,
        isHot: true,
        categoryCode: 'special',
        categoryName: '特殊券种',
        applicableProducts: ['vehicle'],
        status: 'active'
      }
    ]
  })

  await prisma.userCoupon.createMany({
    data: [
      {
        accountId: customerId,
        couponId: 'coupon_vehicle_discount_50',
        status: 'available',
        claimedAt: new Date()
      },
      {
        accountId: isolatedCustomerId,
        couponId: 'coupon_vehicle_daily_80',
        status: 'used',
        claimedAt: new Date(Date.now() - 60_000),
        usedAt: new Date(),
        orderId: 'seed-order-id',
        orderNo: 'ORDSEEDCOUPONUSED'
      }
    ]
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const [customer, isolatedCustomer] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13600000000' } })
  ])

  if (!customer || !isolatedCustomer) {
    throw new Error('seeded coupon test accounts missing')
  }

  customerId = customer.id
  isolatedCustomerId = isolatedCustomer.id
  customerToken = await login('13800000000')
  isolatedCustomerToken = await login('13600000000')
})

beforeEach(async () => {
  await resetCouponFixtures()
})

afterAll(async () => {
  await resetCouponFixtures()
  await app.close()
})

describe('coupon contract', () => {
  it.each(['2026-12-31T16:00:00.000Z', '2027-01-01T00:00:00.000Z'])('expires only after the year boundary at %s', (iso) => {
    const validTo = new Date(iso)
    const clock = vi.spyOn(Date, 'now')
    try {
      for (const offset of [-1, 0, 1]) {
        clock.mockReturnValue(validTo.getTime() + offset)
        expect(resolveCouponStatus({ validTo })).toBe(offset > 0 ? 'expired' : 'available')
      }
    } finally {
      clock.mockRestore()
    }
  })

  it('returns coupon mall list and categories compatible with miniprogram normalization', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/coupons?category=discount&page=1&pageSize=10'
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          {
            id: 'coupon_vehicle_discount_50',
            type: 'discount',
            amount: 50,
            minAmount: 500,
            condition: '满500元可用',
            scope: '适用于房车租赁订单',
            validity: expect.any(String),
            validFrom: validity.validFrom.toISOString().slice(0, 10),
            validTo: validity.validTo.toISOString().slice(0, 10),
            claimed: false,
            soldOut: false,
            applicableProducts: ['vehicle']
          }
        ],
        total: 1,
        page: 1,
        pageSize: 10,
        hasMore: false
      }
    })

    const categoriesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/coupons/categories'
    })

    expect(categoriesResponse.statusCode).toBe(200)
    expect(categoriesResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        { id: 'all', name: '全部' },
        { id: 'discount', name: '满减券' },
        { id: 'rate', name: '折扣券' },
        { id: 'daily', name: '日租抵扣' },
        { id: 'service', name: '服务费减免' },
        { id: 'special', name: '特殊券种' }
      ])
    })
  })

  it('returns coupon detail and allows claim once per user', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/coupons/coupon_vehicle_service_30'
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: 'coupon_vehicle_service_30',
        type: 'service',
        amount: 30,
        minAmount: 300,
        limitPerUser: 1,
        applicableProducts: ['vehicle']
      }
    })

    const claimResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/coupons/coupon_vehicle_service_30/claim',
      headers: {
        authorization: `Bearer ${isolatedCustomerToken}`
      },
      payload: {}
    })

    expect(claimResponse.statusCode).toBe(200)
    expect(claimResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        success: true,
        couponId: 'coupon_vehicle_service_30',
        status: 'available',
        message: '领取成功'
      }
    })

    const duplicateClaimResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/coupons/coupon_vehicle_service_30/claim',
      headers: {
        authorization: `Bearer ${isolatedCustomerToken}`
      },
      payload: {}
    })

    expect(duplicateClaimResponse.statusCode).toBe(400)
    expect(duplicateClaimResponse.json()).toMatchObject({
      code: 400,
      message: '您已领取过该优惠券',
      data: null
    })
  })

  it('prevents overselling when two users claim the final stock at the same time', async () => {
    await prisma.userCoupon.deleteMany({
      where: {
        couponId: 'coupon_vehicle_service_30',
        accountId: { in: [customerId, isolatedCustomerId] }
      }
    })
    await prisma.coupon.update({
      where: { id: 'coupon_vehicle_service_30' },
      data: { stock: 1, claimedCount: 0 }
    })

    const responses = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/coupons/coupon_vehicle_service_30/claim',
        headers: { authorization: `Bearer ${customerToken}` },
        payload: {}
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/coupons/coupon_vehicle_service_30/claim',
        headers: { authorization: `Bearer ${isolatedCustomerToken}` },
        payload: {}
      })
    ])

    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 400])
    expect(responses.map((response) => response.json().message).sort()).toEqual(['success', '优惠券已领完'])

    const coupon = await prisma.coupon.findUnique({ where: { id: 'coupon_vehicle_service_30' } })
    const claimedCount = await prisma.userCoupon.count({ where: { couponId: 'coupon_vehicle_service_30' } })

    expect(coupon?.claimedCount).toBe(1)
    expect(claimedCount).toBe(1)
  })

  it('completes each coupon query once and keeps the connection usable after a 400', async () => {
    const { Agent, get } = await import('node:http')
    const { setImmediate } = await import('node:timers/promises')
    const { vi } = await import('vitest')
    const server = await createApp()
    const agent = new Agent({ keepAlive: true, maxSockets: 1 })
    const traces = new Map<string, { sends: number[]; responses: number[]; logs: () => unknown[] }>()
    server.addHook('onRequest', async (request) => {
      const warn = vi.spyOn(request.log, 'warn')
      const error = vi.spyOn(request.log, 'error')
      traces.set(request.id, { sends: [], responses: [], logs: () => [...warn.mock.calls, ...error.mock.calls] })
    })
    server.addHook('onSend', async (request, reply, payload) => {
      traces.get(request.id)?.sends.push(reply.statusCode)
      return payload
    })
    server.addHook('onResponse', async (request, reply) => {
      traces.get(request.id)?.responses.push(reply.statusCode)
    })

    try {
      const origin = await server.listen({ host: '127.0.0.1', port: 0 })
      async function check(path: string, status: number) {
        const headers = path.includes('/coupons/my?') ? { authorization: `Bearer ${customerToken}` } : {}
        const response = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
          get(origin + path, { agent, headers }, resolve).on('error', reject)
        })
        const socket = response.socket
        let body = ''
        for await (const chunk of response.setEncoding('utf8')) body += chunk
        await setImmediate()
        expect(response.httpVersion).toBe('1.1')
        expect(response.complete).toBe(true)
        expect(response.statusCode, path).toBe(status)
        expect(response.headers['content-type']).toContain('application/json')
        const id = response.headers['x-request-id']
        expect(id).toEqual(expect.any(String))
        const trace = traces.get(String(id))
        expect(trace).toBeDefined()
        expect.soft(trace?.sends, `${path} ${id} onSend`).toEqual([status])
        expect.soft(trace?.responses, `${path} ${id} onResponse`).toEqual([status])
        expect.soft(trace?.logs(), `${path} ${id} diagnostics`).toEqual([])
        if (status === 400) {
          expect(JSON.parse(body)).toEqual({ code: 400, message: 'invalid coupon query', data: null })
        } else {
          expect(JSON.parse(body)).toMatchObject({ code: 0, data: { page: 1, pageSize: 50, list: expect.any(Array) } })
        }
        return socket
      }

      for (const prefix of ['/v1', '/api/v1']) {
        for (const route of ['/coupons', '/coupons/my']) {
          const invalid = ['pageSize=51', 'pageSize=100', 'page=0']
          if (route === '/coupons/my') invalid.push('status=invalid')
          for (const query of invalid) {
            const socket = await check(`${prefix}${route}?${query}`, 400)
            expect(await check(`${prefix}${route}?page=1&pageSize=50`, 200)).toBe(socket)
          }
        }
      }
    } finally {
      agent.destroy()
      await server.close()
    }
  })

  it('returns my coupons and available coupons for authenticated users', async () => {
    const myCouponsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/coupons/my?status=unused&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(myCouponsResponse.statusCode).toBe(200)
    expect(myCouponsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          {
            id: 'coupon_vehicle_discount_50',
            status: 'available',
            claimed: true,
            soldOut: false
          }
        ],
        total: 1,
        page: 1,
        pageSize: 10,
        hasMore: false
      }
    })

    const usedCouponsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/coupons/my?status=used&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${isolatedCustomerToken}`
      }
    })

    expect(usedCouponsResponse.statusCode).toBe(200)
    expect(usedCouponsResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: [
          {
            id: 'coupon_vehicle_daily_80',
            status: 'used',
            orderId: 'ORDSEEDCOUPONUSED'
          }
        ]
      }
    })

    const availableCouponsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/coupons/available?orderAmount=900&vehicleId=vehicle_001&category=discount',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(availableCouponsResponse.statusCode).toBe(200)
    expect(availableCouponsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          {
            id: 'coupon_vehicle_discount_50',
            status: 'available',
            claimed: true,
            soldOut: false
          }
        ],
        total: 1,
        page: 1,
        hasMore: false
      }
    })
  })

  it('checks coupon availability against ownership and order amount', async () => {
    const availableResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/coupons/check-availability',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        couponId: 'coupon_vehicle_discount_50',
        orderAmount: 900
      }
    })

    expect(availableResponse.statusCode).toBe(200)
    expect(availableResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        available: true,
        reason: ''
      }
    })

    const unavailableResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/coupons/check-availability',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        couponId: 'coupon_vehicle_discount_50',
        orderAmount: 300
      }
    })

    expect(unavailableResponse.statusCode).toBe(200)
    expect(unavailableResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        available: false,
        reason: '订单金额未满500元'
      }
    })

    const unclaimedResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/coupons/check-availability',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        couponId: 'coupon_vehicle_service_30',
        orderAmount: 500
      }
    })

    expect(unclaimedResponse.statusCode).toBe(200)
    expect(unclaimedResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        available: false,
        reason: '请先领取该优惠券'
      }
    })
  })
})
