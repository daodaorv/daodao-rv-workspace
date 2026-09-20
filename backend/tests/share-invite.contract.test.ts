import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let communityAuthorToken = ''
let customerAccountId = ''
let communityAuthorId = ''
let generatedInviteCode = ''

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

    const viewResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/share/view',
      headers: {
        authorization: `Bearer ${communityAuthorToken}`
      },
      payload: {
        scene: 'vehicle',
        businessId: 'vehicle_001',
        shareFrom: customerAccountId,
        viewTime: '2026-05-03T09:05:00.000Z'
      }
    })

    expect(viewResponse.statusCode).toBe(200)
    expect(viewResponse.json()).toMatchObject({
      code: 0,
      data: {
        userId: customerAccountId,
        scene: 'vehicle',
        businessId: 'vehicle_001',
        viewCount: 1,
        conversionCount: 0
      }
    })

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

    expect(codeResponse.statusCode).toBe(200)
    expect(codeResponse.json()).toMatchObject({
      code: 0,
      data: {
        url: expect.stringContaining('mini-program-code-DDTEST01.png')
      }
    })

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
    expect(posterResponse.statusCode).toBe(200)
    const posterPayload = posterResponse.json()
    expect(posterPayload).toMatchObject({
      code: 0,
      data: {
        scene: 'vehicle',
        businessId: 'vehicle_001',
        title: '大通旅行家 V90'
      }
    })
    expect(posterPayload.data.posterUrl).toContain('/uploads/generated/share-poster-vehicle-vehicle_001.png')
    expect(posterPayload.data.miniProgramCodeUrl).toContain('/uploads/generated/mini-program-code-vehicle-vehicle_001.png')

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
    generatedInviteCode = generateCodePayload.data.inviteCode as string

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

    const bindResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/invite/bind',
      headers: {
        authorization: `Bearer ${communityAuthorToken}`
      },
      payload: {
        inviteCode: generatedInviteCode
      }
    })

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
        totalRewards: 5,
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
            rewardAmount: 5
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
