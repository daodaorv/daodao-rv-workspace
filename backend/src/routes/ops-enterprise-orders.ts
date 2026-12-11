import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { fulfillEnterpriseSubOrder, getOnsiteEnterpriseOrder, listOnsiteEnterpriseOrders } from '../services/enterprise-onsite-service.js'
import { rentalStaffStore } from '../services/rental-handoff-scope.js'
import { createHttpError } from './admin-helpers.js'

const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
}).refine(({ page, pageSize }) => Number.isSafeInteger((page - 1) * pageSize), { message: '页码超出范围', path: ['page'] })

export function registerOpsEnterpriseOrders(app: FastifyInstance) {
  async function currentStore(request: FastifyRequest) {
    if (request.user.userType !== 'staff') throw createHttpError(403, '仅限移动管理端员工查询')
    const storeId = await rentalStaffStore(app.prisma, request.user.sub, request.user.sessionId)
    if (!storeId) throw createHttpError(403, '当前账号未绑定可用门店或已停用')
    return storeId
  }

  app.get('/v1/enterprise-master-orders', { preHandler: [app.authenticate] }, async request => {
    const storeId = await currentStore(request)
    const { page, pageSize } = pagination.parse(request.query)
    return success(await listOnsiteEnterpriseOrders(app.prisma, storeId, true, page, pageSize))
  })

  app.get<{ Params: { id: string } }>('/v1/enterprise-master-orders/:id', { preHandler: [app.authenticate] }, async request => {
    const storeId = await currentStore(request)
    return success(await getOnsiteEnterpriseOrder(app.prisma, storeId, true, request.params.id))
  })
  app.post<{ Params: { id: string } }>('/v1/enterprise-sub-orders/:id/fulfill', { preHandler: [app.authenticate] }, async request => {
    const storeId = await currentStore(request)
    return success(await fulfillEnterpriseSubOrder(app.prisma, request.params.id, request.user.sub, storeId))
  })
}
