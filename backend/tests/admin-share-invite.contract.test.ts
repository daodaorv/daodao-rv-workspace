import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerAccountId = ''
let invitedAccountId = ''

const TEST_SHARE_RECORD_ID = 'admin_share_invite_record'
const TEST_INVITED_PHONE = '13900176545'
const TEST_REWARD_ID = 'admin_share_invite_reward'
const TEST_ACHIEVEMENT_ID = 'admin_share_invite_achievement'
const TEST_ORDER_ID = 'admin_share_invite_order'
const TEST_ORDER_NO = 'DDADMINSHAREINVITE001'
const TEST_PAYMENT_ID = 'admin_share_invite_payment'
const TEST_PAYMENT_NO = 'PMSHAREINVITE001'
const TEST_REFUND_ID = 'admin_share_invite_refund'
const TEST_REFUND_NO = 'RFSHAREINVITE001'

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

async function cleanupMarketingFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'marketing',
      OR: [
        { targetType: 'invite_reward_ledger', targetId: TEST_REWARD_ID },
        { targetType: 'share_achievement_definition', targetId: TEST_ACHIEVEMENT_ID }
      ]
    }
  })
  await prisma.shareViewLog.deleteMany({ where: { shareRecordId: TEST_SHARE_RECORD_ID } })
  await prisma.shareRecord.deleteMany({ where: { id: TEST_SHARE_RECORD_ID } })
  await prisma.inviteRewardLedger.deleteMany({ where: { id: TEST_REWARD_ID } })
  await prisma.paymentRefund.deleteMany({ where: { id: TEST_REFUND_ID } })
  await prisma.payment.deleteMany({ where: { id: TEST_PAYMENT_ID } })
  await prisma.orderStatusLog.deleteMany({ where: { orderId: TEST_ORDER_ID } })
  await prisma.order.deleteMany({ where: { id: TEST_ORDER_ID } })
  await prisma.shareAchievementDefinition.deleteMany({ where: { id: TEST_ACHIEVEMENT_ID } })
}

