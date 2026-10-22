import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''

const TOUR_ID = 'tour_001'
const BATCH_ID = 'tour_batch_001'
const REFUND_BOOKING_ORDER_NO = 'TOADMINREFUND001'
const REFUND_PAYMENT_NO = 'TPADMINREFUND001'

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

async function resetTourFixture() {
  await cleanupAdminTourOperationArtifacts()

  await prisma.tour.update({
    where: { id: TOUR_ID },
    data: {
      supplierType: 'direct',
      supplierName: '道道自营旅行产品中心',
      supplierContactName: '线路产品经理',
      supplierContactPhone: '13888880002',
      supplierProductName: '稻城亚丁房车深度游',
      supplierProductCode: 'TOUR-DCYD-7D',
      title: 'Daocheng Yading RV Deep Tour',
      coverImage: 'https://example.com/tour/daocheng-cover.jpg',
      images: [
        'https://example.com/tour/daocheng-cover.jpg',
        'https://example.com/tour/daocheng-gallery-1.jpg',
        'https://example.com/tour/daocheng-gallery-2.jpg'
      ],
      tags: ['highland-view', 'photography', 'tibetan-culture'],
      days: 7,
      minPeople: 5,
      maxPeople: 12,
      destination: 'Sichuan / Daocheng Yading',
      pricePerPerson: 4980_00,
      childPrice: 2490_00,
      isHot: true,
      announcement: 'Peak season from June to August. Prepare warm layers and altitude medicine in advance.',
      itinerary: [
        {
          title: 'Chengdu Assembly',
          content: 'Meet in Chengdu, collect the trip kit, and join the route briefing before hotel check-in.',
          highlights: ['team-briefing', 'equipment-check']
        }
      ],
      priceIncludes: ['rv-usage', '6-night-stay', 'tour-leader', 'first-ticket'],
      priceExcludes: ['round-trip-flight', 'lunch-and-dinner', 'personal-expense'],
      bookingNotices: [
        'This route departs after the minimum group size is reached.',
        'Highland travel requires self-assessment and basic altitude preparation.'
      ],
      cancellationPolicy: [
        {
          condition: 'Cancel 7+ days before departure',
          result: 'Full refund'
        },
        {
          condition: 'Cancel within 72 hours',
          result: '30 percent charge'
        }
      ],
      sort: 1,
      status: 'active'
    }
  })

  await prisma.tourBatch.update({
    where: { id: BATCH_ID },
    data: {
      departureDate: new Date('2026-06-18T09:00:00.000Z'),
      status: 'recruiting',
      currentPeople: 6,
      maxPeople: 12
    }
  })
}

async function cleanupAdminTourOperationArtifacts() {
  await prisma.adminAuditLog.deleteMany({ where: { module: 'tour' } }).catch(() => undefined)
  await prisma
    .$executeRawUnsafe(`DELETE FROM \`TourBookingRefund\` WHERE \`orderNo\` = '${REFUND_BOOKING_ORDER_NO}'`)
    .catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`TourBatchCalendar\` WHERE \`batchId\` = '${BATCH_ID}'`).catch(() => undefined)
  await prisma.tourBookingPayment.deleteMany({ where: { orderNo: REFUND_BOOKING_ORDER_NO } }).catch(() => undefined)
  await prisma.tourBooking.deleteMany({ where: { orderNo: REFUND_BOOKING_ORDER_NO } }).catch(() => undefined)
}

async function seedPaidTourBooking() {
  await cleanupAdminTourOperationArtifacts()
  const customer = await prisma.account.findFirstOrThrow({
    where: { userType: 'customer' },
    select: { id: true }
  })

  const booking = await prisma.tourBooking.create({
    data: {
      orderNo: REFUND_BOOKING_ORDER_NO,
      tourId: TOUR_ID,
      batchId: BATCH_ID,
      accountId: customer.id,
      adults: 2,
      children: 1,
      guests: 3,
      contactName: '旅游退款测试用户',
      contactPhone: '13800000000',
      idCard: '330102199001011234',
      emergencyContact: '紧急联系人',
      emergencyPhone: '13900000001',
      remark: 'DDR-37 admin tour refund fixture',
      additionalServices: [],
      adultFee: 9960_00,
      childFee: 2490_00,
      totalAmount: 12450_00,
      actualAmount: 12450_00,
      status: 'paid',
      paymentDeadline: new Date('2026-06-01T10:00:00.000Z')
    }
  })

  await prisma.tourBookingPayment.create({
    data: {
      paymentNo: REFUND_PAYMENT_NO,
      bookingId: booking.id,
      orderNo: booking.orderNo,
      paymentMethod: 'balance',
      amount: booking.actualAmount,
      status: 'success',
      paidAt: new Date('2026-06-01T09:30:00.000Z')
    }
  })

  return booking
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await resetTourFixture()
})

afterEach(async () => {
  await resetTourFixture()
})

afterAll(async () => {
  await resetTourFixture()
  await app.close()
})

