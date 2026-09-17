import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

const TEST_VEHICLE_IDS = [
  'vehicle_inventory_calendar_a',
  'vehicle_inventory_calendar_b',
  'vehicle_inventory_calendar_c'
]
const TEST_CITY_ID = 'city_inventory_calendar'
const TEST_STORE_ID = 'store_inventory_calendar'
const TEST_TRANSFER_TO_STORE_ID = 'store_inventory_calendar_transfer_to'
const TEST_ORDER_NO = 'ADMIN_INV_CAL_ORDER'
const TEST_LOCK_ORDER_NOS = ['ADMIN_INV_CAL_LOCKED', 'ADMIN_INV_CAL_MAINT']
const TEST_TRANSFER_ID = 'vehicle_inventory_calendar_transfer_b'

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

async function cleanupInventoryCalendarFixtures() {
  await prisma.vehicleTransferRecord.deleteMany({
    where: {
      OR: [
        { id: TEST_TRANSFER_ID },
        { vehicleId: { in: TEST_VEHICLE_IDS } },
        { fromStoreId: { in: [TEST_STORE_ID, TEST_TRANSFER_TO_STORE_ID] } },
        { toStoreId: { in: [TEST_STORE_ID, TEST_TRANSFER_TO_STORE_ID] } }
      ]
    }
  })

  await prisma.vehicleLock.deleteMany({
    where: {
      OR: [
        { vehicleId: { in: TEST_VEHICLE_IDS } },
        { orderNo: { in: [TEST_ORDER_NO, ...TEST_LOCK_ORDER_NOS] } }
      ]
    }
  })

  await prisma.order.deleteMany({
    where: {
      OR: [
        { orderNo: TEST_ORDER_NO },
        { vehicleId: { in: TEST_VEHICLE_IDS } }
      ]
    }
  })

  await prisma.vehicle.deleteMany({
    where: {
      id: {
        in: TEST_VEHICLE_IDS
      }
    }
  })

  await prisma.storeOperationLog.deleteMany({
    where: {
      storeId: { in: [TEST_STORE_ID, TEST_TRANSFER_TO_STORE_ID] }
    }
  })

  await prisma.store.deleteMany({
    where: {
      id: { in: [TEST_STORE_ID, TEST_TRANSFER_TO_STORE_ID] }
    }
  })

  await prisma.city.deleteMany({
    where: {
      id: TEST_CITY_ID
    }
  })
}

