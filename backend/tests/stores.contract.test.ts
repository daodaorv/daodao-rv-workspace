import { buildTestApp } from './helpers/test-app.js'

const DISABLED_STORE_ID = 'store_hz_002'

describe('stores contract', () => {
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
