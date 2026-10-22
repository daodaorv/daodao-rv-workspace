import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''

const CAMPSITE_ID = 'campsite_001'
const SITE_TYPE_ID = 'campsite_site_001'
const REFUND_BOOKING_ORDER_NO = 'CSADMINREFUND001'
const REFUND_PAYMENT_NO = 'CPADMINREFUND001'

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

async function resetCampsiteFixture() {
  await cleanupAdminCampsiteOperationArtifacts()

  await prisma.campsite.update({
    where: { id: CAMPSITE_ID },
    data: {
      supplierType: 'direct',
      supplierName: '道道自营营地资源中心',
      supplierContactName: '营地运营经理',
      supplierContactPhone: '13888880001',
      supplierProductName: '千岛湖湖景标准营位',
      supplierProductCode: 'CAMP-QDH-STD',
      name: '千岛湖房车营地',
      type: 'lake',
      address: '浙江省杭州市淳安县千岛湖镇环湖路 88 号',
      coverImage: 'https://example.com/campsite/qiandaohu-cover.jpg',
      images: [
        'https://example.com/campsite/qiandaohu-cover.jpg',
        'https://example.com/campsite/qiandaohu-gallery-1.jpg',
        'https://example.com/campsite/qiandaohu-gallery-2.jpg'
      ],
      tags: ['湖景', '烧烤', 'WiFi'],
      minPrice: 280_00,
      isHot: true,
      announcement: '周末与节假日车位紧张，请至少提前 2 天完成预订。',
      description: '湖畔营位支持房车驻扎与轻露营休闲，适合家庭周末和两天一夜短途出游。',
      richContent:
        '<p>营地坐落于千岛湖环湖路线旁，提供湖景房车营位、公共卫浴与夜间照明。</p><p>适合家庭、情侣和好友小团体短住露营。</p>',
      features: ['湖景', '烧烤区', 'WiFi覆盖', '24小时热水'],
      facilities: [
        { name: '淋浴间', icon: 'home' },
        { name: '公共卫浴', icon: 'map-fill' },
        { name: '烧烤台', icon: 'grid-fill' },
        { name: '停车位', icon: 'car' }
      ],
      checkInNotices: [
        '入住时间 14:00 后，离店时间 12:00 前。',
        '请携带有效身份证件办理入住。',
        '营地内严禁明火，烧烤请在指定区域进行。'
      ],
      cancellationPolicy: [
        {
          condition: '入住前 3 天以上取消',
          result: '全额退款'
        },
        {
          condition: '入住前 48 小时内取消',
          result: '扣除首晚营位费'
        }
      ],
      status: 'active'
    }
  })

  await prisma.campsiteSiteType.update({
    where: { id: SITE_TYPE_ID },
    data: {
      name: '湖景标准营位',
      description: '适合小型房车或帐篷，配备基础水电。',
      area: 50,
      capacity: 4,
      price: 280_00,
      totalStock: 8,
      sort: 1,
      status: 'active'
    }
  })
}

async function cleanupAdminCampsiteOperationArtifacts() {
  await prisma.adminAuditLog.deleteMany({ where: { module: 'campsite' } }).catch(() => undefined)
  await prisma
    .$executeRawUnsafe(`DELETE FROM \`CampsiteBookingRefund\` WHERE \`orderNo\` = '${REFUND_BOOKING_ORDER_NO}'`)
    .catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`CampsiteSiteCalendar\` WHERE \`siteTypeId\` = '${SITE_TYPE_ID}'`).catch(() => undefined)
  await prisma.campsiteBookingPayment.deleteMany({ where: { orderNo: REFUND_BOOKING_ORDER_NO } }).catch(() => undefined)
  await prisma.campsiteBooking.deleteMany({ where: { orderNo: REFUND_BOOKING_ORDER_NO } }).catch(() => undefined)
}

