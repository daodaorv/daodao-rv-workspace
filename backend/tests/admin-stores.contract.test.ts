import { vi } from 'vitest'
import { memoryOss } from './fixtures/oss-config-mock.js'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { hashPassword } from '../src/lib/auth.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''

const STORE_ID = 'store_hz_001'
const CRUD_CITY_ID = 'test_city_store_crud'
const CRUD_STORE_ID = 'test_store_crud_scope'
let createdCrudCityId = ''
let createdCrudStoreId = ''

const baseServiceCapabilities = [
  {
    code: 'pickup',
    name: '取车交付',
    enabled: true,
    description: '支持到店取车与现场讲解'
  },
  {
    code: 'return',
    name: '还车验收',
    enabled: true,
    description: '支持还车检查与结算确认'
  },
  {
    code: 'maintenance',
    name: '维保整备',
    enabled: true,
    description: '支持基础维保与整备'
  }
]

const baseServiceFeeRules = [
  {
    code: 'basic_service',
    name: '基础服务费',
    amount: 99,
    unit: 'per_order',
    enabled: true,
    description: '覆盖取还车交付和基础讲解'
  },
  {
    code: 'night_delivery',
    name: '夜间交付费',
    amount: 120,
    unit: 'per_order',
    enabled: false,
    description: '20:00 后交付加收'
  }
]

const baseCrossStoreReturnRules = {
  enabled: true,
  pricingMode: 'distance',
  baseFee: 200,
  perKmFee: 3,
  freeDistanceKm: 30,
  description: '\u5f02\u5e97\u8fd8\u8f66\u6309\u91cc\u7a0b\u89c4\u5219\u8ba1\u8d39'
}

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

async function resetStoreFixture() {
  await prisma.store.update({
    where: { id: STORE_ID },
    data: {
      storeType: 'direct',
      name: '杭州西湖门店',
      address: '浙江省杭州市西湖区文三路 123 号',
      phone: '0571-12345678',
      businessHours: '08:00-20:00',
      openingDate: '2022-03-18',
      description: null,
      images: ['https://example.com/store/hangzhou-1.jpg'],
      facilities: ['充电桩', '停车位'],
      services: ['pickup', 'return', 'maintenance'],
      serviceCapabilities: baseServiceCapabilities,
      serviceFeeRules: baseServiceFeeRules,
      crossStoreReturnRules: baseCrossStoreReturnRules,
      status: 'active',
      serviceArea: {
        radiusKm: 35,
        description: 'Hangzhou city service area'
      }
    }
  })
}

async function cleanupCrudStoreFixture() {
  await prisma.store.deleteMany({
    where: {
      OR: [
        { id: { in: [CRUD_STORE_ID, createdCrudStoreId].filter(Boolean) } },
        { name: 'Test CRUD Store' }
      ]
    }
  })
  await prisma.city.deleteMany({
    where: {
      OR: [
        { id: { in: [CRUD_CITY_ID, createdCrudCityId].filter(Boolean) } },
        { name: { in: ['Test City Before Rename', 'Test City After Rename', 'Test Store CRUD City'] } }
      ]
    }
  })
  createdCrudCityId = ''
  createdCrudStoreId = ''
}

beforeAll(async () => {
  app = await createApp()
  await assertIsolatedContractApp(app)
  await app.ready()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupCrudStoreFixture()
  await resetStoreFixture()
})

afterEach(async () => {
  await cleanupCrudStoreFixture()
  await resetStoreFixture()
})

afterAll(async () => {
  await app.close()
})

