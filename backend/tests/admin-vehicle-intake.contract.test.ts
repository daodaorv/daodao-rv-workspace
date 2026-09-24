import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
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

async function resetIntakeFixtures() {
  await prisma.vehicle.deleteMany({
    where: {
      OR: [
        createdVehicleId ? { id: createdVehicleId } : undefined,
        { licensePlate: '浙A-RV777' },
        { vin: 'LDDRV202605050777' }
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
    const createVehicleResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: '合同测试车型', brand: '合同测试独立品牌', model: 'V90 Plus',
        vehicleType: 'motorhome_c', rentalBasePriceCents: 68000, businessForms: ['rental'],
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
        storeId: 'store_hz_001',
        name: '合同测试车型',
        brand: '合同测试独立品牌',
        model: 'V90 Plus',
        rentalBasePriceCents: 68000,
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