async function seedPaidCampsiteBooking() {
  await cleanupAdminCampsiteOperationArtifacts()
  const customer = await prisma.account.findFirstOrThrow({
    where: { userType: 'customer' },
    select: { id: true }
  })

  const booking = await prisma.campsiteBooking.create({
    data: {
      orderNo: REFUND_BOOKING_ORDER_NO,
      campsiteId: CAMPSITE_ID,
      siteTypeId: SITE_TYPE_ID,
      accountId: customer.id,
      checkInDate: new Date('2026-06-08T14:00:00.000Z'),
      checkOutDate: new Date('2026-06-09T12:00:00.000Z'),
      guests: 2,
      contactName: '营地退款测试用户',
      contactPhone: '13800000000',
      remark: 'DDR-37 admin campsite refund fixture',
      additionalServices: [],
      nights: 1,
      siteFee: 280_00,
      cleaningFee: 50_00,
      totalAmount: 330_00,
      actualAmount: 330_00,
      status: 'paid',
      paymentDeadline: new Date('2026-06-01T10:00:00.000Z')
    }
  })

  await prisma.campsiteBookingPayment.create({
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
  await resetCampsiteFixture()
})

afterEach(async () => {
  await resetCampsiteFixture()
})

afterAll(async () => {
  await resetCampsiteFixture()
  await app.close()
})

describe('admin campsites contract', () => {
  it('rejects video uploads to campsite image fields before OSS persistence', async () => {
    const response = await app.inject({
      method: 'POST', url: `/api/admin/v1/campsites/${CAMPSITE_ID}/images/upload`,
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'multipart/form-data; boundary=media-test' },
      payload: Buffer.concat([Buffer.from('--media-test\r\nContent-Disposition: form-data; name="file"; filename="video.mp4"\r\nContent-Type: video/mp4\r\n\r\n'), Buffer.from([0,0,0,20,102,116,121,112]), Buffer.from('\r\n--media-test--\r\n')])
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().message).toContain('仅支持图片')
  })
  it('lists campsite resources with status and stock summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/campsites?status=all&keyword=千岛湖',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: CAMPSITE_ID,
          name: '千岛湖房车营地',
          supplierType: 'direct',
          supplierName: '道道自营营地资源中心',
          supplierProductName: '千岛湖湖景标准营位',
          minPrice: 280,
          status: 'active',
          siteTypeCount: expect.any(Number),
          totalStock: expect.any(Number),
          bookingCount: expect.any(Number)
        })
      ])
    })
  })

  it('returns campsite detail and updates profile configuration', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        supplierType: 'direct',
        supplierName: '道道自营营地资源中心',
        supplierContactName: '营地运营经理',
        supplierContactPhone: '13888880001',
        supplierProductName: '千岛湖湖景标准营位',
        supplierProductCode: 'CAMP-QDH-STD',
        minPrice: 280,
        features: expect.arrayContaining(['湖景']),
        facilities: expect.arrayContaining([expect.objectContaining({ name: '淋浴间' })]),
        siteTypes: expect.arrayContaining([expect.objectContaining({ id: SITE_TYPE_ID, price: 280 })])
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        supplierType: 'partner',
        supplierName: '千岛湖文旅合作营地',
        supplierContactName: '王营地',
        supplierContactPhone: '13900001234',
        supplierProductName: '亲子露营双车位套餐',
        supplierProductCode: 'CAMP-QDH-FAM',
        minPrice: 299,
        isHot: false,
        announcement: 'Admin updated announcement',
        tags: ['湖景', '亲子'],
        features: ['湖景', '轻露营'],
        facilities: [{ name: '补给站', icon: 'shop' }],
        checkInNotices: ['14:00 后入住'],
        cancellationPolicy: [{ condition: '入住前 24 小时取消', result: '人工审核退款' }]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        supplierType: 'partner',
        supplierName: '千岛湖文旅合作营地',
        supplierContactName: '王营地',
        supplierContactPhone: '13900001234',
        supplierProductName: '亲子露营双车位套餐',
        supplierProductCode: 'CAMP-QDH-FAM',
        minPrice: 299,
        isHot: false,
        announcement: 'Admin updated announcement',
        tags: ['湖景', '亲子'],
        features: ['湖景', '轻露营'],
        facilities: [{ name: '补给站', icon: 'shop' }],
        checkInNotices: ['14:00 后入住'],
        cancellationPolicy: [{ condition: '入住前 24 小时取消', result: '人工审核退款' }]
      }
    })
  })

  it('updates campsite site type price, stock and sale status', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/site-types/${SITE_TYPE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        price: 360,
        totalStock: 9,
        status: 'inactive'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        siteTypes: expect.arrayContaining([
          expect.objectContaining({
            id: SITE_TYPE_ID,
            price: 360,
            totalStock: 9,
            status: 'inactive'
          })
        ])
      }
    })
  })
  it('adds, reorders and deletes campsite images without deleting the cover image', async () => {
    const newImage = 'https://example.com/campsite/admin-gallery-new.jpg'
    const coverImage = 'https://example.com/campsite/qiandaohu-cover.jpg'
    const firstGalleryImage = 'https://example.com/campsite/qiandaohu-gallery-1.jpg'
    const secondGalleryImage = 'https://example.com/campsite/qiandaohu-gallery-2.jpg'

    const addResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}/images`,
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
        id: CAMPSITE_ID,
        images: [coverImage, newImage, firstGalleryImage, secondGalleryImage]
      }
    })

    const reorderResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}/images/order`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        images: [coverImage, secondGalleryImage, newImage, firstGalleryImage]
      }
    })

    expect(reorderResponse.statusCode).toBe(200)
    expect(reorderResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        images: [coverImage, secondGalleryImage, newImage, firstGalleryImage]
      }
    })

    const deleteCoverResponse = await app.inject({
      method: 'DELETE',
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}/images`,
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
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}/images`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { url: newImage }
    })

    expect(deleteResponse.statusCode).toBe(200)
    expect(deleteResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        images: [coverImage, secondGalleryImage, firstGalleryImage]
      }
    })

    await expect(prisma.adminAuditLog.findMany({
      where: {
        module: 'campsite',
        targetId: CAMPSITE_ID,
        action: { in: ['campsite.images.add', 'campsite.images.order', 'campsite.images.delete'] }
      },
      orderBy: { createdAt: 'asc' }
    })).resolves.toEqual([
      expect.objectContaining({ action: 'campsite.images.add', targetType: 'campsite', reason: newImage }),
      expect.objectContaining({ action: 'campsite.images.order', targetType: 'campsite' }),
      expect.objectContaining({ action: 'campsite.images.delete', targetType: 'campsite', reason: newImage })
    ])
  })

  it('maintains campsite site type calendar prices and stock', async () => {
    const updateResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/campsites/site-types/${SITE_TYPE_ID}/calendar`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        items: [
          { date: '2026-06-01', price: 399, stock: 5, status: 'available' },
          { date: '2026-06-02', price: 429, stock: 0, status: 'closed', remark: '包场维护' }
        ]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        siteTypeId: SITE_TYPE_ID,
        items: [
          expect.objectContaining({ date: '2026-06-01', price: 399, stock: 5, status: 'available' }),
          expect.objectContaining({ date: '2026-06-02', price: 429, stock: 0, status: 'closed', remark: '包场维护' })
        ]
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/campsites/site-types/${SITE_TYPE_ID}/calendar?startDate=2026-06-01&endDate=2026-06-02`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        siteTypeId: SITE_TYPE_ID,
        items: [
          expect.objectContaining({ date: '2026-06-01', price: 399, stock: 5, status: 'available' }),
          expect.objectContaining({ date: '2026-06-02', price: 429, stock: 0, status: 'closed', remark: '包场维护' })
        ]
      }
    })
  })

  it('creates and reviews campsite booking refunds for paid orders', async () => {
    await seedPaidCampsiteBooking()

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/campsites/bookings/${REFUND_BOOKING_ORDER_NO}/refunds`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        amount: 120,
        reason: '用户因天气原因申请部分退款'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        refundNo: expect.stringMatching(/^CR/),
        orderNo: REFUND_BOOKING_ORDER_NO,
        paymentNo: REFUND_PAYMENT_NO,
        amount: 120,
        status: 'pending',
        reason: '用户因天气原因申请部分退款'
      }
    })

    const refundNo = createResponse.json().data.refundNo as string
    const approveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/refunds/${refundNo}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'approve',
        remark: '同意退款'
      }
    })

    expect(approveResponse.statusCode).toBe(200)
    expect(approveResponse.json()).toMatchObject({
      code: 0,
      data: {
        refundNo,
        status: 'succeeded',
        reviewRemark: '同意退款',
        reviewedAt: expect.any(String)
      }
    })

    await expect(prisma.adminAuditLog.findMany({
      where: {
        module: 'campsite',
        targetId: refundNo,
        action: { in: ['campsite.refund.create', 'campsite.refund.review'] }
      },
      orderBy: { createdAt: 'asc' }
    })).resolves.toEqual([
      expect.objectContaining({ action: 'campsite.refund.create', targetType: 'campsite_refund', reason: '用户因天气原因申请部分退款' }),
      expect.objectContaining({ action: 'campsite.refund.review', targetType: 'campsite_refund', reason: '同意退款' })
    ])

    const duplicateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/refunds/${refundNo}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'reject',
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
