import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerId = ''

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

async function resetVehicleState() {
  await prisma.vehicleOperationRecord.deleteMany({
    where: {
      vehicleId: 'vehicle_001'
    }
  })

  await prisma.vehicle.update({
    where: { id: 'vehicle_001' },
      data: {
        status: 'available',
        sourceType: 'self_operated',
        telematicsProvider: null,
        telematicsDeviceId: null,
        telematicsBindingStatus: 'unbound',
        telematicsActivatedAt: null,
        telematicsLastEventAt: null
      }
  })

  await prisma.vehicleLock.deleteMany({
    where: {
      vehicleId: 'vehicle_001',
      orderNo: 'ADMIN_VEHICLE_LOCK'
    }
  })

  await prisma.vehicleLock.create({
    data: {
      vehicleId: 'vehicle_001',
      accountId: customerId,
      orderNo: 'ADMIN_VEHICLE_LOCK',
      startDate: new Date('2026-05-10T10:00:00.000Z'),
      endDate: new Date('2026-05-12T10:00:00.000Z'),
      expiresAt: new Date('2099-01-01T00:00:00.000Z')
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const customer = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!customer) {
    throw new Error('seeded customer missing')
  }

  customerId = customer.id
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await resetVehicleState()
})

afterEach(async () => {
  await resetVehicleState()
})

afterAll(async () => {
  await app.close()
})

describe('admin vehicles contract', () => {
  it('lists the vehicle resource ledger with store, lock, order and hosting summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles?keyword=vehicle_001&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        vehicles: expect.arrayContaining([
          expect.objectContaining({
            id: 'vehicle_001',
            storeId: 'store_hz_001',
            sourceType: 'self_operated',
            status: 'available',
            rentalBasePriceCents: expect.any(Number),
            store: expect.objectContaining({
              id: 'store_hz_001',
              cityId: '330100'
            }),
            summary: expect.objectContaining({
              activeLockCount: expect.any(Number),
              orderCount: expect.any(Number),
              hostingBindingCount: expect.any(Number)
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

  it('returns vehicle detail with lock calendar and recent orders', async () => {
    await prisma.vehicle.update({
      where: { id: 'vehicle_001' },
      data: {
        operationCertificateNo: null,
        insuranceExpireAt: new Date('2020-01-01T00:00:00.000Z'),
        inspectionExpireAt: new Date('2020-01-01T00:00:00.000Z'),
        nextMaintenanceAt: new Date('2020-01-01T00:00:00.000Z')
      }
    })

    await prisma.vehicleOperationRecord.create({
      data: {
        vehicleId: 'vehicle_001',
        recordType: 'maintenance',
        title: '里程回填',
        status: 'completed',
        occurredAt: new Date('2026-05-20T09:00:00.000Z'),
        costCents: 0,
        mileage: 12880,
        attachments: []
      }
    })

    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: 'vehicle_001',
        sourceType: 'self_operated',
        store: expect.objectContaining({
          id: 'store_hz_001'
        }),
        lockCalendar: expect.arrayContaining([
          expect.objectContaining({
            orderNo: 'ADMIN_VEHICLE_LOCK'
          })
        ]),
        summary: expect.objectContaining({
          latestMileage: 12880,
          latestMileageAt: '2026-05-20T09:00:00.000Z',
          latestOperationAt: '2026-05-20T09:00:00.000Z',
          riskAlerts: expect.arrayContaining([
            expect.objectContaining({
              code: 'operation_certificate_missing'
            }),
            expect.objectContaining({
              code: 'insurance_expired'
            }),
            expect.objectContaining({
              code: 'inspection_expired'
            }),
            expect.objectContaining({
              code: 'maintenance_overdue'
            })
          ]),
          telematicsReadiness: expect.objectContaining({
            ready: false,
            bindingStatus: 'unbound',
            missing: expect.arrayContaining([
              expect.objectContaining({ code: 'telematics_provider_missing' }),
              expect.objectContaining({ code: 'telematics_device_missing' }),
              expect.objectContaining({ code: 'telematics_binding_not_ready' }),
              expect.objectContaining({ code: 'telematics_event_missing' })
            ])
          })
        }),
        recentOrders: expect.any(Array),
        hostingBindings: expect.any(Array)
      }
    })
  })

  it('updates vehicle telematics binding readiness without creating fake device events', async () => {
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/vehicles/vehicle_001/profile',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        telematicsProvider: 'iot_vendor',
        telematicsDeviceId: 'IMEI-860000000000001',
        telematicsBindingStatus: 'bound',
        telematicsActivatedAt: '2026-05-30T09:00:00.000Z',
        reason: 'contract test telematics binding'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        telematicsProvider: 'iot_vendor',
        telematicsDeviceId: 'IMEI-860000000000001',
        telematicsBindingStatus: 'bound',
        telematicsActivatedAt: '2026-05-30T09:00:00.000Z',
        telematicsLastEventAt: null,
        summary: expect.objectContaining({
          telematicsReadiness: expect.objectContaining({
            ready: false,
            missing: expect.arrayContaining([
              expect.objectContaining({ code: 'telematics_event_missing' })
            ])
          })
        })
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json().data.summary.telematicsReadiness).toMatchObject({
      provider: 'iot_vendor',
      deviceId: 'IMEI-860000000000001',
      bindingStatus: 'bound',
      ready: false
    })
  })

  it('updates vehicle status for operational control', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/vehicles/vehicle_001/status',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'maintenance',
        reason: 'scheduled inspection'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: 'vehicle_001',
        status: 'maintenance'
      }
    })

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: 'vehicle_001' }
    })
    expect(vehicle?.status).toBe('maintenance')
  })
})
