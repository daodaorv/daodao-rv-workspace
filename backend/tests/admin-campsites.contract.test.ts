import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyWalletCampsiteBookingPayment } from '../src/services/wallet-service.js'
import { creditWalletFunding, FUNDING_TYPES } from '../src/services/wallet-funding-service.js'
import { createFinancialPosting } from '../src/services/financial-posting-service.js'
import * as gateway from '../src/services/online-payment-gateway.js'
import { settleCampsiteRefund } from '../src/services/campsite-refund-service.js'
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
  await assertIsolatedContractApp(app)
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
  try {
    await resetCampsiteFixture()
    const accounts = await prisma.account.findMany({
      where: { phone: { in: ['13890008861', '13890008862', '13890008863'] } },
      select: { id: true }
    })
    const accountId = { in: accounts.map(account => account.id) }
    await prisma.inviteRewardRecovery.deleteMany({ where: { rewardLedger: { invitedAccountId: accountId } } })
    await prisma.inviteRewardLedger.deleteMany({ where: { invitedAccountId: accountId } })
    await prisma.financialPostingLedger.deleteMany({ where: { accountId } })
    await prisma.walletTransaction.deleteMany({ where: { accountId } })
    await prisma.walletFundingMovement.deleteMany({ where: { accountId } })
    await prisma.walletFundingLot.deleteMany({ where: { accountId } })
    await prisma.account.deleteMany({ where: { id: accountId } })
  } finally {
    await app.close()
  }
})

