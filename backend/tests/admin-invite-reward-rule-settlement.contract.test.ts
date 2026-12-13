import { randomUUID } from 'node:crypto'
import { hashPassword } from '../src/lib/auth.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let inviterAccountId = ''
let invitedAccountId = ''

const TEST_RULE_ID = 'invite-rule-contract-first-order'
const TEST_COUPON_RULE_ID = 'invite-rule-contract-coupon'
const TEST_COUPON_ID = 'coupon_invite_reward_contract'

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

function inviteRewardRuleDelegate() {
  return (prisma as unknown as {
    inviteRewardRule?: {
      deleteMany: (args?: unknown) => Promise<unknown>
      create: (args: unknown) => Promise<unknown>
      findUnique: (args: unknown) => Promise<unknown>
    }
  }).inviteRewardRule
}

async function cleanupRuleSettlementFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'marketing',
      targetType: {
        in: ['invite_reward_rule', 'invite_reward_ledger']
      }
    }
  })
  await prisma.payment.deleteMany({
    where: {
      order: {
        accountId: invitedAccountId
      }
    }
  })
  await prisma.orderStatusLog.deleteMany({
    where: {
      order: {
        accountId: invitedAccountId
      }
    }
  })
  await prisma.vehicleLock.deleteMany({ where: { accountId: invitedAccountId } })
  await prisma.order.deleteMany({ where: { accountId: invitedAccountId } })
  await prisma.inviteRewardLedger.deleteMany({
    where: {
      OR: [
        { inviterAccountId },
        { invitedAccountId }
      ]
    }
  })
  await prisma.userCoupon.deleteMany({
    where: {
      accountId: inviterAccountId,
      couponId: TEST_COUPON_ID
    }
  })
  await prisma.coupon.deleteMany({ where: { id: TEST_COUPON_ID } })
  await inviteRewardRuleDelegate()?.deleteMany({
    where: {
      id: {
        in: [TEST_RULE_ID, TEST_COUPON_RULE_ID, 'invite-rule-contract-created']
      }
    }
  })
  if (invitedAccountId) {
    await prisma.account.update({
      where: { id: invitedAccountId },
      data: {
        referredById: null,
        referredAt: null,
        inviteRelationStatus: 'active',
        inviteRelationRemark: null,
        inviteRelationUpdatedAt: null,
        inviteRelationUpdatedById: null,
        balance: 500_000
      }
    })
  }
}

async function resetRuleSettlementFixture() {
  await cleanupRuleSettlementFixture()
  await prisma.account.update({
    where: { id: invitedAccountId },
    data: {
      referredById: inviterAccountId,
      referredAt: new Date('2026-05-05T09:00:00.000Z'),
      inviteRelationStatus: 'active',
      inviteRelationRemark: null,
      inviteRelationUpdatedAt: null,
      inviteRelationUpdatedById: null,
      balance: 500_000
    }
  })
}

async function seedFirstOrderRule(input?: { rewardType?: 'cash' | 'coupon'; couponId?: string }) {
  const delegate = inviteRewardRuleDelegate()
  if (!delegate) {
    throw new Error('inviteRewardRule delegate missing')
  }

  await delegate.create({
    data: {
      id: input?.rewardType === 'coupon' ? TEST_COUPON_RULE_ID : TEST_RULE_ID,
      name: input?.rewardType === 'coupon' ? 'Coupon first-order reward' : 'First-order cash reward',
      triggerEvent: 'first_order_completed',
      rewardType: input?.rewardType ?? 'cash',
      rewardAmount: input?.rewardType === 'coupon' ? 0 : 1200,
      couponId: input?.couponId ?? null,
      active: true,
      limitPerInviter: 100,
      sort: 1
    }
  })
}

async function createPendingOrderForInvited() {
  const order = await prisma.order.create({
    data: {
      orderNo: `TEST-INVITE-${randomUUID()}`, accountId: invitedAccountId, vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
      pickupTime: new Date('2037-06-20T02:00:00Z'), returnTime: new Date('2037-06-22T02:00:00Z'),
      status: 'pending', inventoryDecisionStatus: 'pending', totalAmount: 136000, actualAmount: 136000,
      contactName: '邀请奖励测试客户', contactPhone: '13600000000'
    }
  })
  return { id: order.id, orderNo: order.orderNo, actualAmount: order.actualAmount / 100 }
}

