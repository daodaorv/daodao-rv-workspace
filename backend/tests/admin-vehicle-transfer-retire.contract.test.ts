import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''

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

async function resetLifecycleFixtures() {
  const transferDelegate = (prisma as unknown as {
    vehicleTransferRecord?: {
      deleteMany: (input: { where: { vehicleId: string } }) => Promise<unknown>
    }
  }).vehicleTransferRecord

  await transferDelegate?.deleteMany({
    where: {
      vehicleId: 'vehicle_001'
    }
  })

  const operationRecordDelegate = (prisma as unknown as {
    vehicleOperationRecord?: {
      deleteMany: (input: { where: { vehicleId: string; recordType?: string } }) => Promise<unknown>
    }
  }).vehicleOperationRecord

  await operationRecordDelegate?.deleteMany({
    where: {
      vehicleId: 'vehicle_001',
      recordType: 'retire'
    }
  })

  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'vehicles',
      targetId: 'vehicle_001',
      action: {
        in: ['vehicles.transfer.create', 'vehicles.retire.create']
      }
    }
  })

  const admin = await prisma.account.findUnique({ where: { phone: '13900000000' }, select: { id: true } })
  if (admin) {
    await prisma.fileAsset.deleteMany({
      where: {
        uploadedBy: admin.id,
        objectKey: { startsWith: 'private/vehicles/vehicle_001/attachment/' }
      }
    })
  }

  await prisma.vehicle.update({
    where: { id: 'vehicle_001' },
    data: {
      storeId: 'store_hz_001',
      status: 'available'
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
  await resetLifecycleFixtures()
})

afterEach(async () => {
  await resetLifecycleFixtures()
})

afterAll(async () => {
  await app.close()
})

describe('admin vehicle transfer and retire contract', () => {
  it('rejects non PC admins for vehicle transfer mutations', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/vehicle_001/transfers',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        toStoreId: 'store_hz_002',
        reason: 'customer should not transfer vehicles'
      }
    })

    expect(response.statusCode).toBe(403)
  })

  it('transfers a vehicle across stores with transfer records and audit logs', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/vehicle_001/transfers',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        toStoreId: 'store_hz_002',
        scheduledAt: '2026-10-01T09:30:00.000Z',
        statusAfterTransfer: 'maintenance',
        reason: 'seasonal fleet relocation'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        vehicleId: 'vehicle_001',
        fromStoreId: 'store_hz_001',
        toStoreId: 'store_hz_002',
        statusAfterTransfer: 'maintenance',
        reason: 'seasonal fleet relocation'
      }
    })

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: 'vehicle_001' }
    })
    expect(vehicle?.storeId).toBe('store_hz_002')
    expect(vehicle?.status).toBe('maintenance')

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json().data.transferRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          vehicleId: 'vehicle_001',
          fromStoreId: 'store_hz_001',
          toStoreId: 'store_hz_002',
          reason: 'seasonal fleet relocation'
        })
      ])
    )

    const auditResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs?module=vehicles&action=vehicles.transfer.create&targetType=vehicle&targetId=vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json().data.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'vehicles.transfer.create',
          reason: 'seasonal fleet relocation'
        })
      ])
    )
  })

  it('rejects transfer to the current store', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/vehicle_001/transfers',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        toStoreId: 'store_hz_001',
        reason: 'same store transfer should be rejected'
      }
    })

    expect(response.statusCode).toBe(409)
  })

  it('retires a vehicle with operation records, audit logs and public availability protection', async () => {
    const admin = await prisma.account.findUnique({ where: { phone: '13900000000' }, select: { id: true } })
    if (!admin) throw new Error('admin fixture missing')
    const assetId = `vehicle-retire-${Date.now()}`
    await prisma.fileAsset.create({
      data: {
        id: assetId,
        kind: 'vehicle-operation-attachment',
        url: '',
        path: `private/vehicles/vehicle_001/attachment/${assetId}.pdf`,
        objectKey: `private/vehicles/vehicle_001/attachment/${assetId}.pdf`,
        filename: `${assetId}.pdf`,
        mimeType: 'application/pdf',
        size: 10,
        uploadedBy: admin.id,
        storageProvider: 'oss',
        mirrorStatus: 'synced'
      }
    })
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/vehicle_001/retire',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        retireType: 'retired',
        occurredAt: '2026-11-01T08:00:00.000Z',
        reason: 'fleet lifecycle complete',
        description: 'Removed from rentable fleet after lifecycle review',
        assetIds: [assetId]
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        vehicle: {
          id: 'vehicle_001',
          status: 'retired'
        },
        operationRecord: {
          vehicleId: 'vehicle_001',
          recordType: 'retire',
          title: 'fleet lifecycle complete',
        description: 'Removed from rentable fleet after lifecycle review'
        }
      }
    })

    const publicListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles?cityId=330100&storeId=store_hz_001&startDate=2026-12-10&endDate=2026-12-12&page=1&pageSize=20'
    })

    expect(publicListResponse.statusCode).toBe(200)
    expect(publicListResponse.json().data.list).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'vehicle_001'
        })
      ])
    )

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json().data.operationRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          recordType: 'retire',
          title: 'fleet lifecycle complete'
        })
      ])
    )

    const auditResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs?module=vehicles&action=vehicles.retire.create&targetType=vehicle&targetId=vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json().data.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'vehicles.retire.create',
          reason: 'fleet lifecycle complete'
        })
      ])
    )
  })
})
