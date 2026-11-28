import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let customerId = ''

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { phone, password }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const account = await prisma.account.findUnique({ where: { phone: '13800000000' } })
  if (!account) throw new Error('seeded customer account missing')
  customerId = account.id
  customerToken = await login('13800000000')
})

beforeEach(async () => {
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
})

afterAll(async () => {
  await app?.close()
})

describe('membership and help contract', () => {
  it('returns membership info and toggles auto renew through real backend endpoints', async () => {
    const infoResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/membership/info',
      headers: { authorization: `Bearer ${customerToken}` }
    })

    expect(infoResponse.statusCode).toBe(200)
    expect(infoResponse.json()).toMatchObject({
      code: 0,
      data: {
        userId: customerId,
        autoRenew: false,
        benefits: expect.any(Array)
      }
    })

    const packagesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/membership/packages'
    })

    expect(packagesResponse.statusCode).toBe(200)
    expect(packagesResponse.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: 'plus_yearly',
          duration: 12,
          benefits: expect.any(Array)
        })
      ])
    })

    const benefitsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/membership/benefits'
    })

    expect(benefitsResponse.statusCode).toBe(200)
    expect(benefitsResponse.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: 'benefit_discount',
          type: 'DISCOUNT'
        })
      ])
    })

    const enableResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/enable-auto-renew',
      headers: { authorization: `Bearer ${customerToken}` }
    })

    expect(enableResponse.statusCode).toBe(200)
    expect(enableResponse.json()).toMatchObject({
      code: 0,
      data: { autoRenew: true }
    })

    const refreshedResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/membership/info',
      headers: { authorization: `Bearer ${customerToken}` }
    })

    expect(refreshedResponse.statusCode).toBe(200)
    expect(refreshedResponse.json()).toMatchObject({
      code: 0,
      data: {
        tagName: '普通会员',
        autoRenew: true,
        status: 'EXPIRED'
      }
    })

    const disableResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/cancel-auto-renew',
      headers: { authorization: `Bearer ${customerToken}` }
    })

    expect(disableResponse.statusCode).toBe(200)
    expect(disableResponse.json()).toMatchObject({
      code: 0,
      data: { autoRenew: false }
    })
  })

  it('creates membership purchase and renewal orders through real backend endpoints', async () => {
    const before = await prisma.account.update({ where: { id: customerId }, data: { balance: { increment: 19800 } } })
    const purchaseResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/purchase',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        packageId: 'plus_yearly',
        autoRenew: true,
        paymentMethod: 'balance'
      }
    })

    expect(purchaseResponse.statusCode).toBe(200)
    expect(purchaseResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderId: expect.any(String),
        orderNo: expect.stringMatching(/^MB\d+$/),
        amount: 99,
        paymentMethod: 'balance',
        autoRenew: true,
        activated: true
      }
    })

    const purchasedAccount = await prisma.account.findUniqueOrThrow({ where: { id: customerId } })
    expect(purchasedAccount.balance).toBe(before.balance - 9900)
    expect(purchasedAccount.memberTagName).toBe('PLUS会员')
    expect(purchasedAccount.memberAutoRenew).toBe(true)
    expect(purchasedAccount.memberPackageId).toBe('plus_yearly')
    expect(purchasedAccount.memberEndsAt).not.toBeNull()

    const currentEndAt = purchasedAccount.memberEndsAt!
    const renewResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/renew',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        packageId: 'plus_yearly',
        autoRenew: false,
        paymentMethod: 'balance'
      }
    })

    expect(renewResponse.statusCode).toBe(200)
    expect(renewResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderId: expect.any(String),
        orderNo: expect.stringMatching(/^MR\d+$/),
        amount: 99,
        paymentMethod: 'balance',
        autoRenew: false,
        activated: true
      }
    })

    const renewedAccount = await prisma.account.findUniqueOrThrow({ where: { id: customerId } })
    expect(renewedAccount.balance).toBe(before.balance - 19800)
    expect(renewedAccount.memberEndsAt?.getTime()).toBeGreaterThan(currentEndAt.getTime())
    expect(renewedAccount.memberAutoRenew).toBe(false)
  })

  it('returns help categories/articles/detail and records helpful feedback', async () => {
    const categoriesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/help/categories'
    })
    expect(categoriesResponse.statusCode).toBe(200)
    expect(categoriesResponse.json()).toMatchObject({
      code: 0,
      data: expect.any(Array)
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/help/articles?page=1&pageSize=10'
    })
    expect(listResponse.statusCode).toBe(200)
    const listPayload = listResponse.json()
    expect(listPayload).toMatchObject({
      code: 0,
      data: {
        list: expect.any(Array),
        total: expect.any(Number),
        page: 1,
        pageSize: 10
      }
    })

    const articleId = listPayload.data.list[0].id as string
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/help/articles/${articleId}`
    })
    expect(detailResponse.statusCode).toBe(200)
    const detailPayload = detailResponse.json()
    expect(detailPayload).toMatchObject({
      code: 0,
      data: {
        id: articleId,
        title: expect.any(String),
        helpful: expect.any(Number)
      }
    })

    const helpfulBefore = detailPayload.data.helpful as number
    const helpfulResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/help/articles/${articleId}/helpful`,
      headers: { authorization: `Bearer ${customerToken}` }
    })
    expect(helpfulResponse.statusCode).toBe(200)
    expect(helpfulResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: articleId,
        helpful: helpfulBefore + 1
      }
    })
  })
})
