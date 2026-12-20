import { buildTestApp } from './helpers/test-app.js'
import { randomUUID } from 'node:crypto'

const DISABLED_STORE_ID = 'store_hz_002'

describe('stores contract', () => {
  it('calculates fleet and published vehicle ratings for both store endpoints', async () => {
    const app = await buildTestApp()
    const storeId = randomUUID()
    const vehicleIds = [randomUUID(), randomUUID(), randomUUID()]
    try {
      const city = await app.prisma.city.findFirstOrThrow()
      const account = await app.prisma.account.findFirstOrThrow()
      await app.prisma.store.create({ data: {
        id: storeId, cityId: city.id, name: '实时统计测试门店', address: '测试地址', phone: '',
        latitude: 31, longitude: 121, businessHours: '', images: [], facilities: [], services: [],
        vehicleCount: 99, reviewCount: 99, rating: 5
      } })
      await app.prisma.vehicle.createMany({ data: vehicleIds.map((id, index) => ({
        id, storeId, name: '测试车辆', status: ['available', 'in_use', 'retired'][index],
        brand: '', model: '', seats: 2, beds: 1, transmission: '', fuelType: '',
        image: '', images: [], features: [], tags: []
      })) })
      const review = { accountId: account.id, orderId: storeId, type: 'VEHICLE', status: 'PUBLISHED',
        targetId: vehicleIds[0], targetName: '测试车辆', content: '测试评价', images: [], tags: [], rating: 5 }
      await app.prisma.ratingReview.createMany({ data: [
        review,
        { ...review, rating: 4 },
        { ...review, targetId: vehicleIds[1], rating: 2 },
        { ...review, targetId: vehicleIds[2], rating: 1 },
        { ...review, type: 'STORE', rating: 1 },
        { ...review, status: 'HIDDEN', rating: 1 }
      ] })

      const detail = await app.inject(`/api/v1/stores/${storeId}`)
      const list = await app.inject(`/api/v1/stores?cityId=${city.id}`)
      expect(detail.statusCode).toBe(200)
      expect(list.statusCode).toBe(200)
      const expected = { id: storeId, vehicleCount: 2, reviewCount: 3, rating: 3.7 }
      expect(detail.json().data).toMatchObject(expected)
      expect(list.json().data).toContainEqual(expect.objectContaining(expected))
    } finally {
      await app.prisma.ratingReview.deleteMany({ where: { orderId: storeId } })
      await app.prisma.vehicle.deleteMany({ where: { id: { in: vehicleIds } } })
      await app.prisma.store.deleteMany({ where: { id: storeId } })
      await app.close()
    }
  })

  it('returns wrapped city list response', async () => {
    const app = await buildTestApp()
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/cities'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.any(Array)
    })

    await app.close()
  })

  it('keeps public store list and detail payloads free of admin-only configuration', async () => {
    const app = await buildTestApp()

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/stores?cityId=330100'
    })
    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/store_hz_001'
    })

    expect(listResponse.statusCode).toBe(200)
    expect(detailResponse.statusCode).toBe(200)

    const firstStore = listResponse.json().data.find((store: { id: string }) => store.id === 'store_hz_001')
    expect(firstStore).toMatchObject({
      id: 'store_hz_001',
      cityId: '330100',
      name: expect.any(String),
      services: expect.any(Array)
    })
    expect(firstStore).not.toHaveProperty('serviceFeeRules')
    expect(firstStore).not.toHaveProperty('crossStoreReturnRules')
    expect(firstStore).not.toHaveProperty('notificationReceivers')
    expect(firstStore).not.toHaveProperty('defaultAssignees')
    expect(firstStore).not.toHaveProperty('serviceArea')
    expect(firstStore).not.toHaveProperty('auditLogs')
    expect(firstStore).not.toHaveProperty('status')

    const detail = detailResponse.json().data
    expect(detail).toMatchObject({
      id: 'store_hz_001',
      cityId: '330100',
      name: expect.any(String),
      openingDate: expect.any(String),
      services: expect.any(Array)
    })
    expect(detail).not.toHaveProperty('serviceFeeRules')
    expect(detail).not.toHaveProperty('crossStoreReturnRules')
    expect(detail).not.toHaveProperty('notificationReceivers')
    expect(detail).not.toHaveProperty('defaultAssignees')
    expect(detail).not.toHaveProperty('serviceArea')
    expect(detail).not.toHaveProperty('auditLogs')
    expect(detail).not.toHaveProperty('status')

    await app.close()
  })

  it('filters disabled stores from public list and detail responses', async () => {
    const app = await buildTestApp()

    try {
      await app.prisma.store.update({
        where: { id: DISABLED_STORE_ID },
        data: { status: 'disabled' }
      })

      const listResponse = await app.inject({
        method: 'GET',
        url: '/api/v1/stores?cityId=330100'
      })
      const detailResponse = await app.inject({
        method: 'GET',
        url: `/api/v1/stores/${DISABLED_STORE_ID}`
      })

      expect(listResponse.statusCode).toBe(200)
      expect(listResponse.json().data.some((store: { id: string }) => store.id === DISABLED_STORE_ID)).toBe(false)
      expect(detailResponse.statusCode).toBe(404)
    } finally {
      await app.prisma.store.update({
        where: { id: DISABLED_STORE_ID },
        data: { status: 'active' }
      })
      await app.close()
    }
  })
})
