import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { toEnterpriseBookingRequestPayload } from '../src/services/enterprise-booking-service.js'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { payEnterpriseGuaranteeWithWallet } from '../src/services/enterprise-guarantee-wallet.js'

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
    expect(record).not.toBeNull()
    if (!record) throw new Error('Enterprise booking fixture missing')
    const future = toEnterpriseBookingRequestPayload({ ...record, status: 'constructor', settlementStatus: 'future_status' })
    expect(future.statusText).toBe('状态待核查')
    expect(future.readinessSummary.items).toContainEqual(expect.objectContaining({ code: 'settlement', statusText: '状态待核查' }))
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

  it('denies the unmapped admin invoice action without changing a paid and settled master order', async () => {
    const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const master = await prisma.enterpriseMasterOrder.create({ data: {
      masterOrderNo: `TEST-${crypto.randomUUID()}`, accountId: account.id,
      status: 'settled', paymentStatus: 'paid', totalAmount: 10000, actualAmount: 10000, paidAmount: 10000
    } })
    try {
      const response = await app.inject({
        method: 'POST', url: `/api/admin/v1/enterprise-master-orders/${master.id}/invoice`,
        headers: { authorization: `Bearer ${adminToken}` }
      })
      expect(response.statusCode).toBe(403)
      expect(await prisma.enterpriseInvoice.count({ where: { masterOrderId: master.id } })).toBe(0)
      expect(await prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: master.id } })).toEqual(master)
    } finally {
      await prisma.enterpriseMasterOrder.delete({ where: { id: master.id } })
    }
  })

  it('freezes and debits a shared guarantee only once and leaves an ineligible ledger unchanged', async () => {
    const account = await prisma.account.create({ data: {
      phone: `176${crypto.randomUUID().replace(/\D/g, '').padEnd(8, '0').slice(0, 8)}`,
      passwordHash: 'test-only', nickname: '企业共享保证金测试账户', userType: 'customer', roles: [], balance: 100000
    } })
    try {
      const master = await prisma.enterpriseMasterOrder.create({ data: {
        masterOrderNo: `TEST-${crypto.randomUUID()}`, accountId: account.id
      } })
      const createGuarantee = (status: string) => prisma.enterpriseGuaranteeLedger.create({ data: {
        guaranteeNo: `TEST-${crypto.randomUUID()}`, masterOrderId: master.id, accountId: account.id,
        guaranteeType: 'vehicle', amount: 10000, status, reason: '隔离测试'
      } })
      const pending = await createGuarantee('pending')
      const released = await createGuarantee('released')
      const pay = (id: string) => app.inject({
        method: 'POST', url: `/api/admin/v1/enterprise-guarantees/${id}/pay-wallet`,
        headers: { authorization: `Bearer ${adminToken}` }
      })
      expect((await pay(pending.id)).statusCode).toBe(403)
      expect(await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: pending.id } })).toEqual(pending)
      expect(await prisma.walletTransaction.count({ where: { accountId: account.id } })).toBe(0)
      expect(await prisma.walletFreezeLedger.count({ where: { accountId: account.id } })).toBe(0)

      const operator = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
      const payDirect = (id: string) => payEnterpriseGuaranteeWithWallet(prisma, id, operator.id)
      const results = await Promise.all([payDirect(pending.id), payDirect(pending.id)])
      for (const result of results) {
        expect(result).toMatchObject({ guaranteeNo: pending.guaranteeNo, status: 'frozen', amount: 10000 })
      }
      await expect(payDirect(released.id)).rejects.toMatchObject({ statusCode: 409 })
      expect(await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: pending.id } }))
        .toMatchObject({ status: 'frozen', frozenAmount: 10000 })
      expect(await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: released.id } })).toEqual(released)
      expect(await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ balance: 90000 })
      expect(await prisma.walletFreezeLedger.findMany({ where: { accountId: account.id } }))
        .toEqual([expect.objectContaining({ relatedId: pending.id, amount: 10000 })])
      expect(await prisma.walletTransaction.findMany({ where: { accountId: account.id } }))
        .toEqual([expect.objectContaining({ relatedId: pending.id, amount: 10000 })])
    } finally {
      await prisma.walletTransaction.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFreezeLedger.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFundingMovement.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFundingLot.deleteMany({ where: { accountId: account.id } })
      await prisma.enterpriseMasterOrder.deleteMany({ where: { accountId: account.id } })
      await prisma.account.delete({ where: { id: account.id } })
    }
  })
})
