import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let customerId = ''
let rentalOrderId = ''

const vehicleRating = {
  type: 'VEHICLE',
  targetId: 'vehicle_001',
  targetName: '依维柯欧胜C型房车',
  rating: 5,
  content: '车辆整洁，门店交付顺畅，整体体验很好。'
}

async function submitVehicleRating(orderId: string, targetId = vehicleRating.targetId) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/ratings',
    headers: { authorization: `Bearer ${customerToken}` },
    payload: { ...vehicleRating, orderId, targetId }
  })
}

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
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleRating.targetId } })
  const order = await prisma.order.create({ data: {
    orderNo: 'rating-contract-rental-order',
    accountId: customerId,
    vehicleId: vehicle.id,
    pickupStoreId: vehicle.storeId,
    returnStoreId: vehicle.storeId,
    pickupTime: new Date('2026-01-01T02:00:00Z'),
    returnTime: new Date('2026-01-02T02:00:00Z'),
    status: 'completed',
    totalAmount: 10000,
    actualAmount: 10000,
    contactName: '评价测试客户',
    contactPhone: '13800000000'
  } })
  rentalOrderId = order.id
})

beforeEach(async () => {
  await cleanupRatings(customerId)
})

afterAll(async () => {
  await cleanupRatings(customerId)
  if (rentalOrderId) await prisma.order.delete({ where: { id: rentalOrderId } })
  await app?.close()
})

describe('ratings contract', () => {
  it('仅本人已完成的租赁订单可评价对应车辆，并发提交只生成一条评价', async () => {
    const otherCustomer = await prisma.account.findFirstOrThrow({
      where: { id: { not: customerId }, userType: 'customer' }, select: { id: true }
    })
    try {
      await prisma.order.update({ where: { id: rentalOrderId }, data: { accountId: otherCustomer.id } })
      expect((await submitVehicleRating(rentalOrderId)).statusCode).toBe(404)
      await prisma.order.update({ where: { id: rentalOrderId }, data: { accountId: customerId, status: 'in_use' } })
      expect((await submitVehicleRating(rentalOrderId)).statusCode).toBe(409)
      await prisma.order.update({ where: { id: rentalOrderId }, data: { status: 'completed' } })
      expect((await submitVehicleRating(rentalOrderId, 'vehicle_002')).statusCode).toBe(400)
      expect(await prisma.ratingReview.count({ where: { orderId: rentalOrderId } })).toBe(0)

      const responses = await Promise.all([submitVehicleRating(rentalOrderId), submitVehicleRating(rentalOrderId)])
      expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409])
      expect(await prisma.ratingReview.count({ where: { orderId: rentalOrderId } })).toBe(1)
      expect((await submitVehicleRating(rentalOrderId)).statusCode).toBe(409)
    } finally {
      await prisma.order.update({ where: { id: rentalOrderId }, data: { accountId: customerId, status: 'completed' } })
    }
  })

  it('uploads rating images through the dedicated ratings contract path', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
    const multipartHead = Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="rating-contract.png"\r\nContent-Type: image/png\r\n\r\n')
    const multipartTail = Buffer.from('\r\n--boundary--\r\n')
    const uploadResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/ratings/upload-image',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'multipart/form-data; boundary=boundary'
      },
      payload: Buffer.concat([multipartHead, png, multipartTail])
    })

    expect(uploadResponse.statusCode).toBe(200)
    const { assetId, url, thumbnail } = uploadResponse.json().data
    expect(assetId).toEqual(expect.any(String))
    expect(url).toEqual(expect.stringContaining('https://media.test/'))
    expect(thumbnail).toBe(url)
  })

  it('creates, lists, updates, reads and deletes ratings through real backend endpoints', async () => {
    const externalImageResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/ratings',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        orderId: rentalOrderId,
        type: 'VEHICLE',
        targetId: 'vehicle_001',
        rating: 5,
        content: '外部图片 URL 不应作为新评价媒体保存。',
        images: ['https://example.com/rating/1.jpg'],
        imageAssetIds: []
      }
    })
    expect(externalImageResponse.statusCode).toBe(400)

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/ratings',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        orderId: rentalOrderId,
        type: 'VEHICLE',
        targetId: 'vehicle_001',
        targetName: '依维柯欧胜C型房车',
        rating: 5,
        content: '车辆整洁，门店交付顺畅，整体体验很好。',
        images: [],
        imageAssetIds: [],
        tags: ['车况好', '服务好']
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdPayload = createResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        orderId: rentalOrderId,
        type: 'VEHICLE',
        targetId: 'vehicle_001',
        targetName: '依维柯欧胜C型房车',
        status: 'PUBLISHED',
        rewardPoints: 0
      }
    })

    const ratingId = createdPayload.data.id as string

    const externalUpdateResponse = await app.inject({
      method: 'PUT',
      url: `/api/v1/ratings/${ratingId}`,
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        images: ['https://example.com/rating/updated.jpg'],
        imageAssetIds: []
      }
    })
    expect(externalUpdateResponse.statusCode).toBe(400)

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
