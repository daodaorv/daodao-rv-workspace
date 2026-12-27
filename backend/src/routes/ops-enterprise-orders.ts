import { evidenceSchema, saveEvidence } from '../services/enterprise-guarantee-evidence.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { fulfillEnterpriseSubOrder, getOnsiteEnterpriseOrder, listOnsiteEnterpriseOrders } from '../services/enterprise-onsite-service.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'

const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
}).refine(({ page, pageSize }) => Number.isSafeInteger((page - 1) * pageSize), { message: '页码超出范围', path: ['page'] })

export function registerOpsEnterpriseOrders(app: FastifyInstance) {
  async function currentStore(request: FastifyRequest, action: 'ops.fulfillment.view' | 'ops.fulfillment.update') {
    const { dataScope, permissions } = await getAdminAuthorizationContext(app, request, action)
    if (dataScope.type !== 'store' || !dataScope.storeId) throw createHttpError(403, '当前账号未绑定可用门店或已停用')
    return { storeId: dataScope.storeId, allowFulfill: permissions.includes('ops.fulfillment.update') }
  }

  app.get('/v1/enterprise-master-orders', { preHandler: [app.authenticate] }, async request => {
    const { storeId, allowFulfill } = await currentStore(request, 'ops.fulfillment.view')
    const { page, pageSize } = pagination.parse(request.query)
    return success(await listOnsiteEnterpriseOrders(app.prisma, storeId, allowFulfill, page, pageSize))
  })

  app.get<{ Params: { id: string } }>('/v1/enterprise-master-orders/:id', { preHandler: [app.authenticate] }, async request => {
    const { storeId, allowFulfill } = await currentStore(request, 'ops.fulfillment.view')
    return success(await getOnsiteEnterpriseOrder(app.prisma, storeId, allowFulfill, request.params.id))
  })
  app.post<{ Params: { id: string } }>('/v1/enterprise-sub-orders/:id/guarantee-evidence', { preHandler: app.authenticate }, async request => {
    const { storeId } = await currentStore(request, 'ops.fulfillment.update')
    return success(await saveEvidence(app.prisma, { id: request.user.sub, storeId }, request.params.id, evidenceSchema.parse(request.body)))
  })
  app.post<{ Params: { id: string } }>('/v1/enterprise-sub-orders/:id/fulfill', { preHandler: [app.authenticate] }, async request => {
    const { storeId } = await currentStore(request, 'ops.fulfillment.update')
    return success(await fulfillEnterpriseSubOrder(app.prisma, request.params.id, request.user.sub, storeId))
  })
}
