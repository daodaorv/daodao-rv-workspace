import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''

const STORE_ID = 'store_hz_001'
const CRUD_CITY_ID = 'test_city_store_crud'
const CRUD_STORE_ID = 'test_store_crud_scope'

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
  cityWhitelist: ['310000', '330100'],
  description: '支持沪杭核心门店异店还车'
}

const baseNotificationReceivers = [
  {
    name: '西湖门店值班',
    phone: '0571-12345678',
    role: 'store_manager',
    channels: ['sms', 'in_app']
  }
]

const baseDefaultAssignees = [
  {
    taskType: 'pickup',
    assigneeId: 'mobile-admin-seed',
    assigneeName: '现场执行员',
    assigneePhone: '13700000000'
  }
]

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
      notificationReceivers: baseNotificationReceivers,
      defaultAssignees: baseDefaultAssignees,
      status: 'active',
      serviceArea: {
        radiusKm: 35,
        coverageCities: ['330100'],
        description: 'Hangzhou city service area'
      }
    }
  })
}

async function cleanupCrudStoreFixture() {
  await prisma.store.deleteMany({
    where: { id: CRUD_STORE_ID }
  })
  await prisma.city.deleteMany({
    where: { id: CRUD_CITY_ID }
  })
}

beforeAll(async () => {
  app = await createApp()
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
  it('creates cities and stores, updates scope and status with audit logs', async () => {
    const cityResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/stores/cities',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        id: ` ${CRUD_CITY_ID} `,
        name: ' Test Store CRUD City '
      }
    })

    expect(cityResponse.statusCode).toBe(200)
    expect(cityResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CRUD_CITY_ID,
        name: 'Test Store CRUD City'
      }
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/stores',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        id: ` ${CRUD_STORE_ID} `,
        cityId: CRUD_CITY_ID,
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
          coverageCities: ['330100', CRUD_CITY_ID],
          description: 'Urban delivery and pickup'
        },
        reason: 'initial setup'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CRUD_STORE_ID,
        cityId: CRUD_CITY_ID,
        cityName: 'Test Store CRUD City',
        name: 'Test CRUD Store',
        latitude: 30.1234,
        longitude: 120.5678,
        status: 'active',
        serviceArea: {
          radiusKm: 35,
          coverageCities: ['330100', CRUD_CITY_ID],
          description: 'Urban delivery and pickup'
        },
        auditLogs: expect.arrayContaining([
          expect.objectContaining({
            action: 'create',
            operatorId: expect.any(String),
            reason: 'initial setup'
          })
        ])
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/stores/${CRUD_STORE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        latitude: 30.4321,
        longitude: 120.8765,
        businessHours: '10:00-19:00',
        serviceArea: {
          radiusKm: 50,
          coverageCities: [CRUD_CITY_ID],
          description: 'Expanded service radius'
        },
        reason: 'scope expansion'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CRUD_STORE_ID,
        latitude: 30.4321,
        longitude: 120.8765,
        businessHours: '10:00-19:00',
        serviceArea: {
          radiusKm: 50,
          coverageCities: [CRUD_CITY_ID],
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
      url: `/api/admin/v1/stores/${CRUD_STORE_ID}/status`,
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
        id: CRUD_STORE_ID,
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
      url: `/api/admin/v1/stores/${CRUD_STORE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CRUD_STORE_ID,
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
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: STORE_ID,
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
          cityWhitelist: ['310000', '330100']
        }),
        notificationReceivers: expect.arrayContaining([
          expect.objectContaining({
            name: '西湖门店值班',
            channels: ['sms', 'in_app']
          })
        ]),
        defaultAssignees: expect.arrayContaining([
          expect.objectContaining({
            taskType: 'pickup',
            assigneePhone: '13700000000'
          })
        ])
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/stores/${STORE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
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
        phone: '0571-88990000',
        businessHours: '08:30-19:30',
        facilities: ['停车场', '交付区'],
        services: ['取还车', '异地还车咨询']
      }
    })
  })

  it('updates service capabilities, fee rules, cross-store returns and store receivers', async () => {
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
        serviceFeeRules: [
          {
            code: 'basic_service',
            name: '基础服务费',
            amount: 88,
            unit: 'per_order',
            enabled: true,
            description: '取还车交付与基础讲解'
          },
          {
            code: 'deep_cleaning',
            name: '深度清洁费',
            amount: 160,
            unit: 'per_order',
            enabled: true,
            description: '重度污损时收取'
          }
        ],
        crossStoreReturnRules: {
          enabled: true,
          pricingMode: 'fixed',
          baseFee: 180,
          perKmFee: 0,
          freeDistanceKm: 20,
          cityWhitelist: ['330100'],
          description: '仅支持杭州城市内异店还车'
        },
        notificationReceivers: [
          {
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
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: STORE_ID,
        serviceCapabilities: [
          expect.objectContaining({ code: 'pickup', enabled: true }),
          expect.objectContaining({ code: 'rescue', enabled: true })
        ],
        serviceFeeRules: [
          expect.objectContaining({ code: 'basic_service', amount: 88 }),
          expect.objectContaining({ code: 'deep_cleaning', amount: 160 })
        ],
        crossStoreReturnRules: {
          enabled: true,
          pricingMode: 'fixed',
          baseFee: 180,
          perKmFee: 0,
          freeDistanceKm: 20,
          cityWhitelist: ['330100'],
          description: '仅支持杭州城市内异店还车'
        },
        notificationReceivers: [
          expect.objectContaining({
            name: '门店店长',
            phone: '0571-88990000',
            channels: ['sms']
          })
        ],
        defaultAssignees: [
          expect.objectContaining({
            taskType: 'return',
            assigneeName: '现场执行员'
          })
        ]
      }
    })
  })
})
