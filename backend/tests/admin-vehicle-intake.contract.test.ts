import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let createdVehicleId = ''
const richText = (text: string) => ({ schema: 'daodaorv.rich-content' as const, version: 1 as const, nodes: text ? [{ type: 'paragraph' as const, html: text }] : [], assets: [] })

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
  return response.json().data.token as string
}

async function resetIntakeFixtures() {
  await prisma.vehicle.deleteMany({
    where: {
      OR: [
        createdVehicleId ? { id: createdVehicleId } : undefined,
        { licensePlate: '浙A-RV777' }
      ].filter(Boolean) as never[]
    } as never
  })

  await prisma.brandModelProfile.deleteMany({ where: { brand: '合同测试独立品牌' } })

  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'vehicles',
      targetId: {
        in: [createdVehicleId].filter(Boolean)
      }
    }
  })

  createdVehicleId = ''
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await resetIntakeFixtures()
})

afterEach(async () => {
  await resetIntakeFixtures()
})

afterAll(async () => {
  await app.close()
})

describe('independent vehicle intake contract', () => {
  it('creates a vehicle without a catalog and preserves public privacy and audit records', async () => {
    const profile = await prisma.brandModelProfile.create({ data: {
      brand: '合同测试独立品牌', model: 'V90 Plus', vehicleType: 'motorhome_c', rentalBasePriceCents: 68000,
      images: [], features: []
    } })
    const createVehicleResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: '合同测试车型', brand: '合同测试独立品牌', model: 'V90 Plus',
        vehicleType: 'motorhome_c', brandModelProfileId: profile.id, businessForms: ['rental'],
        storeId: 'store_hz_001',
        status: 'available',
        licensePlate: '浙A-RV777',
        sourceType: 'self_operated',
        operationCertificateNo: '浙交运管字RV777',
        insuranceStatus: 'valid',
        insuranceExpireAt: '2026-12-31T00:00:00.000Z',
        inspectionExpireAt: '2027-05-31T00:00:00.000Z',
        adminNotes: '车型库创建车辆合同测试',
        reason: 'contract test vehicle create'
      }
    })

    expect(createVehicleResponse.statusCode).toBe(200)
    createdVehicleId = createVehicleResponse.json().data.id as string
    expect(createVehicleResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: expect.stringMatching(/^vehicle_[0-9a-z]{10}$/),
        storeId: 'store_hz_001',
        name: '合同测试车型',
        brand: '合同测试独立品牌',
        model: 'V90 Plus',
        rentalBasePriceCents: 68000,
        licensePlate: '浙A-RV777'
      }
    })

    const publicListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles?cityId=330100&storeId=store_hz_001&startDate=2026-10-01&endDate=2026-10-03&page=1&pageSize=20'
    })

    expect(publicListResponse.statusCode).toBe(200)
    expect(publicListResponse.json().data.list).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: createdVehicleId,
          name: '合同测试车型'
        })
      ])
    )

    const publicDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/vehicles/${createdVehicleId}`
    })

    expect(publicDetailResponse.statusCode).toBe(200)
    const publicDetail = publicDetailResponse.json().data
    expect(publicDetail.licensePlate).toBeUndefined()
    expect(publicDetail.adminNotes).toBeUndefined()
    expect(publicDetail.modelCatalogId).toBeUndefined()

    const auditResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/system/audit-logs?module=vehicles&targetId=${createdVehicleId}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json().data.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'vehicles.create',
          targetType: 'vehicle',
          targetId: createdVehicleId,
          reason: 'contract test vehicle create'
        })
      ])
    )
  })

  it('persists and echoes structured rich content on vehicle create', async () => {
    const richDescription = richText('<p>测试富文本描述 <strong>加粗</strong></p>')
    const profile = await prisma.brandModelProfile.create({ data: {
      brand: '合同测试独立品牌', model: 'V90 Desc', vehicleType: 'motorhome_c', rentalBasePriceCents: 50000,
      images: [], features: []
    } })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: '描述持久化测试', brand: '合同测试独立品牌', model: 'V90 Desc',
        vehicleType: 'motorhome_c', brandModelProfileId: profile.id, businessForms: ['rental'],
        storeId: 'store_hz_001', status: 'available',
        licensePlate: '浙A-RV777',
        sourceType: 'self_operated', richContent: richDescription, reason: 'description persistence test'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    createdVehicleId = createResponse.json().data.id as string

    const adminDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/vehicles/${createdVehicleId}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(adminDetailResponse.statusCode).toBe(200)
    expect(adminDetailResponse.json().data.richContent).toEqual(richDescription)

    const publicDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/vehicles/${createdVehicleId}`
    })

    expect(publicDetailResponse.statusCode).toBe(200)
    expect(publicDetailResponse.json().data.richContent).toEqual(richDescription)
    expect(publicDetailResponse.json().data).not.toHaveProperty('detailHtml')
  })

  it('returns empty description when vehicle has none, without retaining stale cache', async () => {
    const profile = await prisma.brandModelProfile.create({ data: {
      brand: '合同测试独立品牌', model: 'V90 Empty', vehicleType: 'motorhome_c', rentalBasePriceCents: 50000,
      images: [], features: []
    } })
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: '空描述测试', brand: '合同测试独立品牌', model: 'V90 Empty',
        vehicleType: 'motorhome_c', brandModelProfileId: profile.id, businessForms: ['rental'],
        storeId: 'store_hz_001', status: 'available',
        licensePlate: '浙A-RV777',
        sourceType: 'self_operated', richContent: richText(''), reason: 'empty description test'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    createdVehicleId = createResponse.json().data.id as string

    const publicDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/vehicles/${createdVehicleId}`
    })

    expect(publicDetailResponse.statusCode).toBe(200)
    expect(publicDetailResponse.json().data.richContent.nodes).toEqual([])
    expect(publicDetailResponse.json().data).not.toHaveProperty('detailHtml')
  })

  it('isolates vehicle description from subsequent brand model profile edits', async () => {
    const profileDescription = richText('<p>品牌原始描述</p>')
    const vehicleDescription = richText('<p>车辆自身描述</p>')
    const updatedProfileDescription = richText('<p>品牌修改后描述</p>')

    const createProfileResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/brand-models',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        brand: '合同测试独立品牌', model: '隔离测试型号',
        vehicleType: 'motorhome_c', seats: 4, beds: 2, rentalBasePriceCents: 50000,
        richContent: profileDescription, status: 'active'
      }
    })

    expect(createProfileResponse.statusCode).toBe(200)
    const profileId = createProfileResponse.json().data.id as string

    const createVehicleResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: '隔离测试车辆', brand: '合同测试独立品牌', model: '隔离测试型号',
        vehicleType: 'motorhome_c', businessForms: ['rental'],
        storeId: 'store_hz_001', status: 'available',
        licensePlate: '浙A-RV777',
        sourceType: 'self_operated', brandModelProfileId: profileId,
        richContent: vehicleDescription, reason: 'brand isolation test'
      }
    })

    expect(createVehicleResponse.statusCode).toBe(200)
    createdVehicleId = createVehicleResponse.json().data.id as string

    const adminDetailBeforeUpdate = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/vehicles/${createdVehicleId}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(adminDetailBeforeUpdate.json().data.richContent).toEqual(vehicleDescription)

    const patchProfileResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/brand-models/${profileId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { richContent: updatedProfileDescription }
    })

    // Assert the brand model profile was actually updated.
    expect(patchProfileResponse.statusCode).toBe(200)
    expect(patchProfileResponse.json().data.richContent).toEqual(updatedProfileDescription)

    const adminDetailAfterUpdate = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/vehicles/${createdVehicleId}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    // Vehicle description should be isolated from the brand model change.
    expect(adminDetailAfterUpdate.json().data.richContent).toEqual(vehicleDescription)
  })
})
