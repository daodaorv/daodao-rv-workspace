import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''
let customerId = ''

const ENTERPRISE_COMPANY = '企业团建合同测试公司'
const ADMIN_ENTERPRISE_COMPANY = 'PC 企业需求测试公司'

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

async function cleanupEnterpriseFixtures() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      targetType: 'enterprise_booking_request'
    }
  }).catch(() => undefined)
  await prisma.enterpriseBookingRequest.deleteMany({
    where: {
      OR: [
        { companyName: ENTERPRISE_COMPANY },
        { companyName: ADMIN_ENTERPRISE_COMPANY },
        { companyName: { startsWith: '[TEST] 企业团建' } }
      ]
    }
  }).catch(() => undefined)
  if (customerId) {
    await prisma.account.update({
      where: { id: customerId },
      data: {
        status: 'active',
        riskLevel: 'normal',
        riskTags: [],
        riskRemark: null,
        riskUpdatedAt: null,
        riskUpdatedById: null
      }
    }).catch(() => undefined)
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const customer = await prisma.account.findUnique({
    where: { phone: '13800000000' },
    select: { id: true }
  })
  if (!customer) {
    throw new Error('seeded customer account missing')
  }
  customerId = customer.id
  customerToken = await login('13800000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupEnterpriseFixtures()
})

afterAll(async () => {
  await cleanupEnterpriseFixtures()
  await app.close()
})

describe('enterprise booking request contract', () => {
  it('creates user-side enterprise group booking requests with readiness fields', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/enterprise-bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        companyName: ENTERPRISE_COMPANY,
        contactName: '张经理',
        contactPhone: '13800000000',
        contactEmail: 'team@example.com',
        businessScenario: 'team_building',
        vehicleCount: 4,
        attendeeCount: 28,
        startTime: '2026-07-01T09:00:00.000Z',
        endTime: '2026-07-03T18:00:00.000Z',
        pickupCity: '杭州',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        itinerary: '杭州集合，莫干山团建，两晚三天',
        budgetAmount: 68000,
        contractRequired: true,
        invoiceRequired: true,
        creditRequired: true,
        settlementMethod: 'monthly_settlement'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        requestNo: expect.stringMatching(/^EB\d{8}/),
        companyName: ENTERPRISE_COMPANY,
        businessScenario: 'team_building',
        budgetAmount: 68000,
        status: 'pending',
        statusText: '待运营评估',
        pickupStoreName: expect.any(String),
        readinessSummary: {
          requiredTotal: 4,
          readyTotal: 0,
          allRequiredReady: false,
          items: expect.arrayContaining([
            expect.objectContaining({ code: 'contract', label: '合同', status: 'pending' }),
            expect.objectContaining({ code: 'invoice', label: '发票', status: 'pending' }),
            expect.objectContaining({ code: 'credit', label: '授信', status: 'pending' }),
            expect.objectContaining({ code: 'settlement', label: '对公结算', status: 'pending' })
          ])
        }
      }
    })

    const record = await prisma.enterpriseBookingRequest.findUnique({
      where: {
        requestNo: response.json().data.requestNo
      }
    })
    expect(record?.budgetAmount).toBe(6800000)
    expect(record?.accountId).toBe(customerId)
  })

  it('blocks enterprise booking creation for blocked risk accounts before side effects', async () => {
    await prisma.account.update({
      where: { id: customerId },
      data: {
        riskLevel: 'blocked',
        riskTags: ['enterprise_blacklist'],
        riskRemark: '企业需求风控拦截',
        riskUpdatedAt: new Date(),
        riskUpdatedById: customerId
      }
    })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/enterprise-bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        companyName: ENTERPRISE_COMPANY,
        contactName: '李经理',
        contactPhone: '13800000000',
        businessScenario: 'enterprise_rental',
        vehicleCount: 2,
        attendeeCount: 12,
        startTime: '2026-07-01T09:00:00.000Z',
        endTime: '2026-07-02T18:00:00.000Z'
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json().message).toBe('账号已被限制下单，请联系客服处理')
    await expect(prisma.enterpriseBookingRequest.count({ where: { companyName: ENTERPRISE_COMPANY } })).resolves.toBe(0)
  })

  it('lets PC admin list, create and review enterprise booking readiness without fake settlement', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/enterprise-bookings',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        accountId: customerId,
        companyName: ADMIN_ENTERPRISE_COMPANY,
        contactName: '王经理',
        contactPhone: '13800000000',
        businessScenario: 'long_term_contract',
        vehicleCount: 8,
        attendeeCount: 40,
        startTime: '2026-08-01T09:00:00.000Z',
        endTime: '2026-08-31T18:00:00.000Z',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        budgetAmount: 188000,
        creditRequired: true,
        settlementMethod: 'offline_bank_transfer',
        riskNotes: '需要核验企业付款主体'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const requestNo = createResponse.json().data.requestNo as string

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/enterprise-bookings?keyword=${encodeURIComponent(ADMIN_ENTERPRISE_COMPANY)}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        requests: [
          expect.objectContaining({
            requestNo,
            companyName: ADMIN_ENTERPRISE_COMPANY,
            budgetAmount: 188000,
            readinessSummary: expect.objectContaining({
              requiredTotal: 4,
              readyTotal: 0
            })
          })
        ],
        summary: expect.objectContaining({
          total: 1,
          pendingCount: expect.any(Number),
          budgetAmount: 188000
        })
      }
    })

    const reviewResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/enterprise-bookings/${encodeURIComponent(requestNo)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'approved',
        contractStatus: 'ready',
        invoiceStatus: 'pending',
        creditStatus: 'ready',
        settlementStatus: 'blocked',
        reviewRemark: '合同与授信已准备，对公收款待财务确认'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      data: {
        requestNo,
        status: 'approved',
        readinessSummary: {
          requiredTotal: 4,
          readyTotal: 2,
          blockedTotal: 1,
          allRequiredReady: false
        },
        reviewedById: expect.any(String)
      }
    })

    const audit = await prisma.adminAuditLog.findFirst({
      where: {
        targetType: 'enterprise_booking_request',
        targetId: createResponse.json().data.id,
        action: 'enterprise.booking.review'
      }
    })
    expect(audit?.reason).toBe('合同与授信已准备，对公收款待财务确认')
  })
})
