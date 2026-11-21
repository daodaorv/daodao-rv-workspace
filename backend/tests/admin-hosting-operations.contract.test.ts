import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerId = ''
let alternateCustomerId = ''

const BINDING_SOURCE = 'admin_ops_test'
const ORDER_NO_PREFIX = 'AHOP'

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

async function cleanupHostingOpsFixtures() {
  const orders = await prisma.order.findMany({
    where: {
      orderNo: {
        startsWith: ORDER_NO_PREFIX
      }
    },
    select: {
      id: true,
      orderNo: true
    }
  })
  const orderIds = orders.map((order) => order.id)

  if (orderIds.length > 0) {
    await prisma.fulfillmentTaskLog.deleteMany({
      where: {
        task: {
          orderId: {
            in: orderIds
          }
        }
      }
    })
    await prisma.fulfillmentTask.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.payment.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.orderStatusLog.deleteMany({
      where: {
        orderId: {
          in: orderIds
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

  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'hosting',
      targetType: 'hosting_vehicle_binding'
    }
  })

  await prisma.hostingVehicleBinding.deleteMany({
    where: {
      sourceType: BINDING_SOURCE
    }
  })

  await prisma.account.deleteMany({
    where: {
      phone: {
        startsWith: '138000088'
      }
    }
  })
}

async function createIncomeOrder(input: {
  orderNo: string
  vehicleId: string
  status: string
  actualAmount: number
  pickupTime: Date
  returnTime: Date
  remarks?: string | null
}) {
  const order = await prisma.order.create({
    data: {
      orderNo: input.orderNo,
      accountId: customerId,
      vehicleId: input.vehicleId,
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_sh_001',
      pickupTime: input.pickupTime,
      returnTime: input.returnTime,
      status: input.status,
      totalAmount: input.actualAmount,
      actualAmount: input.actualAmount,
      insuranceType: 'basic',
      remarks: input.remarks ?? null,
      contactName: 'hosting income operator',
      contactPhone: '13800000000'
    }
  })

  await prisma.orderStatusLog.create({
    data: {
      orderId: order.id,
      status: input.status,
      message: `seeded for admin hosting operations: ${input.orderNo}`
    }
  })

  return order
}

async function createAdminBinding(vehicleId = 'vehicle_002') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/admin/v1/hosting/vehicle-bindings',
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      accountId: customerId,
      vehicleId,
      status: 'active',
      sourceType: BINDING_SOURCE,
      plateNumber: '沪A-HOST2',
      location: '上海虹桥门店',
      insuranceStatus: 'valid through 2026-12-31',
      nextMaintenanceAt: '2026-07-01T00:00:00.000Z',
      contractNo: 'HC-2026-OPS-001',
      contractStatus: 'active',
      contractSignedAt: '2026-05-01T00:00:00.000Z',
      contractStartDate: '2026-05-01T00:00:00.000Z',
      contractEndDate: '2027-05-01T00:00:00.000Z',
      contractFileUrl: 'https://example.com/contracts/HC-2026-OPS-001.pdf',
      revenueSharePercent: 70,
      reason: 'admin hosting operation binding contract test'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data as { id: string }
}

async function createAdminBindingDirect(input: {
  accountId?: string
  vehicleId: string
  status?: string
  sourceType?: string
  plateNumber?: string
  insuranceStatus?: string | null
  nextMaintenanceAt?: Date | null
  contractNo?: string | null
  contractStatus?: string
  contractSignedAt?: Date | null
  contractStartDate?: Date | null
  contractEndDate?: Date | null
  contractFileUrl?: string | null
  signatureAssetUrl?: string | null
  revenueSharePercent?: number | null
}) {
  return prisma.hostingVehicleBinding.create({
    data: {
      accountId: input.accountId ?? customerId,
      vehicleId: input.vehicleId,
      status: input.status ?? 'active',
      sourceType: input.sourceType ?? BINDING_SOURCE,
      plateNumber: input.plateNumber ?? '沪A-HOST2',
      insuranceStatus: input.insuranceStatus,
      nextMaintenanceAt: input.nextMaintenanceAt,
      contractNo: input.contractNo,
      contractStatus: input.contractStatus ?? 'active',
      contractSignedAt: input.contractSignedAt,
      contractStartDate: input.contractStartDate,
      contractEndDate: input.contractEndDate,
      contractFileUrl: input.contractFileUrl,
      signatureAssetUrl: input.signatureAssetUrl,
      revenueSharePercent: input.revenueSharePercent ?? 70
    }
  })
}

async function ensureAlternateCustomer() {
  const account = await prisma.account.upsert({
    where: {
      phone: '13800008801'
    },
    update: {
      nickname: 'hosting ops alternate owner'
    },
    create: {
      phone: '13800008801',
      passwordHash: 'test-hash',
      nickname: 'hosting ops alternate owner',
      gender: 0,
      userType: 'customer',
      status: 'active',
      roles: ['customer'],
      balance: 0
    }
  })

  return account.id
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const customer = await prisma.account.findUnique({
    where: {
      phone: '13800000000'
    }
  })

  if (!customer) {
    throw new Error('seeded customer missing')
  }

  customerId = customer.id
  alternateCustomerId = await ensureAlternateCustomer()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await cleanupHostingOpsFixtures()
  alternateCustomerId = await ensureAlternateCustomer()
})

