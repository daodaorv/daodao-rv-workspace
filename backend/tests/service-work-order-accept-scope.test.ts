import Fastify from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { registerOpsServiceWorkOrderRoutes } from '../src/routes/ops-service-work-orders.js'

describe('service work order atomic acceptance scope', () => {
  it('restricts unassigned claims to the current store and preserves own rework', async () => {
    const app = Fastify()
    const updateMany = vi.fn().mockResolvedValue({ count: 0 })
    app.decorate('authenticate', async (request: any) => {
      request.user = { sub: 'executor', userType: 'mobile_admin', roles: ['service_cleaning_executor'] }
    })
    app.decorate('prisma', {
      account: { findUnique: vi.fn().mockResolvedValue({ adminStoreId: 'store-a' }) },
      serviceWorkOrder: { updateMany }
    } as any)
    try {
      await registerOpsServiceWorkOrderRoutes(app)
      const response = await app.inject({ method: 'POST', url: '/v1/service-work-orders/foreign-order/accept' })
      expect(response.statusCode).toBe(409)
      expect(updateMany.mock.calls[0][0].where).toEqual({
        id: 'foreign-order',
        status: { in: ['published', 'returned_for_rework'] },
        OR: [
          { assigneeId: null, status: 'published', storeId: 'store-a' },
          { assigneeId: 'executor' }
        ],
        serviceType: { in: ['cleaning', 'maintenance', 'inspection'] }
      })
    } finally {
      await app.close()
    }
  })
})
