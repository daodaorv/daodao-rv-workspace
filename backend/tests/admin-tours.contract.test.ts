import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyWalletTourBookingPayment } from '../src/services/wallet-service.js'
import { creditWalletFunding, FUNDING_TYPES } from '../src/services/wallet-funding-service.js'
import { createFinancialPosting } from '../src/services/financial-posting-service.js'
import * as gateway from '../src/services/online-payment-gateway.js'
import { settleTourRefund } from '../src/services/tour-refund-service.js'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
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
  const customer = await prisma.account.findUniqueOrThrow({
    where: { phone: '13800000000' },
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
  await assertIsolatedContractApp(app)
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
  const accounts = await prisma.account.findMany({ where: { phone: { in: ['13890008761', '13890008762', '13890008763', '13890008764'] } }, select: { id: true } })
  const accountId = { in: accounts.map(row => row.id) }
  await prisma.inviteRewardRecovery.deleteMany({ where: { rewardLedger: { invitedAccountId: accountId } } })
  await prisma.inviteRewardLedger.deleteMany({ where: { invitedAccountId: accountId } })
  await prisma.financialPostingLedger.deleteMany({ where: { accountId } })
  await prisma.walletTransaction.deleteMany({ where: { accountId } })
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId } })
  await prisma.account.deleteMany({ where: { id: accountId } })
  await app.close()
})