async function seedInventoryCalendarFixtures() {
  await cleanupInventoryCalendarFixtures()

  const model = await prisma.vehicleModelCatalog.findFirst({
    orderBy: { createdAt: 'asc' }
  })

  if (!model) {
    throw new Error('seeded vehicle model missing')
  }

  await prisma.city.create({
    data: {
      id: TEST_CITY_ID,
      name: '库存日历测试城市'
    }
  })

  await prisma.store.create({
    data: {
      id: TEST_STORE_ID,
      cityId: TEST_CITY_ID,
      name: 'Inventory Calendar Store',
      address: 'Inventory calendar contract address',
      phone: '0571-00000000',
      latitude: 30.25,
      longitude: 120.16,
      businessHours: '09:00-18:00',
      images: [],
      facilities: [],
      services: []
    }
  })

  await prisma.store.create({
    data: {
      id: TEST_TRANSFER_TO_STORE_ID,
      cityId: TEST_CITY_ID,
      name: 'Inventory Calendar Transfer Store',
      address: 'Inventory calendar transfer address',
      phone: '0571-00000001',
      latitude: 30.26,
      longitude: 120.17,
      businessHours: '09:00-18:00',
      images: [],
      facilities: [],
      services: []
    }
  })

  await prisma.vehicle.createMany({
    data: [
      {
        id: TEST_VEHICLE_IDS[0],
        modelCatalogId: model.id,
        storeId: TEST_STORE_ID,
        name: 'Inventory Calendar A',
        brand: 'Daodao',
        model: 'Calendar A',
        type: 'motorhome',
        status: 'available',
        dailyPrice: 68000,
        seats: 4,
        beds: 2,
        transmission: 'automatic',
        fuelType: 'diesel',
        description: 'Inventory calendar contract vehicle A',
        image: 'https://example.com/inventory-a.jpg',
        images: ['https://example.com/inventory-a.jpg'],
        features: ['inventory-calendar'],
        tags: ['contract-test'],
        licensePlate: 'INV-CAL-A',
        vin: 'INV-CALENDAR-A-2026',
        sourceType: 'self_operated'
      },
      {
        id: TEST_VEHICLE_IDS[1],
        modelCatalogId: model.id,
        storeId: TEST_STORE_ID,
        name: 'Inventory Calendar B',
        brand: 'Daodao',
        model: 'Calendar B',
        type: 'motorhome',
        status: 'available',
        dailyPrice: 72000,
        seats: 6,
        beds: 4,
        transmission: 'automatic',
        fuelType: 'diesel',
        description: 'Inventory calendar contract vehicle B',
        image: 'https://example.com/inventory-b.jpg',
        images: ['https://example.com/inventory-b.jpg'],
        features: ['inventory-calendar'],
        tags: ['contract-test'],
        licensePlate: 'INV-CAL-B',
        vin: 'INV-CALENDAR-B-2026',
        sourceType: 'self_operated'
      },
      {
        id: TEST_VEHICLE_IDS[2],
        modelCatalogId: model.id,
        storeId: TEST_TRANSFER_TO_STORE_ID,
        name: 'Inventory Calendar C',
        brand: 'Daodao',
        model: 'Calendar C',
        type: 'motorhome',
        status: 'available',
        dailyPrice: 80000,
        seats: 4,
        beds: 2,
        transmission: 'automatic',
        fuelType: 'diesel',
        description: 'Inventory calendar contract vehicle C',
        image: 'https://example.com/inventory-c.jpg',
        images: ['https://example.com/inventory-c.jpg'],
        features: ['inventory-calendar'],
        tags: ['contract-test'],
        licensePlate: 'INV-CAL-C',
        vin: 'INV-CALENDAR-C-2026',
        sourceType: 'self_operated'
      }
    ]
  })

  await prisma.order.create({
    data: {
      orderNo: TEST_ORDER_NO,
      accountId: customerId,
      vehicleId: TEST_VEHICLE_IDS[0],
      pickupStoreId: TEST_STORE_ID,
      returnStoreId: TEST_STORE_ID,
      pickupTime: new Date('2026-09-10T10:00:00.000Z'),
      returnTime: new Date('2026-09-11T10:00:00.000Z'),
      status: 'confirmed',
      totalAmount: 136000,
      actualAmount: 136000,
      contactName: 'Inventory Calendar Customer',
      contactPhone: '13800000000'
    }
  })

  await prisma.vehicleLock.createMany({
    data: [
      {
        vehicleId: TEST_VEHICLE_IDS[0],
        accountId: customerId,
        orderNo: TEST_LOCK_ORDER_NOS[0],
        startDate: new Date('2026-09-12T00:00:00.000Z'),
        endDate: new Date('2026-09-12T23:59:59.000Z'),
        expiresAt: new Date('2026-09-12T23:59:59.000Z'),
        lockType: 'manual_unavailable',
        reason: 'reserved for local operation',
        createdById: customerId
      },
      {
        vehicleId: TEST_VEHICLE_IDS[1],
        accountId: customerId,
        orderNo: TEST_LOCK_ORDER_NOS[1],
        startDate: new Date('2026-09-12T00:00:00.000Z'),
        endDate: new Date('2026-09-12T23:59:59.000Z'),
        expiresAt: new Date('2026-09-12T23:59:59.000Z'),
        lockType: 'maintenance',
        reason: 'scheduled maintenance',
        createdById: customerId
      }
    ]
  })

  await prisma.vehicleTransferRecord.create({
    data: {
      id: TEST_TRANSFER_ID,
      vehicleId: TEST_VEHICLE_IDS[1],
      fromStoreId: TEST_STORE_ID,
      toStoreId: TEST_TRANSFER_TO_STORE_ID,
      statusAfterTransfer: 'available',
      scheduledAt: new Date('2026-09-11T00:00:00.000Z'),
      transferredAt: new Date('2026-09-11T23:59:59.000Z'),
      reason: 'scheduled cross-store transfer',
      createdById: customerId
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
  await seedInventoryCalendarFixtures()
})

afterAll(async () => {
  await cleanupInventoryCalendarFixtures()
  await app.close()
})

describe('admin vehicle inventory calendar contract', () => {
  it('returns vehicle-day occupancy, lock and utilization summaries for PC operations', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/vehicles/inventory-calendar?storeId=${TEST_STORE_ID}&startDate=2026-09-10&endDate=2026-09-12`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    const payload = response.json()
    expect(payload).toMatchObject({
      code: 0,
      message: 'success'
    })
    expect(payload.data).toMatchObject({
      startDate: '2026-09-10',
      endDate: '2026-09-12',
      summary: {
        vehicleCount: 2,
        dayCount: 3,
        totalVehicleDays: 6,
        availableDays: 1,
        occupiedDays: 2,
        inTransitDays: 1,
        maintenanceDays: 1,
        lockedDays: 1,
        offlineDays: 0,
        utilizationRate: 33.33,
        utilizationBreakdown: [
          { status: 'available', label: '可租车日', days: 1, percentage: 16.67 },
          { status: 'occupied', label: '订单占用', days: 2, percentage: 33.33 },
          { status: 'in_transit', label: '调拨在途', days: 1, percentage: 16.67 },
          { status: 'maintenance', label: '维修整备', days: 1, percentage: 16.67 },
          { status: 'locked', label: '运营锁定', days: 1, percentage: 16.67 },
          { status: 'offline', label: '不可用', days: 0, percentage: 0 },
          { status: 'in_use', label: '使用中', days: 0, percentage: 0 }
        ],
        transferFlowSummary: {
          transferCount: 1,
          vehicleCount: 1,
          routeCount: 1,
          inTransitVehicleDays: 1,
          plannedTransferCount: 1,
          missingScheduleCount: 0,
          sameDayCompletedCount: 1,
          earlyCompletedCount: 0,
          extendedTransferCount: 0,
          statusBreakdown: [
            { status: 'same_day_completed', label: '当日完成调拨', count: 1, percentage: 100 }
          ],
          routeRecords: [
            expect.objectContaining({
              routeKey: `${TEST_STORE_ID}->${TEST_TRANSFER_TO_STORE_ID}`,
              routeLabel: 'Inventory Calendar Store -> Inventory Calendar Transfer Store',
              transferCount: 1,
              vehicleCount: 1,
              inTransitVehicleDays: 1,
              plannedTransferCount: 1,
              sameDayCompletedCount: 1,
              statusAfterTransferCounts: {
                available: 1
              },
              reasons: ['scheduled cross-store transfer'],
              statusBreakdown: [
                { status: 'same_day_completed', label: '当日完成调拨', count: 1, percentage: 100 }
              ]
            })
          ]
        },
        storeBreakdown: [
          {
            storeId: TEST_STORE_ID,
            storeName: 'Inventory Calendar Store',
            cityId: TEST_CITY_ID,
            cityName: '库存日历测试城市',
            vehicleCount: 2,
            dayCount: 3,
            totalVehicleDays: 6,
            availableDays: 1,
            occupiedDays: 2,
            inTransitDays: 1,
            maintenanceDays: 1,
            lockedDays: 1,
            offlineDays: 0,
            inUseDays: 0,
            utilizationRate: 33.33
          }
        ],
        storeRiskAlerts: [
          {
            storeId: TEST_STORE_ID,
            storeName: 'Inventory Calendar Store',
            level: 'warning',
            code: 'low_available_days',
            metric: 'availableRate',
            value: 16.67,
            threshold: 20
          },
          {
            storeId: TEST_STORE_ID,
            storeName: 'Inventory Calendar Store',
            level: 'warning',
            code: 'high_non_order_blocked_days',
            metric: 'nonOrderBlockedRate',
            value: 50,
            threshold: 50
          }
        ],
        vehicleUtilization: [
          expect.objectContaining({
            vehicleId: TEST_VEHICLE_IDS[1],
            vehicleName: 'Inventory Calendar B',
            licensePlate: 'INV-CAL-B',
            storeId: TEST_STORE_ID,
            totalVehicleDays: 3,
            availableDays: 1,
            occupiedDays: 0,
            inTransitDays: 1,
            maintenanceDays: 1,
            lockedDays: 0,
            nonOrderBlockedDays: 2,
            utilizationRate: 0,
            availableRate: 33.33,
            nonOrderBlockedRate: 66.67
          }),
          expect.objectContaining({
            vehicleId: TEST_VEHICLE_IDS[0],
            vehicleName: 'Inventory Calendar A',
            licensePlate: 'INV-CAL-A',
            storeId: TEST_STORE_ID,
            totalVehicleDays: 3,
            availableDays: 0,
            occupiedDays: 2,
            inTransitDays: 0,
            maintenanceDays: 0,
            lockedDays: 1,
            nonOrderBlockedDays: 1,
            utilizationRate: 66.67,
            availableRate: 0,
            nonOrderBlockedRate: 33.33
          })
        ]
      }
    })
    expect(payload.data.summary.storeRiskAlerts.map((alert: { message: string }) => alert.message)).toEqual([
      'Inventory Calendar Store 可租车日不足，请优先检查调拨、整备或运营锁定安排',
      'Inventory Calendar Store 非订单占用车日偏高，请复核调拨在途、维修整备和运营锁定原因'
    ])
    expect(payload.data.days).toEqual(expect.arrayContaining([
      expect.objectContaining({
        date: '2026-09-10',
        occupied: 1,
        available: 1
      }),
      expect.objectContaining({
        date: '2026-09-11',
        occupied: 1,
        inTransit: 1
      }),
      expect.objectContaining({
        date: '2026-09-12',
        maintenance: 1,
        locked: 1
      })
    ]))

    const vehicleA = payload.data.vehicles.find((vehicle: { id: string }) => vehicle.id === TEST_VEHICLE_IDS[0])
    const vehicleB = payload.data.vehicles.find((vehicle: { id: string }) => vehicle.id === TEST_VEHICLE_IDS[1])

    expect(vehicleA).toMatchObject({
      id: TEST_VEHICLE_IDS[0],
      storeId: TEST_STORE_ID
    })
    expect(vehicleA.days).toEqual(expect.arrayContaining([
      expect.objectContaining({
        date: '2026-09-10',
        status: 'occupied',
        source: 'order',
        orderNos: [TEST_ORDER_NO]
      }),
      expect.objectContaining({
        date: '2026-09-11',
        status: 'occupied',
        source: 'order',
        orderNos: [TEST_ORDER_NO]
      }),
      expect.objectContaining({
        date: '2026-09-12',
        status: 'locked',
        source: 'lock',
        lockTypes: ['manual_unavailable']
      })
    ]))
    expect(vehicleB.days).toEqual(expect.arrayContaining([
      expect.objectContaining({
        date: '2026-09-10',
        status: 'available',
        source: 'vehicle'
      }),
      expect.objectContaining({
        date: '2026-09-11',
        status: 'in_transit',
        source: 'transfer',
        transferIds: [TEST_TRANSFER_ID],
        transferRouteLabels: ['Inventory Calendar Store -> Inventory Calendar Transfer Store']
      }),
      expect.objectContaining({
        date: '2026-09-12',
        status: 'maintenance',
        source: 'lock',
        lockTypes: ['maintenance']
      })
    ]))
  })

  it('returns store-level utilization ranking for city inventory views', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/vehicles/inventory-calendar?cityId=${TEST_CITY_ID}&startDate=2026-09-10&endDate=2026-09-12`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    const payload = response.json()
    expect(payload.data.summary).toMatchObject({
      vehicleCount: 3,
      dayCount: 3,
      totalVehicleDays: 9,
      availableDays: 4,
      occupiedDays: 2,
      inTransitDays: 1,
      maintenanceDays: 1,
      lockedDays: 1,
      utilizationRate: 22.22,
      storeBreakdown: [
        expect.objectContaining({
          storeId: TEST_STORE_ID,
          vehicleCount: 2,
          totalVehicleDays: 6,
          availableDays: 1,
          occupiedDays: 2,
          inTransitDays: 1,
          maintenanceDays: 1,
          lockedDays: 1,
          utilizationRate: 33.33
        }),
        expect.objectContaining({
          storeId: TEST_TRANSFER_TO_STORE_ID,
          vehicleCount: 1,
          totalVehicleDays: 3,
          availableDays: 3,
          occupiedDays: 0,
          utilizationRate: 0
        })
      ]
    })
    expect(payload.data.summary.storeBreakdown[0].utilizationBreakdown).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'occupied', days: 2, percentage: 33.33 }),
      expect.objectContaining({ status: 'in_transit', days: 1, percentage: 16.67 })
    ]))
    expect(payload.data.summary.storeBreakdown[1].utilizationBreakdown).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'available', days: 3, percentage: 100 })
    ]))
    expect(payload.data.summary.transferFlowSummary).toMatchObject({
      transferCount: 1,
      routeCount: 1,
      inTransitVehicleDays: 1,
      routeRecords: [
        expect.objectContaining({
          fromStoreId: TEST_STORE_ID,
          toStoreId: TEST_TRANSFER_TO_STORE_ID,
          latestScheduledAt: '2026-09-11T00:00:00.000Z',
          latestTransferredAt: '2026-09-11T23:59:59.000Z'
        })
      ]
    })
    expect(payload.data.summary.vehicleUtilization).toEqual([
      expect.objectContaining({
        vehicleId: TEST_VEHICLE_IDS[1],
        nonOrderBlockedRate: 66.67,
        utilizationRate: 0
      }),
      expect.objectContaining({
        vehicleId: TEST_VEHICLE_IDS[0],
        nonOrderBlockedRate: 33.33,
        utilizationRate: 66.67
      }),
      expect.objectContaining({
        vehicleId: TEST_VEHICLE_IDS[2],
        storeId: TEST_TRANSFER_TO_STORE_ID,
        availableDays: 3,
        nonOrderBlockedRate: 0,
        utilizationRate: 0
      })
    ])
    expect(payload.data.summary.storeRiskAlerts).toEqual(expect.arrayContaining([
      expect.objectContaining({
        storeId: TEST_STORE_ID,
        code: 'low_available_days',
        level: 'warning'
      }),
      expect.objectContaining({
        storeId: TEST_STORE_ID,
        code: 'high_non_order_blocked_days',
        level: 'warning'
      }),
      expect.objectContaining({
        storeId: TEST_TRANSFER_TO_STORE_ID,
        code: 'zero_occupied_days',
        level: 'info',
        metric: 'occupancyRate',
        value: 0,
        threshold: 0
      })
    ]))
  })
})
