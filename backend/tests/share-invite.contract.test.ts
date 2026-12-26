import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let communityAuthorToken = ''
let customerAccountId = ''
let communityAuthorId = ''
const registrationRuleId = 'share-invite-contract-register'
const registrationRewardCents = 725
let isolatedDatabaseVerified = false

function bindInvite(token: string, inviteCode: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/invite/bind',
    headers: { authorization: `Bearer ${token}` },
    payload: { inviteCode }
  })
}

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
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const identity = await app.inject({
    method: 'GET',
    url: '/ready/identity',
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN }
  })
  expect(identity.statusCode).toBe(200)
  const target = new URL(process.env.DATABASE_URL!).pathname.slice(1)
  expect(target).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(target)
  isolatedDatabaseVerified = true

  const [customer, communityAuthor] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13600000000' } })
  ])

  if (!customer || !communityAuthor) {
    throw new Error('required seeded accounts missing')
  }

  customerAccountId = customer.id
  communityAuthorId = communityAuthor.id
  customerToken = await login('13800000000')
  communityAuthorToken = await login('13600000000')

  await prisma.shareViewLog.deleteMany({
    where: {
      shareFromId: {
        in: [customerAccountId, communityAuthorId]
      }
    }
  })
  await prisma.shareRecord.deleteMany({
    where: {
      accountId: {
        in: [customerAccountId, communityAuthorId]
      }
    }
  })
  await prisma.inviteRewardLedger.deleteMany({
    where: {
      OR: [
        { inviterAccountId: customerAccountId },
        { inviterAccountId: communityAuthorId },
        { invitedAccountId: customerAccountId },
        { invitedAccountId: communityAuthorId }
      ]
    }
  })
  await prisma.account.updateMany({
    where: { id: { in: [customerAccountId, communityAuthorId] } },
    data: {
      referredById: null,
      referredAt: null,
      inviteRelationStatus: 'active',
      inviteRelationRemark: null,
      inviteRelationUpdatedAt: null,
      inviteRelationUpdatedById: null
    }
  })
})

afterAll(async () => {
  if (!isolatedDatabaseVerified) {
    await app?.close()
    return
  }
  await prisma.shareViewLog.deleteMany({
    where: {
      shareFromId: {
        in: [customerAccountId, communityAuthorId]
      }
    }
  })
  await prisma.shareRecord.deleteMany({
    where: {
      accountId: {
        in: [customerAccountId, communityAuthorId]
      }
    }
  })
  await prisma.inviteRewardLedger.deleteMany({
    where: {
      OR: [
        { inviterAccountId: customerAccountId },
        { inviterAccountId: communityAuthorId },
        { invitedAccountId: customerAccountId },
        { invitedAccountId: communityAuthorId }
      ]
    }
  })
  await prisma.account.updateMany({
    where: { id: { in: [customerAccountId, communityAuthorId] } },
    data: {
      referredById: null,
      referredAt: null,
      inviteRelationStatus: 'active',
      inviteRelationRemark: null,
      inviteRelationUpdatedAt: null,
      inviteRelationUpdatedById: null
    }
  })
  await prisma.inviteRewardRule.deleteMany({ where: { id: registrationRuleId } })
  await app.close()
})

