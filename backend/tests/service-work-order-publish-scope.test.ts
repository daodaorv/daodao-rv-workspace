import Fastify from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { registerAdminServiceWorkOrderRoutes } from '../src/routes/admin-service-work-orders.js'

vi.mock('../src/routes/admin-helpers.js', async importOriginal => ({
  ...await importOriginal<typeof import('../src/routes/admin-helpers.js')>(),
  getAdminAuthorizationContext: vi.fn(async (_app, _request, permission) => {
    expect(permission).toBe('fulfillment.dispatch')
    return { dataScope: { type: 'store', storeId: 'store-a' } }
  })
}))

describe('service work order publishing scope', () => {
  it('rejects another store and defaults omitted store to the authorized store', async () => {
    const app = Fastify()
    const create = vi.fn().mockImplementation(async ({ data }) => data)
    app.decorate('authenticate', async (request: any) => { request.user = { sub: 'publisher', userType: 'staff', sessionId: 'publisher-session' } })
    const catalogItem = { serviceCode: 'cleaning', category: 'fulfillment', version: 1, status: 'active' }
    const tx = { serviceWorkOrder: { create }, commissionPlan: { findMany: vi.fn().mockResolvedValue([]) }, serviceCatalogItem: { findUnique: vi.fn().mockResolvedValue(catalogItem) } }
    const servicePackage = { id: 'package-a', name: '标准整备', version: 1, fixedAmountCents: 6000, items: [{ code: 'clean', name: '清洁' }] }
    app.decorate('prisma', { servicePackage: { findFirst: vi.fn().mockResolvedValue(servicePackage) }, store: { findUnique: vi.fn().mockResolvedValue({ id: 'store-a' }) }, serviceCatalogItem: { findUnique: vi.fn().mockResolvedValue(catalogItem) }, $transaction: vi.fn(async callback => callback(tx)) } as any)
    try {
      await registerAdminServiceWorkOrderRoutes(app)
      const payload = { serviceType: 'cleaning', packageId: 'package-a', publishedAmountCents: 6000, executorAmountCents: 6000 }
      const denied = await app.inject({ method: 'POST', url: '/v1/service-work-orders', payload: { ...payload, storeId: 'store-b' } })
      expect(denied.statusCode).toBe(403)
      expect(create).not.toHaveBeenCalled()
      const allowed = await app.inject({ method: 'POST', url: '/v1/service-work-orders', payload })
      expect(allowed.statusCode).toBe(200)
      expect(allowed.json().data.storeId).toBe('store-a')
      expect(allowed.json().data.commissionSnapshot).toEqual({ version: 1, plan: null, sourcePartners: [] })
    } finally { await app.close() }
  })
})