afterAll(async () => {
  await cleanupHostingOpsFixtures()
  await prisma.vehicle.deleteMany({ where: { id: { in: ['hosting-summary-active', 'hosting-summary-paused'] } } })
  await app.close()
})

describe('admin hosting operations contract', () => {
  it('requires pc admin permission for hosting operations endpoints', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/vehicle-bindings?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({
      code: 403
    })
  })

  it('creates and updates hosted vehicle contract bindings while keeping owner APIs clean', async () => {
    const binding = await createAdminBinding()

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/hosting/vehicle-bindings?keyword=${encodeURIComponent('HOST2')}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        bindings: expect.arrayContaining([
          expect.objectContaining({
            id: binding.id,
            accountId: customerId,
            account: expect.objectContaining({
              phone: '13800000000'
            }),
            vehicleId: 'vehicle_002',
            vehicle: expect.objectContaining({
              id: 'vehicle_002',
              storeId: 'store_sh_001'
            }),
            status: 'active',
            sourceType: BINDING_SOURCE,
            plateNumber: '沪A-HOST2',
            contractNo: 'HC-2026-OPS-001',
            contractStatus: 'active',
            revenueSharePercent: 70,
            incomeSummary: {
              totalIncome: 0,
              todayPending: 0,
              monthEstimate: 0
            }
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const ownerVehiclesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/vehicles',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(ownerVehiclesResponse.statusCode).toBe(200)
    expect(ownerVehiclesResponse.json().data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'vehicle_002',
          plateNumber: '沪A-HOST2'
        })
      ])
    )
    expect(ownerVehiclesResponse.json().data[0]).not.toHaveProperty('contractFileUrl')

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/hosting/vehicle-bindings/${binding.id}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'paused',
        contractStatus: 'paused',
        contractEndDate: '2026-12-31T00:00:00.000Z',
        revenueSharePercent: 65,
        reason: 'temporary pause during maintenance'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: binding.id,
        status: 'paused',
        contractStatus: 'paused',
        revenueSharePercent: 65
      }
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'hosting',
        targetType: 'hosting_vehicle_binding',
        targetId: binding.id
      }
    })
    expect(auditCount).toBeGreaterThanOrEqual(2)
  })

  it('lists hosting income ledger across owned vehicles', async () => {
    await createAdminBinding()

    const now = new Date()
    const todayStart = new Date(now)
    todayStart.setHours(9, 0, 0, 0)
    const tomorrow = new Date(todayStart)
    tomorrow.setDate(tomorrow.getDate() + 1)

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 2, 10, 0, 0, 0)
    const monthEnd = new Date(monthStart)
    monthEnd.setDate(monthEnd.getDate() + 2)

    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}A`,
      vehicleId: 'vehicle_002',
      status: 'in_use',
      actualAmount: 120_000,
      pickupTime: todayStart,
      returnTime: tomorrow
    })
    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}B`,
      vehicleId: 'vehicle_002',
      status: 'completed',
      actualAmount: 80_000,
      pickupTime: monthStart,
      returnTime: monthEnd
    })
    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}C`,
      vehicleId: 'vehicle_002',
      status: 'completed',
      actualAmount: 50_000,
      pickupTime: monthStart,
      returnTime: monthEnd,
      remarks: 'hosting-owner-order:HSUADMINOPS'
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/hosting/income-ledger?accountId=${customerId}&vehicleId=vehicle_002&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        summary: {
          totalIncome: 2500,
          todayPending: 1200,
          monthEstimate: 2500
        },
        incomeRecords: expect.arrayContaining([
          expect.objectContaining({
            vehicleId: 'vehicle_002',
            amount: 1200
          }),
          expect.objectContaining({
            vehicleId: 'vehicle_002',
            amount: 800
          })
        ]),
        pagination: {
          current: 1,
          pageSize: 20,
          total: 3,
          pages: 1
        }
      }
    })
  })

  it('returns asset operation summary from real bindings, contracts and income orders', async () => {
    await prisma.vehicle.createMany({ data: ['hosting-summary-active', 'hosting-summary-paused'].map(id => ({
      id, storeId: 'store_hz_001', name: id, brand: '测试品牌', model: '测试车型',
      status: 'available', seats: 4, beds: 2, transmission: '自动', fuelType: '柴油',
      image: '', images: [], features: [], tags: []
    })) })
    const now = new Date()
    const contractEndDate = new Date(now)
    contractEndDate.setDate(contractEndDate.getDate() + 10)
    const maintenanceAt = new Date(now)
    maintenanceAt.setDate(maintenanceAt.getDate() + 7)
    const incomeStart = new Date(now.getFullYear(), now.getMonth(), 3, 9, 0, 0, 0)
    const incomeEnd = new Date(incomeStart)
    incomeEnd.setDate(incomeEnd.getDate() + 2)

    await createAdminBindingDirect({
      vehicleId: 'hosting-summary-active',
      status: 'active',
      plateNumber: '沪A-OPS1',
      insuranceStatus: 'valid through 2026-12-31',
      nextMaintenanceAt: maintenanceAt,
      contractNo: 'HC-2026-OPS-READY',
      contractStatus: 'active',
      contractSignedAt: new Date('2026-05-01T00:00:00.000Z'),
      contractStartDate: new Date('2026-05-01T00:00:00.000Z'),
      contractEndDate,
      contractFileUrl: 'https://example.com/contracts/HC-2026-OPS-READY.pdf',
      signatureAssetUrl: 'https://example.com/signatures/HC-2026-OPS-READY.png'
    })
    await createAdminBindingDirect({
      accountId: alternateCustomerId,
      vehicleId: 'hosting-summary-paused',
      status: 'paused',
      plateNumber: '沪A-OPS2',
      insuranceStatus: null,
      nextMaintenanceAt: null,
      contractNo: null,
      contractStatus: 'draft',
      contractSignedAt: null,
      contractStartDate: null,
      contractEndDate: null,
      contractFileUrl: null,
      signatureAssetUrl: null
    })
    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}D`,
      vehicleId: 'hosting-summary-active',
      status: 'completed',
      actualAmount: 90_000,
      pickupTime: incomeStart,
      returnTime: incomeEnd
    })
    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}E`,
      vehicleId: 'hosting-summary-paused',
      status: 'completed',
      actualAmount: 30_000,
      pickupTime: incomeStart,
      returnTime: incomeEnd,
      remarks: 'hosting-owner-order:AHOP-OWNER-ORDER'
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/hosting/vehicle-bindings?keyword=${encodeURIComponent('OPS')}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        assetOperationSummary: {
          totalBindingCount: 2,
          activeBindingCount: 1,
          pausedBindingCount: 1,
          terminatedBindingCount: 0,
          pendingBindingCount: 0,
          contractActiveCount: 1,
          contractExpiringSoonCount: 1,
          contractMissingCount: 1,
          assetRiskCount: 2,
          totalIncome: 1200,
          monthEstimate: 1200,
          averageIncomePerActiveVehicle: 1200,
          assetRiskRecords: expect.arrayContaining([
            expect.objectContaining({
              vehicleId: 'hosting-summary-active',
              riskType: 'contract_expiring_soon',
              riskLevel: 'warning'
            }),
            expect.objectContaining({
              vehicleId: 'hosting-summary-active',
              riskType: 'maintenance_due_soon',
              riskLevel: 'warning'
            }),
            expect.objectContaining({
              vehicleId: 'hosting-summary-paused',
              riskType: 'contract_missing',
              riskLevel: 'warning'
            })
          ])
        }
      }
    })
  })
})