describe('admin tours contract', () => {
  it('rejects video uploads to tour image fields before OSS persistence', async () => {
    const response = await app.inject({
      method: 'POST', url: `/api/admin/v1/tours/${TOUR_ID}/images/upload`,
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'multipart/form-data; boundary=media-test' },
      payload: Buffer.concat([Buffer.from('--media-test\r\nContent-Disposition: form-data; name="file"; filename="video.mp4"\r\nContent-Type: video/mp4\r\n\r\n'), Buffer.from([0,0,0,20,102,116,121,112]), Buffer.from('\r\n--media-test--\r\n')])
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().message).toContain('仅支持图片')
  })
  it('lists tour resources with route and batch summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/tours?status=all&keyword=Daocheng',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: TOUR_ID,
          title: 'Daocheng Yading RV Deep Tour',
          supplierType: 'direct',
          supplierName: '道道自营旅行产品中心',
          supplierProductName: '稻城亚丁房车深度游',
          destination: 'Sichuan / Daocheng Yading',
          minPrice: 4980,
          childPrice: 2490,
          status: 'active',
          batchCount: expect.any(Number),
          activeBatchCount: expect.any(Number),
          bookingCount: expect.any(Number)
        })
      ])
    })
  })

  it('returns tour detail and updates route configuration', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/tours/${TOUR_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        supplierType: 'direct',
        supplierName: '道道自营旅行产品中心',
        supplierContactName: '线路产品经理',
        supplierContactPhone: '13888880002',
        supplierProductName: '稻城亚丁房车深度游',
        supplierProductCode: 'TOUR-DCYD-7D',
        pricePerPerson: 4980,
        tags: expect.arrayContaining(['highland-view']),
        priceIncludes: expect.arrayContaining(['rv-usage']),
        cancellationPolicy: expect.arrayContaining([
          expect.objectContaining({
            condition: 'Cancel 7+ days before departure'
          })
        ]),
        batches: expect.arrayContaining([
          expect.objectContaining({
            id: BATCH_ID,
            currentPeople: 6,
            maxPeople: 12
          })
        ])
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/${TOUR_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        supplierType: 'agency',
        supplierName: '稻城文旅地接社',
        supplierContactName: '李线路',
        supplierContactPhone: '13900004567',
        supplierProductName: '高原摄影房车拼团',
        supplierProductCode: 'TOUR-DCYD-PHOTO',
        pricePerPerson: 5199,
        childPrice: 2599,
        minPeople: 4,
        maxPeople: 11,
        isHot: false,
        status: 'inactive',
        announcement: 'Admin updated tour announcement',
        tags: ['admin-tour', 'photography'],
        priceIncludes: ['updated include'],
        priceExcludes: ['updated exclude'],
        bookingNotices: ['updated booking notice'],
        cancellationPolicy: [{ condition: 'Before departure 24h', result: 'Manual refund review' }]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        supplierType: 'agency',
        supplierName: '稻城文旅地接社',
        supplierContactName: '李线路',
        supplierContactPhone: '13900004567',
        supplierProductName: '高原摄影房车拼团',
        supplierProductCode: 'TOUR-DCYD-PHOTO',
        pricePerPerson: 5199,
        childPrice: 2599,
        minPeople: 4,
        maxPeople: 11,
        isHot: false,
        status: 'inactive',
        announcement: 'Admin updated tour announcement',
        tags: ['admin-tour', 'photography'],
        priceIncludes: ['updated include'],
        priceExcludes: ['updated exclude'],
        bookingNotices: ['updated booking notice'],
        cancellationPolicy: [{ condition: 'Before departure 24h', result: 'Manual refund review' }]
      }
    })
  })

  it('updates tour batch status and capacity with current people guard', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/batches/${BATCH_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        departureDate: '2026-06-19',
        status: 'confirmed',
        maxPeople: 13
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        batches: expect.arrayContaining([
          expect.objectContaining({
            id: BATCH_ID,
            departureDate: '2026-06-19',
            status: 'confirmed',
            currentPeople: 6,
            maxPeople: 13
          })
        ])
      }
    })

    const invalidResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/batches/${BATCH_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        maxPeople: 5
      }
    })

    expect(invalidResponse.statusCode).toBe(400)
    expect(invalidResponse.json()).toMatchObject({
      code: 400,
      message: 'maxPeople cannot be lower than currentPeople'
    })
  })
  it('adds, reorders and deletes tour images without deleting the cover image', async () => {
    const newImage = 'https://example.com/tour/admin-gallery-new.jpg'
    const coverImage = 'https://example.com/tour/daocheng-cover.jpg'
    const firstGalleryImage = 'https://example.com/tour/daocheng-gallery-1.jpg'
    const secondGalleryImage = 'https://example.com/tour/daocheng-gallery-2.jpg'

    const addResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/tours/${TOUR_ID}/images`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        url: newImage,
        sort: 1
      }
    })

    expect(addResponse.statusCode).toBe(200)
    expect(addResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        images: [coverImage, newImage, firstGalleryImage, secondGalleryImage]
      }
    })

    const reorderResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/${TOUR_ID}/images/order`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        images: [coverImage, secondGalleryImage, newImage, firstGalleryImage]
      }
    })

    expect(reorderResponse.statusCode).toBe(200)
    expect(reorderResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        images: [coverImage, secondGalleryImage, newImage, firstGalleryImage]
      }
    })

    const deleteCoverResponse = await app.inject({
      method: 'DELETE',
      url: `/api/admin/v1/tours/${TOUR_ID}/images`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { url: coverImage }
    })

    expect(deleteCoverResponse.statusCode).toBe(409)
    expect(deleteCoverResponse.json()).toMatchObject({
      code: 409,
      message: '封面图不能直接删除，请先更换封面图'
    })

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/admin/v1/tours/${TOUR_ID}/images`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { url: newImage }
    })

    expect(deleteResponse.statusCode).toBe(200)
    expect(deleteResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        images: [coverImage, secondGalleryImage, firstGalleryImage]
      }
    })

    await expect(prisma.adminAuditLog.findMany({
      where: {
        module: 'tour',
        targetId: TOUR_ID,
        action: { in: ['tour.images.add', 'tour.images.order', 'tour.images.delete'] }
      },
      orderBy: { createdAt: 'asc' }
    })).resolves.toEqual([
      expect.objectContaining({ action: 'tour.images.add', targetType: 'tour', reason: newImage }),
      expect.objectContaining({ action: 'tour.images.order', targetType: 'tour' }),
      expect.objectContaining({ action: 'tour.images.delete', targetType: 'tour', reason: newImage })
    ])
  })

  it('maintains tour batch calendar price and stock with current people guard', async () => {
    const updateResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/tours/batches/${BATCH_ID}/calendar`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        items: [
          { date: '2026-06-18', adultPrice: 5299, childPrice: 2699, stock: 8, status: 'available' },
          { date: '2026-06-19', adultPrice: 5399, childPrice: 2799, stock: 6, status: 'closed', remark: '当地活动管制' }
        ]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        batchId: BATCH_ID,
        currentPeople: 6,
        items: [
          expect.objectContaining({ date: '2026-06-18', adultPrice: 5299, childPrice: 2699, stock: 8, status: 'available' }),
          expect.objectContaining({ date: '2026-06-19', adultPrice: 5399, childPrice: 2799, stock: 6, status: 'closed', remark: '当地活动管制' })
        ]
      }
    })

    const invalidResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/tours/batches/${BATCH_ID}/calendar`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        items: [{ date: '2026-06-20', adultPrice: 5199, childPrice: 2599, stock: 5, status: 'available' }]
      }
    })

    expect(invalidResponse.statusCode).toBe(400)
    expect(invalidResponse.json()).toMatchObject({
      code: 400,
      message: '库存不能低于当前已报名人数'
    })

    await expect(prisma.adminAuditLog.findFirst({
      where: { module: 'tour', action: 'tour.calendar.update', targetType: 'tour_batch', targetId: BATCH_ID }
    })).resolves.toMatchObject({
      module: 'tour',
      action: 'tour.calendar.update',
      targetType: 'tour_batch',
      targetId: BATCH_ID
    })
  })

  it('creates and reviews tour booking refunds for paid orders', async () => {
    await seedPaidTourBooking()

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/tours/bookings/${REFUND_BOOKING_ORDER_NO}/refunds`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        amount: 500,
        reason: '游客行程变更申请退款'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        refundNo: expect.stringMatching(/^TR/),
        orderNo: REFUND_BOOKING_ORDER_NO,
        paymentNo: REFUND_PAYMENT_NO,
        amount: 500,
        status: 'pending',
        reason: '游客行程变更申请退款'
      }
    })

    const refundNo = createResponse.json().data.refundNo as string
    const rejectResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/refunds/${refundNo}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'reject',
        remark: '已过无损取消时限'
      }
    })

    expect(rejectResponse.statusCode).toBe(200)
    expect(rejectResponse.json()).toMatchObject({
      code: 0,
      data: {
        refundNo,
        status: 'rejected',
        reviewRemark: '已过无损取消时限',
        reviewedAt: expect.any(String)
      }
    })

    await expect(prisma.adminAuditLog.findMany({
      where: {
        module: 'tour',
        targetId: refundNo,
        action: { in: ['tour.refund.create', 'tour.refund.review'] }
      },
      orderBy: { createdAt: 'asc' }
    })).resolves.toEqual([
      expect.objectContaining({ action: 'tour.refund.create', targetType: 'tour_refund', reason: '游客行程变更申请退款' }),
      expect.objectContaining({ action: 'tour.refund.review', targetType: 'tour_refund', reason: '已过无损取消时限' })
    ])

    const duplicateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/refunds/${refundNo}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'approve',
        remark: '重复审核'
      }
    })

    expect(duplicateResponse.statusCode).toBe(409)
    expect(duplicateResponse.json()).toMatchObject({
      code: 409,
      message: '退款申请已审核，不能重复处理'
    })
  })
})
