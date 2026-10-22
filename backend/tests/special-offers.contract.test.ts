import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let accessToken = ''
let customerAccountId = ''
let adminToken = ''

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
      validTo: new Date('2026-12-31T23:59:59.000Z'),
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
      claimedAt: new Date('2026-05-02T09:00:00.000Z')
    }
  })
}

async function resetCustomerRisk(accountId: string) {
  await prisma.account.update({
    where: { id: accountId },
    data: {
      status: 'active',
      riskLevel: 'normal',
      riskTags: [],
      riskRemark: null,
      riskUpdatedAt: null,
      riskUpdatedById: null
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
  await prisma.driverLicense.deleteMany({ where: { accountId: account.id } })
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
  accessToken = await login()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupSpecialOfferOrders(customerAccountId)
  await resetSpecialOfferCoupon(customerAccountId)
  await resetCustomerRisk(customerAccountId)
})

afterAll(async () => {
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
      const input = { offerId: 'offer_hz_qdh_3d', pickupDate: '2026-05-20', pickupTime: '09:00', insuranceType: 'standard' }
      const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` }, payload: input })
      expect(quote.statusCode).toBe(200)
      expect(quote.json().data.insuranceFee).toBe(50)
      const created = await app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers: { authorization: `Bearer ${accessToken}` }, payload: { ...input, contactInfo: { name: '封顶测试', phone: '13800000000' } } })
      expect(created.statusCode).toBe(200)
      expect(created.json().data.amount.insuranceFee).toBe(50)
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: created.json().data.orderId } })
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
      orderNo: createdOrderNo
    })
  })

  it('blocks special-offer order creation for blocked risk accounts before coupon or vehicle lock side effects', async () => {
    const lockCountBefore = await prisma.vehicleLock.count({ where: { accountId: customerAccountId } })
    await prisma.account.update({
      where: { id: customerAccountId },
      data: {
        riskLevel: 'blocked',
        riskTags: ['blacklist'],
        riskRemark: '特惠订单风控拦截',
        riskUpdatedAt: new Date(),
        riskUpdatedById: customerAccountId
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
        pickupDate: '2026-05-21',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: SPECIAL_OFFER_COUPON_ID,
        contactInfo: {
          name: '张三',
          phone: '13800000000',
          idCard: '330102199001011234',
          driverLicense: 'DL-SPECIAL-0001'
        }
      }
    })

    expect(createResponse.statusCode).toBe(403)
    expect(createResponse.json()).toMatchObject({
      code: 403,
      message: '账号已被限制下单，请联系客服处理',
      data: null
    })

    await expect(
      prisma.order.count({
        where: {
          accountId: customerAccountId,
          remarks: {
            contains: '[special-offer]'
          }
        }
      })
    ).resolves.toBe(0)
    const lockCountAfter = await prisma.vehicleLock.count({ where: { accountId: customerAccountId } })
    expect(lockCountAfter).toBe(lockCountBefore)
    await expect(
      prisma.userCoupon.findUnique({
        where: {
          accountId_couponId: {
            accountId: customerAccountId,
            couponId: SPECIAL_OFFER_COUPON_ID
          }
        },
        select: {
          status: true,
          orderNo: true
        }
      })
    ).resolves.toEqual({
      status: 'available',
      orderNo: null
    })
  })

  it('blocks special-offer order creation after pc admin rejects the account driver license', async () => {
    const phone = '13877000002'
    const { accountId, token } = await registerTestCustomer(phone)

    try {
      await prisma.driverLicense.create({
        data: {
          accountId,
          licenseNo: 'DL-REJECTED-SPECIAL',
          frontImage: 'https://example.com/uploads/rejected-special-front.jpg',
          backImage: 'https://example.com/uploads/rejected-special-back.jpg',
          status: 'pending'
        }
      })

      const reviewResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/users/${encodeURIComponent(accountId)}/driver-license/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'reject',
          remark: '证件信息与本人不符'
        }
      })

      expect(reviewResponse.statusCode).toBe(200)
      expect(reviewResponse.json()).toMatchObject({
        code: 0,
        data: {
          action: 'reject',
          driverLicense: {
            status: 'rejected'
          }
        }
      })

      const createResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/special-offers/orders',
        headers: {
          authorization: `Bearer ${token}`
        },
        payload: {
          offerId: 'offer_hz_qdh_3d',
          pickupDate: '2026-05-22',
          pickupTime: '09:00',
          insuranceType: 'standard',
          selectedServices: [],
          couponCode: '',
          contactInfo: {
            name: '张三',
            phone,
            idCard: '330102199001011234',
            driverLicense: 'DL-REJECTED-SPECIAL'
          }
        }
      })

      expect(createResponse.statusCode).toBe(403)
      expect(createResponse.json()).toMatchObject({
        code: 403,
        message: '驾驶证审核未通过，请更新驾驶证资料后再下单',
        data: null
      })
      await expect(
        prisma.order.count({
          where: {
            accountId,
            remarks: {
              contains: '[special-offer]'
            }
          }
        })
      ).resolves.toBe(0)
      await expect(prisma.vehicleLock.count({ where: { accountId } })).resolves.toBe(0)
    } finally {
      await cleanupTestAccountByPhone(phone)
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
        pickupDate: '2026-05-21',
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
        offerId: 'offer_hz_qdh_3d',
        pickupDate: '2026-05-21',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: SPECIAL_OFFER_COUPON_ID,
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