async function payOrderWithBalance(order: { id: string; actualAmount: number }) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/payments',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      orderId: order.id,
      paymentMethod: 'balance',
      amount: order.actualAmount,
      paymentPassword: '123456'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data as { paymentNo: string; status: string }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const [inviter, invited] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13600000000' } })
  ])

  if (!inviter || !invited) {
    throw new Error('required seeded accounts missing')
  }

  inviterAccountId = inviter.id
  invitedAccountId = invited.id
  await prisma.account.update({
    where: { id: invitedAccountId },
    data: { paymentPasswordHash: await hashPassword('123456'), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null }
  })
  adminToken = await login('13900000000')
  customerToken = await login('13600000000')
})

beforeEach(async () => {
  await resetRuleSettlementFixture()
})

afterEach(async () => {
  await cleanupRuleSettlementFixture()
})

afterAll(async () => {
  await cleanupRuleSettlementFixture()
  await app.close()
})

describe('admin invite reward rule settlement contract', () => {
  it('托管订单分享规则只接受现金比例，变更后保留原订单快照', async () => {
    const url = '/api/admin/v1/marketing/invite-reward-rules'
    const headers = { authorization: 'Bearer ' + adminToken }
    const id = 'hosting-order-rule-contract'
    const payload = { id, name: '托管订单分享', triggerEvent: 'hosting_rental_shared_order', rewardMode: 'order_rate', rewardType: 'cash', rewardAmount: 0, orderRateBps: 500, reason: '验证订单分享规则' }
    try {
      expect((await app.inject({ method: 'POST', url, headers, payload: { ...payload, rewardMode: 'fixed' } })).statusCode).toBe(400)
      expect((await app.inject({ method: 'POST', url, headers, payload })).statusCode).toBe(200)
      const { freezeRentalShareReward } = await import('../src/services/rental-share-reward.js')
      const original = await app.prisma.$transaction(tx => freezeRentalShareReward(tx, '受益人'))
      expect(original).toMatchObject({ ruleId: id, basisPoints: 500 })
      expect((await app.inject({ method: 'PATCH', url: url + '/' + id, headers, payload: { orderRateBps: 600, reason: '调整下单时冻结比例' } })).statusCode).toBe(200)
      expect(await app.prisma.$transaction(tx => freezeRentalShareReward(tx, '受益人'))).toMatchObject({ basisPoints: 600 })
      expect(original).toMatchObject({ basisPoints: 500 })
    } finally {
      await app.prisma.inviteRewardRule.deleteMany({ where: { id } })
    }
  })

  it('lists and guards invite reward rules', async () => {
    const unauthenticated = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/marketing/invite-reward-rules'
    })
    expect(unauthenticated.statusCode).toBe(401)

    const nonAdmin = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/marketing/invite-reward-rules',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(nonAdmin.statusCode).toBe(403)

    await seedFirstOrderRule()
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/marketing/invite-reward-rules',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        rules: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_RULE_ID,
            triggerEvent: 'first_order_completed',
            rewardType: 'cash',
            rewardAmount: 12,
            active: true
          })
        ])
      }
    })
  })

  it('creates and updates invite reward rules with audit logs', async () => {
    const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    const futureEnd = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString()
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/marketing/invite-reward-rules',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        id: ' invite-rule-contract-created ',
        name: ' First order cash ',
        triggerEvent: ' first_order_completed ',
        rewardType: ' cash ',
        rewardAmount: '15',
        startsAt: futureStart,
        endsAt: futureEnd,
        audienceType: 'new_user',
        channelParams: { scene: 'invite', campaign: 'spring' },
        active: true,
        limitPerInviter: '20',
        sort: '5',
        reason: ' launch first order reward '
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: 'invite-rule-contract-created',
        name: 'First order cash',
        rewardAmount: 15,
        startsAt: futureStart,
        endsAt: futureEnd,
        audienceType: 'new_user',
        channelParams: { scene: 'invite', campaign: 'spring' },
        campaignStatus: 'scheduled',
        limitPerInviter: 20
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/marketing/invite-reward-rules/invite-rule-contract-created',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        rewardAmount: 18,
        startsAt: null,
        audienceType: 'all',
        channelParams: { channel: 'pc-admin' },
        active: false,
        reason: ' pause campaign '
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: 'invite-rule-contract-created',
        rewardAmount: 18,
        startsAt: null,
        audienceType: 'all',
        channelParams: { channel: 'pc-admin' },
        campaignStatus: 'inactive',
        active: false
      }
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'marketing',
        targetType: 'invite_reward_rule',
        targetId: 'invite-rule-contract-created'
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })

    expect(auditLogs.map((log) => log.action)).toEqual([
      'marketing.invite_reward_rule.create',
      'marketing.invite_reward_rule.update'
    ])
    expect(auditLogs[0]?.reason).toBe('launch first order reward')
    expect(auditLogs[1]?.reason).toBe('pause campaign')
  })

  it('settles first paid order invite reward once', async () => {
    await seedFirstOrderRule()
    const order = await createPendingOrderForInvited()
    const payment = await payOrderWithBalance(order)
    expect(payment.status).toBe('success')

    const ledgers = await prisma.inviteRewardLedger.findMany({
      where: {
        inviterAccountId,
        invitedAccountId,
        rewardSource: 'first_order_completed'
      }
    })

    expect(ledgers).toHaveLength(1)
    expect(ledgers[0]).toMatchObject({
      rewardAmount: 1200,
      rewardStatus: 'pending',
      rewardSource: 'first_order_completed',
      orderId: order.id,
      orderNo: order.orderNo,
      ruleId: TEST_RULE_ID,
      riskStatus: 'clear'
    })

    await payOrderWithBalance(order).catch(() => undefined)
    const ledgerCount = await prisma.inviteRewardLedger.count({
      where: {
        inviterAccountId,
        invitedAccountId,
        rewardSource: 'first_order_completed'
      }
    })
    expect(ledgerCount).toBe(1)
  })

  it('skips first-order invite reward for frozen invite relations', async () => {
    await seedFirstOrderRule()
    await prisma.account.update({
      where: { id: invitedAccountId },
      data: {
        inviteRelationStatus: 'frozen',
        inviteRelationRemark: 'admin abnormal invitation review',
        inviteRelationUpdatedAt: new Date('2026-05-06T09:00:00.000Z')
      }
    })

    const order = await createPendingOrderForInvited()
    const payment = await payOrderWithBalance(order)
    expect(payment.status).toBe('success')

    const ledgerCount = await prisma.inviteRewardLedger.count({
      where: {
        inviterAccountId,
        invitedAccountId,
        rewardSource: 'first_order_completed'
      }
    })
    expect(ledgerCount).toBe(0)
  })

  it('issues inviter coupon for coupon-type first-order rule', async () => {
    await prisma.coupon.create({
      data: {
        id: TEST_COUPON_ID,
        name: 'Invite reward coupon',
        type: 'discount',
        amount: 3000,
        minAmount: 0,
        scope: 'vehicle',
        description: 'Invite reward',
        stackRule: 'not stackable',
        specialLimit: '',
        price: 0,
        stock: 10,
        claimedCount: 0,
        limitPerUser: 1,
        validFrom: new Date('2026-05-01T00:00:00.000Z'),
        validTo: new Date('2026-12-31T23:59:59.000Z'),
        badge: 'invite',
        isNew: false,
        isVip: false,
        isHot: false,
        categoryCode: 'discount',
        categoryName: 'Discount',
        applicableProducts: ['vehicle'],
        status: 'active'
      }
    })
    await seedFirstOrderRule({ rewardType: 'coupon', couponId: TEST_COUPON_ID })

    const order = await createPendingOrderForInvited()
    await payOrderWithBalance(order)

    const [ledger, userCoupon] = await Promise.all([
      prisma.inviteRewardLedger.findFirst({
        where: {
          inviterAccountId,
          invitedAccountId,
          rewardSource: 'first_order_completed'
        }
      }),
      prisma.userCoupon.findUnique({
        where: {
          accountId_couponId: {
            accountId: inviterAccountId,
            couponId: TEST_COUPON_ID
          }
        }
      })
    ])

    expect(ledger).toMatchObject({
      rewardType: 'coupon',
      couponId: TEST_COUPON_ID,
      rewardStatus: 'granted',
      riskStatus: 'clear'
    })
    expect(userCoupon).toMatchObject({
      accountId: inviterAccountId,
      couponId: TEST_COUPON_ID,
      status: 'available'
    })
  })
})
