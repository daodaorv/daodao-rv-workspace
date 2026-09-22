import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''
let customerId = ''

const PAID_CONTACT_NAME = 'campsite-paid-contact'
const CANCELLED_CONTACT_NAME = 'campsite-cancelled-contact'
const CONTACT_PHONE = '13800000000'
const INSURANCE_PLAN_ID = 'basic'
const INSURANCE_PLAN_NAME = 'basic-plan'
const ADDITIONAL_SERVICE_ID = 'bbq'
const ADDITIONAL_SERVICE_NAME = 'bbq-combo'

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      token: expect.any(String)
    }
  })

  return response.json().data.token as string
}

async function cleanupCampsiteArtifacts() {
  await prisma.$executeRawUnsafe('DELETE FROM "CampsiteBookingPayment"').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "CampsiteBooking"').catch(() => undefined)
  await prisma.walletTransaction.deleteMany({ where: { accountId: customerId, source: 'campsite_payment' } }).catch(() => undefined)
  await prisma.account.update({
    where: { id: customerId },
    data: {
      balance: 1000_00,
      status: 'active',
      riskLevel: 'normal',
      riskTags: [],
      riskRemark: null,
      riskUpdatedAt: null,
      riskUpdatedById: null
    }
  }).catch(() => undefined)
}

