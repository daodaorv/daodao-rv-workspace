import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerId = ''
let originalPcAdminPermissions: string[] | null = null

const TEST_PACKAGE_ID = 'membership_entitlement_contract_package'
const TEST_PACKAGE_NAME = '台账测试会员包'
const TEST_PACKAGE_PRICE = 68
const TEST_BENEFIT_IDS = [
  'membership_entitlement_discount',
  'membership_entitlement_coupon',
  'membership_entitlement_free_service',
  'membership_entitlement_priority_booking',
  'membership_entitlement_deposit_waiver',
  'membership_entitlement_dedicated_support'
]

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { phone, password }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

function normalizePermissionList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

async function ensurePcAdminMembershipPermission() {
  const record = await prisma.adminRolePermission.findUnique({ where: { roleCode: 'pc_admin' } })
  originalPcAdminPermissions = record ? normalizePermissionList(record.permissions) : null
  const permissions = new Set(originalPcAdminPermissions ?? [])
  permissions.add('membership.packages.manage')

  await prisma.adminRolePermission.upsert({
    where: { roleCode: 'pc_admin' },
    update: { permissions: Array.from(permissions) },
    create: {
      roleCode: 'pc_admin',
      roleName: 'PC管理员',
      roleType: 'admin',
      permissions: Array.from(permissions)
    }
  })
}

async function restorePcAdminMembershipPermission() {
  if (originalPcAdminPermissions === null) {
    await prisma.adminRolePermission.deleteMany({ where: { roleCode: 'pc_admin' } })
    return
  }

  await prisma.adminRolePermission.update({
    where: { roleCode: 'pc_admin' },
    data: { permissions: originalPcAdminPermissions }
  })
}

async function cleanupEntitlementFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'membership',
      OR: [
        { action: { startsWith: 'membership.entitlement.' } },
        { action: { startsWith: 'membership.refund.' } },
        { action: 'membership.growth.adjust' }
      ]
    }
  }).catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "MembershipGrowthLedger" WHERE "accountId" = $1 OR "sourceId" LIKE $2', customerId || '__missing__', 'DDR41%').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "MembershipRefund" WHERE "orderNo" LIKE $1 OR "refundNo" LIKE $2', 'MB%', 'MRF%').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "MembershipOrder" WHERE "accountId" = $1 OR "orderNo" LIKE $2', customerId || '__missing__', 'MB%').catch(() => undefined)

  await prisma.membershipEntitlementEvent.deleteMany({
    where: {
      entitlement: {
        OR: [
          { benefitId: { in: TEST_BENEFIT_IDS } },
          { packageId: TEST_PACKAGE_ID }
        ]
      }
    }
  })
  await prisma.membershipEntitlement.deleteMany({
    where: {
      OR: [
        { benefitId: { in: TEST_BENEFIT_IDS } },
        { packageId: TEST_PACKAGE_ID }
      ]
    }
  })
  await prisma.membershipPackageBenefit.deleteMany({ where: { packageId: TEST_PACKAGE_ID } })
  await prisma.membershipPackage.deleteMany({ where: { id: TEST_PACKAGE_ID } })
  await prisma.membershipBenefit.deleteMany({ where: { id: { in: TEST_BENEFIT_IDS } } })

  if (customerId) {
    await prisma.account.update({
      where: { id: customerId },
      data: {
        memberTagName: null,
        memberStartedAt: null,
        memberEndsAt: null,
        memberAutoRenew: false,
        memberPackageId: null
      }
    })
  }
}

