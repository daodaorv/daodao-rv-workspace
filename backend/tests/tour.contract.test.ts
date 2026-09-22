import { spawnSync } from 'node:child_process'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''

const DEFAULT_CUSTOMER_BALANCE = 500_000
const TOUR_TEST_BALANCE = 2_000_000
const CONTACT_PHONE = '13800000000'
const PAID_CONTACT_NAME = 'tour-paid-contact'
const CANCELLED_CONTACT_NAME = 'tour-cancelled-contact'
const EMERGENCY_CONTACT = 'tour-emergency-contact'
const INSURANCE_PLAN_ID = 'standard'
const INSURANCE_PLAN_NAME = '高原安心险'
const ADDITIONAL_SERVICE_ID = 'equipment_pack'
const ADDITIONAL_SERVICE_NAME = '随车装备包'

function reseedDatabase() {
  const command = process.platform === 'win32' ? 'cmd.exe' : 'npm'
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', 'npm run prisma:seed'] : ['run', 'prisma:seed']
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: 'inherit',
    env: process.env
  })

  if (result.error) {
    throw result.error
  }

  if (typeof result.status === 'number' && result.status !== 0) {
    throw new Error(`prisma:seed failed with status ${result.status}`)
  }
}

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

async function cleanupTourArtifacts() {
  await prisma.$executeRawUnsafe('DELETE FROM "TourBookingPayment"').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "TourBooking"').catch(() => undefined)
}

async function resetCustomerBalance(balance = TOUR_TEST_BALANCE) {
  await prisma.account.update({
    where: { phone: CONTACT_PHONE },
    data: {
      balance,
      status: 'active',
      riskLevel: 'normal',
      riskTags: [],
      riskRemark: null,
      riskUpdatedAt: null,
      riskUpdatedById: null
    }
  })
}

async function fetchFirstTourBatch() {
  const listResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/tours?page=1&pageSize=10'
  })

  expect(listResponse.statusCode).toBe(200)
  const listPayload = listResponse.json()
  expect(listPayload.code).toBe(0)

  const tourId = listPayload.data.list[0]?.id as string | undefined
  expect(tourId).toBeTruthy()

  const detailResponse = await app.inject({
    method: 'GET',
    url: `/api/v1/tours/${tourId}`
  })

  expect(detailResponse.statusCode).toBe(200)
  const detailPayload = detailResponse.json()
  expect(detailPayload.code).toBe(0)

  const batchId = detailPayload.data.batches[0]?.id as string | undefined
  expect(batchId).toBeTruthy()

  return {
    tourId: tourId as string,
    batchId: batchId as string
  }
}

beforeAll(async () => {
  reseedDatabase()
  app = await createApp()
  await app.ready()
  customerToken = await login(CONTACT_PHONE)
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupTourArtifacts()
  await resetCustomerBalance()
})

afterAll(async () => {
  await cleanupTourArtifacts()
  await resetCustomerBalance(DEFAULT_CUSTOMER_BALANCE)
  await app.close()
})

