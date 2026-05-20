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

async function cleanupRatings(accountId: string) {
  await prisma.ratingReview.deleteMany({ where: { accountId } })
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
  await cleanupRatings(customerId)
})

afterAll(async () => {
  await cleanupRatings(customerId)
  await app?.close()
})

describe('ratings contract', () => {
  it('uploads rating images through the dedicated ratings contract path', async () => {
    const uploadResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/ratings/upload-image',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'multipart/form-data; boundary=boundary'
      },
      payload:
        '--boundary\r\n' +
        'Content-Disposition: form-data; name="file"; filename="rating-contract.txt"\r\n' +
        'Content-Type: text/plain\r\n\r\n' +
        'rating upload contract\r\n' +
        '--boundary--\r\n'
    })

    expect(uploadResponse.statusCode).toBe(200)
    expect(uploadResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        url: expect.stringContaining('/uploads/ratings/'),
        thumbnail: expect.stringContaining('/uploads/ratings/')
      }
    })
  })

  it('creates, lists, updates, reads and deletes ratings through real backend endpoints', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/ratings',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        orderId: 'order_demo_001',
        type: 'VEHICLE',
        targetId: 'vehicle_001',
        targetName: '依维柯欧胜C型房车',
        rating: 5,
        content: '车辆整洁，门店交付顺畅，整体体验很好。',
        images: ['https://example.com/rating/1.jpg'],
        tags: ['车况好', '服务好']
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdPayload = createResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        orderId: 'order_demo_001',
        type: 'VEHICLE',
        targetId: 'vehicle_001',
        targetName: '依维柯欧胜C型房车',
        status: 'PUBLISHED',
        rewardPoints: 1
      }
    })

    const ratingId = createdPayload.data.id as string

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/ratings?page=1&pageSize=10&type=VEHICLE',
      headers: { authorization: `Bearer ${customerToken}` }
    })
    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: [
          {
            id: ratingId,
            type: 'VEHICLE'
          }
        ],
        total: 1,
        page: 1,
        pageSize: 10,
        hasMore: false
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/ratings/${ratingId}`,
      headers: { authorization: `Bearer ${customerToken}` }
    })
    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: ratingId,
        rating: 5,
        content: '车辆整洁，门店交付顺畅，整体体验很好。'
      }
    })

    const updateResponse = await app.inject({
      method: 'PUT',
      url: `/api/v1/ratings/${ratingId}`,
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        rating: 4,
        content: '更新后的评价内容仍然满足最小长度要求。',
        tags: ['服务好']
      }
    })
    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: ratingId,
        rating: 4,
        tags: ['服务好']
      }
    })

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/v1/ratings/${ratingId}`,
      headers: { authorization: `Bearer ${customerToken}` }
    })
    expect(deleteResponse.statusCode).toBe(200)
    expect(deleteResponse.json()).toMatchObject({
      code: 0,
      data: {
        success: true,
        id: ratingId
      }
    })
  })
})
