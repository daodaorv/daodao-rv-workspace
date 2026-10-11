import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerId = ''
let adminId = ''
const mediaAssetIds: string[] = []

const MODEL_ID = 'admin_cf_model_ops_test'
const PROJECT_NO = 'CFPADMINOPS001'
const SUBSCRIPTION_NO_1 = 'CFSADMINOPS001'
const SUBSCRIPTION_NO_2 = 'CFSADMINOPS002'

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

async function cleanupCrowdfundingOpsFixture() {
  await prisma.fileAssetReference.deleteMany({ where: { assetId: { in: mediaAssetIds } } })
  await prisma.fileAsset.deleteMany({ where: { id: { in: mediaAssetIds } } })
  mediaAssetIds.length = 0
  const projects = await prisma.crowdfundingProject.findMany({
    where: { OR: [{ projectNo: PROJECT_NO }, { modelId: MODEL_ID }] },
    select: { id: true }
  })
  const projectIds = projects.map((project) => project.id)

  if (projectIds.length > 0) {
    await prisma.crowdfundingSubscription.deleteMany({
      where: {
        OR: [
          { subscriptionNo: { in: [SUBSCRIPTION_NO_1, SUBSCRIPTION_NO_2] } },
          { projectId: { in: projectIds } }
        ]
      }
    })
    await prisma.crowdfundingProject.deleteMany({
      where: { id: { in: projectIds } }
    })
  }

  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'crowdfunding',
      targetId: MODEL_ID
    }
  })
  await prisma.crowdfundingModel.deleteMany({
    where: { id: MODEL_ID }
  })
}

async function createSubscriptionFixture() {
  await cleanupCrowdfundingOpsFixture()

  await prisma.crowdfundingModel.create({
    data: {
      id: MODEL_ID,
      name: '台账测试车型',
      brand: '叨叨',
      thumbnail: 'https://example.com/cf-ledger.jpg',
      images: ['https://example.com/cf-ledger.jpg'],
      purchasePrice: 30000000,
      suggestedShares: 12,
      suggestedPricePerShare: 2500000,
      estimatedMonthlyIncome: 600000,
      estimatedAnnualReturn: 8.5,
      description: '用于 PC 众筹运营台账测试',
      specifications: { seats: 4, beds: 2 },
      isRecommended: true,
      sort: 1,
      status: 'active'
    }
  })

  const project = await prisma.crowdfundingProject.create({
    data: {
      projectNo: PROJECT_NO,
      modelId: MODEL_ID,
      initiatorId: customerId,
      title: 'PC 众筹台账项目',
      description: '用于认购订单和份额台账测试',
      images: ['https://example.com/cf-project.jpg'],
      totalShares: 12,
      pricePerShare: 2500000,
      targetAmount: 30000000,
      soldShares: 3,
      participantCount: 1,
      estimatedMonthlyIncome: 600000,
      estimatedAnnualReturn: 8.5,
      durationDays: 30,
      contactName: '众筹联系人',
      contactPhone: '13800000000',
      status: 'funding',
      startTime: new Date('2026-05-01T00:00:00.000Z'),
      endTime: new Date('2026-05-31T00:00:00.000Z')
    }
  })

  await prisma.crowdfundingSubscription.createMany({
    data: [
      {
        subscriptionNo: SUBSCRIPTION_NO_1,
        projectId: project.id,
        accountId: customerId,
        shareCount: 1,
        amount: 2500000,
        contactName: '认购人一',
        contactPhone: '13800000000',
        remark: 'first subscription'
      },
      {
        subscriptionNo: SUBSCRIPTION_NO_2,
        projectId: project.id,
        accountId: customerId,
        shareCount: 2,
        amount: 5000000,
        contactName: '认购人一',
        contactPhone: '13800000000',
        remark: 'second subscription'
      }
    ]
  })

  return project.id
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const customer = await prisma.account.findUnique({ where: { phone: '13800000000' } })
  if (!customer) {
    throw new Error('seeded customer missing')
  }
  customerId = customer.id
  adminId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })).id
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await cleanupCrowdfundingOpsFixture()
})

afterAll(async () => {
  await cleanupCrowdfundingOpsFixture()
  await app.close()
})