describe('share and invite contract', () => {
  it('records share behavior, views, stats, history, achievements and commission preview', async () => {
    const shareResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/share/record',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        scene: 'vehicle',
        method: 'mini_program',
        businessId: 'vehicle_001',
        shareTime: '2026-05-03T09:00:00.000Z'
      }
    })

    expect(shareResponse.statusCode).toBe(200)
    expect(shareResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        userId: customerAccountId,
        scene: 'vehicle',
        method: 'mini_program',
        businessId: 'vehicle_001',
        viewCount: 0,
        conversionCount: 0
      }
    })

    const ticket = shareResponse.json().data.id as string
    const selfViewResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/share/view',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: { ticket, visitor: 'test-share-owner' }
    })
    expect(selfViewResponse.statusCode).toBe(200)
    expect(selfViewResponse.json().data).toMatchObject({ scene: 'vehicle', businessId: 'vehicle_001' })
    expect(await prisma.shareViewLog.count({ where: { shareRecordId: ticket } })).toBe(0)
    expect(await prisma.shareRecord.findUniqueOrThrow({ where: { id: ticket } })).toMatchObject({ viewCount: 0 })

    const viewResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/share/view',
      headers: {
        authorization: `Bearer ${communityAuthorToken}`
      },
      payload: { ticket: shareResponse.json().data.id, visitor: 'test-visitor' }
    })

    expect(viewResponse.statusCode).toBe(200)
    expect(viewResponse.json().data).toMatchObject({ page: '/pages/vehicle/detail', scene: 'vehicle', businessId: 'vehicle_001' })
    await app.inject({ method: 'POST', url: '/api/v1/share/view', headers: { authorization: 'Bearer ' + communityAuthorToken }, payload: { ticket: shareResponse.json().data.id, visitor: 'test-visitor' } })
    expect(await prisma.shareViewLog.count({ where: { shareRecordId: shareResponse.json().data.id } })).toBe(1)

    const [statsResponse, historyResponse, achievementsResponse, commissionResponse, codeResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/v1/share/stats',
        headers: {
          authorization: `Bearer ${customerToken}`
        }
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/share/history?page=1&pageSize=10',
        headers: {
          authorization: `Bearer ${customerToken}`
        }
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/share/achievements',
        headers: {
          authorization: `Bearer ${customerToken}`
        }
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/share/commission/preview',
        headers: {
          authorization: `Bearer ${customerToken}`
        },
        payload: {
          productType: 'vehicle',
          productId: 1,
          estimatedPrice: 680
        }
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/share/mini-program-code',
        headers: {
          authorization: `Bearer ${customerToken}`
        },
        payload: {
          scene: 'DDTEST01',
          page: '/pages/index/index',
          width: 200
        }
      })
    ])

    expect(statsResponse.statusCode).toBe(200)
    expect(statsResponse.json()).toMatchObject({
      code: 0,
      data: {
        totalShares: 1,
        totalViews: 1,
        totalConversions: 0,
        byScene: {
          vehicle: {
            shares: 1,
            views: 1,
            conversions: 0
          }
        }
      }
    })

    expect(historyResponse.statusCode).toBe(200)
    expect(historyResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: [
          {
            id: expect.any(String),
            userId: customerAccountId,
            scene: 'vehicle',
            businessId: 'vehicle_001',
            viewCount: 1
          }
        ],
        total: 1,
        page: 1,
        pageSize: 10,
        hasMore: false
      }
    })

    expect(achievementsResponse.statusCode).toBe(200)
    expect(achievementsResponse.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: 'share-achievement-starter',
          unlocked: true,
          progress: 1,
          target: 1
        }),
        expect.objectContaining({
          id: 'share-achievement-driver',
          unlocked: false,
          progress: 1,
          target: 10
        })
      ])
    })

    expect(commissionResponse.statusCode).toBe(200)
    expect(commissionResponse.json()).toMatchObject({
      code: 0,
      data: {
        productType: 'vehicle',
        productId: 1,
        estimatedPrice: 680,
        totalEstimate: 0,
        isPlusReward: false,
        plusRewardAmount: 0,
        configured: false
      }
    })

    const stringResourcePreview = await app.inject({
      method: 'POST',
      url: '/api/v1/share/commission/preview',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: { productType: 'campsite', productId: 'camp-resource-001', estimatedPrice: 680 }
    })
    expect(stringResourcePreview.statusCode, stringResourcePreview.body).toBe(200)
    expect(stringResourcePreview.json().data).toMatchObject({ productType: 'campsite', productId: 'camp-resource-001', configured: false })

    expect(codeResponse.statusCode).toBe(503)

    const posterResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/share/poster',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        scene: 'vehicle',
        businessId: 'vehicle_001',
        page: '/pages/vehicle/detail',
        title: '大通旅行家 V90',
        subtitle: '适合 4 人出行',
        imageUrl: 'https://assets.example.com/vehicle.jpg',
        price: '¥680/天',
        width: 750
      }
    })
    expect(posterResponse.statusCode).toBe(503)

    const rankingsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/share/rankings?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(rankingsResponse.statusCode).toBe(200)
    expect(rankingsResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: [
          {
            rank: 1,
            userId: customerAccountId,
            username: expect.any(String),
            shareCount: 1,
            viewCount: 1,
            conversionCount: 0
          }
        ],
        myRank: 1,
        total: 1,
        page: 1,
        pageSize: 10,
        hasMore: false
      }
    })
  })

  it('rejects expired share tickets without recording a view', async () => {
    const record = await prisma.shareRecord.create({
      data: {
        id: randomBytes(18).toString('base64url'),
        accountId: customerAccountId,
        scene: 'vehicle',
        method: 'mini_program',
        businessId: 'vehicle_001',
        shareTime: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000)
      }
    })
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/share/view',
      headers: { authorization: `Bearer ${communityAuthorToken}` },
      payload: { ticket: record.id, visitor: 'test-expired-visitor' }
    })
    expect(response.statusCode).toBe(410)
    expect(response.json()).toMatchObject({ message: '分享链接已失效' })
    expect(await prisma.shareViewLog.count({ where: { shareRecordId: record.id } })).toBe(0)
    expect(await prisma.shareRecord.findUniqueOrThrow({ where: { id: record.id } })).toMatchObject({ viewCount: 0 })
  })

  it('accepts miniprogram error reports without page-level patches', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/logs/error',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        level: 'ERROR',
        message: '页面渲染失败',
        data: {
          name: 'Error',
          message: 'boom'
        },
        timestamp: '2026-05-08T10:00:00.000Z',
        stack: 'Error: boom\n    at Page.render',
        pagePath: '/pages/vehicle/detail',
        routeParams: {
          id: 'vehicle_001'
        }
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        received: true,
        level: 'ERROR',
        message: '页面渲染失败'
      }
    })
  })

  it('binds an invitation without creating a registration reward when no rule is active', async () => {
    const inviter = await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId } })
    expect(inviter.inviteCode).toBeTruthy()
    const activeRules = await prisma.inviteRewardRule.findMany({
      where: { triggerEvent: 'register', active: true },
      select: { id: true }
    })
    const ruleIds = activeRules.map(({ id }) => id)
    await prisma.inviteRewardRule.updateMany({ where: { id: { in: ruleIds } }, data: { active: false } })

    try {
      const response = await bindInvite(communityAuthorToken, inviter.inviteCode!)
      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({ code: 0, data: { conversionCount: 1 } })
      expect(await prisma.account.findUniqueOrThrow({ where: { id: communityAuthorId } })).toMatchObject({
        referredById: customerAccountId,
        inviteRelationStatus: 'active'
      })
      expect(await prisma.inviteRewardLedger.count({
        where: { invitedAccountId: communityAuthorId, rewardSource: 'register' }
      })).toBe(0)
    } finally {
      await prisma.inviteRewardRule.updateMany({ where: { id: { in: ruleIds } }, data: { active: true } })
      await prisma.account.update({
        where: { id: communityAuthorId },
        data: { referredById: null, referredAt: null }
      })
      await prisma.shareRecord.deleteMany({
        where: { accountId: customerAccountId, scene: 'invite', businessId: communityAuthorId }
      })
    }
  })

  it('supports invite code generation, binding, and invite stats/records', async () => {
    const generateCodeResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/invite/generate-code',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(generateCodeResponse.statusCode).toBe(200)
    const generateCodePayload = generateCodeResponse.json()
    expect(generateCodePayload).toMatchObject({
      code: 0,
      data: {
        inviteCode: 'DDTEST01',
        inviteUrl: expect.stringContaining('/invite/')
      }
    })
    const generatedInviteCode = generateCodePayload.data.inviteCode as string

    await prisma.account.update({
      where: { id: communityAuthorId },
      data: {
        referredById: null,
        referredAt: null,
        inviteRelationStatus: 'active',
        inviteRelationRemark: null,
        inviteRelationUpdatedAt: null,
        inviteRelationUpdatedById: null
      }
    })
    await prisma.inviteRewardLedger.deleteMany({ where: { invitedAccountId: communityAuthorId } })

    const invalidCode = `W4-INVALID-${randomBytes(8).toString('hex')}`
    const invalidResponse = await bindInvite(communityAuthorToken, invalidCode)
    expect(invalidResponse.statusCode).toBe(400)
    expect(invalidResponse.json()).toMatchObject({ code: 400, message: 'invite code invalid', data: null })

    const selfResponse = await bindInvite(customerToken, generatedInviteCode)
    expect(selfResponse.statusCode).toBe(400)
    expect(selfResponse.json()).toMatchObject({ code: 400, message: 'cannot bind self invite code', data: null })

    await prisma.inviteRewardRule.create({
      data: {
        id: registrationRuleId,
        name: '完成注册奖励契约夹具',
        triggerEvent: 'register',
        rewardType: 'cash',
        rewardAmount: registrationRewardCents,
        active: true,
        sort: 0
      }
    })
    const attempts = await Promise.all([bindInvite(communityAuthorToken, generatedInviteCode), bindInvite(communityAuthorToken, generatedInviteCode)])
    expect(attempts.map(r => r.statusCode).sort()).toEqual([200, 400])
    const bindResponse = attempts.find(r => r.statusCode === 200)!

    expect(bindResponse.statusCode).toBe(200)
    expect(bindResponse.json()).toMatchObject({
      code: 0,
      data: {
        userId: customerAccountId,
        scene: 'invite',
        businessId: communityAuthorId,
        conversionCount: 1
      }
    })

    const duplicateResponse = await bindInvite(communityAuthorToken, generatedInviteCode)
    expect(duplicateResponse.statusCode).toBe(400)
    expect(duplicateResponse.json()).toMatchObject({ code: 400, message: 'invite already bound', data: null })
    expect(await prisma.inviteRewardLedger.findMany({
      where: { invitedAccountId: communityAuthorId, rewardSource: 'register' },
      select: { ruleId: true, rewardAmount: true }
    })).toEqual([{ ruleId: registrationRuleId, rewardAmount: registrationRewardCents }])

    const [statsResponse, recordsResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/v1/invite/stats',
        headers: {
          authorization: `Bearer ${customerToken}`
        }
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/invite/records?page=1&pageSize=10',
        headers: {
          authorization: `Bearer ${customerToken}`
        }
      })
    ])

    expect(statsResponse.statusCode).toBe(200)
    expect(statsResponse.json()).toMatchObject({
      code: 0,
      data: {
        totalInvites: 1,
        successfulRegistrations: 1,
        completedFirstOrders: 0,
        totalRewards: registrationRewardCents / 100,
        inviteCode: generatedInviteCode
      }
    })

    expect(recordsResponse.statusCode).toBe(200)
    expect(recordsResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: [
          {
            id: communityAuthorId,
            username: '房车达人阿舟',
            status: 'registered',
            rewardStatus: 'pending',
            rewardAmount: registrationRewardCents / 100
          }
        ],
        total: 1,
        page: 1,
        pageSize: 10,
        hasMore: false
      }
    })

    await prisma.account.update({
      where: { id: communityAuthorId },
      data: {
        inviteRelationStatus: 'frozen',
        inviteRelationRemark: 'admin abnormal invitation review',
        inviteRelationUpdatedAt: new Date('2026-05-06T09:00:00.000Z')
      }
    })

    const [frozenStatsResponse, frozenRecordsResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/v1/invite/stats',
        headers: {
          authorization: `Bearer ${customerToken}`
        }
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/invite/records?page=1&pageSize=10',
        headers: {
          authorization: `Bearer ${customerToken}`
        }
      })
    ])

    expect(frozenStatsResponse.statusCode).toBe(200)
    expect(frozenStatsResponse.json()).toMatchObject({
      code: 0,
      data: {
        totalInvites: 0,
        successfulRegistrations: 0,
        completedFirstOrders: 0,
        totalRewards: 0,
        inviteCode: generatedInviteCode
      }
    })
    expect(frozenRecordsResponse.statusCode).toBe(200)
    expect(frozenRecordsResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: [],
        total: 0,
        page: 1,
        pageSize: 10,
        hasMore: false
      }
    })
  })
})
