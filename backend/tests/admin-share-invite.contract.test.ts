import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerAccountId = ''
let invitedAccountId = ''

const TEST_SHARE_RECORD_ID = 'admin_share_invite_record'
const TEST_ACHIEVEMENT_ID = 'admin_share_invite_achievement'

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
        { targetType: 'invite_reward_ledger' },
        { targetType: 'share_achievement_definition', targetId: TEST_ACHIEVEMENT_ID }
      ]
    }
  })
  await prisma.shareViewLog.deleteMany({ where: { shareRecordId: TEST_SHARE_RECORD_ID } })
  await prisma.shareRecord.deleteMany({ where: { id: TEST_SHARE_RECORD_ID } })
  await prisma.inviteRewardLedger.deleteMany({ where: { invitedAccountId } })
  await prisma.shareAchievementDefinition.deleteMany({ where: { id: TEST_ACHIEVEMENT_ID } })
  if (invitedAccountId) {
    await prisma.account.update({
      where: { id: invitedAccountId },
      data: { referredById: null, referredAt: null }
    })
  }
}

async function resetMarketingFixture() {
  await cleanupMarketingFixture()

  await prisma.account.update({
    where: { id: invitedAccountId },
    data: {
      referredById: customerAccountId,
      referredAt: new Date('2026-05-05T08:00:00.000Z')
    }
  })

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
      inviterAccountId: customerAccountId,
      invitedAccountId,
      rewardAmount: 500,
      rewardStatus: 'pending',
      rewardSource: 'register'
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

  const [customer, invited] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13600000000' } })
  ])

  if (!customer || !invited) {
    throw new Error('required seeded accounts missing')
  }

  customerAccountId = customer.id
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
  await app.close()
})

describe('admin share invite contract', () => {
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
      message: 'pc admin permission required'
    })
  })

  it('lists share summary, share records, invite rewards, and achievement rules', async () => {
    const [summaryResponse, recordsResponse, rewardsResponse, achievementsResponse] = await Promise.all([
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
      })
    ])

    expect(summaryResponse.statusCode).toBe(200)
    expect(summaryResponse.json()).toMatchObject({
      code: 0,
      data: {
        totalShares: expect.any(Number),
        totalViews: expect.any(Number),
        totalConversions: expect.any(Number),
        inviteRewardCount: expect.any(Number),
        pendingRewardCount: expect.any(Number),
        pendingRewardAmount: expect.any(Number)
      }
    })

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
            inviter: expect.objectContaining({
              phone: '13800000000'
            }),
            invited: expect.objectContaining({
              phone: '13600000000'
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
        status: 'granted',
        reason: 'verified first registration reward'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: ledger.id,
        rewardStatus: 'granted',
        previousStatus: 'pending',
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
    expect(auditLog?.after).toMatchObject({ rewardStatus: 'granted' })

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