describe('admin crowdfunding operations contract', () => {
  it('requires pc admin permission for operations endpoints', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/crowdfunding/models?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({
      code: 403
    })
  })

  it('creates and updates crowdfunding models while keeping public model contract clean', async () => {
    const assets = await Promise.all([
      prisma.fileAsset.create({ data: { kind: 'crowdfunding-model-cover', url: 'https://media.test/public/crowdfunding/admin_cf_model_ops_test/cover/cover.png', path: 'public/crowdfunding/admin_cf_model_ops_test/cover/cover.png', objectKey: 'public/crowdfunding/admin_cf_model_ops_test/cover/cover.png', filename: 'cover.png', mimeType: 'image/png', size: 1, uploadedBy: adminId, storageProvider: 'oss', mirrorStatus: 'synced' } }),
      prisma.fileAsset.create({ data: { kind: 'crowdfunding-model-gallery', url: 'https://media.test/public/crowdfunding/admin_cf_model_ops_test/gallery/gallery.png', path: 'public/crowdfunding/admin_cf_model_ops_test/gallery/gallery.png', objectKey: 'public/crowdfunding/admin_cf_model_ops_test/gallery/gallery.png', filename: 'gallery.png', mimeType: 'image/png', size: 1, uploadedBy: adminId, storageProvider: 'oss', mirrorStatus: 'synced' } })
    ])
    mediaAssetIds.push(...assets.map(asset => asset.id))
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/crowdfunding/models',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        id: MODEL_ID,
        name: 'PC 运营车型',
        brand: '叨叨',
        thumbnailAssetId: assets[0].id,
        imageAssetIds: [assets[1].id],
        purchasePrice: 300000,
        suggestedShares: 12,
        suggestedPricePerShare: 25000,
        estimatedMonthlyIncome: 6000,
        estimatedAnnualReturn: 8.5,
        description: 'PC 管理端创建的众筹车型',
        specifications: { seats: 4, beds: 2 },
        isRecommended: true,
        sort: 5,
        status: 'active'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: MODEL_ID,
        name: 'PC 运营车型',
        purchasePrice: 300000,
        suggestedPricePerShare: 25000,
        estimatedMonthlyIncome: 6000,
        status: 'active',
        isRecommended: true
      }
    })

    const publicModelsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/models?page=1&pageSize=50'
    })

    expect(publicModelsResponse.statusCode).toBe(200)
    expect(publicModelsResponse.json().data.list).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: MODEL_ID,
          name: 'PC 运营车型'
        })
      ])
    )
    expect(publicModelsResponse.json().data.list[0]).not.toHaveProperty('updatedById')

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/crowdfunding/models/${MODEL_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: 'PC 运营车型-下架',
        status: 'inactive',
        isRecommended: false,
        purchasePrice: 310000,
        reason: '车型暂不开放认购'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: MODEL_ID,
        name: 'PC 运营车型-下架',
        status: 'inactive',
        isRecommended: false,
        purchasePrice: 310000
      }
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'crowdfunding',
        targetType: 'crowdfunding_model',
        targetId: MODEL_ID
      }
    })
    expect(auditCount).toBeGreaterThanOrEqual(2)

    const hiddenPublicModelsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/models?page=1&pageSize=50'
    })
    expect(hiddenPublicModelsResponse.json().data.list).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: MODEL_ID
        })
      ])
    )
  })

  it('lists crowdfunding subscriptions and aggregated share ledger for PC operations', async () => {
    const projectId = await createSubscriptionFixture()

    const subscriptionsResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/crowdfunding/subscriptions?projectId=${projectId}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(subscriptionsResponse.statusCode).toBe(200)
    expect(subscriptionsResponse.json()).toMatchObject({
      code: 0,
      data: {
        subscriptions: expect.arrayContaining([
          expect.objectContaining({
            subscriptionNo: SUBSCRIPTION_NO_1,
            projectId,
            account: expect.objectContaining({
              id: customerId,
              phone: '13800000000'
            }),
            shareCount: 1,
            amount: 25000
          }),
          expect.objectContaining({
            subscriptionNo: SUBSCRIPTION_NO_2,
            shareCount: 2,
            amount: 50000
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const ledgerResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/crowdfunding/share-ledger?projectId=${projectId}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(ledgerResponse.statusCode).toBe(200)
    expect(ledgerResponse.json()).toMatchObject({
      code: 0,
      data: {
        ledgers: [
          expect.objectContaining({
            projectId,
            account: expect.objectContaining({
              id: customerId,
              phone: '13800000000'
            }),
            shareCount: 3,
            investmentAmount: 75000,
            estimatedMonthlyIncome: 1500,
            subscriptionCount: 2,
            latestSubscribedAt: expect.any(String)
          })
        ],
        pagination: expect.any(Object)
      }
    })
  })
})