describe('admin stores contract', () => {
  it('微信门店员工仅可维护本店资料与状态，重复办理不重复写日志', async () => {
    const id = 'test-mobile-store-directory'
    const role = { id: 3, code: 'store_operator', name: '门店运营', type: 'admin' }
    const before = await prisma.store.findUniqueOrThrow({ where: { id: STORE_ID } })
    await prisma.account.create({ data: { id, phone: '13980000001', nickname: '门店测试员工', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', roles: [role], staffScope: 'store', staffStores: { create: { storeId: STORE_ID } } } })
    const headers = { authorization: 'Bearer ' + await login('13980000001') }
    const status = before.status === 'active' ? 'disabled' : 'active'
    const update = (storeId: string) => app.inject({ method: 'PATCH', url: `/api/ops/v1/stores/${storeId}/status`, headers, payload: { previousStatus: before.status, status, reason: '门店状态测试' } })
    try {
      const selection = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId: STORE_ID } })
      expect(selection.statusCode, selection.body).toBe(200)
      const response = await app.inject({ method: 'GET', url: '/api/ops/v1/stores', headers })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data.stores.map((store: { id: string }) => store.id)).toEqual([STORE_ID])
      expect((await update('store_sh_001')).statusCode).toBe(404)
      expect((await app.inject({ method: 'POST', url: '/api/ops/v1/stores/cities', headers, payload: { name: '越权城市' } })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: '/api/ops/v1/stores', headers, payload: {} })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: '/api/ops/v1/stores/store_sh_001/images/upload', headers })).statusCode).toBe(404)
      const options = await app.inject({ method: 'GET', url: `/api/ops/v1/stores/${STORE_ID}/configuration-options`, headers })
      expect(options.statusCode, options.body).toBe(404)
      const badConfig = await app.inject({ method: 'PATCH', url: `/api/ops/v1/stores/${STORE_ID}/configuration`, headers, payload: { previousUpdatedAt: before.updatedAt.toISOString(), reason: '无效账号', defaultAssignees: [{ taskType: 'pickup', assigneeId: '不在候选范围', assigneeName: '假名', assigneePhone: '10000' }] } })
      expect(badConfig.statusCode, badConfig.body).toBe(400)
      const reassign = await app.inject({ method: 'PATCH', url: `/api/ops/v1/stores/${STORE_ID}/profile`, headers, payload: { cityId: before.cityId, previousUpdatedAt: before.updatedAt.toISOString(), reason: '门店归属' } })
      expect(reassign.statusCode).toBe(403)
      const invalidImage = await app.inject({ method: 'PATCH', url: `/api/ops/v1/stores/${STORE_ID}/profile`, headers, payload: { images: ['https://example.invalid/store.png'], previousUpdatedAt: before.updatedAt.toISOString(), reason: '门店图片' } })
      expect(invalidImage.statusCode).toBe(400)
      const results = await Promise.all([update(STORE_ID), update(STORE_ID)])
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
      expect(await prisma.storeOperationLog.count({ where: { operatorId: id, storeId: STORE_ID } })).toBe(1)
      const latest = await prisma.store.findUniqueOrThrow({ where: { id: STORE_ID } })
      const edit = (storeId: string) => app.inject({ method: 'PATCH', url: `/api/ops/v1/stores/${storeId}/profile`, headers, payload: { description: '门店资料专项', previousUpdatedAt: latest.updatedAt.toISOString(), reason: '核对门店资料' } })
      expect((await edit('store_sh_001')).statusCode).toBe(404)
      const saved = await edit(STORE_ID)
      expect(saved.statusCode, saved.body).toBe(200)
      expect(saved.json().data.description).toBe('门店资料专项')
      expect((await edit(STORE_ID)).statusCode).toBe(409)
      expect(await prisma.storeOperationLog.count({ where: { operatorId: id, action: 'update_profile' } })).toBe(1)
      await prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: id, storeId: STORE_ID } } })
      expect((await edit(STORE_ID)).statusCode).toBe(403)
      expect(await prisma.storeOperationLog.count({ where: { operatorId: id, action: 'update_profile' } })).toBe(1)
    } finally {
      await prisma.storeOperationLog.deleteMany({ where: { operatorId: id } })
      await prisma.store.update({ where: { id: STORE_ID }, data: { status: before.status, description: before.description } })
      await prisma.account.delete({ where: { id } })
    }
  })
  it('微信平台员工维护城市和建店后可回读，关联门店阻止删除城市', async () => {
    const actorId = 'test-mobile-store-platform', cityId = 'test-mobile-store-city', storeId = 'test-mobile-store-create'
    const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    await prisma.account.create({ data: { id: actorId, phone: '13980000002', nickname: '平台测试员工', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', staffScope: 'headquarters', roles } })
    const headers = { authorization: 'Bearer ' + await login('13980000002') }
    const path = '/api/ops/v1/stores'
    try {
      const access = async (enabled: boolean) => {
        await prisma.account.update({ where: { id: actorId }, data: { roles: enabled ? roles : [] } })
      }
      const state = async () => ({
        city: await prisma.city.findUniqueOrThrow({ where: { id: cityId } }),
        store: await prisma.store.findUnique({ where: { id: storeId } }),
        logs: await prisma.storeOperationLog.count({ where: { storeId } }),
        businessAudits: await prisma.adminAuditLog.count({ where: { actorId, action: { not: 'system.permission.denied' } } })
      })
      const checkDenied = async (request: () => PromiseLike<{ statusCode: number }>) => {
        await access(false)
        const before = await state()
        expect((await request()).statusCode).toBe(403)
        expect(await state()).toEqual(before)
        await access(true)
      }
      const createdCity = await app.inject({ method: 'POST', url: `${path}/cities`, headers, payload: { id: cityId, name: '测试城市' } })
      expect(createdCity.statusCode, createdCity.body).toBe(200)
      const renameCity = () => app.inject({ method: 'PATCH', url: `${path}/cities/${cityId}`, headers, payload: { name: '修改城市' } })
      await checkDenied(renameCity)
      const edited = await renameCity()
      expect(edited.statusCode, edited.body).toBe(200)
      expect(edited.json().data.name).toBe('修改城市')
      const created = await app.inject({ method: 'POST', url: path, headers, payload: { id: storeId, cityId, name: '直营测试门店', address: '测试地址', phone: '10086', latitude: 31, longitude: 120, businessHours: '全天' } })
      expect(created.statusCode, created.body).toBe(200)
      const config = { mallViewingCapacity: 4, previousUpdatedAt: created.json().data.updatedAt, reason: '更新看车容量' }
      const configure = () => app.inject({ method: 'PATCH', url: `${path}/${storeId}/configuration`, headers, payload: config })
      await checkDenied(configure)
      const updated = await configure()
      expect(updated.statusCode, updated.body).toBe(200)
      expect(updated.json().data.mallViewingCapacity).toBe(4)
      expect((await app.inject({ method: 'PATCH', url: `${path}/${storeId}/configuration`, headers, payload: config })).statusCode).toBe(409)
      await access(false)
      for (const url of [path, `${path}/cities`]) {
        expect((await app.inject({ url, headers })).statusCode).toBe(403)
      }
      await access(true)
      const stores = await app.inject({ url: path, headers })
      expect(stores.statusCode, stores.body).toBe(200)
      expect(stores.json().data.stores).toContainEqual(expect.objectContaining({ id: storeId, name: '直营测试门店' }))
      const upload = await app.inject({
        method: 'POST', url: `${path}/${storeId}/images/upload?purpose=cover`,
        headers: { ...headers, 'content-type': 'multipart/form-data; boundary=store-test' },
        payload: Buffer.concat([
          Buffer.from('--store-test\r\nContent-Disposition: form-data; name="file"; filename="store.png"\r\nContent-Type: image/png\r\n\r\n'),
          Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'),
          Buffer.from('\r\n--store-test--\r\n')
        ])
      })
      expect(upload.statusCode, upload.body).toBe(200)
      const { assetId, url, store } = upload.json().data
      expect(url).toMatch(/^https:\/\/media\.test\//)
      expect(store).toMatchObject({ id: storeId, images: [url] })
      expect((await state()).store?.images).toEqual([url])
      const asset = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId }, include: { references: true } })
      expect(asset).toMatchObject({ url, references: [{ ownerType: 'store', ownerId: storeId, field: 'images', purpose: 'cover' }] })
      expect(memoryOss.has(asset.objectKey!)).toBe(true)
      const cities = await app.inject({ method: 'GET', url: `${path}/cities`, headers })
      expect(cities.statusCode, cities.body).toBe(200)
      expect(cities.json().data.cities).toContainEqual({ id: cityId, name: '修改城市', storeCount: 1 })
      expect((await app.inject({ method: 'DELETE', url: `${path}/cities/${cityId}`, headers })).statusCode).toBe(409)
      await prisma.storeOperationLog.deleteMany({ where: { storeId } })
      await prisma.store.delete({ where: { id: storeId } })
      const removeCity = () => app.inject({ method: 'DELETE', url: `${path}/cities/${cityId}`, headers })
      await checkDenied(removeCity)
      expect((await removeCity()).statusCode).toBe(200)
      expect(await prisma.city.findUnique({ where: { id: cityId } })).toBeNull()
    } finally {
      await prisma.fileAssetReference.deleteMany({ where: { ownerType: 'store', ownerId: storeId } })
      await prisma.fileAsset.deleteMany({ where: { uploadedBy: actorId } })
      memoryOss.clear()
      await prisma.storeOperationLog.deleteMany({ where: { storeId } })
      await prisma.store.deleteMany({ where: { id: storeId } })
      await prisma.city.deleteMany({ where: { id: cityId } })
      await prisma.account.delete({ where: { id: actorId } })
    }
  })
  it('saves viewing capacity in canonical store configuration and preserves it when omitted', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const url = `/api/admin/v1/stores/${STORE_ID}/configuration`
    const update = await app.inject({ method: 'PATCH', url, headers, payload: { mallViewingCapacity: 2, reason: '看车接待容量调整' } })
    expect(update.statusCode, update.body).toBe(200)
    expect(update.json().data.mallViewingCapacity).toBe(2)
    const omitted = await app.inject({ method: 'PATCH', url, headers, payload: { reason: '保留当前容量' } })
    expect(omitted.json().data.mallViewingCapacity).toBe(2)
    expect((await app.inject({ method: 'PATCH', url, headers, payload: { mallViewingCapacity: 0 } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url, headers, payload: { mallViewingCapacity: 1.5 } })).statusCode).toBe(400)
    await app.inject({ method: 'PATCH', url, headers, payload: { mallViewingCapacity: 1 } })
  })
  it('updates and deletes cities with dependency protection', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/stores/cities',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: ' Test City Before Rename '
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdCity = createResponse.json().data
    createdCrudCityId = createdCity.id
    expect(createdCity).toMatchObject({
      id: expect.stringMatching(/^city_/),
      name: 'Test City Before Rename',
      storeCount: 0
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/stores/cities/${createdCrudCityId}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: ' Test City After Rename '
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: createdCrudCityId,
        name: 'Test City After Rename',
        storeCount: 0
      }
    })

    const protectedDeleteResponse = await app.inject({
      method: 'DELETE',
      url: '/api/admin/v1/stores/cities/330100',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(protectedDeleteResponse.statusCode).toBe(409)
    expect(protectedDeleteResponse.json()).toMatchObject({
      code: 409,
      message: '城市仍有关联门店、营地或托管申请，不能删除'
    })

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/admin/v1/stores/cities/${createdCrudCityId}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(deleteResponse.statusCode).toBe(200)
    expect(deleteResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: createdCrudCityId,
        deleted: true
      }
    })
  })

  it('creates cities and stores, updates scope and status with audit logs', async () => {
    const cityResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/stores/cities',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: ' Test Store CRUD City '
      }
    })

    expect(cityResponse.statusCode).toBe(200)
    const createdStoreCity = cityResponse.json().data
    createdCrudCityId = createdStoreCity.id
    expect(createdStoreCity).toMatchObject({
      id: expect.stringMatching(/^city_/),
      name: 'Test Store CRUD City'
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/stores',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        cityId: createdCrudCityId,
        storeType: 'direct',
        name: ' Test CRUD Store ',
        address: ' No. 100 Test Road ',
        phone: ' 0571-00000000 ',
        latitude: 30.1234,
        longitude: 120.5678,
        businessHours: ' 09:00-18:00 ',
        openingDate: '2026-05-05',
        description: ' Created by contract test ',
        images: [' https://example.com/store/crud.jpg '],
        facilities: [' parking ', ' charging '],
        services: [' pickup ', ' return '],
        serviceArea: {
          radiusKm: 35,
          description: 'Urban delivery and pickup'
        },
        serviceCapabilities: [{ code: 'pickup', name: '取车交付', enabled: false }],
        notificationReceivers: [{ name: '店长', phone: '13900000000', role: 'pc_admin', channels: ['in_app'] }],
        defaultAssignees: [{ taskType: 'pickup', assigneeId: 'mobile-admin-seed', assigneeName: '执行员', assigneePhone: '13700000000' }],
        reason: 'initial setup'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdStore = createResponse.json().data
    createdCrudStoreId = createdStore.id
    expect(createdStore).not.toHaveProperty('notificationReceivers')
    expect(createdStore).not.toHaveProperty('defaultAssignees')
    expect(createdStore).toMatchObject({
      serviceCapabilities: [expect.objectContaining({ code: 'pickup', enabled: false })],
      id: expect.stringMatching(/^store_/),
      cityId: createdCrudCityId,
      cityName: 'Test Store CRUD City',
      storeType: 'direct',
      name: 'Test CRUD Store',
      latitude: 30.1234,
      longitude: 120.5678,
      status: 'active',
      serviceArea: {
        radiusKm: 35,
        description: 'Urban delivery and pickup'
      }
    })
    expect(createdStore.auditLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'create',
          operatorId: expect.any(String),
          reason: 'initial setup'
        })
      ])
    )

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/stores/${createdCrudStoreId}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        storeType: 'direct',
        latitude: 30.4321,
        longitude: 120.8765,
        businessHours: '10:00-19:00',
        serviceArea: {
          radiusKm: 50,
          description: 'Expanded service radius'
        },
        reason: 'scope expansion'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: createdCrudStoreId,
        storeType: 'direct',
        latitude: 30.4321,
        longitude: 120.8765,
        businessHours: '10:00-19:00',
        serviceArea: {
          radiusKm: 50,
          description: 'Expanded service radius'
        },
        auditLogs: expect.arrayContaining([
          expect.objectContaining({
            action: 'update_profile',
            reason: 'scope expansion'
          })
        ])
      }
    })

    const statusResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/stores/${createdCrudStoreId}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'disabled',
        reason: 'temporary renovation'
      }
    })

    expect(statusResponse.statusCode).toBe(200)
    expect(statusResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: createdCrudStoreId,
        storeType: 'direct',
        status: 'disabled',
        auditLogs: expect.arrayContaining([
          expect.objectContaining({
            action: 'update_status',
            reason: 'temporary renovation'
          })
        ])
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/stores/${createdCrudStoreId}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: createdCrudStoreId,
        status: 'disabled',
        auditLogs: expect.arrayContaining([
          expect.objectContaining({ action: 'create' }),
          expect.objectContaining({ action: 'update_profile' }),
          expect.objectContaining({ action: 'update_status' })
        ])
      }
    })
  })

  it('lists stores with city and operational summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/stores?cityId=330100&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        stores: expect.arrayContaining([
          expect.objectContaining({
            id: STORE_ID,
            cityId: '330100',
            cityName: '杭州',
            storeType: 'direct',
            name: '杭州西湖门店',
            services: expect.arrayContaining(['pickup']),
            facilities: expect.arrayContaining(['充电桩']),
            serviceCapabilities: expect.arrayContaining([
              expect.objectContaining({
                code: 'pickup',
                enabled: true
              })
            ]),
            serviceFeeRules: expect.arrayContaining([
              expect.objectContaining({
                code: 'basic_service',
                amount: 99
              })
            ]),
            crossStoreReturnRules: expect.objectContaining({
              enabled: true,
              pricingMode: 'distance'
            }),
            summary: expect.objectContaining({
              vehicleCount: expect.any(Number),
              pickupOrderCount: expect.any(Number),
              returnOrderCount: expect.any(Number)
            })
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
  })

  it('returns store detail and updates profile fields', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/stores/${STORE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json().data).not.toHaveProperty('notificationReceivers')
    expect(detailResponse.json().data).not.toHaveProperty('defaultAssignees')
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: STORE_ID,
        storeType: 'direct',
        openingDate: '2022-03-18',
        services: expect.arrayContaining(['maintenance']),
        serviceCapabilities: expect.arrayContaining([
          expect.objectContaining({
            code: 'maintenance',
            name: '维保整备',
            enabled: true
          })
        ]),
        serviceFeeRules: expect.arrayContaining([
          expect.objectContaining({
            code: 'night_delivery',
            enabled: false
          })
        ]),
        crossStoreReturnRules: expect.objectContaining({
          baseFee: 200,
          perKmFee: 3,
          freeDistanceKm: 30,
          description: '\u5f02\u5e97\u8fd8\u8f66\u6309\u91cc\u7a0b\u89c4\u5219\u8ba1\u8d39'
        }),
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/stores/${STORE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        storeType: 'direct',
        phone: '0571-88990000',
        businessHours: '08:30-19:30',
        facilities: ['停车场', '交付区'],
        services: ['取还车', '异地还车咨询']
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: STORE_ID,
        storeType: 'direct',
        phone: '0571-88990000',
        businessHours: '08:30-19:30',
        facilities: ['停车场', '交付区'],
        services: ['取还车', '异地还车咨询']
      }
    })
  })

  it('updates service capabilities without restoring obsolete staff assignments', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/stores/${STORE_ID}/configuration`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        serviceCapabilities: [
          {
            code: 'pickup',
            name: '取车交付',
            enabled: true,
            description: '门店支持取车交付'
          },
          {
            code: 'rescue',
            name: '道路救援',
            enabled: true,
            description: '门店支持救援协同'
          }
        ],
        notificationReceivers: [
          {
            accountId: 'pc-admin-seed',
            name: '门店店长',
            phone: '0571-88990000',
            role: 'store_manager',
            channels: ['sms']
          }
        ],
        defaultAssignees: [
          {
            taskType: 'return',
            assigneeId: 'mobile-admin-seed',
            assigneeName: '现场执行员',
            assigneePhone: '13700000000'
          }
        ]
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().data).not.toHaveProperty('notificationReceivers')
    expect(response.json().data).not.toHaveProperty('defaultAssignees')
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: STORE_ID,
        serviceCapabilities: [
          expect.objectContaining({ code: 'pickup', enabled: true }),
          expect.objectContaining({ code: 'rescue', enabled: true })
        ],
      }
    })
  })

  it('门店建档不再提供通知人或指派候选接口', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/stores/configuration-options',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(404)
  })
})
