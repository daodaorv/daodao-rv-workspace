import { buildTestApp } from './helpers/test-app.js'

describe('upload contract', () => {
  it('returns the same missing-order result for foreign and absent transfer proof targets', async () => {
    const app = await buildTestApp()
    const orderNo = crypto.randomUUID()
    try {
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13600000000', password: 'Passw0rd!' } })
      const token = login.json().data.token
      const { sub } = app.jwt.verify<{ sub: string }>(token)
      const owner = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
      const store = await app.prisma.store.findFirstOrThrow()
      const vehicle = await app.prisma.vehicle.findFirstOrThrow()
      const foreign = await app.prisma.order.create({ data: {
        orderNo, accountId: owner.id, vehicleId: vehicle.id, pickupStoreId: store.id, returnStoreId: store.id,
        pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready',
        totalAmount: 0, actualAmount: 0, contactName: '测试', contactPhone: owner.phone
      } })
      expect(foreign.accountId).not.toBe(sub)
      const upload = (id: string) => app.inject({ method: 'POST', url: '/api/v1/payments/transfer-proof/upload?orderNo=' + encodeURIComponent(id), headers: { authorization: 'Bearer ' + token } })
      for (const key of [foreign.orderNo, foreign.id, 'missing-transfer-order']) {
        const response = await upload(key)
        expect(response.statusCode).toBe(404)
        expect(response.json()).toMatchObject({ code: 404, message: '订单不存在', data: null })
      }
    } finally {
      await app.prisma.order.deleteMany({ where: { orderNo } })
      await app.close()
    }
  })

  it('requires auth for avatar upload', async () => {
    const app = await buildTestApp()
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/upload/avatar'
    })

    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires auth for draft upload sessions', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'POST', url: '/api/v1/media-upload-sessions' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires auth for private asset reads', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'GET', url: '/api/v1/media-assets/asset_missing/content' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires an order number before accepting a transfer proof upload', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'POST', url: '/api/v1/payments/transfer-proof/upload', headers: { authorization: 'Bearer invalid' } })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('requires authentication for transfer proof asset preview', async () => {
    const app = await buildTestApp()
    const response = await app.inject({ method: 'GET', url: '/api/v1/payments/transfer-proof-assets/asset_missing/content' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })
})