async function resetMarketingFixture() {
  await cleanupMarketingFixture()

  await prisma.shareRecord.create({
    data: {
      id: TEST_SHARE_RECORD_ID,
      accountId: customerAccountId,
      scene: 'invite',
      method: 'poster',
      businessId: invitedAccountId,
      shareTime: new Date('2026-05-05T08:01:00.000Z'),
      viewCount: 3,
      conversionCount: 1
    }
  })

  await prisma.shareViewLog.createMany({
    data: [
      {
        shareRecordId: TEST_SHARE_RECORD_ID,
        viewerAccountId: invitedAccountId,
        scene: 'invite',
        businessId: invitedAccountId,
        shareFromId: customerAccountId,
        viewTime: new Date('2026-05-05T08:02:00.000Z')
      },
      {
        shareRecordId: TEST_SHARE_RECORD_ID,
        viewerAccountId: null,
        scene: 'invite',
        businessId: invitedAccountId,
        shareFromId: customerAccountId,
        viewTime: new Date('2026-05-05T08:03:00.000Z')
      }
    ]
  })

  await prisma.inviteRewardLedger.create({
    data: {
      id: TEST_REWARD_ID,
      inviterAccountId: customerAccountId,
      invitedAccountId,
      rewardAmount: 500,
      rewardStatus: 'pending',
      rewardSource: 'register',
      rewardType: 'cash',
      riskStatus: 'same_device'
    }
  })

  await prisma.order.create({
    data: {
      id: TEST_ORDER_ID,
      orderNo: TEST_ORDER_NO,
      accountId: invitedAccountId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-05-10T08:00:00.000Z'),
      returnTime: new Date('2026-05-12T08:00:00.000Z'),
      status: 'completed',
      totalAmount: 20000,
      actualAmount: 18000,
      contactName: 'Invitee',
      contactPhone: TEST_INVITED_PHONE
    }
  })

  await prisma.orderStatusLog.createMany({
    data: [
      {
        orderId: TEST_ORDER_ID,
        status: 'paid',
        message: 'paid by invitee',
        createdAt: new Date('2026-05-10T09:00:00.000Z')
      },
      {
        orderId: TEST_ORDER_ID,
        status: 'completed',
        message: 'completed by invitee',
        createdAt: new Date('2026-05-12T09:00:00.000Z')
      }
    ]
  })

  await prisma.payment.create({
    data: {
      id: TEST_PAYMENT_ID,
      paymentNo: TEST_PAYMENT_NO,
      orderId: TEST_ORDER_ID,
      orderNo: TEST_ORDER_NO,
      paymentMethod: 'wechat',
      amount: 18000,
      status: 'success',
      paidAt: new Date('2026-05-10T09:05:00.000Z')
    }
  })

  await prisma.paymentRefund.create({
    data: {
      id: TEST_REFUND_ID,
      refundNo: TEST_REFUND_NO,
      paymentId: TEST_PAYMENT_ID,
      paymentNo: TEST_PAYMENT_NO,
      orderId: TEST_ORDER_ID,
      orderNo: TEST_ORDER_NO,
      accountId: invitedAccountId,
      amount: 3000,
      reason: 'partial invite attribution refund',
      status: 'succeeded',
      reviewedAt: new Date('2026-05-11T09:00:00.000Z')
    }
  })

  await prisma.shareAchievementDefinition.create({
    data: {
      id: TEST_ACHIEVEMENT_ID,
      name: 'Admin Share Starter',
      description: 'Complete one share',
      icon: 'sparkles',
      target: 1,
      sort: 90
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const customer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  customerAccountId = customer.id
  // 汇总按受邀账号计算全部成功交易，本套件使用无历史订单的独立账号。
  const invited = await prisma.account.create({
    data: {
      phone: TEST_INVITED_PHONE,
      passwordHash: 'disabled',
      nickname: '分享归因测试受邀客户',
      userType: 'customer',
      roles: [],
      referredById: customerAccountId,
      referredAt: new Date('2026-05-05T08:00:00.000Z'),
      inviteRelationStatus: 'active'
    }
  })
  invitedAccountId = invited.id
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await resetMarketingFixture()
})

afterEach(async () => {
  await cleanupMarketingFixture()
})

afterAll(async () => {
  await cleanupMarketingFixture()
  if (invitedAccountId) await prisma.account.delete({ where: { id: invitedAccountId } })
  await app?.close()
})

describe('admin share invite contract', () => {
  it('按员工当前平台权限维护分享成就，并在原令牌撤权后拒绝写入', async () => {
    const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const employee = await prisma.account.create({ data: { phone: '13900176544', passwordHash, nickname: '分享推广验收', userType: 'staff', staffScope: 'headquarters', roles } })
    const headers = { authorization: 'Bearer ' + (await login(employee.phone)) }
    const path = '/api/ops/v1/marketing/share-achievements'
    const row = await prisma.shareAchievementDefinition.findFirstOrThrow()
    try {
      const result = await app.inject({ url: path, headers })
      expect(result.statusCode, result.body).toBe(200)
      const patch = { method: 'PATCH' as const, url: path + '/' + encodeURIComponent(row.id), headers, payload: { target: row.target + 1, reason: '微信成就办理核对' } }
      expect((await app.inject(patch)).statusCode).toBe(200)
      expect((await prisma.shareAchievementDefinition.findUniqueOrThrow({ where: { id: row.id } })).target).toBe(row.target + 1)
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await app.inject(patch)).statusCode).toBe(403)
      expect((await app.inject({ url: path, headers })).statusCode).toBe(403)
    } finally {
      await prisma.shareAchievementDefinition.update({ where: { id: row.id }, data: { target: row.target } })
      await prisma.session.deleteMany({ where: { accountId: employee.id } })
      await prisma.account.delete({ where: { id: employee.id } })
    }
  })

  it('rejects unauthenticated and non-pc-admin access', async () => {
    const unauthenticated = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/marketing/share-invite/summary'
    })
    expect(unauthenticated.statusCode).toBe(401)

    const nonAdmin = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/marketing/share-invite/summary',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(nonAdmin.statusCode).toBe(403)
    expect(nonAdmin.json()).toMatchObject({
      code: 403,
      message: '请使用员工账号'
    })
  })

  it('lists share summary, share records, invite rewards, and achievement rules', async () => {
    const [summaryResponse, recordsResponse, rewardsResponse, achievementsResponse, operationLogsResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/admin/v1/marketing/share-invite/summary',
        headers: { authorization: `Bearer ${adminToken}` }
      }),
      app.inject({
        method: 'GET',
        url: '/api/admin/v1/marketing/share-records?scene=invite&keyword=13800000000&page=1&pageSize=10',
        headers: { authorization: `Bearer ${adminToken}` }
      }),
      app.inject({
        method: 'GET',
        url: '/api/admin/v1/marketing/invite-rewards?status=pending&keyword=13800000000&page=1&pageSize=10',
        headers: { authorization: `Bearer ${adminToken}` }
      }),
      app.inject({
        method: 'GET',
        url: '/api/admin/v1/marketing/share-achievements',
        headers: { authorization: `Bearer ${adminToken}` }
      }),
      app.inject({
        method: 'GET',
        url: `/api/admin/v1/marketing/share-invite/operation-logs?page=1&pageSize=10&targetType=invite_reward_ledger&targetId=${TEST_REWARD_ID}`,
        headers: { authorization: `Bearer ${adminToken}` }
      })
    ])

    expect(summaryResponse.statusCode).toBe(200)
    expect(summaryResponse.json()).toMatchObject({
      code: 0,
      data: {
        totalShares: expect.any(Number),
        totalViews: expect.any(Number),
        totalConversions: expect.any(Number),
        totalRegistrations: expect.any(Number),
        totalOrders: expect.any(Number),
        totalPaidOrders: expect.any(Number),
        totalCompletedOrders: expect.any(Number),
        clickConversionRate: expect.any(Number),
        registrationConversionRate: expect.any(Number),
        paidOrderConversionRate: expect.any(Number),
        completedOrderConversionRate: expect.any(Number),
        inviteRewardCount: expect.any(Number),
        pendingRewardCount: expect.any(Number),
        approvedRewardCount: expect.any(Number),
        grantedRewardCount: expect.any(Number),
        revokedRewardCount: expect.any(Number),
        frozenRewardCount: expect.any(Number),
        pendingRewardAmount: expect.any(Number),
        attributionSummary: expect.objectContaining({
          attributedGrossRevenue: expect.any(Number),
          attributedRefundAmount: expect.any(Number),
          attributedNetRevenue: expect.any(Number),
          rewardPoolAmount: expect.any(Number),
          rewardPoolRoi: expect.any(Number),
          rewardPoolCostRate: expect.any(Number)
        }),
        conversionQualitySummary: expect.objectContaining({
          viewToRegistrationRate: expect.any(Number),
          registrationToPaidRate: expect.any(Number),
          paidToCompletedRate: expect.any(Number),
          rewardCostPerRegistration: expect.any(Number),
          rewardCostPerPaidAccount: expect.any(Number),
          rewardCostPerCompletedAccount: expect.any(Number),
          netRevenuePerRegistration: expect.any(Number),
          netRevenuePerPaidAccount: expect.any(Number),
          netRevenuePerCompletedAccount: expect.any(Number)
        }),
        shareSceneFunnels: expect.arrayContaining([
          expect.objectContaining({
            scene: 'invite',
            shareCount: expect.any(Number),
            viewCount: expect.any(Number),
            conversionCount: expect.any(Number),
            clickConversionRate: expect.any(Number),
            shareConversionRate: expect.any(Number)
          })
        ]),
        topInviters: expect.arrayContaining([
          expect.objectContaining({
            accountId: customerAccountId,
            registrationCount: expect.any(Number),
            paidOrderCount: expect.any(Number),
            completedOrderCount: expect.any(Number),
            grossRevenue: expect.any(Number),
            refundAmount: expect.any(Number),
            netRevenue: expect.any(Number),
            rewardPoolAmount: expect.any(Number),
            rewardPoolRoi: expect.any(Number),
            rewardPoolCostRate: expect.any(Number)
          })
        ])
      }
    })
    expect(summaryResponse.json().data).toMatchObject({
      totalRegistrations: 1,
      totalOrders: 1,
      totalPaidOrders: 1,
      totalCompletedOrders: 1,
      registrationConversionRate: 0.3333,
      paidOrderConversionRate: 0.3333,
      completedOrderConversionRate: 0.3333,
      pendingRewardCount: 1,
      frozenRewardCount: 0,
      attributionSummary: {
        attributedGrossRevenue: 180,
        attributedRefundAmount: 30,
        attributedNetRevenue: 150,
        rewardPoolAmount: 5,
        rewardPoolRoi: 30,
        rewardPoolCostRate: 0.0333
      },
      conversionQualitySummary: {
        viewToRegistrationRate: 0.3333,
        registrationToPaidRate: 1,
        paidToCompletedRate: 1,
        rewardCostPerRegistration: 5,
        rewardCostPerPaidAccount: 5,
        rewardCostPerCompletedAccount: 5,
        netRevenuePerRegistration: 150,
        netRevenuePerPaidAccount: 150,
        netRevenuePerCompletedAccount: 150
      }
    })
    expect(summaryResponse.json().data.shareSceneFunnels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          scene: 'invite',
          shareCount: 1,
          viewCount: 3,
          conversionCount: 1,
          clickConversionRate: 0.3333,
          shareConversionRate: 1
        })
      ])
    )
    expect(summaryResponse.json().data.topInviters).toEqual([
      expect.objectContaining({
        accountId: customerAccountId,
        registrationCount: 1,
        paidOrderCount: 1,
        completedOrderCount: 1,
        grossRevenue: 180,
        refundAmount: 30,
        netRevenue: 150,
        rewardPoolAmount: 5,
        rewardPoolRoi: 30,
        rewardPoolCostRate: 0.0333,
        account: expect.objectContaining({
          id: customerAccountId,
          phone: '13800000000'
        })
      })
    ])

    expect(recordsResponse.statusCode).toBe(200)
    expect(recordsResponse.json()).toMatchObject({
      code: 0,
      data: {
        records: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_SHARE_RECORD_ID,
            accountId: customerAccountId,
            scene: 'invite',
            method: 'poster',
            businessId: invitedAccountId,
            viewCount: 3,
            conversionCount: 1,
            account: expect.objectContaining({
              id: customerAccountId,
              phone: '13800000000'
            })
          })
        ]),
        pagination: expect.objectContaining({
          current: 1,
          pageSize: 10
        })
      }
    })

    expect(rewardsResponse.statusCode).toBe(200)
    expect(rewardsResponse.json()).toMatchObject({
      code: 0,
      data: {
        rewards: [
          expect.objectContaining({
            inviterAccountId: customerAccountId,
            invitedAccountId,
            rewardAmount: 5,
            rewardStatus: 'pending',
            rewardSource: 'register',
            reviewStatus: 'pending',
            lifecycleStatus: 'completed',
            orderNo: null,
            riskStatus: 'same_device',
            riskReasons: ['same_device'],
            inviter: expect.objectContaining({
              phone: '13800000000'
            }),
            invited: expect.objectContaining({
              phone: TEST_INVITED_PHONE
            })
          })
        ],
        pagination: expect.objectContaining({
          current: 1,
          pageSize: 10
        })
      }
    })

    expect(achievementsResponse.statusCode).toBe(200)
    expect(achievementsResponse.json()).toMatchObject({
      code: 0,
      data: {
        achievements: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_ACHIEVEMENT_ID,
            name: 'Admin Share Starter',
            target: 1,
            sort: 90
          })
        ])
      }
    })

    expect(operationLogsResponse.statusCode).toBe(200)
    expect(operationLogsResponse.json()).toMatchObject({
      code: 0,
      data: {
        logs: [],
        pagination: expect.objectContaining({ current: 1, pageSize: 10 })
      }
    })
  })

  it('updates invite reward status and writes an admin audit log', async () => {
    const ledger = await prisma.inviteRewardLedger.findUniqueOrThrow({
      where: {
        invitedAccountId_rewardSource: {
          invitedAccountId,
          rewardSource: 'register'
        }
      }
    })

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/marketing/invite-rewards/${encodeURIComponent(ledger.id)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'approved',
        reason: 'verified first registration reward'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: ledger.id,
        rewardStatus: 'approved',
        previousStatus: 'pending',
        reviewStatus: 'approved',
        rewardAmount: 5
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'marketing',
        action: 'marketing.invite_reward.status.update',
        targetType: 'invite_reward_ledger',
        targetId: ledger.id
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'verified first registration reward'
    })
    expect(auditLog?.before).toMatchObject({ rewardStatus: 'pending' })
    expect(auditLog?.after).toMatchObject({ rewardStatus: 'approved', reviewStatus: 'approved' })

    const operationLogsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/marketing/share-invite/operation-logs?action=marketing.invite_reward.status.update&page=1&pageSize=10',
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(operationLogsResponse.statusCode).toBe(200)
    expect(operationLogsResponse.json()).toMatchObject({
      code: 0,
      data: {
        logs: [
          expect.objectContaining({
            action: 'marketing.invite_reward.status.update',
            targetType: 'invite_reward_ledger',
            targetId: ledger.id,
            reason: 'verified first registration reward',
            after: expect.objectContaining({ rewardStatus: 'approved' })
          })
        ]
      }
    })

    const statsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/invite/stats',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(statsResponse.statusCode).toBe(200)
    expect(statsResponse.json()).toMatchObject({
      code: 0,
      data: {
        totalInvites: 1,
        successfulRegistrations: 1,
        totalRewards: 5
      }
    })
  })

  it('updates share achievement rules and writes an admin audit log', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/marketing/share-achievements/${encodeURIComponent(TEST_ACHIEVEMENT_ID)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: 'Admin Share Pro',
        description: 'Complete five shares',
        icon: 'medal',
        target: 5,
        sort: 10,
        reason: 'align promotion center rule'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_ACHIEVEMENT_ID,
        name: 'Admin Share Pro',
        description: 'Complete five shares',
        icon: 'medal',
        target: 5,
        sort: 10
      }
    })

    const publicAchievementsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/share/achievements',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(publicAchievementsResponse.statusCode).toBe(200)
    expect(publicAchievementsResponse.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: TEST_ACHIEVEMENT_ID,
          name: 'Admin Share Pro',
          target: 5
        })
      ])
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'marketing',
        action: 'marketing.share_achievement.update',
        targetType: 'share_achievement_definition',
        targetId: TEST_ACHIEVEMENT_ID
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'align promotion center rule'
    })
    expect(auditLog?.before).toMatchObject({ name: 'Admin Share Starter', target: 1 })
    expect(auditLog?.after).toMatchObject({ name: 'Admin Share Pro', target: 5 })
  })
})
