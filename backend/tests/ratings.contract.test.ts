import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword } from '../src/lib/auth.js'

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
  await prisma.$transaction(async tx => {
    const ratings = await tx.ratingReview.findMany({ where: { accountId }, select: { id: true } })
    await tx.fileAssetReference.deleteMany({ where: { ownerType: 'rating', ownerId: { in: ratings.map(rating => rating.id) } } })
    await tx.ratingReview.deleteMany({ where: { accountId } })
  })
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
  it('公开车辆评价只返回对应车辆发布的评价，分页统计和详情一致', async () => {
    const create = (type: string, targetId: string, status: string, rating: number, day: number) => prisma.ratingReview.create({
      data: {
        accountId: customerId, orderId: rentalOrderId, type, targetId, targetName: vehicleRating.targetName,
        status, rating, content: vehicleRating.content, images: [], tags: [], createdAt: new Date(Date.UTC(2026, 0, day))
      }
    })
    const { targetId } = vehicleRating
    const first = await create('VEHICLE', targetId, 'PUBLISHED', 5, 2)
    const second = await create('VEHICLE', targetId, 'PUBLISHED', 2, 1)
    await create('VEHICLE', targetId, 'HIDDEN', 1, 3)
    await create('VEHICLE', targetId, 'PENDING', 1, 4)
    await create('VEHICLE', targetId, 'REJECTED', 1, 5)
    await create('TOUR', targetId, 'PUBLISHED', 1, 6)
    await create('VEHICLE', 'vehicle_002', 'PUBLISHED', 1, 7)
    const url = `/api/v1/vehicles/${targetId}/ratings`
    const page = await app.inject({ url: `${url}?page=1&pageSize=1` })
    expect(page.statusCode).toBe(200)
    const publicRating = page.json().data.list[0]
    expect(publicRating).toEqual({
      id: first.id, userName: expect.any(String), userAvatar: expect.any(String), rating: 5,
      content: vehicleRating.content, date: '2026-01-02', images: []
    })
    expect(page.json().data).toMatchObject({
      list: [publicRating], total: 2, averageRating: 3.5, page: 1, pageSize: 1, hasMore: true
    })
    expect((await app.inject({ url: `${url}?page=2&pageSize=1` })).json().data).toMatchObject({
      list: [{ id: second.id }], total: 2, averageRating: 3.5, hasMore: false
    })
    expect((await app.inject({ url: `/api/v1/vehicles/${targetId}` })).json().data).toMatchObject({
      ratingInfo: { count: 2, average: 3.5 }, reviews: [publicRating, { id: second.id }]
    })
    expect((await app.inject({ url: `${url}?pageSize=0` })).statusCode).toBe(400)
    expect((await app.inject({ url: '/api/v1/vehicles/missing-rating-vehicle/ratings' })).statusCode).toBe(404)
    await prisma.ratingReview.updateMany({ where: { id: { in: [first.id, second.id] } }, data: { status: 'HIDDEN' } })
    expect((await app.inject({ url })).json().data).toMatchObject({ list: [], total: 0, averageRating: 0 })
  })

  it('租赁订单列表与详情返回本人的评价状态，已隐藏评价仍可在我的评价查询', async () => {
    const headers = { authorization: `Bearer ${customerToken}` }
    const other = await prisma.account.findFirstOrThrow({
      where: { id: { not: customerId }, userType: 'customer' },
      select: { id: true }
    })
    const unrelated = await prisma.ratingReview.create({
      data: {
        ...vehicleRating, accountId: other.id, orderId: rentalOrderId, images: [], tags: []
      }
    })
    try {
      const assertOrderRating = async (ratingId: string | null) => {
        const expected = { id: rentalOrderId, hasRated: ratingId !== null, ratingId }
        const list = await app.inject({ url: '/api/v1/orders?status=completed', headers })
        expect(list.statusCode).toBe(200)
        expect(list.json().data.list).toContainEqual(expect.objectContaining(expected))
        for (const id of [rentalOrderId, 'rating-contract-rental-order']) {
          const detail = await app.inject({ url: `/api/v1/orders/${id}`, headers })
          expect(detail.statusCode).toBe(200)
          expect(detail.json().data).toMatchObject(expected)
        }
      }
      await assertOrderRating(null)
      const created = await submitVehicleRating(rentalOrderId)
      expect(created.statusCode).toBe(200)
      const { id } = created.json().data
      await prisma.ratingReview.update({ where: { id }, data: { status: 'HIDDEN' } })
      await assertOrderRating(id)
      const owned = await app.inject({ url: '/api/v1/ratings?status=HIDDEN', headers })
      expect(owned.statusCode).toBe(200)
      expect(owned.json().data).toMatchObject({ list: [{ id, status: 'HIDDEN' }], total: 1 })
    } finally {
      await prisma.ratingReview.delete({ where: { id: unrelated.id } })
    }
  })

  it('PC 与移动管理端仅允许具备评价审核权限的总部员工回复并记录审计', async ({ onTestFinished }) => {
    const created = await submitVehicleRating(rentalOrderId)
    expect(created.statusCode).toBe(200)
    const { id } = created.json().data
    const role = { id: 9976, code: 'rating_contract_reviewer', type: 'admin', name: '评价审核测试角色' }
    const permission = await prisma.adminRolePermission.create({
      data: { roleCode: role.code, roleType: role.type, roleName: role.name, permissions: ['content.ratings.review'] }
    })
    onTestFinished(async () => { await prisma.adminRolePermission.delete({ where: { roleCode: permission.roleCode } }) })
    const reviewer = await prisma.account.create({
      data: {
        phone: '13980009776', passwordHash: await hashPassword('Rating-Contract-123'),
        nickname: '评价审核测试', userType: 'staff', staffScope: 'headquarters', roles: []
      }
    })
    onTestFinished(async () => {
      await prisma.adminAuditLog.deleteMany({ where: { targetId: id, action: 'content.ratings.reply' } })
      await prisma.account.delete({ where: { id: reviewer.id } })
    })
    const token = await login(reviewer.phone, 'Rating-Contract-123')
    const send = (prefix: string, replyContent: string, auth = token, ratingId = id) => app.inject({
      method: 'PATCH', url: `/api/${prefix}/v1/ratings/${ratingId}/reply`,
      headers: { authorization: `Bearer ${auth}` }, payload: { replyContent }
    })
    for (const prefix of ['admin', 'ops']) {
      expect((await send(prefix, '评价回复')).statusCode).toBe(403)
      expect((await send(prefix, '评价回复', customerToken)).statusCode).toBe(403)
      expect((await app.inject({
        method: 'PATCH', url: `/api/${prefix}/v1/ratings/${id}/reply`, payload: { replyContent: '评价回复' }
      })).statusCode).toBe(401)
    }
    await prisma.account.update({ where: { id: reviewer.id }, data: { roles: [role] } })
    expect((await send('admin', '   ')).statusCode).toBe(400)
    expect((await send('ops', '评价回复', token, 'missing-rating')).statusCode).toBe(404)
    const first = await send('admin', '  谢谢您的评价  ')
    expect(first.statusCode).toBe(200)
    expect(first.json().data).toMatchObject({ id, replyContent: '谢谢您的评价', replyCreatedAt: expect.any(String) })
    const second = await send('ops', '感谢您的再次反馈')
    expect(second.statusCode).toBe(200)
    const { replyContent, replyCreatedAt } = second.json().data
    expect(replyContent).toBe('感谢您的再次反馈')
    expect(await prisma.ratingReview.findUniqueOrThrow({ where: { id } })).toMatchObject({
      replyContent, replyCreatedAt: new Date(replyCreatedAt)
    })
    const logs = await prisma.adminAuditLog.findMany({ where: { action: 'content.ratings.reply', targetId: id } })
    expect(logs).toHaveLength(2)
    expect(logs).toContainEqual(expect.objectContaining({
      actorId: reviewer.id, before: { replyContent: '谢谢您的评价', replyCreatedAt: first.json().data.replyCreatedAt },
      after: { replyContent, replyCreatedAt }
    }))
    const detail = await app.inject({ url: `/api/v1/ratings/${id}`, headers: { authorization: `Bearer ${customerToken}` } })
    expect(detail.json().data.reply).toMatchObject({ content: replyContent, createdAt: replyCreatedAt })
    await prisma.account.update({ where: { id: reviewer.id }, data: { staffScope: 'store' } })
    for (const prefix of ['admin', 'ops']) {
      expect((await send(prefix, '未授权回复')).statusCode).toBe(403)
    }
  })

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
    const upload = () => app.inject({
      method: 'POST',
      url: '/api/v1/ratings/upload-image',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'multipart/form-data; boundary=boundary'
      },
      payload: Buffer.concat([multipartHead, png, multipartTail])
    })

    const uploadResponse = await upload()
    expect(uploadResponse.statusCode).toBe(200)
    const { assetId, url, thumbnail } = uploadResponse.json().data
    expect(assetId).toEqual(expect.any(String))
    expect(url).toEqual(expect.stringContaining('https://media.test/'))
    expect(thumbnail).toBe(url)

    const created = await submitVehicleRating(rentalOrderId)
    expect(created.statusCode).toBe(200)
    const ratingUrl = `/api/v1/ratings/${created.json().data.id}`
    const headers = { authorization: `Bearer ${customerToken}` }
    const updated = await app.inject({ method: 'PUT', url: ratingUrl, headers, payload: { expectedUpdatedAt: created.json().data.updatedAt, images: [url], imageAssetIds: [assetId] } })
    expect(updated.statusCode).toBe(200)
    const second = (await upload()).json().data
    expect(second.assetId).not.toBe(assetId)
    const pairs = [{ images: [url], imageAssetIds: [assetId] }, { images: [second.url], imageAssetIds: [second.assetId] }]
    const read = async () => {
      const { images, imageAssetIds } = (await app.inject({ url: ratingUrl, headers })).json().data
      expect(pairs).toContainEqual({ images, imageAssetIds })
    }
    for (const payload of [pairs[1]!, pairs[0]!]) {
      const snapshot = (await app.inject({ url: ratingUrl, headers })).json().data
      const [write] = await Promise.all([app.inject({ method: 'PUT', url: ratingUrl, headers, payload: { ...payload, expectedUpdatedAt: snapshot.updatedAt } }), read(), read()])
      expect(write.statusCode).toBe(200)
      const stale = await app.inject({ method: 'PUT', url: ratingUrl, headers, payload: {
        expectedUpdatedAt: snapshot.updatedAt, content: '另一用户窗口修改了旧版本的文字。'
      } })
      expect(stale.statusCode).toBe(409)
      const current = (await app.inject({ url: ratingUrl, headers })).json().data
      expect(current).toMatchObject({ ...payload, content: snapshot.content })
      const textOnly = await app.inject({ method: 'PUT', url: ratingUrl, headers, payload: {
        expectedUpdatedAt: current.updatedAt, content: '重新读取最新版本后仅修改评价文字。'
      } })
      expect(textOnly.statusCode).toBe(200)
      expect((await app.inject({ url: ratingUrl, headers })).json().data).toMatchObject(payload)
    }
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
        expectedUpdatedAt: createdPayload.data.updatedAt,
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
        expectedUpdatedAt: detailResponse.json().data.updatedAt,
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
