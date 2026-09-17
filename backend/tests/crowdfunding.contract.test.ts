import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let buyerToken = ''
let adminToken = ''
let customerAccountId = ''
let buyerAccountId = ''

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
  expect(response.json()).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      token: expect.any(String)
    }
  })

  return response.json().data.token as string
}

async function cleanupCrowdfundingArtifacts() {
  await prisma.$executeRawUnsafe('DELETE FROM "CrowdfundingSelfUseBooking"').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "CrowdfundingIncomeWithdrawal"').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "CrowdfundingIncomeRecord"').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "CrowdfundingShareListing"').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "CrowdfundingSubscription"').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "CrowdfundingProject"').catch(() => undefined)
  if (customerAccountId && buyerAccountId) {
    await prisma.walletWithdrawal.deleteMany({
      where: {
        accountId: {
          in: [customerAccountId, buyerAccountId]
        }
      }
    })
    await prisma.walletTransaction.deleteMany({
      where: {
        accountId: {
          in: [customerAccountId, buyerAccountId]
        }
      }
    })
  }
}

async function resetCrowdfundingWallets(input: { sellerBalance?: number; buyerBalance?: number } = {}) {
  await prisma.account.update({
    where: { id: customerAccountId },
    data: { balance: input.sellerBalance ?? 0 }
  })
  await prisma.account.update({
    where: { id: buyerAccountId },
    data: { balance: input.buyerBalance ?? 500_000 }
  })
}

function buildRiskConfirmationPayload(project: {
  riskDisclosure: {
    version: string
    requiredConfirmText: string
    suitabilityQuestions: Array<{ id: string; requiredAnswer: boolean }>
  }
}) {
  return {
    riskDisclosureVersion: project.riskDisclosure.version,
    riskConfirmed: true,
    riskConfirmText: project.riskDisclosure.requiredConfirmText,
    suitabilityAnswers: project.riskDisclosure.suitabilityQuestions.map((question) => ({
      questionId: question.id,
      answer: question.requiredAnswer
    }))
  }
}

function buildExitRuleConfirmationPayload(share: {
  exitRuleDisclosure: {
    version: string
    requiredConfirmText: string
  }
}) {
  return {
    exitRuleVersion: share.exitRuleDisclosure.version,
    exitConfirmed: true,
    exitConfirmText: share.exitRuleDisclosure.requiredConfirmText
  }
}

async function createReviewedCrowdfundingProject(input: { totalShares?: number; shareCount?: number } = {}) {
  const modelsResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/crowdfunding/models?page=1&pageSize=10'
  })

  expect(modelsResponse.statusCode).toBe(200)
  const modelId = modelsResponse.json().data.list[0].id as string
  const totalShares = input.totalShares ?? 5

  const createProjectResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/crowdfunding/projects',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      modelId,
      title: `份额流转项目 ${Date.now()}`,
      description: '用于众筹份额流转、自用预约和收益提现契约测试',
      totalShares,
      pricePerShare: 2.5,
      durationDays: 30,
      contactName: '众筹发起人',
      contactPhone: '13800000000'
    }
  })

  expect(createProjectResponse.statusCode).toBe(200)
  const projectId = createProjectResponse.json().data.id as string

  const approveResponse = await app.inject({
    method: 'POST',
    url: `/api/admin/v1/crowdfunding/projects/${projectId}/review`,
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      action: 'approve',
      remark: 'contract approve'
    }
  })

  expect(approveResponse.statusCode).toBe(200)

  const projectDetailResponse = await app.inject({
    method: 'GET',
    url: `/api/v1/crowdfunding/projects/${projectId}`
  })
  expect(projectDetailResponse.statusCode).toBe(200)
  const projectDetail = projectDetailResponse.json().data

  const participateResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/crowdfunding/participate',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      projectId,
      shareCount: input.shareCount ?? totalShares,
      contactName: '众筹认购人',
      contactPhone: '13800000000',
      remark: 'contract holding',
      ...buildRiskConfirmationPayload(projectDetail)
    }
  })

  expect(participateResponse.statusCode).toBe(200)

  return {
    projectId,
    shareId: participateResponse.json().data.id as string
  }
}