describe('admin tours contract', () => {
  it('微信旅游目录按平台员工实时权限读取，撤权后旧凭证不能维护团期', async () => {
    const role = { id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const staff = await prisma.account.create({ data: { phone: '13908664398', nickname: '旅游测试', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', staffScope: 'headquarters', roles: [role] } })
    try {
      const token = await login(staff.phone)
      const headers = { authorization: 'Bearer ' + token }
      const setAccess = async (enabled: boolean) => {
        await prisma.account.update({ where: { id: staff.id }, data: { roles: enabled ? [role] : [] } })
      }
      await setAccess(false)
      for (const path of ['/v1/tours?status=all', '/v1/tours/' + TOUR_ID]) {
        expect((await app.inject({ url: '/api/ops' + path, headers })).statusCode).toBe(403)
      }
      await setAccess(true)
      for (const path of ['/v1/tours?status=all', '/v1/tours/' + TOUR_ID, '/v1/tours/bookings']) {
        const pc = await app.inject({ url: '/api/admin' + path, headers: { authorization: 'Bearer ' + adminToken } })
        const mobile = await app.inject({ url: '/api/ops' + path, headers })
        expect(pc.statusCode).toBe(200)
        expect(mobile.statusCode, mobile.body).toBe(200)
        expect(mobile.json().data).toEqual(pc.json().data)
      }
      const booking = await seedPaidTourBooking()
      const readState = async () => ({
        booking: await prisma.tourBooking.findUniqueOrThrow({ where: { id: booking.id } }),
        refunds: await prisma.tourBookingRefund.findMany({ where: { bookingId: booking.id } }),
        calendar: await prisma.tourBatchCalendar.findMany({ where: { batchId: BATCH_ID }, orderBy: { date: 'asc' } }),
        audits: await prisma.adminAuditLog.count({ where: { actorId: staff.id } })
      })
      const checkDenied = async (request: () => PromiseLike<{ statusCode: number }>) => {
        await setAccess(false)
        const before = await readState()
        expect((await request()).statusCode).toBe(403)
        expect(await readState()).toEqual(before)
        await setAccess(true)
      }
      const requestRefund = () => app.inject({ method: 'POST', url: '/api/ops/v1/tours/bookings/' + REFUND_BOOKING_ORDER_NO + '/refunds', headers, payload: { amount: 1, reason: '测试原付款凭证', requestKey: 'ops-tour-refund-1' } })
      await checkDenied(requestRefund)
      const create = await requestRefund()
      expect(create.statusCode).toBe(200)
      expect((await readState()).refunds).toMatchObject([{ refundNo: create.json().data.refundNo, status: 'pending' }])
      const refundUrl = '/api/ops/v1/tours/refunds/' + create.json().data.refundNo + '/review'
      const missingProof = await app.inject({ method: 'PATCH', url: refundUrl, headers, payload: { action: 'approve' } })
      expect(missingProof.statusCode).toBe(409)
      expect(missingProof.json().message).toContain('原钱包扣款')
      const publicDetail = '/api/v1/tours/bookings/' + REFUND_BOOKING_ORDER_NO
      expect((await app.inject({ url: publicDetail, headers })).statusCode).toBe(404)
      const ownerToken = await login('13800000000')
      const own = await app.inject({ url: publicDetail, headers: { authorization: 'Bearer ' + ownerToken } })
      expect(own.statusCode, own.body).toBe(200)
      expect(own.json().data.refunds).toMatchObject([{ refundNo: create.json().data.refundNo, amount: 1, statusText: '待审核' }])
      const batchUrl = '/api/ops/v1/tours/batches/' + BATCH_ID
      const saveCalendar = () => app.inject({ method: 'PUT', url: batchUrl + '/calendar', headers, payload: { items: [{ date: '2026-12-01', adultPrice: 99, childPrice: 45, stock: 10 }] } })
      await checkDenied(saveCalendar)
      const calendar = await saveCalendar()
      expect(calendar.statusCode, calendar.body).toBe(200)
      const dates = await app.inject({ url: batchUrl + '/calendar?startDate=2026-12-01&endDate=2026-12-01', headers })
      expect(dates.statusCode, dates.body).toBe(200)
      const deniedCalendar = await app.inject({ url: batchUrl + '/calendar?startDate=2026-12-01&endDate=2026-12-01', headers: { authorization: 'Bearer ' + ownerToken } })
      expect(deniedCalendar.statusCode).toBe(403)
      expect(dates.json().data.items).toMatchObject([{ date: '2026-12-01', adultPrice: 99, childPrice: 45, stock: 10 }])
      expect((await app.inject({ method: 'PATCH', url: batchUrl, headers, payload: { status: 'confirmed' } })).statusCode).toBe(200)
      const advance = () => app.inject({ method: 'PATCH', url: '/api/ops/v1/tours/bookings/' + REFUND_BOOKING_ORDER_NO + '/status', headers, payload: { status: 'confirmed' } })
      await checkDenied(advance)
      const results = await Promise.all([advance(), advance()])
      expect((await readState()).booking.status).toBe('confirmed')
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
      expect(await prisma.adminAuditLog.count({ where: { action: 'tour.booking.status.update', actorId: staff.id } })).toBe(1)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject({ method: 'PATCH', url: refundUrl, headers, payload: { action: 'reject' } })).statusCode).toBe(403)
      expect((await app.inject({ url: '/api/ops/v1/tours/bookings', headers })).statusCode).toBe(403)
      expect((await app.inject({ method: 'PATCH', url: '/api/ops/v1/tours/batches/' + BATCH_ID, headers, payload: { status: 'confirmed' } })).statusCode).toBe(403)
    } finally { await prisma.account.delete({ where: { id: staff.id } }) }
  })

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

  it('微信总部员工审批旅游退款，原钱包本金按凭证退回一次', async () => {
    const booking = await seedPaidTourBooking()
    const account = await prisma.account.create({ data: { phone: '13890008764', roles: [], nickname: '微信退款游客', userType: 'customer', passwordHash: 'unused' } })
    const staff = await prisma.account.create({ data: { phone: '13908664399', nickname: '旅游审批', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', staffScope: 'headquarters', roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }] } })
    try {
      const headers = { authorization: 'Bearer ' + await login(staff.phone) }
      await prisma.$transaction(async tx => {
        await tx.tourBooking.update({ where: { id: booking.id }, data: { accountId: account.id, actualAmount: 1000 } })
        await creditWalletFunding(tx, { accountId: account.id, amount: 1000, sourceType: 'test', sourceId: account.id, fundingType: FUNDING_TYPES.PRINCIPAL, description: '测试本金' })
        const receipt = await applyWalletTourBookingPayment(tx, { accountId: account.id, bookingId: booking.id, orderNo: booking.orderNo, amount: 1000 })
        await tx.tourBookingPayment.update({ where: { paymentNo: REFUND_PAYMENT_NO }, data: { amount: 1000, paymentParams: { walletTransactionId: receipt.walletTransactionId, allocations: receipt.allocations } } })
      })
      const apply = await app.inject({ method: 'POST', url: `/api/ops/v1/tours/bookings/${booking.orderNo}/refunds`, headers, payload: { amount: 7, requestKey: 'ops-tour-wallet-review', reason: '原路退回' } })
      expect(apply.statusCode, apply.body).toBe(200)
      const { refundNo } = apply.json().data
      const review = await app.inject({ method: 'PATCH', url: `/api/ops/v1/tours/refunds/${refundNo}/review`, headers, payload: { action: 'approve' } })
      expect(review.statusCode, review.body).toBe(200)
      expect(review.json().data).toMatchObject({ refundNo, status: 'succeeded' })
      expect(await prisma.tourBookingRefund.findUniqueOrThrow({ where: { refundNo } })).toMatchObject({ bookingId: booking.id, status: 'succeeded', amount: 700 })
      expect(await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ balance: 700 })
      expect(await prisma.walletTransaction.count({ where: { accountId: account.id, relatedType: 'tour_refund' } })).toBe(1)
    } finally {
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('reserves against the successful payment, rejects differing replays and restores the original wallet lots once', async () => {
    const booking = await seedPaidTourBooking()
    const account = await prisma.account.create({ data: { phone: '13890008761', roles: [], nickname: '旅游退款核验', userType: 'customer', passwordHash: 'unused' } })
    const payment = await prisma.tourBookingPayment.findUniqueOrThrow({ where: { paymentNo: REFUND_PAYMENT_NO } })
    const lots = await prisma.$transaction(async tx => {
      await tx.tourBooking.update({ where: { id: booking.id }, data: { accountId: account.id, actualAmount: 1000 } })
      const first = await creditWalletFunding(tx, { accountId: account.id, amount: 600, sourceType: 'test', sourceId: account.id, fundingType: FUNDING_TYPES.PRINCIPAL, description: '测试本金' })
      const second = await creditWalletFunding(tx, { accountId: account.id, amount: 400, sourceType: 'test', sourceId: account.id, fundingType: FUNDING_TYPES.COMMISSION, description: '测试分润' })
      const receipt = await applyWalletTourBookingPayment(tx, { accountId: account.id, bookingId: booking.id, orderNo: booking.orderNo, amount: 1000 })
      await tx.tourBookingPayment.update({ where: { id: payment.id }, data: { amount: 1000, paymentParams: { walletTransactionId: receipt.walletTransactionId, allocations: receipt.allocations } } })
      return [first.id, second.id]
    })
    const headers = { authorization: 'Bearer ' + adminToken }
    const apply = (amount: number, requestKey: string) => app.inject({ method: 'POST', url: '/api/admin/v1/tours/bookings/' + booking.orderNo + '/refunds', headers, payload: { amount, requestKey, reason: '原路退回' } })
    const [first, next] = await Promise.all([apply(7, 'tour-replay-wallet1'), apply(7, 'tour-replay-wallet2')])
    expect([first.statusCode, next.statusCode].sort()).toEqual([200, 400])
    const key = first.statusCode === 200 ? 'tour-replay-wallet1' : 'tour-replay-wallet2'
    const refundNo = (first.statusCode === 200 ? first : next).json().data.refundNo
    expect((await apply(7, key)).json().data.refundNo).toBe(refundNo)
    expect((await apply(6, key)).statusCode).toBe(409)
    const review = () => app.inject({ method: 'PATCH', url: '/api/admin/v1/tours/refunds/' + refundNo + '/review', headers, payload: { action: 'approve' } })
    expect((await review()).json().data.status).toBe('succeeded')
    expect((await review()).json().data.status).toBe('succeeded')
    expect(await prisma.account.findUnique({ where: { id: account.id } })).toMatchObject({ balance: 700 })
    expect(await prisma.walletFundingLot.findUnique({ where: { id: lots[0] } })).toMatchObject({ remainingAmount: 600, refundableAmount: 600 })
    expect(await prisma.walletFundingLot.findUnique({ where: { id: lots[1] } })).toMatchObject({ remainingAmount: 100, withdrawableAmount: 100 })
    expect(await prisma.walletTransaction.count({ where: { accountId: account.id, relatedType: 'tour_refund' } })).toBe(1)
  })

  it('settles only a matching confirmed channel refund and handles repeated channel notifications', async () => {
    const original = await seedPaidTourBooking()
    const customer = await prisma.account.create({ data: { phone: '13890008762', roles: [], nickname: '旅游渠道退款游客', userType: 'customer', passwordHash: 'unused' } })
    const inviter = await prisma.account.create({ data: { phone: '13890008763', roles: [], nickname: '旅游邀请人', userType: 'customer', passwordHash: 'unused' } })
    const booking = await prisma.tourBooking.update({ where: { id: original.id }, data: { accountId: customer.id } })
    const ledger = await prisma.inviteRewardLedger.create({ data: { inviterAccountId: inviter.id, invitedAccountId: customer.id, rewardAmount: 10000, rewardStatus: 'granted', rewardSource: 'first_order_completed', rewardType: 'cash', orderId: booking.id, orderNo: booking.orderNo, settledAt: new Date() } })
    const payment = await prisma.tourBookingPayment.update({ where: { paymentNo: REFUND_PAYMENT_NO }, data: { paymentMethod: 'wechat', paymentParams: { mode: 'online', transactionId: 'tour-receipt-fixture' } } })
    await prisma.$transaction(tx => createFinancialPosting(tx, { postingType: 'online_payment', direction: 'inbound', amount: payment.amount, accountId: booking.accountId, orderNo: booking.orderNo, relatedType: 'tour_payment', relatedId: payment.id, channel: 'wechat', channelTransactionNo: 'tour-receipt-fixture', idempotencyKey: 'online_payment:wechat:tour-receipt-fixture', description: '隔离渠道凭证' }))
    const send = vi.spyOn(gateway, 'submitOnlineRefund').mockResolvedValue({ provider: 'wechat', channelRefundNo: 'refund-fixture', status: 'PROCESSING' })
    try {
      const headers = { authorization: 'Bearer ' + adminToken }
      const created = await app.inject({ method: 'POST', url: '/api/admin/v1/tours/bookings/' + booking.orderNo + '/refunds', headers, payload: { amount: 5, requestKey: 'tour-replay-channel', reason: '模拟渠道退款' } })
      const refundNo = created.json().data.refundNo
      const reviewed = await app.inject({ method: 'PATCH', url: '/api/admin/v1/tours/refunds/' + refundNo + '/review', headers, payload: { action: 'approve' } })
      expect(reviewed.json().data.status).toBe('processing')
      expect(await prisma.inviteRewardRecovery.count({ where: { rewardLedgerId: ledger.id } })).toBe(0)
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ refundNo, paymentNo: payment.paymentNo, amount: 500, totalAmount: payment.amount }))
      const notice = { provider: 'wechat' as const, refundNo, paymentNo: payment.paymentNo, channelRefundNo: 'refund-fixture', amount: 500, totalAmount: payment.amount, status: 'SUCCESS' as const }
      await expect(settleTourRefund({ ...notice, amount: 501 })).rejects.toThrow('不匹配')
      await expect(settleTourRefund(notice)).resolves.toMatchObject({ status: 'succeeded' })
      await expect(settleTourRefund(notice)).resolves.toMatchObject({ status: 'succeeded' })
      expect(await prisma.financialPostingLedger.count({ where: { relatedType: 'tour_refund', channelTransactionNo: 'refund-fixture' } })).toBe(1)
      expect(await prisma.inviteRewardRecovery.findMany({ where: { rewardLedgerId: ledger.id } })).toMatchObject([{ orderType: 'tour', refundReference: refundNo, refundAmountCents: 500, recoverableAmountCents: 4 }])
    } finally { send.mockRestore() }
  })

  it('creates and reviews tour booking refunds for paid orders', async () => {
    await seedPaidTourBooking()

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/tours/bookings/${REFUND_BOOKING_ORDER_NO}/refunds`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        amount: 500,
        requestKey: 'admin-tour-refund-contract',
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
