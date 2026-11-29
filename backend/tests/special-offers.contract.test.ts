import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { cancelExpiredRentalOrders } from '../src/services/order-timeout-worker.js'

let app: Awaited<ReturnType<typeof createApp>>
let accessToken = ''
let customerAccountId = ''
let adminToken = ''
const priceRuleIds = ['special-offer-contract-replacement', 'special-offer-contract-vehicle']
async function createOcrToken(name = '张三') {
  const ids = await Promise.all(['front', 'back'].map(async side => (await prisma.fileAsset.create({ data: { kind: 'image', url: `https://example.com/${side}.jpg`, path: `${side}.jpg`, filename: `${side}.jpg`, mimeType: 'image/jpeg', size: 100, uploadedBy: customerAccountId, storageProvider: 'oss', objectKey: `private/users/${customerAccountId}/driver-license/${side}.jpg` } })).id))
  const session = await prisma.driverLicenseOcrSession.create({ data: { accountId: customerAccountId, frontAssetId: ids[0]!, backAssetId: ids[1]!, licenseNo: '330102199001011234', name, carClass: 'C1', validTo: new Date('2030-12-31T00:00:00.000Z'), expiresAt: new Date(Date.now() + 600000) } })
  return session.id
}

const SPECIAL_OFFER_COUPON_ID = 'coupon_special_offer_contract_50'

async function login(phone = '13800000000') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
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

  await prisma.orderCancellationSettlement.deleteMany({ where: { orderId: { in: orderIds } } })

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

async function resetSpecialOfferCoupon(accountId: string) {
  await prisma.userCoupon.deleteMany({
    where: {
      OR: [{ couponId: SPECIAL_OFFER_COUPON_ID }, { accountId, couponId: SPECIAL_OFFER_COUPON_ID }]
    }
  })
  await prisma.coupon.deleteMany({ where: { id: SPECIAL_OFFER_COUPON_ID } })

  await prisma.coupon.create({
    data: {
      id: SPECIAL_OFFER_COUPON_ID,
      name: '特惠套餐满1000减50券',
      type: 'discount',
      amount: 50_00,
      minAmount: 1000_00,
      scope: '适用于特惠套餐订单',
      description: '特惠套餐订单满1000元可减50元。',
      stackRule: '不可叠加',
      specialLimit: '',
      price: 0,
      stock: 20,
      limitPerUser: 1,
      claimedCount: 1,
      validFrom: new Date('2026-05-01T00:00:00.000Z'),
      validTo: new Date('2030-12-31T23:59:59.000Z'),
      badge: '特惠',
      isNew: true,
      isVip: false,
      isHot: true,
      categoryCode: 'discount',
      categoryName: '满减券',
      applicableProducts: ['special-offer'],
      status: 'active'
    }
  })

  await prisma.userCoupon.create({
    data: {
      accountId,
      couponId: SPECIAL_OFFER_COUPON_ID,
      status: 'available',
      claimedAt: new Date('2028-05-02T09:00:00.000Z')
    }
  })
}

async function resetCustomerRisk(accountId: string) {
  await prisma.account.update({
    where: { id: accountId },
    data: {
      status: 'active',
    }
  })
}

async function cleanupTestAccountByPhone(phone: string) {
  const account = await prisma.account.findUnique({
    where: { phone },
    select: { id: true }
  })

  if (!account) {
    return
  }

  await cleanupSpecialOfferOrders(account.id)
  await prisma.session.deleteMany({ where: { accountId: account.id } })
  await prisma.userCoupon.deleteMany({ where: { accountId: account.id } })
  await prisma.account.delete({ where: { id: account.id } })
}

async function registerTestCustomer(phone: string) {
  await cleanupTestAccountByPhone(phone)

  const codeResponse = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'register' } })
  const code = codeResponse.json().data.code

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      phone,
      code,
      password: 'Passw0rd!',
      nickname: `特惠测试用户${phone.slice(-4)}`
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      token: expect.any(String)
    }
  })

  const account = await prisma.account.findUniqueOrThrow({
    where: { phone },
    select: { id: true }
  })

  return {
    accountId: account.id,
    token: response.json().data.token as string
  }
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
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
  if (!vehicle.brandModelProfileId) throw new Error('special offer fixture requires a brand model')
  const priceRule = { active: true, reason: '特惠订单契约测试', createdById: 'test', startDate: '2028-05-20', endDate: '2028-05-23' }
  await prisma.vehicleRentalPriceRule.create({ data: {
    ...priceRule, id: priceRuleIds[0], name: '特惠测试门店替换价', kind: 'replacement', amountCents: 50000,
    targets: { create: { targetKey: priceRuleIds[0], storeId: vehicle.storeId, brandModelProfileId: vehicle.brandModelProfileId } }
  } })
  await prisma.vehicleRentalPriceRule.create({ data: {
    ...priceRule, id: priceRuleIds[1], name: '特惠测试车辆差额', kind: 'vehicle_add', amountCents: 0,
    targets: { create: { targetKey: priceRuleIds[1], vehicleId: vehicle.id } }
  } })
  accessToken = await login()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupSpecialOfferOrders(customerAccountId)
  await resetSpecialOfferCoupon(customerAccountId)
  await resetCustomerRisk(customerAccountId)
})