describe('admin campsites contract', () => {
  it('微信新增营地及营位后 PC 读取同一责任门店、库存与价格', async () => {
    const role = { id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const staff = await prisma.account.create({ data: { phone: '13900174568', passwordHash, nickname: '营地资源员工', userType: 'staff', staffScope: 'headquarters', roles: [role] } })
    const id = 'mobile_campsite_test_fixture'
    try {
      const headers = { authorization: 'Bearer ' + await login(staff.phone) }
      const base = '/api/ops/v1/campsites'
      const url = base + '/store-options'
      expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401)
      const options = await app.inject({ method: 'GET', url, headers })
      expect(options.statusCode, options.body).toBe(200)
      const activeStores = await prisma.store.findMany({
        where: { status: 'active' }, select: { id: true, name: true }, orderBy: { name: 'asc' }
      })
      expect(activeStores.length).toBeGreaterThan(0)
      const body = options.json()
      expect(body.code).toBe(0)
      expect(body.data).toEqual(activeStores)
      const responsibleStoreId = body.data[0].id
      const form = { id, name: '隔离营地', type: '湖畔', address: '湖边路', latitude: 31, longitude: 121, coverImage: 'https://example.com/camp.jpg', minPrice: 200, description: '营地说明' }
      expect((await app.inject({ method: 'POST', url: base, headers, payload: form })).statusCode).toBe(400)
      const readState = async () => ({
        camp: await prisma.campsite.findUnique({ where: { id }, include: { siteTypes: true } }),
        businessAudits: await prisma.adminAuditLog.count({ where: { actorId: staff.id, action: { not: 'system.permission.denied' } } })
      })
      const checkDenied = async (request: () => PromiseLike<{ statusCode: number }>) => {
        await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
        const before = await readState()
        expect((await request()).statusCode).toBe(403)
        expect(await readState()).toEqual(before)
        await prisma.account.update({ where: { id: staff.id }, data: { roles: [role] } })
      }
      const addCamp = () => app.inject({ method: 'POST', url: base, headers, payload: { ...form, responsibleStoreId } })
      await checkDenied(addCamp)
      expect((await addCamp()).statusCode).toBe(200)
      expect((await readState()).camp).toMatchObject({ id, responsibleStoreId, siteTypes: [] })
      const addSite = () => app.inject({ method: 'POST', url: base + '/' + id + '/site-types', headers, payload: { name: '标准营位', description: '临湖', area: 25, capacity: 2, price: 220, totalStock: 4 } })
      await checkDenied(addSite)
      const site = await addSite()
      expect(site.statusCode, site.body).toBe(200)
      const pc = await app.inject({ url: '/api/admin/v1/campsites/' + id, headers: { authorization: 'Bearer ' + adminToken } })
      expect(pc.json().data).toMatchObject({ responsibleStoreId, siteTypes: [{ id: site.json().data.id, totalStock: 4, price: 220 }] })
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(403)
    } finally {
      await prisma.campsite.deleteMany({ where: { id } })
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('按责任门店过滤预订，重复确认只写一次审计，撤权阻止旧会话', async () => {
    const stores = await prisma.store.findMany({ where: { status: 'active' }, select: { id: true }, take: 2 })
    const role = { id: 95, code: 'campsite_fixture_staff', name: '营地工作人员', type: 'admin' }
    await prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, permissions: ['campsite.bookings.view', 'campsite.bookings.operate'] } })
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const staff = await prisma.account.create({ data: { phone: '13900174569', passwordHash, nickname: '营地员工', userType: 'staff', staffScope: 'store', roles: [role], staffStores: { create: { storeId: stores[1].id } } } })
    const prior = await prisma.campsite.findUniqueOrThrow({ where: { id: CAMPSITE_ID } })
    try {
      const booking = await seedPaidCampsiteBooking()
      const pc = { authorization: 'Bearer ' + adminToken }
      const binding = await app.inject({ method: 'PATCH', url: '/api/admin/v1/campsites/' + CAMPSITE_ID, headers: pc, payload: { responsibleStoreId: stores[0].id } })
      expect(binding.json().data.responsibleStoreId).toBe(stores[0].id)
      const headers = { authorization: 'Bearer ' + await login(staff.phone) }
      const base = '/api/ops/v1/campsites/bookings'
      const selectStore = (storeId: string) => app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId } })
      expect((await selectStore(stores[1].id)).statusCode).toBe(200)
      const storeOptions = () => app.inject({ method: 'GET', url: '/api/ops/v1/campsites/store-options', headers })
      await prisma.adminRolePermission.update({
        where: { roleCode: role.code },
        data: { permissions: ['campsite.bookings.view', 'campsite.bookings.operate', 'campsite.resources.manage'] }
      })
      const denied = await storeOptions()
      expect(denied.statusCode).toBe(403)
      expect(denied.json()).toMatchObject({ code: 403, data: null })
      const list = () => app.inject({ url: base + '?campsiteId=' + CAMPSITE_ID, headers })
      const step = (status: string) => app.inject({ method: 'PATCH', url: base + '/' + booking.orderNo + '/status', headers, payload: { status } })
      const outside = await list()
      expect(outside.statusCode, outside.body).toBe(200)
      expect(outside.json().data.bookings).toHaveLength(0)
      expect((await step('confirmed')).statusCode).toBe(404)
      await prisma.account.update({ where: { id: staff.id }, data: { staffStores: { create: { storeId: stores[0].id } } } })
      expect((await selectStore(stores[0].id)).statusCode).toBe(200)
      expect((await list()).json().data.bookings.map((item: { orderNo: string }) => item.orderNo)).toContain(booking.orderNo)
      expect((await Promise.all([step('confirmed'), step('confirmed')])).map(item => item.statusCode).sort()).toEqual([200, 409])
      expect(await prisma.adminAuditLog.count({ where: { actorId: staff.id, targetId: booking.id } })).toBe(1)
      expect((await step('checked_in')).statusCode).toBe(200)
      expect((await step('checked_out')).statusCode).toBe(200)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await list()).statusCode).toBe(403)
    } finally {
      await prisma.campsite.update({ where: { id: CAMPSITE_ID }, data: { responsibleStoreId: prior.responsibleStoreId } })
      await prisma.account.delete({ where: { id: staff.id } })
      await prisma.adminRolePermission.delete({ where: { roleCode: role.code } })
    }
  })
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

  it('reserves against the successful payment, rejects differing replays and restores the original wallet lots once', async () => {
    const booking = await seedPaidCampsiteBooking()
    const account = await prisma.account.create({ data: { phone: '13890008861', roles: [], nickname: '营地退款核验', userType: 'customer', passwordHash: 'unused' } })
    const payment = await prisma.campsiteBookingPayment.findUniqueOrThrow({ where: { paymentNo: REFUND_PAYMENT_NO } })
    const lots = await prisma.$transaction(async tx => {
      await tx.campsiteBooking.update({ where: { id: booking.id }, data: { accountId: account.id, actualAmount: 1000 } })
      const first = await creditWalletFunding(tx, { accountId: account.id, amount: 600, sourceType: 'test', sourceId: account.id, fundingType: FUNDING_TYPES.PRINCIPAL, description: '测试本金' })
      const second = await creditWalletFunding(tx, { accountId: account.id, amount: 400, sourceType: 'test', sourceId: account.id, fundingType: FUNDING_TYPES.COMMISSION, description: '测试分润' })
      const receipt = await applyWalletCampsiteBookingPayment(tx, { accountId: account.id, bookingId: booking.id, orderNo: booking.orderNo, amount: 1000 })
      await tx.campsiteBookingPayment.update({ where: { id: payment.id }, data: { amount: 1000, paymentParams: { walletTransactionId: receipt.walletTransactionId, allocations: receipt.allocations } } })
      return [first.id, second.id]
    })
    const headers = { authorization: 'Bearer ' + adminToken }
    const apply = (amount: number, requestKey: string) => app.inject({ method: 'POST', url: '/api/admin/v1/campsites/bookings/' + booking.orderNo + '/refunds', headers, payload: { amount, requestKey, reason: '原路退回' } })
    const [first, next] = await Promise.all([apply(7, 'campsite-replay-wallet1'), apply(7, 'campsite-replay-wallet2')])
    expect([first.statusCode, next.statusCode].sort()).toEqual([200, 400])
    const key = first.statusCode === 200 ? 'campsite-replay-wallet1' : 'campsite-replay-wallet2'
    const refundNo = (first.statusCode === 200 ? first : next).json().data.refundNo
    expect((await apply(7, key)).json().data.refundNo).toBe(refundNo)
    expect((await apply(6, key)).statusCode).toBe(409)
    const review = () => app.inject({ method: 'PATCH', url: '/api/admin/v1/campsites/refunds/' + refundNo + '/review', headers, payload: { action: 'approve' } })
    expect((await review()).json().data.status).toBe('succeeded')
    expect((await review()).json().data.status).toBe('succeeded')
    expect(await prisma.account.findUnique({ where: { id: account.id } })).toMatchObject({ balance: 700 })
    expect(await prisma.walletFundingLot.findUnique({ where: { id: lots[0] } })).toMatchObject({ remainingAmount: 600, refundableAmount: 600 })
    expect(await prisma.walletFundingLot.findUnique({ where: { id: lots[1] } })).toMatchObject({ remainingAmount: 100, withdrawableAmount: 100 })
    expect(await prisma.walletTransaction.count({ where: { accountId: account.id, relatedType: 'campsite_refund' } })).toBe(1)
  })

  it('settles only a matching confirmed channel refund and handles repeated channel notifications', async () => {
    const original = await seedPaidCampsiteBooking()
    const customer = await prisma.account.create({ data: { phone: '13890008862', roles: [], nickname: '营地渠道退款游客', userType: 'customer', passwordHash: 'unused' } })
    const inviter = await prisma.account.create({ data: { phone: '13890008863', roles: [], nickname: '营地邀请人', userType: 'customer', passwordHash: 'unused' } })
    const booking = await prisma.campsiteBooking.update({ where: { id: original.id }, data: { accountId: customer.id } })
    const ledger = await prisma.inviteRewardLedger.create({ data: { inviterAccountId: inviter.id, invitedAccountId: customer.id, rewardAmount: 10000, rewardStatus: 'granted', rewardSource: 'first_order_completed', rewardType: 'cash', orderId: booking.id, orderNo: booking.orderNo, settledAt: new Date() } })
    const payment = await prisma.campsiteBookingPayment.update({ where: { paymentNo: REFUND_PAYMENT_NO }, data: { paymentMethod: 'wechat', paymentParams: { mode: 'online', transactionId: 'campsite-receipt-fixture' } } })
    await prisma.$transaction(tx => createFinancialPosting(tx, { postingType: 'online_payment', direction: 'inbound', amount: payment.amount, accountId: booking.accountId, orderNo: booking.orderNo, relatedType: 'campsite_payment', relatedId: payment.id, channel: 'wechat', channelTransactionNo: 'campsite-receipt-fixture', idempotencyKey: 'online_payment:wechat:campsite-receipt-fixture', description: '隔离渠道凭证' }))
    const send = vi.spyOn(gateway, 'submitOnlineRefund').mockResolvedValue({ provider: 'wechat', channelRefundNo: 'refund-fixture', status: 'PROCESSING' })
    try {
      const headers = { authorization: 'Bearer ' + adminToken }
      const created = await app.inject({ method: 'POST', url: '/api/admin/v1/campsites/bookings/' + booking.orderNo + '/refunds', headers, payload: { amount: 5, requestKey: 'campsite-replay-channel', reason: '模拟渠道退款' } })
      const refundNo = created.json().data.refundNo
      const reviewed = await app.inject({ method: 'PATCH', url: '/api/admin/v1/campsites/refunds/' + refundNo + '/review', headers, payload: { action: 'approve' } })
      expect(reviewed.json().data.status).toBe('processing')
      expect(await prisma.inviteRewardRecovery.count({ where: { rewardLedgerId: ledger.id } })).toBe(0)
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ refundNo, paymentNo: payment.paymentNo, amount: 500, totalAmount: payment.amount }))
      const notice = { provider: 'wechat' as const, refundNo, paymentNo: payment.paymentNo, channelRefundNo: 'refund-fixture', amount: 500, totalAmount: payment.amount, status: 'SUCCESS' as const }
      await expect(settleCampsiteRefund({ ...notice, amount: 501 })).rejects.toThrow('不匹配')
      await expect(settleCampsiteRefund(notice)).resolves.toMatchObject({ status: 'succeeded' })
      await expect(settleCampsiteRefund(notice)).resolves.toMatchObject({ status: 'succeeded' })
      expect(await prisma.financialPostingLedger.count({ where: { relatedType: 'campsite_refund', channelTransactionNo: 'refund-fixture' } })).toBe(1)
      expect(await prisma.inviteRewardRecovery.findMany({ where: { rewardLedgerId: ledger.id } })).toMatchObject([{ orderType: 'campsite', refundReference: refundNo, refundAmountCents: 500, recoverableAmountCents: 151 }])
    } finally { send.mockRestore() }
  })

  it('creates and reviews campsite booking refunds for paid orders', async () => {
    await seedPaidCampsiteBooking()

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/campsites/bookings/${REFUND_BOOKING_ORDER_NO}/refunds`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        requestKey: 'campsite-contract-refund',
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
    const missingReceipt = await app.inject({ method: 'PATCH', url: '/api/admin/v1/campsites/refunds/' + refundNo + '/review', headers: { authorization: 'Bearer ' + adminToken }, payload: { action: 'approve' } })
    expect(missingReceipt.statusCode).toBe(409)
    const rejectResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/refunds/${refundNo}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'reject',
        remark: '原付款凭证不足'
      }
    })

    expect(rejectResponse.statusCode).toBe(200)
    expect(rejectResponse.json()).toMatchObject({
      code: 0,
      data: {
        refundNo,
        status: 'rejected',
        reviewRemark: '原付款凭证不足',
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
      expect.objectContaining({ action: 'campsite.refund.review', targetType: 'campsite_refund', reason: '原付款凭证不足' })
    ])

    const duplicateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/refunds/${refundNo}/review`,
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