async function resetCouponFixtures() {
  await prisma.userCoupon.deleteMany({
    where: {
      couponId: 'coupon_campsite_discount_80'
    }
  })

  await prisma.coupon.upsert({
    where: { id: 'coupon_campsite_discount_80' },
    update: {
      status: 'active',
      claimedCount: 1
    },
    create: {
      id: 'coupon_campsite_discount_80',
      name: '营地满减 80 元券',
      type: 'discount',
      amount: 80_00,
      minAmount: 300_00,
      scope: '适用于营地预订订单',
      description: '适用于营地预订订单，满300元可减80元。',
      stackRule: '不可叠加使用',
      specialLimit: '',
      price: 0,
      stock: 200,
      limitPerUser: 1,
      claimedCount: 1,
      validFrom: new Date('2026-05-01T00:00:00.000Z'),
      validTo: new Date('2026-12-31T23:59:59.000Z'),
      badge: '营地',
      isNew: false,
      isVip: false,
      isHot: true,
      categoryCode: 'discount',
      categoryName: '满减券',
      applicableProducts: ['campsite'],
      status: 'active'
    }
  })

  await prisma.userCoupon.create({
    data: {
      accountId: customerId,
      couponId: 'coupon_campsite_discount_80',
      status: 'available',
      claimedAt: new Date('2026-05-02T09:00:00.000Z')
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const customer = await prisma.account.findUnique({ where: { phone: '13800000000' } })
  if (!customer) {
    throw new Error('seeded campsite customer account missing')
  }
  customerId = customer.id
  customerToken = await login('13800000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupCampsiteArtifacts()
  await resetCouponFixtures()
})

afterAll(async () => {
  await cleanupCampsiteArtifacts()
  await resetCouponFixtures()
  await app.close()
})

describe('campsite contract', () => {

  it.each([true, false])('freezes supplier costs for wallet payments (initial cost: %s)', async hasInitialCost => {

    const list = await app.inject({ method: 'GET', url: '/api/v1/campsites' })
    const campsiteId = list.json().data.list[0].id as string
    const detail = await app.inject({ method: 'GET', url: `/api/v1/campsites/${campsiteId}` })
    const resourceId = campsiteId
    const bookingPayload = { campsiteId, siteTypeId: detail.json().data.siteTypes[0].id,
      checkInDate: '2026-05-10', checkOutDate: '2026-05-12', guests: 1,
      contactName: 'supplier-wallet-contract', contactPhone: CONTACT_PHONE }

    const supplierId = `wallet-campsite-${crypto.randomUUID()}`
    const headers = { authorization: `Bearer ${customerToken}` }
    try {
      await prisma.cooperationPartner.create({ data: { id: supplierId, partnerNo: supplierId,
        name: '底价测试', entityType: 'company', entityName: '底价测试', contactName: '测试', contactPhone: 'test',
        status: 'active', createdById: 'test', updatedById: 'test', roles: { create: { role: 'supplier' } } } })
      await prisma.cooperationResourceBinding.create({ data: {
        partnerId: supplierId, resourceType: 'campsite', resourceId, relationRole: 'supplier'
      } })
      if (hasInitialCost) {
        await prisma.supplierCostRule.create({ data: {
          resourceType: 'campsite', resourceId, supplierId, feeType: 'wallet_test_cost',
          quotedCents: 10000, createdById: 'contract-test'
        } })
      }
      const created = await app.inject({
        method: 'POST', url: '/api/v1/campsites/bookings', headers, payload: bookingPayload
      })
      expect(created.statusCode).toBe(200)
      const { orderNo, orderId, totalPrice, actualPrice } = created.json().data
      const frozen = await prisma.campsiteBooking.findUniqueOrThrow({ where: { id: orderId } })
      const snapshot = frozen.supplierCostSnapshot as Array<{ supplierId: string; quotedCents: number }>
      expect(snapshot.filter(row => row.supplierId === supplierId)).toEqual(
        hasInitialCost ? [expect.objectContaining({ supplierId, quotedCents: 10000 })] : []
      )
      await prisma.supplierCostRule.upsert({
        where: { resourceType_resourceId_supplierId_feeType: {
          resourceType: 'campsite', resourceId, supplierId, feeType: 'wallet_test_cost'
        } },
        create: { resourceType: 'campsite', resourceId, supplierId, feeType: 'wallet_test_cost',
          quotedCents: 25000, createdById: 'contract-test' },
        update: { quotedCents: 25000, version: 2 }
      })
      await prisma.cooperationPartnerRole.updateMany({ where: { partnerId: supplierId }, data: { status: 'inactive' } })
      const blocked = await app.inject({ method: 'POST', url: '/api/v1/campsites/bookings', headers, payload: bookingPayload })
      expect(blocked.statusCode).toBe(400)
      expect(blocked.body).toContain('产品合作配置已失效')
      expect(blocked.body).not.toContain(supplierId)
      const pay = () => app.inject({
        method: 'POST', url: `/api/v1/campsites/bookings/${orderNo}/payments`,
        headers, payload: { paymentMethod: 'balance', amount: actualPrice ?? totalPrice }
      })
      const paid = await pay()
      expect(paid.statusCode).toBe(200)
      expect(paid.json().data.status).toBe('success')
      await pay()
      const rows = await prisma.supplierSettlement.findMany({ where: {
        subjectId: supplierId, sourceType: 'campsite', sourceNo: orderNo
      } })
      expect(rows).toHaveLength(hasInitialCost ? 1 : 0)
      if (hasInitialCost) expect(rows[0]).toMatchObject({
        quotedCents: 10000, approvedCents: 10000, paidCents: 0,
        privateCostSnapshot: expect.objectContaining({ ruleVersion: 1 })
      })
      expect(await prisma.campsiteBookingPayment.count({
        where: { bookingId: orderId, status: 'success' }
      })).toBe(1)
      const visible = await app.inject({
        method: 'GET', url: `/api/v1/campsites/bookings/${orderNo}`, headers
      })
      expect(visible.statusCode).toBe(200)
      for (const response of [created, paid, visible]) {
        expect(response.body).not.toMatch(/supplierCostSnapshot|privateCostSnapshot|quotedCents/)
        expect(response.body).not.toContain(supplierId)
      }
    } finally {
      await prisma.supplierSettlement.deleteMany({ where: { subjectId: supplierId } })
      await prisma.supplierCostRule.deleteMany({ where: { supplierId } })
      await prisma.cooperationResourceBinding.deleteMany({ where: { partnerId: supplierId } })
      await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: supplierId } })
      await prisma.cooperationPartner.delete({ where: { id: supplierId } })
    }
  })

  it('blocks campsite booking creation for blocked risk accounts before booking side effects', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/campsites?page=1&pageSize=10'
    })

    expect(listResponse.statusCode).toBe(200)
    const campsiteId = listResponse.json().data.list[0].id as string

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/campsites/${campsiteId}`
    })

    expect(detailResponse.statusCode).toBe(200)
    const siteTypeId = detailResponse.json().data.siteTypes[0].id as string

    await prisma.account.update({
      where: { id: customerId },
      data: {
        riskLevel: 'blocked',
        riskTags: ['blacklist'],
        riskRemark: '营地预订风控拦截',
        riskUpdatedAt: new Date(),
        riskUpdatedById: customerId
      }
    })

    const createBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/campsites/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        campsiteId,
        siteTypeId,
        checkInDate: '2026-05-10',
        checkOutDate: '2026-05-12',
        guests: 2,
        contactName: PAID_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        remark: 'backend campsite blocked risk booking'
      }
    })

    expect(createBookingResponse.statusCode).toBe(403)
    expect(createBookingResponse.json()).toMatchObject({
      code: 403,
      message: '账号已被限制下单，请联系客服处理',
      data: null
    })

    await expect(prisma.campsiteBooking.count({ where: { accountId: customerId } })).resolves.toBe(0)
  })

  it('lists campsite detail and creates a booking that can be paid and queried', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/campsites?page=1&pageSize=10'
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            name: expect.any(String),
            price: expect.any(Number),
            availableSites: expect.any(Number)
          })
        ]),
        page: 1,
        pageSize: 10,
        total: expect.any(Number),
        hasMore: expect.any(Boolean)
      }
    })

    const campsiteId = listResponse.json().data.list[0].id as string

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/campsites/${campsiteId}`
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: campsiteId,
        minPrice: expect.any(Number),
        siteTypes: expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            name: expect.any(String),
            price: expect.any(Number),
            available: expect.any(Number)
          })
        ])
      }
    })

    const siteTypeId = detailResponse.json().data.siteTypes[0].id as string

    const createBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/campsites/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        campsiteId,
        siteTypeId,
        checkInDate: '2026-05-10',
        checkOutDate: '2026-05-12',
        guests: 2,
        contactName: PAID_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        remark: 'backend campsite contract booking',
        insurancePlanId: INSURANCE_PLAN_ID,
        insurancePlanName: INSURANCE_PLAN_NAME,
        additionalServices: [
          {
            id: ADDITIONAL_SERVICE_ID,
            name: ADDITIONAL_SERVICE_NAME,
            quantity: 1,
            perPerson: false,
            price: 188
          }
        ]
      }
    })

    expect(createBookingResponse.statusCode).toBe(200)
    expect(createBookingResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderId: expect.any(String),
        orderNo: expect.any(String),
        status: 'pending_payment',
        totalPrice: expect.any(Number),
        paymentDeadline: expect.any(String)
      }
    })

    const bookingNo = createBookingResponse.json().data.orderNo as string
    const totalPrice = createBookingResponse.json().data.totalPrice as number
    const actualPrice = createBookingResponse.json().data.actualPrice ?? totalPrice

    const bookingDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/campsites/bookings/${bookingNo}`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(bookingDetailResponse.statusCode).toBe(200)
    expect(bookingDetailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: bookingNo,
        status: 'pending_payment',
        contactName: PAID_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        nights: 2,
        campsite: {
          id: campsiteId
        },
        siteType: {
          id: siteTypeId
        },
        insurancePlan: {
          id: INSURANCE_PLAN_ID,
          name: INSURANCE_PLAN_NAME,
          fee: 40
        },
        insurancePlanId: INSURANCE_PLAN_ID,
        insurancePlanName: INSURANCE_PLAN_NAME,
        additionalServices: [
          {
            id: ADDITIONAL_SERVICE_ID,
            name: ADDITIONAL_SERVICE_NAME,
            quantity: 1,
            perPerson: false,
            price: 188,
            totalPrice: 188
          }
        ],
        campsiteFeeDetails: {
          insuranceFee: 40,
          servicesFee: 188,
          couponDiscount: 0
        },
        totalPrice,
        actualPrice: totalPrice
      }
    })

    const createPaymentResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/campsites/bookings/${bookingNo}/payments`,
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        paymentMethod: 'balance',
        amount: actualPrice
      }
    })

    expect(createPaymentResponse.statusCode).toBe(200)
    expect(createPaymentResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        paymentNo: expect.any(String),
        orderNo: bookingNo,
        status: 'success',
        paymentMethod: 'balance',
        paidAt: expect.any(String)
      }
    })

    const paymentNo = createPaymentResponse.json().data.paymentNo as string

    const paymentStatusResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/campsites/payments/${paymentNo}/status`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(paymentStatusResponse.statusCode).toBe(200)
    expect(paymentStatusResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        paymentNo,
        orderNo: bookingNo,
        status: 'success',
        paymentMethod: 'balance',
        amount: totalPrice
      }
    })

    const paidBookingDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/campsites/bookings/${bookingNo}`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(paidBookingDetailResponse.statusCode).toBe(200)
    expect(paidBookingDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: bookingNo,
        status: 'paid',
        paymentSummary: {
          paymentNo,
          paymentMethod: 'balance',
          paymentStatus: 'success'
        }
      }
    })

    const adminPaidBookingsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/campsites/bookings?status=paid&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(adminPaidBookingsResponse.statusCode).toBe(200)
    const adminPaidBookingsPayload = adminPaidBookingsResponse.json()
    expect(adminPaidBookingsPayload.code).toBe(0)
    expect(adminPaidBookingsPayload.message).toBe('success')
    expect(adminPaidBookingsPayload.data.pagination).toEqual(expect.any(Object))

    const paidBooking = adminPaidBookingsPayload.data.bookings.find(
      (item: { orderNo: string }) => item.orderNo === bookingNo
    )

    expect(paidBooking).toMatchObject({
      orderNo: bookingNo,
      status: 'paid',
      statusText: expect.any(String),
      paymentStatus: 'success',
      paymentMethod: 'balance',
      contactName: PAID_CONTACT_NAME
    })
    expect(paidBooking).toMatchObject({
      insurancePlan: {
        id: INSURANCE_PLAN_ID,
        name: INSURANCE_PLAN_NAME,
        fee: 40
      },
      insurancePlanId: INSURANCE_PLAN_ID,
      insurancePlanName: INSURANCE_PLAN_NAME,
      additionalServices: [
        {
          id: ADDITIONAL_SERVICE_ID,
          name: ADDITIONAL_SERVICE_NAME,
          quantity: 1,
          perPerson: false,
          price: 188,
          totalPrice: 188
        }
      ],
      insuranceFee: 40,
      servicesFee: 188,
      couponDiscount: 0
    })
  })

  it('applies a claimed campsite coupon during booking creation', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/campsites/campsite_001'
    })

    expect(detailResponse.statusCode).toBe(200)
    const siteTypeId = detailResponse.json().data.siteTypes[0].id as string

    const createBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/campsites/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        campsiteId: 'campsite_001',
        siteTypeId: 'campsite_site_002',
        checkInDate: '2026-05-14',
        checkOutDate: '2026-05-16',
        guests: 2,
        contactName: 'campsite-coupon-contact',
        contactPhone: CONTACT_PHONE,
        remark: 'backend campsite coupon booking',
        couponId: 'coupon_campsite_discount_80'
      }
    })

    expect(createBookingResponse.statusCode).toBe(200)
    const bookingNo = createBookingResponse.json().data.orderNo as string

    const bookingDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/campsites/bookings/${bookingNo}`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(bookingDetailResponse.statusCode).toBe(200)
    expect(bookingDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: bookingNo,
        couponId: 'coupon_campsite_discount_80',
        couponDiscount: 80,
        totalPrice: expect.any(Number),
        actualPrice: expect.any(Number)
      }
    })
  })

  it('lists admin campsite resources and allows cancelling an unpaid booking', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/campsites?page=1&pageSize=10'
    })

    const campsiteId = listResponse.json().data.list[0].id as string

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/campsites/${campsiteId}`
    })

    const siteTypeId = detailResponse.json().data.siteTypes[0].id as string

    const createBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/campsites/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        campsiteId,
        siteTypeId,
        checkInDate: '2026-05-16',
        checkOutDate: '2026-05-18',
        guests: 3,
        contactName: CANCELLED_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        remark: 'backend campsite admin list booking'
      }
    })

    expect(createBookingResponse.statusCode).toBe(200)
    const bookingNo = createBookingResponse.json().data.orderNo as string

    const adminCampsitesResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/campsites',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(adminCampsitesResponse.statusCode).toBe(200)
    expect(adminCampsitesResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: campsiteId,
          name: expect.any(String),
          minPrice: expect.any(Number)
        })
      ])
    })

    const adminBookingsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/campsites/bookings?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(adminBookingsResponse.statusCode).toBe(200)
    const adminBookingsPayload = adminBookingsResponse.json()
    expect(adminBookingsPayload.code).toBe(0)
    expect(adminBookingsPayload.message).toBe('success')
    expect(adminBookingsPayload.data.pagination).toEqual(expect.any(Object))

    const pendingBooking = adminBookingsPayload.data.bookings.find(
      (item: { orderNo: string }) => item.orderNo === bookingNo
    )

    expect(pendingBooking).toMatchObject({
      orderNo: bookingNo,
      status: 'pending_payment',
      contactName: CANCELLED_CONTACT_NAME
    })

    const cancelBookingResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/campsites/bookings/${bookingNo}/cancel`,
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        reason: 'contract cancel'
      }
    })

    expect(cancelBookingResponse.statusCode).toBe(200)
    expect(cancelBookingResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        success: true,
        orderNo: bookingNo,
        status: 'cancelled'
      }
    })

    const adminCancelledBookingsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/campsites/bookings?status=cancelled&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(adminCancelledBookingsResponse.statusCode).toBe(200)
    const adminCancelledBookingsPayload = adminCancelledBookingsResponse.json()
    expect(adminCancelledBookingsPayload.code).toBe(0)
    expect(adminCancelledBookingsPayload.message).toBe('success')
    expect(adminCancelledBookingsPayload.data.pagination).toEqual(expect.any(Object))

    const cancelledBooking = adminCancelledBookingsPayload.data.bookings.find(
      (item: { orderNo: string }) => item.orderNo === bookingNo
    )

    expect(cancelledBooking).toMatchObject({
      orderNo: bookingNo,
      status: 'cancelled',
      statusText: expect.any(String),
      paymentStatus: 'unpaid',
      contactName: CANCELLED_CONTACT_NAME
    })
  })
})