describe('tour contract', () => {

  it.each([true, false])('freezes supplier costs for wallet payments (initial cost: %s)', async hasInitialCost => {

    const { tourId, batchId } = await fetchFirstTourBatch()
    const resourceId = tourId
    const bookingPayload = { tourId, batchId, adults: 1, children: 0,
      contactName: 'supplier-wallet-contract', contactPhone: CONTACT_PHONE,
      idCard: '330102199001011234', emergencyContact: EMERGENCY_CONTACT,
      emergencyPhone: '13900000000' }

    const supplierId = `wallet-tour-${crypto.randomUUID()}`
    const headers = { authorization: `Bearer ${customerToken}` }
    try {
      await prisma.cooperationPartner.create({ data: { id: supplierId, partnerNo: supplierId,
        name: '底价测试', entityType: 'company', entityName: '底价测试', contactName: '测试', contactPhone: 'test',
        status: 'active', createdById: 'test', updatedById: 'test', roles: { create: { role: 'supplier' } } } })
      await prisma.cooperationResourceBinding.create({ data: {
        partnerId: supplierId, resourceType: 'tour', resourceId, relationRole: 'supplier'
      } })
      if (hasInitialCost) {
        await prisma.supplierCostRule.create({ data: {
          resourceType: 'tour', resourceId, supplierId, feeType: 'wallet_test_cost',
          quotedCents: 10000, createdById: 'contract-test'
        } })
      }
      const created = await app.inject({
        method: 'POST', url: '/api/v1/tours/bookings', headers, payload: bookingPayload
      })
      expect(created.statusCode).toBe(200)
      const { orderNo, orderId, totalPrice, actualPrice } = created.json().data
      const frozen = await prisma.tourBooking.findUniqueOrThrow({ where: { id: orderId } })
      const snapshot = frozen.supplierCostSnapshot as Array<{ supplierId: string; quotedCents: number }>
      expect(snapshot.filter(row => row.supplierId === supplierId)).toEqual(
        hasInitialCost ? [expect.objectContaining({ supplierId, quotedCents: 10000 })] : []
      )
      await prisma.supplierCostRule.upsert({
        where: { resourceType_resourceId_supplierId_feeType: {
          resourceType: 'tour', resourceId, supplierId, feeType: 'wallet_test_cost'
        } },
        create: { resourceType: 'tour', resourceId, supplierId, feeType: 'wallet_test_cost',
          quotedCents: 25000, createdById: 'contract-test' },
        update: { quotedCents: 25000, version: 2 }
      })
      await prisma.cooperationPartnerRole.updateMany({ where: { partnerId: supplierId }, data: { status: 'inactive' } })
      const blocked = await app.inject({ method: 'POST', url: '/api/v1/tours/bookings', headers, payload: bookingPayload })
      expect(blocked.statusCode).toBe(400)
      expect(blocked.body).toContain('产品合作配置已失效')
      expect(blocked.body).not.toContain(supplierId)
      const pay = () => app.inject({
        method: 'POST', url: `/api/v1/tours/bookings/${orderNo}/payments`,
        headers, payload: { paymentMethod: 'balance', amount: actualPrice ?? totalPrice }
      })
      const paid = await pay()
      expect(paid.statusCode).toBe(200)
      expect(paid.json().data.status).toBe('success')
      await pay()
      const rows = await prisma.supplierSettlement.findMany({ where: {
        subjectId: supplierId, sourceType: 'tour', sourceNo: orderNo
      } })
      expect(rows).toHaveLength(hasInitialCost ? 1 : 0)
      if (hasInitialCost) expect(rows[0]).toMatchObject({
        quotedCents: 10000, approvedCents: 10000, paidCents: 0,
        privateCostSnapshot: expect.objectContaining({ ruleVersion: 1 })
      })
      expect(await prisma.tourBookingPayment.count({
        where: { bookingId: orderId, status: 'success' }
      })).toBe(1)
      const visible = await app.inject({
        method: 'GET', url: `/api/v1/tours/bookings/${orderNo}`, headers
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

  it('blocks tour booking creation for blocked risk accounts before booking side effects', async () => {
    const { tourId, batchId } = await fetchFirstTourBatch()
    const customer = await prisma.account.update({
      where: { phone: CONTACT_PHONE },
      data: {
        riskLevel: 'blocked',
        riskTags: ['blacklist'],
        riskRemark: '旅游报名风控拦截',
        riskUpdatedAt: new Date()
      },
      select: {
        id: true
      }
    })

    const createBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/tours/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        tourId,
        batchId,
        adults: 2,
        children: 1,
        contactName: PAID_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        idCard: '330102199001011234',
        emergencyContact: EMERGENCY_CONTACT,
        emergencyPhone: '13900000000',
        remark: 'backend tour blocked risk booking'
      }
    })

    expect(createBookingResponse.statusCode).toBe(403)
    expect(createBookingResponse.json()).toMatchObject({
      code: 403,
      message: '账号已被限制下单，请联系客服处理',
      data: null
    })

    await expect(prisma.tourBooking.count({ where: { accountId: customer.id } })).resolves.toBe(0)
  })

  it('lists tours, checks availability, creates a booking, pays and queries it', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/tours?page=1&pageSize=10'
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            title: expect.any(String),
            days: expect.any(Number),
            price: expect.any(Number),
            status: expect.any(String),
            available: expect.any(Number)
          })
        ]),
        page: 1,
        pageSize: 10,
        total: expect.any(Number),
        hasMore: expect.any(Boolean)
      }
    })

    const tourId = listResponse.json().data.list[0].id as string

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/tours/${tourId}`
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: tourId,
        title: expect.any(String),
        destination: expect.any(String),
        pricePerPerson: expect.any(Number),
        childPrice: expect.any(Number),
        announcement: expect.any(String),
        batches: expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            departureDate: expect.any(String),
            status: expect.any(String),
            currentPeople: expect.any(Number),
            maxPeople: expect.any(Number)
          })
        ]),
        itinerary: expect.any(Array),
        priceIncludes: expect.any(Array),
        priceExcludes: expect.any(Array),
        bookingNotices: expect.any(Array),
        cancellationPolicy: expect.any(Array)
      }
    })

    const batchId = detailResponse.json().data.batches[0].id as string

    const batchListResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/tours/${tourId}/batches`
    })

    expect(batchListResponse.statusCode).toBe(200)
    expect(batchListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: batchId,
          departureDate: expect.any(String),
          status: expect.any(String),
          currentPeople: expect.any(Number),
          maxPeople: expect.any(Number)
        })
      ])
    })

    const priceResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/tours/calculate-price',
      payload: {
        tourId,
        batchId,
        adults: 2,
        children: 1,
        insurancePlanId: INSURANCE_PLAN_ID,
        insurancePlanName: INSURANCE_PLAN_NAME,
        additionalServices: [
          {
            id: ADDITIONAL_SERVICE_ID,
            name: ADDITIONAL_SERVICE_NAME,
            quantity: 1,
            perPerson: false,
            price: 168
          }
        ]
      }
    })

    expect(priceResponse.statusCode).toBe(200)
    expect(priceResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        adultFee: expect.any(Number),
        childFee: expect.any(Number),
        insuranceFee: expect.any(Number),
        servicesFee: 168,
        totalPrice: expect.any(Number),
        breakdown: expect.arrayContaining([
          expect.objectContaining({
            name: '成人费用',
            amount: expect.any(Number),
            description: expect.any(String)
          }),
          expect.objectContaining({
            name: '儿童费用',
            amount: expect.any(Number),
            description: expect.any(String)
          }),
          expect.objectContaining({
            name: `保险费用 - ${INSURANCE_PLAN_NAME}`,
            amount: 360,
            description: expect.any(String)
          }),
          expect.objectContaining({
            name: `附加服务 - ${ADDITIONAL_SERVICE_NAME}`,
            amount: 168,
            description: '按单，数量 1'
          })
        ])
      }
    })

    const availabilityResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/tours/check-availability',
      payload: {
        tourId,
        batchId,
        people: 3
      }
    })

    expect(availabilityResponse.statusCode).toBe(200)
    expect(availabilityResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        available: expect.any(Boolean),
        remainingSeats: expect.any(Number),
        message: expect.stringContaining('名额')
      }
    })

    const createBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/tours/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        tourId,
        batchId,
        adults: 2,
        children: 1,
        contactName: PAID_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        idCard: '330102199001011234',
        emergencyContact: EMERGENCY_CONTACT,
        emergencyPhone: '13900000000',
        remark: 'backend tour contract booking',
        insurancePlanId: INSURANCE_PLAN_ID,
        insurancePlanName: INSURANCE_PLAN_NAME,
        additionalServices: [
          {
            id: ADDITIONAL_SERVICE_ID,
            name: ADDITIONAL_SERVICE_NAME,
            quantity: 1,
            perPerson: false,
            price: 168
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

    const bookingDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/tours/bookings/${bookingNo}`,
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
        orderType: 'tour',
        status: 'pending_payment',
        statusText: '待支付',
        batchStatus: expect.any(String),
        batchStatusText: '招募中',
        adults: 2,
        children: 1,
        guests: 3,
        contactName: PAID_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        tour: {
          id: tourId
        },
        batch: {
          id: batchId
        },
        insurancePlan: {
          id: INSURANCE_PLAN_ID,
          name: INSURANCE_PLAN_NAME,
          fee: 360
        },
        insurancePlanId: INSURANCE_PLAN_ID,
        insurancePlanName: INSURANCE_PLAN_NAME,
        additionalServices: [
          {
            id: ADDITIONAL_SERVICE_ID,
            name: ADDITIONAL_SERVICE_NAME,
            quantity: 1,
            perPerson: false,
            price: 168,
            totalPrice: 168
          }
        ],
        totalPrice,
        actualPrice: totalPrice,
        tourFeeDetails: {
          adultFee: expect.any(Number),
          childFee: expect.any(Number),
          insuranceFee: 360,
          servicesFee: 168,
          couponDiscount: 0
        }
      }
    })

    const createPaymentResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/tours/bookings/${bookingNo}/payments`,
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        paymentMethod: 'balance',
        amount: totalPrice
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
      url: `/api/v1/tours/payments/${paymentNo}/status`,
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
      url: `/api/v1/tours/bookings/${bookingNo}`,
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
      url: `/api/admin/v1/tours/bookings?status=paid&tourId=${tourId}&page=1&pageSize=20`,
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
      batchStatus: expect.any(String),
      batchStatusText: expect.any(String),
      tourId,
      tourTitle: expect.any(String),
      contactName: PAID_CONTACT_NAME,
      contactPhone: CONTACT_PHONE,
      paymentStatus: 'success',
      paymentMethod: 'balance'
    })
    expect(paidBooking).toMatchObject({
      insurancePlan: {
        id: INSURANCE_PLAN_ID,
        name: INSURANCE_PLAN_NAME,
        fee: 360
      },
      insurancePlanId: INSURANCE_PLAN_ID,
      insurancePlanName: INSURANCE_PLAN_NAME,
      additionalServices: [
        {
          id: ADDITIONAL_SERVICE_ID,
          name: ADDITIONAL_SERVICE_NAME,
          quantity: 1,
          perPerson: false,
          price: 168,
          totalPrice: 168
        }
      ],
      insuranceFee: 360,
      servicesFee: 168,
      couponDiscount: 0
    })
  })

  it('lists admin tour resources and allows cancelling an unpaid booking', async () => {
    const { tourId, batchId } = await fetchFirstTourBatch()

    const createBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/tours/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        tourId,
        batchId,
        adults: 1,
        children: 0,
        contactName: CANCELLED_CONTACT_NAME,
        contactPhone: CONTACT_PHONE,
        idCard: '330102199001011234',
        emergencyContact: EMERGENCY_CONTACT,
        emergencyPhone: '13900000000',
        remark: 'backend tour admin list booking'
      }
    })

    expect(createBookingResponse.statusCode).toBe(200)
    const bookingNo = createBookingResponse.json().data.orderNo as string

    const adminToursResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/tours',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(adminToursResponse.statusCode).toBe(200)
    expect(adminToursResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: tourId,
          title: expect.any(String),
          destination: expect.any(String),
          minPrice: expect.any(Number)
        })
      ])
    })

    const adminBookingsResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/tours/bookings?status=pending_payment&tourId=${tourId}&page=1&pageSize=20`,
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
      statusText: expect.any(String),
      batchStatus: expect.any(String),
      batchStatusText: expect.any(String),
      tourId,
      contactName: CANCELLED_CONTACT_NAME,
      contactPhone: CONTACT_PHONE,
      paymentStatus: 'unpaid'
    })

    const cancelBookingResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/tours/bookings/${bookingNo}/cancel`,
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
      url: `/api/admin/v1/tours/bookings?status=cancelled&tourId=${tourId}&page=1&pageSize=20`,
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
      batchStatus: expect.any(String),
      batchStatusText: expect.any(String),
      tourId,
      tourTitle: expect.any(String),
      contactName: CANCELLED_CONTACT_NAME,
      contactPhone: CONTACT_PHONE,
      paymentStatus: 'unpaid'
    })
  })
})