afterAll(async () => {
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: priceRuleIds } } })
  await cleanupSpecialOfferOrders(customerAccountId)
  await resetCustomerRisk(customerAccountId)
  await prisma.userCoupon.deleteMany({ where: { couponId: SPECIAL_OFFER_COUPON_ID } })
  await prisma.coupon.deleteMany({ where: { id: SPECIAL_OFFER_COUPON_ID } })
  await app.close()
})

describe('special offers contract', () => {
  it('caps configured daily insurance in special-offer quotes and order snapshots', async () => {
    const fee = await prisma.valueFee.findUniqueOrThrow({ where: { code: 'rental-insurance-standard' } })
    try {
      await prisma.valueFee.update({ where: { id: fee.id }, data: { priceCents: 5000, maxDays: 1 } })
      const input = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00', insuranceType: 'standard' }
      const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` }, payload: input })
      expect(quote.statusCode).toBe(200)
      expect(quote.json().data.insuranceFee).toBe(50)
      const orderPayload = { ...input, quoteVersion: quote.json().data.quoteVersion as string, rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true, contactInfo: { name: '封顶测试', phone: '13800000000', ocrToken: await createOcrToken('封顶测试') } }
      const submit = (payload: typeof orderPayload) => app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers: { authorization: `Bearer ${accessToken}` }, payload })
      expect((await submit({ ...orderPayload, rentalNoticeAccepted: false })).statusCode).toBe(400)
      const stale = await submit({ ...orderPayload, rentalNoticeVersion: 'stale' })
      expect(stale.statusCode).toBe(409)
      expect(stale.json().message).toContain('须知版本已更新')
      const created = await submit(orderPayload)
      expect(created.statusCode, created.body).toBe(200)
      expect(created.json().data.amount.insuranceFee).toBe(50)
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: created.json().data.orderId } })
      expect(stored).toMatchObject({ rentalNoticeVersion: '2026.04.17', rentalNoticeAcceptedById: stored.accountId, rentalNoticeAcceptedAt: expect.any(Date) })
      expect(stored.pricingSnapshot).toMatchObject({ valueFees: { insurance: { maxDays: 1, rentalDays: 3, billableDays: 1, amountCents: 5000 } } })
    } finally {
      await prisma.valueFee.update({ where: { id: fee.id }, data: { priceCents: fee.priceCents, maxDays: fee.maxDays } })
    }
  })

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
        returnStores: expect.arrayContaining([
          expect.objectContaining({ id: 'store_hz_001', name: '杭州西湖门店' }),
          expect.objectContaining({ id: 'store_hz_002', name: '千岛湖景区门店' })
        ]),
        packageIncludes: expect.any(Array),
        bookingNotices: expect.any(Array),
        cancellationPolicy: expect.any(Array)
      }
    })

    const availabilityResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/special-offers/offer_hz_qdh_3d/availability?pickupDate=2028-05-20'
    })

    expect(availabilityResponse.statusCode).toBe(200)
    expect(availabilityResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        available: true,
        remainingQuota: expect.any(Number),
        message: '该时段可预订'
      }
    })
  })

  it('rejects a stale special-offer quote after the vehicle is taken offline', async () => {
    const offerId = 'offer_hz_qdh_3d'
    const offer = await prisma.specialOfferProduct.findUniqueOrThrow({ where: { id: offerId }, include: { vehicle: true } })
    const headers = { authorization: `Bearer ${accessToken}` }
    const selection = { offerId, returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00' }
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: selection })
    expect(quote.statusCode, quote.body).toBe(200)
    await prisma.vehicle.update({ where: { id: offer.vehicleId }, data: { status: 'offline' } })
    try {
      const result = await app.inject({
        method: 'POST', url: '/api/v1/special-offers/orders', headers,
        payload: {
          ...selection, quoteVersion: quote.json().data.quoteVersion,
          rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
          contactInfo: { name: '张三', phone: '13800000000', ocrToken: await createOcrToken() }
        }
      })
      expect(result.statusCode, result.body).toBe(404)
      const detail = await app.inject({ method: 'GET', url: `/api/v1/special-offers/${offerId}` })
      expect(detail.statusCode, detail.body).toBe(404)
      expect(await prisma.order.count({ where: { specialOfferId: offerId } })).toBe(0)
    } finally {
      await prisma.vehicle.update({ where: { id: offer.vehicleId }, data: { status: offer.vehicle.status } })
    }
  })

  it('rejects non-candidate stores and binds a confirmed quote to the chosen store', async () => {
    const headers = { authorization: `Bearer ${accessToken}` }
    const payload = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00' }
    const invalid = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: { ...payload, returnStoreId: 'store_sh_001' } })
    expect(invalid.statusCode).toBe(400)
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload })
    expect(quote.statusCode).toBe(200)
    const order = await app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload: {
      ...payload, returnStoreId: 'store_hz_001', quoteVersion: quote.json().data.quoteVersion,
      rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
      contactInfo: { name: '张三', phone: '13800000000', ocrToken: await createOcrToken() }
    } })
    expect(order.statusCode).toBe(409)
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
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-20',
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
        rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        quoteVersion: priceResponse.json().data.quoteVersion,

        offerId: 'offer_hz_qdh_3d',
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-20',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: '',
        contactInfo: {
          name: '张三',
          phone: '13800000000',
          idCard: '330102199001011234',
          ocrToken: await createOcrToken()
        }
      }
    })

    expect(createResponse.statusCode, createResponse.body).toBe(200)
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
      specialOfferId: 'offer_hz_qdh_3d',
      paymentDeadline: expect.any(Date),
      pricingSnapshot: expect.objectContaining({
        rentalFeeCents: 128000,
        specialOffer: expect.objectContaining({ offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', originalRouteFeeCents: 0, ordinaryPricingBasis: expect.any(Object) })
      }),
      totalAmount: 152000,
      actualAmount: 152000,
      remarks: expect.stringContaining('[special-offer]offer_hz_qdh_3d')
    })
    expect(persistedOrder?.commissionFeeSnapshot).toEqual(expect.arrayContaining([
      expect.objectContaining({ feeType: 'rental_fee', amountCents: 128000 }),
      expect.objectContaining({ feeType: 'insurance_fee', amountCents: 24000 }),
    ]))

    const createdLock = await prisma.vehicleLock.findFirst({
      where: {
        orderNo: createdOrderNo,
        releasedAt: null
      }
    })

    expect(createdLock).toMatchObject({
      vehicleId: 'vehicle_001',
      orderNo: createdOrderNo,
      expiresAt: persistedOrder!.paymentDeadline
    })

    const overlapping = await app.inject({
      method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` },
      payload: { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-21', pickupTime: '09:00' }
    })
    expect(overlapping.statusCode).toBe(409)

    const deadline = persistedOrder!.paymentDeadline!
    await cancelExpiredRentalOrders(prisma, new Date(deadline.getTime() - 1))
    expect(await prisma.order.findUnique({ where: { id: createdOrderId } })).toMatchObject({ status: 'pending' })
    await cancelExpiredRentalOrders(prisma, deadline)
    await cancelExpiredRentalOrders(prisma, deadline)
    expect(await prisma.order.findUnique({ where: { id: createdOrderId } })).toMatchObject({ status: 'cancelled' })
    expect(await prisma.vehicleLock.count({ where: { orderNo: createdOrderNo, releasedAt: null } })).toBe(0)
    expect(await prisma.paymentRefund.count({ where: { orderId: createdOrderId } })).toBe(0)
    const reopened = await app.inject({
      method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` },
      payload: { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-21', pickupTime: '09:00' }
    })
    expect(reopened.statusCode, reopened.body).toBe(200)

    await prisma.order.update({ where: { id: createdOrderId }, data: { status: 'completed' } })
    const cleaning = await prisma.fulfillmentTask.create({ data: {
      orderId: createdOrderId, taskNo: `${createdOrderNo}-cleaning`, taskType: 'cleaning', status: 'pending'
    } })
    const quoteAfterReturn = () => app.inject({
      method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` },
      payload: { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-21', pickupTime: '09:00' }
    })
    try {
      expect((await quoteAfterReturn()).statusCode).toBe(409)
      const ordinary = await app.inject({ method: 'POST', url: '/api/v1/orders', headers: { authorization: `Bearer ${accessToken}` }, payload: {
        vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
        pickupTime: '2028-05-20T09:00:00+08:00', returnTime: '2028-05-23T09:00:00+08:00',
        insuranceType: 'basic', rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        contactInfo: { name: '张三', phone: '13800000000', idCard: '330102199001011234', ocrToken: await createOcrToken() }
      } })
      expect(ordinary.statusCode, ordinary.body).toBe(409)
      expect(ordinary.json().message).toContain('尚未完成整备入库')
      await prisma.fulfillmentTask.update({ where: { id: cleaning.id }, data: { status: 'completed' } })
      const ready = await quoteAfterReturn()
      expect(ready.statusCode, ready.body).toBe(200)
    } finally {
      await prisma.fulfillmentTask.delete({ where: { id: cleaning.id } })
    }
  })


  it('allows only one overlapping booking when ordinary and special rental submit concurrently', async () => {
    const headers = { authorization: `Bearer ${accessToken}` }
    const specialSelection = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00' }
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: specialSelection })
    expect(quote.statusCode, quote.body).toBe(200)
    const [specialOcr, ordinaryOcr] = await Promise.all([createOcrToken(), createOcrToken()])
    const notice = { rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true }
    const contact = { name: '张三', phone: '13800000000', idCard: '330102199001011234' }
    const ordinaryRemark = '特惠与普通抢订契约用例'
    try {
      const responses = await Promise.all([
        app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload: {
          ...notice, ...specialSelection, quoteVersion: quote.json().data.quoteVersion,
          contactInfo: { ...contact, ocrToken: specialOcr }
        } }),
        app.inject({ method: 'POST', url: '/api/v1/orders', headers, payload: {
          ...notice, vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
          pickupTime: '2028-05-20T09:00:00+08:00', returnTime: '2028-05-23T09:00:00+08:00',
          insuranceType: 'basic', remarks: ordinaryRemark, contactInfo: { ...contact, ocrToken: ordinaryOcr }
        } })
      ])
      expect(responses.map(response => response.statusCode).sort(), responses.map(response => response.body).join('\n')).toEqual([200, 409])
      const bookings = await prisma.order.findMany({ where: {
        accountId: customerAccountId,
        vehicleId: 'vehicle_001',
        pickupTime: new Date('2028-05-20T09:00:00+08:00'),
        status: 'pending'
      }, select: { orderNo: true, specialOfferId: true } })
      expect(bookings).toHaveLength(1)
      if (bookings[0]?.specialOfferId) {
        expect(await prisma.vehicleLock.count({ where: { orderNo: bookings[0].orderNo, releasedAt: null } })).toBe(1)
      }
    } finally {
      const ordinaryOrder = await prisma.order.findFirst({ where: { accountId: customerAccountId, remarks: ordinaryRemark } })
      if (ordinaryOrder) {
        await prisma.orderStatusLog.deleteMany({ where: { orderId: ordinaryOrder.id } })
        await prisma.vehicleLock.deleteMany({ where: { orderNo: ordinaryOrder.orderNo } })
        await prisma.order.delete({ where: { id: ordinaryOrder.id } })
      }
    }
  })

  it('applies special-offer coupons in cents and marks the user coupon used after order creation', async () => {
    const priceResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/calculate-price',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        offerId: 'offer_hz_qdh_3d',
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-21',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: SPECIAL_OFFER_COUPON_ID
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
        discount: 50,
        originalAmount: 1520,
        totalAmount: 1470,
        coupon: {
          id: SPECIAL_OFFER_COUPON_ID,
          name: '特惠套餐满1000减50券',
          amount: 50
        }
      }
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/orders',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        quoteVersion: priceResponse.json().data.quoteVersion,

        offerId: 'offer_hz_qdh_3d',
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-21',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: SPECIAL_OFFER_COUPON_ID,
        contactInfo: {
          name: '张三',
          phone: '13800000000',
          idCard: '330102199001011234',
          ocrToken: await createOcrToken()
        }
      }
    })

    expect(createResponse.statusCode, createResponse.body).toBe(200)
    const createPayload = createResponse.json()
    expect(createPayload).toMatchObject({
      code: 0,
      message: '订单创建成功',
      data: {
        orderId: expect.any(String),
        amount: {
          packageFee: 1280,
          insuranceFee: 240,
          serviceFee: 0,
          discount: 50,
          originalAmount: 1520,
          totalAmount: 1470
        },
        coupon: {
          id: SPECIAL_OFFER_COUPON_ID,
          name: '特惠套餐满1000减50券',
          amount: 50
        }
      }
    })

    const createdOrderId = createPayload.data.orderId as string
    const createdOrderNo = createPayload.data.orderNo as string
    const persistedOrder = await prisma.order.findUnique({ where: { id: createdOrderId } })
    expect(persistedOrder).toMatchObject({
      couponId: SPECIAL_OFFER_COUPON_ID,
      totalAmount: 152000,
      actualAmount: 147000
    })

    const userCoupon = await prisma.userCoupon.findUnique({
      where: {
        accountId_couponId: {
          accountId: customerAccountId,
          couponId: SPECIAL_OFFER_COUPON_ID
        }
      }
    })
    expect(userCoupon).toMatchObject({
      status: 'used',
      orderId: createdOrderId,
      orderNo: createdOrderNo
    })
    expect(userCoupon?.usedAt).toBeInstanceOf(Date)
  })
})
