import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { resolveOssConfig } from '../src/services/oss-config-service.js'
import { publicLibraryPrefixes } from '../src/lib/media-library-selection.js'

vi.mock('../src/services/oss-config-service.js', async importOriginal => ({
  ...await importOriginal<typeof import('../src/services/oss-config-service.js')>(),
  createOssClient: () => null
}))

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''

const TEST_OFFER_ID = 'special_offer_admin_contract_offer'
const TEST_ROUTE_KEY = 'admin-contract-route'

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

async function cleanupSpecialOfferOrders() {
  const orders = await prisma.order.findMany({
    where: {
      specialOfferId: TEST_OFFER_ID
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

async function resetSpecialOfferFixture() {
  await cleanupSpecialOfferOrders()
  await prisma.specialOfferProduct.deleteMany({
    where: {
      id: TEST_OFFER_ID
    }
  })

  await prisma.specialOfferProduct.create({
    data: {
      id: TEST_OFFER_ID,
      routeKey: TEST_ROUTE_KEY,
      routeFrom: '杭州',
      routeTo: '湖州',
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStores: { create: [{ storeId: 'store_hz_002' }] },
      packagePriceCents: 168_000,
      originalPriceCents: 208_000,
      rentalDays: 3,
      totalQuota: 6,
      availableStartDate: '2028-05-20',
      availableEndDate: '2028-06-20',
      announcement: 'PC 管理端特惠套餐测试数据',
      packageIncludes: [
        { name: '车辆租金', description: '3天2晚固定套餐' },
        { name: '基础清洁', description: '含交接前基础清洁与检查' }
      ],
      bookingNotices: ['套餐按固定租期执行，不支持拆分使用。', '请至少提前30分钟前往门店完成取车核验。'],
      active: true,
      sort: 7
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await resetSpecialOfferFixture()
})

afterEach(async () => {
  await cleanupSpecialOfferOrders()
  await prisma.specialOfferProduct.deleteMany({
    where: {
      id: TEST_OFFER_ID
    }
  })
})

afterAll(async () => {
  await cleanupSpecialOfferOrders()
  await prisma.specialOfferProduct.deleteMany({
    where: {
      id: TEST_OFFER_ID
    }
  })
  await app.close()
})

describe('admin special offers contract', () => {
  it('替换封面只解除旧封面引用，可单独移除同图的相册引用', async () => {
    const prefix = publicLibraryPrefixes((await resolveOssConfig(prisma)).pathPrefix)[0]
    const assetIds = ['offer-library-cover-a', 'offer-library-cover-b']
    const headers = { authorization: 'Bearer ' + adminToken }
    const base = '/api/admin/v1/special-offers/' + TEST_OFFER_ID + '/assets'
    const select = async (assetId: string, purpose: string) => {
      const response = await app.inject({ method: 'POST', url: base + '/upload?purpose=' + purpose, headers, payload: { assetId } })
      expect(response.statusCode, response.body).toBe(200)
    }
    await prisma.fileAsset.createMany({ data: assetIds.map(id => ({ id, kind: 'image', filename: id + '.jpg', objectKey: prefix + id + '.jpg', url: '/fixture/' + id, path: id, mimeType: 'image/jpeg', size: 12 })) })
    try {
      await select(assetIds[0], 'cover')
      await select(assetIds[0], 'gallery')
      await select(assetIds[0], 'gallery')
      await select(assetIds[1], 'cover')
      const listed = await app.inject({ url: base, headers })
      expect(listed.json().data).toHaveLength(2)
      expect(listed.json().data).toEqual(expect.arrayContaining([expect.objectContaining({ assetId: assetIds[0], purpose: 'gallery' }), expect.objectContaining({ assetId: assetIds[1], purpose: 'cover' })]))
      const unlink = await app.inject({ method: 'DELETE', url: base + '/' + assetIds[0] + '?purpose=gallery', headers })
      expect(unlink.statusCode).toBe(200)
      expect(await prisma.fileAssetReference.count({ where: { assetId: assetIds[0], ownerId: TEST_OFFER_ID } })).toBe(0)
      expect(await prisma.fileAsset.count({ where: { id: { in: assetIds } } })).toBe(2)
    } finally {
      await prisma.fileAssetReference.deleteMany({ where: { assetId: { in: assetIds } } })
      await prisma.fileAsset.deleteMany({ where: { id: { in: assetIds } } })
    }
  })
  it('微信平台员工可维护套餐，撤权后原会话不能读写', async () => {
    const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const employee = await prisma.account.create({ data: { phone: '13900176542', passwordHash, nickname: '特惠配置测试', userType: 'staff', staffScope: 'headquarters', roles } })
    const base = '/api/ops/v1/special-offers'
    try {
      const headers = { authorization: 'Bearer ' + await login(employee.phone) }
      for (const kind of ['vehicles','stores']) {
        const response = await app.inject({ url: base + '/resources?kind=' + kind, headers })
        expect(response.statusCode, response.body).toBe(200)
        expect(response.json().data.items.length).toBeGreaterThan(0)
      }
      const change = { method: 'PATCH' as const, url: base + '/' + TEST_OFFER_ID, headers, payload: { active: false, announcement: '微信套餐办理验收' } }
      expect((await app.inject(change)).statusCode).toBe(200)
      const pc = await app.inject({ url: '/api/admin/v1/special-offers/' + TEST_OFFER_ID, headers: { authorization: 'Bearer ' + adminToken } })
      expect(pc.json().data).toMatchObject({ active: false, announcement: '微信套餐办理验收' })
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await app.inject(change)).statusCode).toBe(403)
      expect((await app.inject({ url: base, headers })).statusCode).toBe(403)
    } finally { await prisma.account.delete({ where: { id: employee.id } }) }
  })

  it('rejects unauthenticated and non-pc-admin access', async () => {
    const unauthenticated = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/special-offers'
    })
    expect(unauthenticated.statusCode).toBe(401)

    const nonAdmin = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/special-offers',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(nonAdmin.statusCode).toBe(403)
    expect(nonAdmin.json()).toMatchObject({
      code: 403,
      message: '请使用员工账号'
    })
  })

  it('lists and returns special-offer configuration for pc admin', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/special-offers?status=active&keyword=admin-contract-route&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        offers: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_OFFER_ID,
            routeKey: TEST_ROUTE_KEY,
            route: {
              from: '杭州',
              to: '湖州'
            },
            packagePrice: 1680,
            originalPrice: 2080,
            rentalDays: 3,
            totalQuota: 6,
            active: true,
            bookedCount: 0
          })
        ]),
        pagination: {
          current: 1,
          pageSize: 10,
          total: expect.any(Number),
          pages: expect.any(Number)
        }
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/special-offers/${TEST_OFFER_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_OFFER_ID,
        routeKey: TEST_ROUTE_KEY,
        vehicle: expect.objectContaining({
          id: 'vehicle_001'
        }),
        pickupStore: expect.objectContaining({
          id: 'store_hz_001'
        }),
        returnStores: expect.arrayContaining([expect.objectContaining({ id: 'store_hz_002' })]),
        packageIncludes: expect.arrayContaining([
          expect.objectContaining({
            name: '车辆租金'
          })
        ]),
        bookingNotices: expect.arrayContaining(['套餐按固定租期执行，不支持拆分使用。']),
        cancellationPolicy: expect.arrayContaining([
          expect.objectContaining({
            condition: '付款后用户主动取消'
          })
        ]),
        bookedCount: 0
      }
    })
  })

  it('uses the stable offer id for public media upload and fails closed when OSS is unavailable', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
    const head = Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="offer-contract.png"\r\nContent-Type: image/png\r\n\r\n')
    const tail = Buffer.from('\r\n--boundary--\r\n')
    const response = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/special-offers/${TEST_OFFER_ID}/assets/upload?purpose=gallery`,
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'multipart/form-data; boundary=boundary' },
      payload: Buffer.concat([head, png, tail])
    })
    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({ code: 503 })
  })

  it('updates configuration and keeps public special-offer visibility aligned', async () => {
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/special-offers/${TEST_OFFER_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        routeKey: 'Admin-Contract-Route-Updated',
        routeFrom: '杭州',
        routeTo: '宁波',
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        returnStoreIds: ['store_hz_001', 'store_hz_002'],
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        availableStartDate: '2028-05-22',
        availableEndDate: '2028-07-01',
        announcement: '更新后的特惠套餐配置',
        packageIncludes: [
          { name: '车辆租金', description: '4天3晚固定套餐' },
          { name: '交付指引', description: '门店现场交付与使用说明' }
        ],
        bookingNotices: ['套餐名额有限，以订单创建成功并锁定库存为准。'],
        active: false,
        sort: 2
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_OFFER_ID,
        routeKey: 'admin-contract-route-updated',
        route: {
          from: '杭州',
          to: '宁波'
        },
        vehicle: expect.objectContaining({
          id: 'vehicle_002'
        }),
        pickupStore: expect.objectContaining({
          id: 'store_sh_001'
        }),
        returnStores: expect.arrayContaining([expect.objectContaining({ id: 'store_hz_001' })]),
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        availableTimeRange: {
          start: '2028-05-22',
          end: '2028-07-01'
        },
        announcement: '更新后的特惠套餐配置',
        active: false,
        sort: 2
      }
    })

    const inactiveListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/special-offers?status=inactive&keyword=admin-contract-route-updated&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(inactiveListResponse.statusCode).toBe(200)
    expect(inactiveListResponse.json()).toMatchObject({
      code: 0,
      data: {
        offers: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_OFFER_ID,
            active: false
          })
        ])
      }
    })

    const publicDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/special-offers/${TEST_OFFER_ID}`
    })
    expect(publicDetailResponse.statusCode).toBe(404)
  })
})
