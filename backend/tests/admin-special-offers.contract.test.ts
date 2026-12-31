import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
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
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStores: { create: [{ storeId: 'store_hz_002' }] },
      packagePriceCents: 168_000,
      rentalDays: 3,
      totalQuota: 6,
      availableStartDate: '2028-05-20',
      availableEndDate: '2028-06-20',
      active: true,
      sort: 7
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await assertIsolatedContractApp(app)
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
  it('排期按调拨实际和预约时间排序，提前、晚到和无预约均返回有序端点', async () => {
    const time = (hour: number) => new Date(Date.UTC(2032, 3, 1, hour))
    const rows = [2, 6, 8].map(hour => ({
      id: crypto.randomUUID(), vehicleId: 'vehicle_001', fromStoreId: 'store_hz_001', toStoreId: 'store_hz_002',
      scheduledAt: hour === 8 ? null : time(4), transferredAt: time(hour), reason: '调拨排期测试'
    }))
    await prisma.vehicleTransferRecord.createMany({ data: rows })
    try {
      const response = await app.inject({ url: `/api/admin/v1/special-offers/${TEST_OFFER_ID}/schedule`, headers: { authorization: 'Bearer ' + adminToken } })
      expect(response.statusCode, response.body).toBe(200)
      const transfers = response.json().data.items.filter((item: { kind: string; start: string }) => item.kind === '车辆调拨' && item.start.startsWith('2032-04-01'))
      expect(transfers).toMatchObject([[8, 8], [4, 6], [2, 4]].map(([start, end]) => ({
        start: time(start!).toISOString(), end: time(end!).toISOString()
      })))
    } finally {
      await prisma.vehicleTransferRecord.deleteMany({ where: { id: { in: rows.map(row => row.id) } } })
    }
  })

  it('清洁排期单列截止时间，未完成时没有实际结束时间，完成后移出排期', async () => {
    const customer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const dueAt = new Date('2032-04-01T09:00:00Z')
    const order = await prisma.order.create({ data: {
      orderNo: crypto.randomUUID(), accountId: customer.id, specialOfferId: TEST_OFFER_ID, vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_002', pickupTime: new Date('2032-03-28T01:00:00Z'),
      returnTime: new Date('2032-04-01T01:00:00Z'), status: 'completed', totalAmount: 100, actualAmount: 100,
      contactName: '整备排期测试', contactPhone: customer.phone
    } })
    const cleaning = async () => {
      const response = await app.inject({ url: `/api/admin/v1/special-offers/${TEST_OFFER_ID}/schedule`, headers: { authorization: 'Bearer ' + adminToken } })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.items.filter((item: { kind: string; orderId: string }) => item.kind === '清洁整备' && item.orderId === order.id)
    }
    const task = await prisma.fulfillmentTask.create({ data: { taskNo: crypto.randomUUID(), orderId: order.id, taskType: 'cleaning', dueAt } })
    try {
      expect(await cleaning()).toMatchObject([{ end: null, dueAt: dueAt.toISOString() }])
      await prisma.fulfillmentTask.update({ where: { id: task.id }, data: { status: 'completed', completedAt: dueAt } })
      expect(await cleaning()).toEqual([])
    } finally {
      await prisma.fulfillmentTask.delete({ where: { id: task.id } })
    }
  })

  it('门店可独立检索，车辆选项要求明确取车门店', async () => {
    const headers = { authorization: 'Bearer ' + adminToken }
    const base = '/api/admin/v1/special-offers/options'
    const stores = await app.inject({ url: base + '?kind=stores&pageSize=2', headers })
    expect(stores.statusCode).toBe(200)
    expect(stores.json().data).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ id: expect.any(String), name: expect.any(String) })]), pagination: { current: 1, pageSize: 2, pages: expect.any(Number) } })
    const next = await app.inject({ url: base + '?kind=stores&page=2&pageSize=2', headers })
    expect(next.json().data).toMatchObject({ pagination: { current: 2, pages: stores.json().data.pagination.pages } })
    expect(next.json().data.items[0].id).not.toBe(stores.json().data.items[0].id)
    const noStore = await app.inject({ url: base + '?kind=vehicles', headers })
    expect(noStore.statusCode).toBe(400)
    const empty = await app.inject({ url: base + '?kind=vehicles&pickupStoreId=store_hz_001&keyword=no-vehicle-matches-this', headers })
    expect(empty.statusCode).toBe(200)
    expect(empty.json().data).toMatchObject({ items: [], pagination: { total: 0 } })
  })

  it('模板按版本发布，拒绝旧版覆盖、手填原价和零名额上架', async () => {
    const headers = { authorization: 'Bearer ' + adminToken }
    const url = '/api/admin/v1/special-offers/template'
    const response = await app.inject({ url, headers })
    expect(response.statusCode).toBe(200)
    const { version, announcement, packageIncludes, bookingNotices, turnaroundMinutes } = response.json().data
    const payload = { version, announcement, packageIncludes, bookingNotices, turnaroundMinutes }
    const publish = () => app.inject({ method: 'PUT', url, headers, payload })
    expect((await publish()).json().data.version).toBe(version + 1)
    expect((await publish()).statusCode).toBe(409)
    const update = (data: Record<string, unknown>) => app.inject({ method: 'PATCH', url: '/api/admin/v1/special-offers/' + TEST_OFFER_ID, headers, payload: data })
    expect((await update({ originalPrice: 100, active: true })).statusCode).toBe(400)
    expect((await update({ totalQuota: 0, active: true })).statusCode).toBe(409)
    expect((await update({ expectedUpdatedAt: '2000-01-01T00:00:00.000Z', sort: 2 })).statusCode).toBe(409)
  })

  it('停用时也不能把名额降至已占用数以下，失败不改价，取消与已退款不占额', async () => {
    const where = { id: TEST_OFFER_ID }
    const original = await prisma.specialOfferProduct.findUniqueOrThrow({ where })
    const customer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    await prisma.order.createMany({ data: ['pending', 'completed', 'cancelled', 'refunded'].map((status, index) => ({
      orderNo: `quota-${TEST_OFFER_ID}-${index}`, accountId: customer.id, specialOfferId: TEST_OFFER_ID,
      vehicleId: original.vehicleId, pickupStoreId: original.pickupStoreId, returnStoreId: 'store_hz_002',
      pickupTime: new Date(Date.UTC(2028, 4, 20 + index * 5, 1)), returnTime: new Date(Date.UTC(2028, 4, 23 + index * 5, 1)),
      status, totalAmount: original.packagePriceCents, actualAmount: original.packagePriceCents, contactName: '名额验证', contactPhone: customer.phone
    })) })
    const patch = (totalQuota: number) => app.inject({ method: 'PATCH', url: '/api/admin/v1/special-offers/' + TEST_OFFER_ID,
      headers: { authorization: 'Bearer ' + adminToken }, payload: { expectedUpdatedAt: original.updatedAt.toISOString(), active: false, totalQuota, packagePrice: 1880 } })
    const rejected = await patch(1)
    expect(rejected.statusCode, rejected.body).toBe(409)
    expect(rejected.json().message).toContain('活动名额不能小于已占用数量')
    expect(await prisma.specialOfferProduct.findUniqueOrThrow({ where })).toEqual(original)
    const accepted = await patch(2)
    expect(accepted.statusCode, accepted.body).toBe(200)
    expect(accepted.json().data).toMatchObject({ active: false, totalQuota: 2, bookedCount: 2, remainingQuota: 0, packagePrice: 1880 })
    const stale = await patch(3)
    expect(stale.statusCode).toBe(409)
    expect(stale.json().message).toContain('套餐已被修改')
  })

  it('替换封面只解除旧封面引用，可单独移除同图的相册引用', async () => {
    const prefix = publicLibraryPrefixes((await resolveOssConfig(prisma)).pathPrefix)[0]
    const assetIds = ['offer-library-cover-a', 'offer-library-cover-b']
    const headers = { authorization: 'Bearer ' + adminToken }
    const base = '/api/admin/v1/special-offers/' + TEST_OFFER_ID + '/assets'
    const select = async (assetId: string, purpose: string) => {
      const response = await app.inject({ method: 'POST', url: base + '/upload?purpose=' + purpose, headers, payload: { assetId } })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.referenceId
    }
    await prisma.fileAsset.createMany({ data: assetIds.map(id => ({ id, kind: 'image', filename: id + '.jpg', objectKey: prefix + id + '.jpg', url: '/fixture/' + id, path: id, mimeType: 'image/jpeg', size: 12 })) })
    try {
      await select(assetIds[0], 'cover')
      await select(assetIds[0], 'gallery')
      expect(await select(assetIds[0], 'gallery')).toBeNull()
      await select(assetIds[1], 'cover')
      const listed = await app.inject({ url: base, headers })
      expect(listed.json().data).toHaveLength(2)
      expect(listed.json().data).toEqual(expect.arrayContaining([expect.objectContaining({ assetId: assetIds[0], purpose: 'gallery' }), expect.objectContaining({ assetId: assetIds[1], purpose: 'cover' })]))
      const referenceId = await select(assetIds[1], 'detail')
      const other = await prisma.fileAssetReference.create({ data: {
        assetId: assetIds[1], ownerType: 'special_offer', ownerId: 'offer_hz_qdh_3d', field: 'media', purpose: 'detail'
      } })
      const discard = (expectedUpdatedAt: string) => app.inject({ method: 'POST', headers,
        url: '/api/admin/v1/special-offers/' + TEST_OFFER_ID + '/discard', payload: { expectedUpdatedAt, referenceIds: [referenceId, other.id] } })
      const where = { id: TEST_OFFER_ID }
      const active = await prisma.specialOfferProduct.update({ where, data: { active: true } })
      expect((await discard(active.updatedAt.toISOString())).statusCode).toBe(409)
      const draft = await prisma.specialOfferProduct.update({ where, data: { active: false } })
      expect((await discard(new Date(0).toISOString())).statusCode).toBe(409)
      const results = await Promise.all([discard(draft.updatedAt.toISOString()), discard(draft.updatedAt.toISOString())])
      expect(results.map(r => r.json().data.removed).sort()).toEqual([0, 1])
      const discarded = await prisma.specialOfferProduct.findUniqueOrThrow({ where })
      expect(discarded.updatedAt.getTime()).toBeGreaterThan(draft.updatedAt.getTime())
      const stalePublish = await app.inject({ method: 'PATCH', headers, url: '/api/admin/v1/special-offers/' + TEST_OFFER_ID,
        payload: { active: true, expectedUpdatedAt: draft.updatedAt.toISOString() } })
      expect(stalePublish.statusCode, stalePublish.body).toBe(409)
      expect(stalePublish.json().message).toContain('套餐已被修改')
      expect(await prisma.specialOfferProduct.findUniqueOrThrow({ where })).toEqual(discarded)
      expect(await prisma.fileAssetReference.findUnique({ where: { id: other.id } })).toEqual(other)
      expect((await app.inject({ url: base, headers })).json().data).toHaveLength(2)
      const unlink = await app.inject({ method: 'DELETE', url: base + '/' + assetIds[0] + '?purpose=gallery', headers })
      expect(unlink.statusCode).toBe(200)
      expect(await prisma.fileAssetReference.count({ where: { assetId: assetIds[0], ownerId: TEST_OFFER_ID } })).toBe(0)
      expect(await prisma.fileAsset.count({ where: { id: { in: assetIds } } })).toBe(2)
    } finally {
      await prisma.fileAssetReference.deleteMany({ where: { assetId: { in: assetIds } } })
      await prisma.fileAsset.deleteMany({ where: { id: { in: assetIds } } })
    }
  })
  it('同版本并发发布与放弃草稿只有一方生效，发布成功保留素材引用', async () => {
    const headers = { authorization: 'Bearer ' + adminToken }
    const url = '/api/admin/v1/special-offers/' + TEST_OFFER_ID
    const where = { id: TEST_OFFER_ID }
    const draft = await prisma.specialOfferProduct.update({ where, data: { active: false }, include: { vehicle: true } })
    const expectedUpdatedAt = draft.updatedAt.toISOString()
    const asset = await prisma.fileAsset.create({ data: {
      kind: 'image', filename: 'draft.jpg', url: '/fixture/draft.jpg', path: 'draft.jpg', mimeType: 'image/jpeg', size: 12
    } })
    const rules = ['draft-race-store', 'draft-race-vehicle']
    try {
      const reference = await prisma.fileAssetReference.create({ data: {
        assetId: asset.id, ownerType: 'special_offer', ownerId: draft.id, field: 'media', purpose: 'gallery'
      } })
      const rule = { active: true, reason: '草稿发布并发验证', createdById: 'test', startDate: '2028-05-20', endDate: '2028-06-25' }
      await prisma.vehicleRentalPriceRule.create({ data: {
        ...rule, id: rules[0], name: '草稿门店价', kind: 'replacement', amountCents: 50000,
        targets: { create: { targetKey: rules[0]!, storeId: draft.pickupStoreId, brandModelProfileId: draft.vehicle.brandModelProfileId } }
      } })
      await prisma.vehicleRentalPriceRule.create({ data: {
        ...rule, id: rules[1], name: '草稿车辆差额', kind: 'vehicle_add', amountCents: 0,
        targets: { create: { targetKey: rules[1]!, vehicleId: draft.vehicleId } }
      } })
      const publish = (version: string) => app.inject({ method: 'PATCH', url, headers, payload: { active: true, expectedUpdatedAt: version } })
      const discard = () => app.inject({ method: 'POST', url: url + '/discard', headers, payload: { expectedUpdatedAt, referenceIds: [reference.id] } })
      const [published, discarded] = await Promise.all([publish(expectedUpdatedAt), discard()])
      expect([published.statusCode, discarded.statusCode].sort(), published.body + discarded.body).toEqual([200, 409])
      const current = await prisma.specialOfferProduct.findUniqueOrThrow({ where })
      expect(current.active).toBe(published.statusCode === 200)
      expect(await prisma.fileAssetReference.count({ where: { id: reference.id } })).toBe(current.active ? 1 : 0)
      if (!current.active) {
        expect(published.json().message).toContain('套餐已被修改')
        const retried = await publish(current.updatedAt.toISOString())
        expect(retried.statusCode, retried.body).toBe(200)
      }
      expect((await discard()).statusCode).toBe(409)
      expect(await prisma.fileAsset.count({ where: { id: asset.id } })).toBe(1)
    } finally {
      await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: rules } } })
      await prisma.fileAsset.delete({ where: { id: asset.id } })
    }
  })

  it('微信平台员工可维护套餐，撤权后原会话不能读写', async () => {
    const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const employee = await prisma.account.create({ data: { phone: '13900176542', passwordHash, nickname: '特惠配置测试', userType: 'staff', staffScope: 'headquarters', roles } })
    const base = '/api/ops/v1/special-offers'
    try {
      const headers = { authorization: 'Bearer ' + await login(employee.phone) }
      const list = await app.inject({ url: `${base}?status=active&keyword=${TEST_OFFER_ID}&page=1&pageSize=10`, headers })
      expect(list.statusCode, list.body).toBe(200)
      expect(list.json().data.offers).toContainEqual(expect.objectContaining({ id: TEST_OFFER_ID, active: true, packagePrice: 1680, rentalDays: 3, totalQuota: 6 }))
      const options = (kind: string) => app.inject({ url: base + '/options?kind=' + kind + '&pickupStoreId=store_hz_001', headers })
      for (const kind of ['vehicles','stores']) {
        const response = await options(kind)
        expect(response.statusCode, response.body).toBe(200)
        expect(response.json().data.items.length).toBeGreaterThan(0)
      }
      const change = { method: 'PATCH' as const, url: base + '/' + TEST_OFFER_ID, headers, payload: { active: false } }
      expect((await app.inject(change)).statusCode).toBe(200)
      const pc = await app.inject({ url: '/api/admin/v1/special-offers/' + TEST_OFFER_ID, headers: { authorization: 'Bearer ' + adminToken } })
      expect(pc.json().data).toMatchObject({ active: false })
      const discard = () => app.inject({ method: 'POST', url: `${base}/${TEST_OFFER_ID}/discard`, headers,
        payload: { expectedUpdatedAt: pc.json().data.updatedAt, referenceIds: [] } })
      expect((await discard()).statusCode).toBe(200)
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      for (const kind of ['vehicles', 'stores']) {
        expect((await options(kind)).statusCode).toBe(403)
      }
      expect((await discard()).statusCode).toBe(403)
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
      url: '/api/admin/v1/special-offers?status=active&keyword=special_offer_admin_contract_offer&page=1&pageSize=10',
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
            route: {
              from: '杭州',
              to: '杭州'
            },
            packagePrice: 1680,
            originalPrice: null,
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
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        returnStoreIds: ['store_hz_001', 'store_hz_002'],
        packagePrice: 1880,
        rentalDays: 4,
        totalQuota: 8,
        availableStartDate: '2028-05-22',
        availableEndDate: '2028-07-01',
        active: false,
        sort: 2
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_OFFER_ID,
        route: {
          from: '上海',
          to: '杭州'
        },
        vehicle: expect.objectContaining({
          id: 'vehicle_002'
        }),
        pickupStore: expect.objectContaining({
          id: 'store_sh_001'
        }),
        returnStores: expect.arrayContaining([expect.objectContaining({ id: 'store_hz_001' })]),
        packagePrice: 1880,
        rentalDays: 4,
        totalQuota: 8,
        availableTimeRange: {
          start: '2028-05-22',
          end: '2028-07-01'
        },
        active: false,
        sort: 2
      }
    })

    const inactiveListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/special-offers?status=inactive&keyword=special_offer_admin_contract_offer&page=1&pageSize=10',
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
