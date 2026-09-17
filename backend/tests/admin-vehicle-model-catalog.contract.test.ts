import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let createdModelId = ''
let createdModelCode = ''
let createdVehicleId = ''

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

async function resetCatalogFixtures() {
  await prisma.vehicle.deleteMany({
    where: {
      OR: [
        createdVehicleId ? { id: createdVehicleId } : undefined,
        { licensePlate: '浙A-RV777' },
        { vin: 'LDDRV202605050777' }
      ].filter(Boolean) as never[]
    } as never
  })

  const modelDelegate = (prisma as unknown as {
    vehicleModelCatalog?: {
      deleteMany: (input: { where: { OR: Array<Record<string, string>> } }) => Promise<unknown>
    }
  }).vehicleModelCatalog

  await modelDelegate?.deleteMany({
    where: {
      OR: [
        createdModelId ? { id: createdModelId } : undefined,
        createdModelCode ? { code: createdModelCode } : undefined,
        { name: '合同测试车型' }
      ].filter((item): item is { id: string } | { code: string } | { name: string } => Boolean(item))
    }
  })

  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'vehicles',
      targetId: {
        in: [createdModelId, createdVehicleId].filter(Boolean)
      }
    }
  })

  createdModelId = ''
  createdModelCode = ''
  createdVehicleId = ''
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await resetCatalogFixtures()
})

afterEach(async () => {
  await resetCatalogFixtures()
})

afterAll(async () => {
  await app.close()
})

describe('admin vehicle model catalog and vehicle create contract', () => {
  it('rejects non PC admins for model catalog mutations', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/models',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        name: '合同测试车型',
        brand: '测试品牌',
        defaultDailyPrice: 888,
        reason: 'customer should not create vehicle model'
      }
    })

    expect(response.statusCode).toBe(403)
  })

  it('creates and updates model catalog entries then creates a vehicle from the model', async () => {
    const createModelResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/models',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: '合同测试车型',
        brand: '测试品牌',
        model: 'V90 Plus',
        type: 'motorhome_c',
        defaultDailyPrice: 888,
        seats: 6,
        beds: 4,
        transmission: 'automatic',
        fuelType: 'diesel',
        description: '<p>车型库合同测试模板</p><p><img src="https://example.com/models/v90-plus-cover.jpg" alt=""></p>',
        image: 'https://example.com/models/v90-plus-cover.jpg',
        images: ['https://example.com/models/v90-plus-cover.jpg'],
        features: ['独立卫浴', '太阳能'],
        tags: ['合同测试'],
        status: 'active',
        reason: 'contract test model create'
      }
    })

    expect(createModelResponse.statusCode).toBe(200)
    const model = createModelResponse.json().data as { id: string; code: string }
    createdModelId = model.id
    createdModelCode = model.code
    expect(createModelResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        code: expect.stringMatching(/^VM-[0-9A-Z]{8}$/),
        name: '合同测试车型',
        brand: '测试品牌',
        description: '<p>车型库合同测试模板</p><p><img src="https://example.com/models/v90-plus-cover.jpg" alt=""></p>',
        defaultDailyPrice: 888,
        status: 'active'
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/models?keyword=合同测试&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json().data.models).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: model.id,
          code: model.code
        })
      ])
    )

    const uploadResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/assets/upload',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'content-type': 'multipart/form-data; boundary=boundary'
      },
      payload:
        '--boundary\r\n' +
        'Content-Disposition: form-data; name="file"; filename="vehicle-model-contract.txt"\r\n' +
        'Content-Type: text/plain\r\n\r\n' +
        'vehicle model upload contract\r\n' +
        '--boundary--\r\n'
    })

    expect(uploadResponse.statusCode).toBe(200)
    expect(uploadResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        url: expect.stringContaining('/uploads/vehicle-models/'),
        publicPath: expect.stringContaining('/uploads/vehicle-models/')
      }
    })

    const updateModelResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/vehicles/models/${model.id}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        defaultDailyPrice: 899,
        features: ['独立卫浴', '太阳能', '大冰箱'],
        tags: ['合同测试', '高配'],
        status: 'active',
        reason: 'contract test model update'
      }
    })

    expect(updateModelResponse.statusCode).toBe(200)
    expect(updateModelResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: model.id,
        defaultDailyPrice: 899,
        features: ['独立卫浴', '太阳能', '大冰箱'],
        tags: ['合同测试', '高配']
      }
    })

    const createVehicleResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        modelCatalogId: model.id,
        storeId: 'store_hz_001',
        status: 'available',
        licensePlate: '浙A-RV777',
        vin: 'LDDRV202605050777',
        sourceType: 'self_operated',
        operationCertificateNo: '浙交运管字RV777',
        insuranceStatus: 'valid',
        insuranceExpireAt: '2026-12-31T00:00:00.000Z',
        inspectionExpireAt: '2027-05-31T00:00:00.000Z',
        assetOwner: '道道房车自营',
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
        modelCatalogId: model.id,
        storeId: 'store_hz_001',
        name: '合同测试车型',
        brand: '测试品牌',
        model: 'V90 Plus',
        dailyPrice: 899,
        licensePlate: '浙A-RV777',
        vin: 'LDDRV202605050777'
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
    expect(publicDetail.vin).toBeUndefined()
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
})