async function getShareDetail(shareId: string) {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/crowdfunding/shares/${shareId}`,
    headers: {
      authorization: `Bearer ${customerToken}`
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data as {
    id: string
    projectId?: string
    amount?: number
    totalIncome?: number
    exitRuleDisclosure: { version: string; requiredConfirmText: string }
  }
}

async function listShareForSale(input: { shareId: string; shares?: number; pricePerShare?: number }) {
  const shareDetail = await getShareDetail(input.shareId)
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/crowdfunding/shares/sell',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      shareId: input.shareId,
      shares: input.shares ?? 1,
      pricePerShare: input.pricePerShare ?? 3,
      ...buildExitRuleConfirmationPayload(shareDetail)
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data as {
    id: string
    shares: number
    pricePerShare: number
    status: string
    exitRuleVersion?: string
    exitConfirmedAt?: string | null
    exitConfirmText?: string | null
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const [customerAccount, buyerAccount] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13600000000' } })
  ])

  if (!customerAccount || !buyerAccount) {
    throw new Error('required seeded crowdfunding accounts missing')
  }

  customerAccountId = customerAccount.id
  buyerAccountId = buyerAccount.id
  customerToken = await login('13800000000')
  buyerToken = await login('13600000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupCrowdfundingArtifacts()
  await resetCrowdfundingWallets()
})

afterAll(async () => {
  await cleanupCrowdfundingArtifacts()
  await resetCrowdfundingWallets()
  await app.close()
})

describe('crowdfunding contract', () => {
  it('creates, reviews and subscribes a crowdfunding project', async () => {
    const modelsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/models?page=1&pageSize=10'
    })

    expect(modelsResponse.statusCode).toBe(200)
    expect(modelsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            name: expect.any(String),
            brand: expect.any(String),
            purchasePrice: expect.any(Number)
          })
        ]),
        page: 1,
        pageSize: 10,
        total: expect.any(Number),
        hasMore: expect.any(Boolean)
      }
    })

    const modelId = modelsResponse.json().data.list[0].id as string
    const modelDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/crowdfunding/models/${modelId}`
    })

    expect(modelDetailResponse.statusCode).toBe(200)
    expect(modelDetailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: modelId,
        suggestedShares: expect.any(Number),
        suggestedPricePerShare: expect.any(Number),
        specifications: expect.any(Object)
      }
    })

    const createProjectResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/projects',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        modelId,
        title: '周末亲子众筹房车计划',
        description: '用于杭州周边亲子出行场景的最小众筹项目',
        totalShares: 10,
        pricePerShare: 2.5,
        durationDays: 30,
        contactName: '众筹发起人',
        contactPhone: '13800000000'
      }
    })

    expect(createProjectResponse.statusCode).toBe(200)
    expect(createProjectResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        projectNo: expect.any(String),
        model: {
          id: modelId
        },
        title: '周末亲子众筹房车计划',
        status: 'pending',
        participantCount: 0,
        soldShares: 0,
        remainingShares: 10
      }
    })

    const projectId = createProjectResponse.json().data.id as string
    const projectNo = createProjectResponse.json().data.projectNo as string

    const pendingProjectsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/crowdfunding/projects?status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(pendingProjectsResponse.statusCode).toBe(200)
    expect(pendingProjectsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        projects: expect.arrayContaining([
          expect.objectContaining({
            id: projectId,
            status: 'pending',
            title: '周末亲子众筹房车计划'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/crowdfunding/projects/${projectId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: '车型与募集信息已确认'
      }
    })

    const approvePayload = approveResponse.json()

    expect(approveResponse.statusCode).toBe(200)
    expect(approvePayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: projectId,
        action: 'approve',
        status: 'funding',
        reviewRemark: '车型与募集信息已确认'
      }
    })

    const fundingProjectsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/crowdfunding/projects?status=funding&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(fundingProjectsResponse.statusCode).toBe(200)
    expect(fundingProjectsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        projects: expect.arrayContaining([
          expect.objectContaining({
            id: projectId,
            projectNo,
            status: 'funding',
            reviewRemark: approvePayload.data.reviewRemark,
            reviewedAt: expect.any(String)
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const publicProjectsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/projects?page=1&pageSize=10'
    })

    expect(publicProjectsResponse.statusCode).toBe(200)
    expect(publicProjectsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: projectId,
            status: 'funding',
            remainingShares: 10,
            riskDisclosure: expect.objectContaining({
              version: 'crowdfunding-risk-v1',
              requiredConfirmText: '我已阅读并理解众筹风险揭示',
              suitabilityQuestions: expect.arrayContaining([
                expect.objectContaining({
                  id: 'riskTolerance',
                  requiredAnswer: true
                })
              ])
            })
          })
        ])
      }
    })

    const riskDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/crowdfunding/projects/${projectId}`
    })
    expect(riskDetailResponse.statusCode).toBe(200)
    const riskDetail = riskDetailResponse.json().data
    expect(riskDetail).toMatchObject({
      id: projectId,
      riskDisclosure: {
        version: 'crowdfunding-risk-v1',
        title: '众筹风险揭示',
        projectSnapshot: {
          projectId,
          projectNo,
          targetAmount: 25,
          pricePerShare: 2.5
        },
        items: expect.arrayContaining([expect.stringContaining('不代表平台、发起人或车辆经营方承诺固定收益')]),
        suitabilityQuestions: expect.arrayContaining([
          expect.objectContaining({ id: 'liquidity', requiredAnswer: true })
        ]),
        requiredConfirmText: '我已阅读并理解众筹风险揭示'
      }
    })

    const missingRiskResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/participate',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        projectId,
        shareCount: 1,
        contactName: '众筹认购人',
        contactPhone: '13800000000',
        remark: '缺少风险确认'
      }
    })

    expect(missingRiskResponse.statusCode).toBe(400)
    const unchangedProject = await prisma.crowdfundingProject.findUniqueOrThrow({ where: { id: projectId } })
    expect(unchangedProject.soldShares).toBe(0)
    expect(unchangedProject.participantCount).toBe(0)

    const incompleteSuitabilityResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/participate',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        projectId,
        shareCount: 1,
        contactName: '众筹认购人',
        contactPhone: '13800000000',
        remark: '适当性未完成',
        riskDisclosureVersion: riskDetail.riskDisclosure.version,
        riskConfirmed: true,
        riskConfirmText: riskDetail.riskDisclosure.requiredConfirmText,
        suitabilityAnswers: riskDetail.riskDisclosure.suitabilityQuestions.map((question: { id: string }, index: number) => ({
          questionId: question.id,
          answer: index !== 0
        }))
      }
    })

    expect(incompleteSuitabilityResponse.statusCode).toBe(400)
    expect(incompleteSuitabilityResponse.json()).toMatchObject({
      code: 400,
      message: '请完成投资者适当性确认',
      data: null
    })
    const stillUnchangedProject = await prisma.crowdfundingProject.findUniqueOrThrow({ where: { id: projectId } })
    expect(stillUnchangedProject.soldShares).toBe(0)

    const subscribeResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/participate',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        projectId,
        shareCount: 2,
        contactName: '众筹认购人',
        contactPhone: '13800000000',
        remark: '先认购两份',
        ...buildRiskConfirmationPayload(riskDetail)
      }
    })

    expect(subscribeResponse.statusCode).toBe(200)
    expect(subscribeResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        projectId,
        shareCount: 2,
        amount: 5,
        contactName: '众筹认购人',
        riskDisclosureVersion: 'crowdfunding-risk-v1',
        riskConfirmedAt: expect.any(String),
        riskConfirmText: '我已阅读并理解众筹风险揭示',
        suitabilityAnswers: expect.arrayContaining([
          expect.objectContaining({
            questionId: 'riskTolerance',
            answer: true
          })
        ])
      }
    })

    const projectDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/crowdfunding/projects/${projectId}`
    })

    expect(projectDetailResponse.statusCode).toBe(200)
    expect(projectDetailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: projectId,
        status: 'funding',
        soldShares: 2,
        remainingShares: 8,
        participantCount: 1,
        progress: 20
      }
    })

    const myProjectsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/my-projects',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(myProjectsResponse.statusCode).toBe(200)
    expect(myProjectsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: projectId,
          myShares: 2,
          isParticipated: true
        })
      ])
    })

    const mySharesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/my-shares',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(mySharesResponse.statusCode).toBe(200)
    expect(mySharesResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          projectId,
          shares: 2,
          amount: 5
        })
      ])
    })

    const statisticsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/statistics',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(statisticsResponse.statusCode).toBe(200)
    expect(statisticsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        projectCount: 1,
        totalShares: 2,
        totalInvestment: 5,
        totalIncome: 0,
        monthIncome: expect.any(Number),
        averageReturn: expect.any(Number)
      }
    })
  })

  it('allows admin to reject a pending crowdfunding project', async () => {
    const modelsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/models?page=1&pageSize=10'
    })

    const modelId = modelsResponse.json().data.list[0].id as string
    const createProjectResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/projects',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        modelId,
        title: '待驳回众筹项目',
        description: '用于驳回流转测试',
        totalShares: 8,
        pricePerShare: 3,
        durationDays: 21,
        contactName: '待驳回发起人',
        contactPhone: '13800000000'
      }
    })

    expect(createProjectResponse.statusCode).toBe(200)
    const projectId = createProjectResponse.json().data.id as string
    const projectNo = createProjectResponse.json().data.projectNo as string

    const rejectResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/crowdfunding/projects/${projectId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: '资料不完整，请补充说明'
      }
    })

    const rejectPayload = rejectResponse.json()

    expect(rejectResponse.statusCode).toBe(200)
    expect(rejectPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: projectId,
        action: 'reject',
        status: 'rejected',
        reviewRemark: '资料不完整，请补充说明'
      }
    })

    const rejectedProjectsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/crowdfunding/projects?status=rejected&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(rejectedProjectsResponse.statusCode).toBe(200)
    expect(rejectedProjectsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        projects: expect.arrayContaining([
          expect.objectContaining({
            id: projectId,
            projectNo,
            status: 'rejected',
            reviewRemark: rejectPayload.data.reviewRemark,
            reviewedAt: expect.any(String)
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('lists a held share for sale and exposes it on the public market', async () => {
    const { projectId, shareId } = await createReviewedCrowdfundingProject()
    const shareDetail = await getShareDetail(shareId)

    expect(shareDetail).toMatchObject({
      id: shareId,
      exitRuleDisclosure: {
        version: 'crowdfunding-exit-v1',
        requiredConfirmText: '我已阅读并理解众筹份额转让规则'
      }
    })

    const missingExitRuleResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/shares/sell',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        shareId,
        shares: 1,
        pricePerShare: 3
      }
    })
    expect(missingExitRuleResponse.statusCode).toBe(400)

    const wrongExitRuleResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/shares/sell',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        shareId,
        shares: 1,
        pricePerShare: 3,
        exitRuleVersion: 'crowdfunding-exit-old',
        exitConfirmed: true,
        exitConfirmText: shareDetail.exitRuleDisclosure.requiredConfirmText
      }
    })
    expect(wrongExitRuleResponse.statusCode).toBe(400)

    expect(
      await prisma.crowdfundingShareListing.count({
        where: {
          subscriptionId: shareId
        }
      })
    ).toBe(0)

    const listing = await listShareForSale({ shareId, shares: 2, pricePerShare: 3 })

    expect(listing).toMatchObject({
      id: expect.any(String),
      shareId,
      projectId,
      shares: 2,
      quantity: 2,
      pricePerShare: 3,
      referencePrice: 2.5,
      priceChange: 20,
      exitRuleVersion: 'crowdfunding-exit-v1',
      exitConfirmedAt: expect.any(String),
      exitConfirmText: '我已阅读并理解众筹份额转让规则',
      status: 'listing'
    })

    const marketResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/share-market?page=1&pageSize=20'
    })

    expect(marketResponse.statusCode).toBe(200)
    expect(marketResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          expect.objectContaining({
            id: listing.id,
            projectId,
            shareId,
            shares: 2,
            exitRuleVersion: 'crowdfunding-exit-v1',
            status: 'listing',
            seller: expect.objectContaining({
              id: customerAccountId,
              name: expect.any(String)
            })
          })
        ],
        total: 1,
        page: 1,
        pageSize: 20,
        hasMore: false
      }
    })
  })

  it('rejects listing more shares than the active holding can cover', async () => {
    const { shareId } = await createReviewedCrowdfundingProject({ totalShares: 4, shareCount: 4 })

    const firstListing = await listShareForSale({ shareId, shares: 3, pricePerShare: 3 })
    expect(firstListing.status).toBe('listing')

    const overListingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/shares/sell',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        shareId,
        shares: 2,
        pricePerShare: 3,
        ...buildExitRuleConfirmationPayload(await getShareDetail(shareId))
      }
    })

    expect(overListingResponse.statusCode).toBe(400)
    expect(overListingResponse.json()).toMatchObject({
      code: 400,
      data: null
    })
  })

  it('rejects share purchase when wallet balance is insufficient', async () => {
    await resetCrowdfundingWallets({ buyerBalance: 100 })
    const { shareId } = await createReviewedCrowdfundingProject()
    const listing = await listShareForSale({ shareId, shares: 1, pricePerShare: 3 })

    const buyResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/crowdfunding/shares/${listing.id}/buy`,
      headers: {
        authorization: `Bearer ${buyerToken}`
      },
      payload: {
        paymentMethod: 'wallet'
      }
    })

    expect(buyResponse.statusCode).toBe(400)
    expect(buyResponse.json()).toMatchObject({
      code: 400,
      data: null
    })
  })

  it('allows only one concurrent buyer to complete a listed share', async () => {
    const { projectId, shareId } = await createReviewedCrowdfundingProject()
    const listing = await listShareForSale({ shareId, shares: 1, pricePerShare: 3 })

    const [firstBuyResponse, duplicateBuyResponse] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/crowdfunding/shares/${listing.id}/buy`,
        headers: {
          authorization: `Bearer ${buyerToken}`
        },
        payload: {
          paymentMethod: 'wallet'
        }
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/crowdfunding/shares/${listing.id}/buy`,
        headers: {
          authorization: `Bearer ${buyerToken}`
        },
        payload: {
          paymentMethod: 'wallet'
        }
      })
    ])

    const statusCodes = [firstBuyResponse.statusCode, duplicateBuyResponse.statusCode].sort()
    expect(statusCodes).toEqual([200, 400])

    const successResponse = firstBuyResponse.statusCode === 200 ? firstBuyResponse : duplicateBuyResponse
    expect(successResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: listing.id,
        projectId,
        shareId,
        buyerId: buyerAccountId,
        status: 'completed',
        shares: 1,
        amount: 3
      }
    })

    const buyerSharesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/my-shares',
      headers: {
        authorization: `Bearer ${buyerToken}`
      }
    })

    expect(buyerSharesResponse.statusCode).toBe(200)
    expect(buyerSharesResponse.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          projectId,
          shares: 1,
          amount: 3,
          totalIncome: 0
        })
      ])
    })
  })

  it('cancels an active listing and rejects repeated cancel submissions', async () => {
    const { shareId } = await createReviewedCrowdfundingProject()
    const listing = await listShareForSale({ shareId, shares: 1, pricePerShare: 3 })

    const cancelResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/crowdfunding/shares/${listing.id}/cancel`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(cancelResponse.statusCode).toBe(200)
    expect(cancelResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: listing.id,
        status: 'cancelled'
      }
    })

    const repeatedCancelResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/crowdfunding/shares/${listing.id}/cancel`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(repeatedCancelResponse.statusCode).toBe(400)
  })

  it('withdraws available crowdfunding income once and freezes duplicate withdrawal quota', async () => {
    const { projectId, shareId } = await createReviewedCrowdfundingProject()
    const listing = await listShareForSale({ shareId, shares: 2, pricePerShare: 3 })

    const buyResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/crowdfunding/shares/${listing.id}/buy`,
      headers: {
        authorization: `Bearer ${buyerToken}`
      },
      payload: {
        paymentMethod: 'wallet'
      }
    })
    expect(buyResponse.statusCode).toBe(200)

    const sellerProjectsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/my-projects',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(sellerProjectsResponse.statusCode).toBe(200)
    expect(sellerProjectsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: projectId,
          myIncome: 6
        })
      ])
    })

    const sellerSharesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/my-shares',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(sellerSharesResponse.statusCode).toBe(200)
    expect(sellerSharesResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          projectId,
          totalIncome: 6
        })
      ])
    })

    const sellerShareDetail = await getShareDetail(shareId)
    expect(sellerShareDetail).toMatchObject({
      id: shareId,
      totalIncome: 6
    })

    const sellerStatisticsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/statistics',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(sellerStatisticsResponse.statusCode).toBe(200)
    expect(sellerStatisticsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        totalIncome: 6
      }
    })

    const incomeResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/income-records?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(incomeResponse.statusCode).toBe(200)
    expect(incomeResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          expect.objectContaining({
            amount: 6,
            type: 'share_transfer',
            status: 'available'
          })
        ],
        total: 1
      }
    })

    const withdrawResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/withdraw',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        amount: 4,
        method: 'wechat',
        account: 'wechat-13800000000'
      }
    })

    expect(withdrawResponse.statusCode).toBe(200)
    expect(withdrawResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        withdrawalNo: expect.any(String),
        amount: 4,
        method: 'wechat',
        account: 'wechat-13800000000',
        status: 'pending',
        availableIncome: 2
      }
    })

    const postWithdrawStatisticsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/crowdfunding/statistics',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(postWithdrawStatisticsResponse.statusCode).toBe(200)
    expect(postWithdrawStatisticsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        totalIncome: 6
      }
    })

    const duplicateWithdrawResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/withdraw',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        amount: 3,
        method: 'wechat',
        account: 'wechat-13800000000'
      }
    })

    expect(duplicateWithdrawResponse.statusCode).toBe(400)
    expect(duplicateWithdrawResponse.json()).toMatchObject({
      code: 400,
      data: null
    })
  })

  it('books crowdfunding self-use within quota and rejects duplicate or over-quota bookings', async () => {
    const { projectId, shareId } = await createReviewedCrowdfundingProject()

    const availabilityResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/crowdfunding/self-use/available-dates?projectId=${projectId}&shareId=${shareId}`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(availabilityResponse.statusCode).toBe(200)
    expect(availabilityResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        dates: expect.any(Array),
        maxDaysPerMonth: 3,
        quota: {
          total: 3,
          used: 0,
          remaining: 3
        },
        stores: expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            name: expect.any(String)
          })
        ])
      }
    })

    const storeId = availabilityResponse.json().data.stores[0].id as string
    const bookingPayload = {
      projectId,
      shareId,
      startDate: '2030-06-01',
      endDate: '2030-06-02',
      storeId,
      purpose: 'family trip'
    }

    const bookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/self-use/book',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: bookingPayload
    })

    expect(bookingResponse.statusCode).toBe(200)
    expect(bookingResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        bookingNo: expect.any(String),
        projectId,
        shareId,
        days: 2,
        status: 'pending',
        quota: {
          total: 3,
          used: 2,
          remaining: 1
        }
      }
    })

    const duplicateBookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/self-use/book',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: bookingPayload
    })
    expect(duplicateBookingResponse.statusCode).toBe(400)

    const overQuotaResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/crowdfunding/self-use/book',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        projectId,
        shareId,
        startDate: '2030-06-03',
        endDate: '2030-06-05',
        storeId,
        purpose: 'over quota trip'
      }
    })
    expect(overQuotaResponse.statusCode).toBe(400)
  })
})