async function resetEntitlementFixture() {
  await cleanupEntitlementFixture()

  await prisma.membershipBenefit.createMany({
    data: [
      {
        id: TEST_BENEFIT_IDS[0],
        name: '台账租车折扣',
        description: '台账测试折扣权益',
        icon: 'discount',
        type: 'DISCOUNT',
        value: '租车 95 折',
        grantQuantity: 1,
        validityDays: 180,
        active: true,
        sort: 1
      },
      {
        id: TEST_BENEFIT_IDS[1],
        name: '台账会员优惠券',
        description: '台账测试优惠券权益',
        icon: 'coupon',
        type: 'COUPON',
        value: '100 元券',
        grantQuantity: 1,
        validityDays: 30,
        active: true,
        sort: 2
      },
      {
        id: TEST_BENEFIT_IDS[2],
        name: '免费露营服务',
        description: '可免费使用露营配套服务',
        icon: 'service',
        type: 'FREE_SERVICE',
        value: '2 次',
        grantQuantity: 2,
        validityDays: 30,
        active: true,
        sort: 3
      },
      {
        id: TEST_BENEFIT_IDS[3],
        name: '优先预约',
        description: '热门车辆优先预约',
        icon: 'priority',
        type: 'PRIORITY_BOOKING',
        value: '3 次',
        grantQuantity: 3,
        validityDays: 90,
        active: true,
        sort: 4
      },
      {
        id: TEST_BENEFIT_IDS[4],
        name: '押金减免',
        description: '租车押金减免资格',
        icon: 'deposit',
        type: 'DEPOSIT_WAIVER',
        value: '1 次',
        grantQuantity: 1,
        validityDays: 180,
        active: true,
        sort: 5
      },
      {
        id: TEST_BENEFIT_IDS[5],
        name: '专属客服',
        description: '会员专属客服优先响应',
        icon: 'support',
        type: 'DEDICATED_SUPPORT',
        value: '1 次',
        grantQuantity: 1,
        validityDays: 180,
        active: true,
        sort: 6
      }
    ]
  })

  await prisma.membershipPackage.create({
    data: {
      id: TEST_PACKAGE_ID,
      name: TEST_PACKAGE_NAME,
      price: TEST_PACKAGE_PRICE,
      originalPrice: 128,
      durationMonths: 3,
      autoRenewEnabled: true,
      autoRenewDescription: '台账测试自动续费说明',
      isRecommended: false,
      active: true,
      sort: 12,
      packageBenefits: {
        create: TEST_BENEFIT_IDS.map((benefitId, sort) => ({ benefitId, sort }))
      }
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
  customerId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  await ensurePcAdminMembershipPermission()
})

beforeEach(async () => {
  await resetEntitlementFixture()
})

afterAll(async () => {
  await cleanupEntitlementFixture()
  await restorePcAdminMembershipPermission()
  await app.close()
})

describe('admin membership entitlement ledger contract', () => {
  it('issues user entitlement ledger and records consume freeze revoke events', async () => {
    const purchaseResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/purchase',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        packageId: TEST_PACKAGE_ID,
        autoRenew: true,
        paymentMethod: 'balance'
      }
    })

    expect(purchaseResponse.statusCode).toBe(200)

    const ledgerResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/membership/user-entitlements?keyword=13800000000',
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(ledgerResponse.statusCode).toBe(200)
    const ledgerPayload = ledgerResponse.json()
    expect(ledgerPayload).toMatchObject({
      code: 0,
      data: {
        account: {
          id: customerId,
          phone: '13800000000',
          nickname: expect.any(String)
        },
        membership: {
          packageId: TEST_PACKAGE_ID,
          packageName: TEST_PACKAGE_NAME,
          tagName: 'PLUS会员',
          status: 'ACTIVE'
        },
        entitlements: expect.arrayContaining([
          expect.objectContaining({
            benefitId: TEST_BENEFIT_IDS[2],
            benefitName: '免费露营服务',
            benefitType: 'FREE_SERVICE',
            sourcePackageId: TEST_PACKAGE_ID,
            sourcePackageName: TEST_PACKAGE_NAME,
            reason: '会员购买发放',
            totalQuantity: 2,
            remainingQuantity: 2,
            usedQuantity: 0,
            status: 'active',
            expiresAt: expect.any(String),
            events: expect.arrayContaining([
              expect.objectContaining({
                action: 'issue',
                quantity: 2,
                afterRemaining: 2,
                reason: '会员购买发放'
              })
            ])
          })
        ])
      }
    })

    const testEntitlements = ledgerPayload.data.entitlements.filter(
      (item: { sourcePackageId: string | null }) => item.sourcePackageId === TEST_PACKAGE_ID
    )
    expect(testEntitlements.map((item: { benefitType: string }) => item.benefitType).sort()).toEqual([
      'COUPON',
      'DEDICATED_SUPPORT',
      'DEPOSIT_WAIVER',
      'DISCOUNT',
      'FREE_SERVICE',
      'PRIORITY_BOOKING'
    ])

    const freeService = testEntitlements.find(
      (item: { benefitId: string }) => item.benefitId === TEST_BENEFIT_IDS[2]
    )
    const dedicatedSupport = testEntitlements.find(
      (item: { benefitId: string }) => item.benefitId === TEST_BENEFIT_IDS[5]
    )

    const consumeResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/membership/entitlements/${freeService.id}/consume`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        quantity: 1,
        reason: '后台核销免费露营服务'
      }
    })

    expect(consumeResponse.statusCode).toBe(200)
    expect(consumeResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: freeService.id,
        remainingQuantity: 1,
        usedQuantity: 1,
        status: 'active',
        events: expect.arrayContaining([
          expect.objectContaining({
            action: 'consume',
            quantity: 1,
            beforeRemaining: 2,
            afterRemaining: 1,
            reason: '后台核销免费露营服务'
          })
        ])
      }
    })

    const freezeResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/membership/entitlements/${freeService.id}/freeze`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { reason: '疑似异常权益，临时冻结' }
    })

    expect(freezeResponse.statusCode).toBe(200)
    expect(freezeResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: freeService.id,
        status: 'frozen',
        events: expect.arrayContaining([
          expect.objectContaining({
            action: 'freeze',
            reason: '疑似异常权益，临时冻结'
          })
        ])
      }
    })

    const revokeResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/membership/entitlements/${dedicatedSupport.id}/revoke`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { reason: '用户退款撤销专属客服权益' }
    })

    expect(revokeResponse.statusCode).toBe(200)
    expect(revokeResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: dedicatedSupport.id,
        status: 'revoked',
        remainingQuantity: 0,
        events: expect.arrayContaining([
          expect.objectContaining({
            action: 'revoke',
            reason: '用户退款撤销专属客服权益'
          })
        ])
      }
    })
  })

  it('marks expired active entitlements and keeps the expiration event explainable', async () => {
    await prisma.membershipEntitlement.create({
      data: {
        accountId: customerId,
        benefitId: TEST_BENEFIT_IDS[0],
        packageId: TEST_PACKAGE_ID,
        sourceType: 'manual_contract_test',
        sourceId: 'expired-ledger-contract',
        reason: '测试已过期权益',
        status: 'active',
        totalQuantity: 1,
        remainingQuantity: 1,
        usedQuantity: 0,
        validFrom: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        issuedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
      }
    })

    const ledgerResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/membership/user-entitlements?keyword=${customerId}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(ledgerResponse.statusCode).toBe(200)
    expect(ledgerResponse.json()).toMatchObject({
      code: 0,
      data: {
        entitlements: expect.arrayContaining([
          expect.objectContaining({
            sourceId: 'expired-ledger-contract',
            status: 'expired',
            remainingQuantity: 0,
            events: expect.arrayContaining([
              expect.objectContaining({
                action: 'expire',
                reason: '权益已过期'
              })
            ])
          })
        ])
      }
    })
  })
  it('admin lists membership purchase orders and reviews refunds with audit traceability', async () => {
    const purchaseResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/purchase',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        packageId: TEST_PACKAGE_ID,
        autoRenew: true,
        paymentMethod: 'balance'
      }
    })

    expect(purchaseResponse.statusCode).toBe(200)
    const orderNo = purchaseResponse.json().data.orderNo as string

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/membership/orders?keyword=${orderNo}&status=active&page=1&pageSize=10`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        orders: expect.arrayContaining([
          expect.objectContaining({
            orderNo,
            orderType: 'purchase',
            orderTypeText: '会员购买',
            amount: TEST_PACKAGE_PRICE,
            paymentMethod: 'balance',
            autoRenew: true,
            status: 'active',
            statusText: '已生效',
            account: expect.objectContaining({ id: customerId, phone: '13800000000' }),
            package: expect.objectContaining({ id: TEST_PACKAGE_ID, name: TEST_PACKAGE_NAME })
          })
        ]),
        pagination: expect.objectContaining({ current: 1, pageSize: 10 })
      }
    })

    const refundCreateResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/membership/refunds',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        orderNo,
        amount: TEST_PACKAGE_PRICE,
        reason: '用户申请退订会员套餐'
      }
    })

    expect(refundCreateResponse.statusCode).toBe(200)
    expect(refundCreateResponse.json()).toMatchObject({
      code: 0,
      data: {
        refundNo: expect.stringMatching(/^MRF/),
        orderNo,
        amount: TEST_PACKAGE_PRICE,
        reason: '用户申请退订会员套餐',
        status: 'pending',
        statusText: '待审核'
      }
    })
    const refundId = refundCreateResponse.json().data.id as string

    const refundListResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/membership/refunds?keyword=${orderNo}&status=pending&page=1&pageSize=10`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(refundListResponse.statusCode).toBe(200)
    expect(refundListResponse.json().data.refunds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: refundId, orderNo, statusText: '待审核' })
      ])
    )

    const reviewResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/membership/refunds/${refundId}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'approve',
        remark: '同意退订并回收会员权益'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: refundId,
        status: 'approved',
        statusText: '已通过',
        reviewRemark: '同意退订并回收会员权益',
        reviewedById: expect.any(String)
      }
    })

    const repeatReviewResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/membership/refunds/${refundId}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'approve',
        remark: '重复审核'
      }
    })
    expect(repeatReviewResponse.statusCode).toBe(409)
    expect(repeatReviewResponse.json()).toMatchObject({
      message: '会员退款申请已审核，不能重复处理'
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'membership',
        targetType: 'membership_refund',
        targetId: refundId,
        action: { in: ['membership.refund.create', 'membership.refund.review'] }
      },
      orderBy: { createdAt: 'asc' }
    })
    expect(auditLogs.map((log) => log.action)).toEqual(['membership.refund.create', 'membership.refund.review'])
  })

  it('admin lists and adjusts membership growth ledgers with Chinese failure boundaries', async () => {
    const adjustResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/membership/growth-ledgers/adjust',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        accountId: customerId,
        points: 120,
        reason: '后台补录会员成长值',
        sourceId: 'DDR41-growth-adjust'
      }
    })

    expect(adjustResponse.statusCode).toBe(200)
    expect(adjustResponse.json()).toMatchObject({
      code: 0,
      data: {
        accountId: customerId,
        eventType: 'manual_adjust',
        sourceType: 'admin_adjustment',
        sourceId: 'DDR41-growth-adjust',
        points: 120,
        balanceAfter: 120,
        reason: '后台补录会员成长值',
        operatorId: expect.any(String),
        account: expect.objectContaining({ phone: '13800000000' })
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/membership/growth-ledgers?accountId=${customerId}&eventType=manual_adjust&page=1&pageSize=10`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json().data.ledgers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceId: 'DDR41-growth-adjust',
          points: 120,
          balanceAfter: 120
        })
      ])
    )

    const negativeResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/membership/growth-ledgers/adjust',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        accountId: customerId,
        points: -999,
        reason: '异常扣减成长值'
      }
    })
    expect(negativeResponse.statusCode).toBe(409)
    expect(negativeResponse.json()).toMatchObject({
      message: '成长值余额不足，不能调整为负数'
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'membership',
        action: 'membership.growth.adjust',
        targetType: 'membership_growth_ledger'
      }
    })
    expect(auditCount).toBeGreaterThan(0)
  })

  it('records entitlement consume audit and returns stable Chinese failure messages', async () => {
    const purchaseResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/purchase',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        packageId: TEST_PACKAGE_ID,
        autoRenew: false,
        paymentMethod: 'balance'
      }
    })
    expect(purchaseResponse.statusCode).toBe(200)

    const ledgerResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/membership/user-entitlements?keyword=${customerId}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    const freeService = ledgerResponse.json().data.entitlements.find(
      (item: { benefitId: string }) => item.benefitId === TEST_BENEFIT_IDS[2]
    )

    const consumeResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/membership/entitlements/${freeService.id}/consume`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        quantity: 1,
        reason: '后台核销权益并记录审计'
      }
    })
    expect(consumeResponse.statusCode).toBe(200)

    const overConsumeResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/membership/entitlements/${freeService.id}/consume`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        quantity: 9,
        reason: '超额核销权益'
      }
    })
    expect(overConsumeResponse.statusCode).toBe(400)
    expect(overConsumeResponse.json()).toMatchObject({
      message: '会员权益剩余次数不足'
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'membership',
        action: 'membership.entitlement.consume',
        targetType: 'membership_entitlement',
        targetId: freeService.id
      }
    })
    expect(auditCount).toBe(1)
  })
})