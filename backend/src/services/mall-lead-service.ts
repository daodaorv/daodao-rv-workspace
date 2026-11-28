import { getMallOfficeScope } from '../routes/mall-office-access.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError } from '../routes/admin-helpers.js'

export async function registerMallLeadActions(app: FastifyInstance) {
  app.get('/v1/mall/leads/:id/assignees', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { keyword } = z.object({ keyword: z.string().trim().max(80).default('') }).parse(request.query)
    const scope = await getMallOfficeScope(app, request)
    const lead = await app.prisma.salesLead.findUnique({ where: { id }, include: { listing: { select: { storeId: true } } } })
    if (!lead) throw createHttpError(404, '销售线索不存在')
    if (scope.type === 'store' && (!scope.storeId || lead.listing?.storeId !== scope.storeId)) throw createHttpError(403, '不能查看其他门店接待人员')
    return success(await app.prisma.account.findMany({ where: { userType: { in: ['pc_admin', 'mobile_admin'] }, status: 'active', OR: [{ userType: 'pc_admin', adminStoreId: null }, ...(lead.listing?.storeId ? [{ adminStoreId: lead.listing.storeId }] : [])], ...(keyword ? await insensitiveWhere(app.prisma, 'Account', ['nickname'], keyword) : {}) }, select: { id: true, nickname: true }, take: 50, orderBy: [{ nickname: 'asc' }, { id: 'asc' }] }))
  })
  for (const action of ['assign', 'stage'] as const) {
    app.post(`/v1/mall/leads/:id/${action}`, { preHandler: [app.authenticate] }, async (request: FastifyRequest) => {
      const scope = await getMallOfficeScope(app, request)
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
      const body = z.object({ assigneeId: z.string().min(1).optional(), status: z.enum(['new', 'contacted', 'viewing', 'negotiating', 'won', 'lost']).optional(), expectedVersion: z.coerce.date(), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
      const result = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`SalesLead\` WHERE \`id\` = ${id} FOR UPDATE`
        const lead = await tx.salesLead.findUnique({ where: { id }, include: { listing: { select: { storeId: true } } } })
        if (!lead) throw createHttpError(404, '销售线索不存在')
        if (scope.type === 'store' && (!scope.storeId || lead.listing?.storeId !== scope.storeId)) throw createHttpError(403, '不能操作其他门店线索')
        if (lead.updatedAt.getTime() !== body.expectedVersion.getTime()) throw createHttpError(409, '线索已被其他人员修改，请刷新后重试')
        if (action === 'assign') {
          if (!body.assigneeId || body.status) throw createHttpError(400, '请指定接待负责人')
          const assignee = await tx.account.findUnique({ where: { id: body.assigneeId }, select: { status: true, userType: true, adminStoreId: true } })
          if (!assignee || assignee.status !== 'active' || !['pc_admin','mobile_admin'].includes(assignee.userType)) throw createHttpError(400, '接待负责人不存在、已停用或不是管理人员')
          if (assignee.userType === 'mobile_admin' && assignee.adminStoreId !== lead.listing?.storeId) throw createHttpError(403, '现场接待人员须绑定线索所在门店')
          if (assignee.adminStoreId && assignee.adminStoreId !== lead.listing?.storeId) throw createHttpError(403, '负责人不属于线索所在门店')
        } else {
          const transitions: Record<string, string[]> = { new: ['contacted', 'lost'], contacted: ['viewing', 'negotiating', 'lost'], viewing: ['negotiating', 'lost'], negotiating: ['lost'], won: [], lost: [] }
          if (body.assigneeId || !body.status || !transitions[lead.status]?.includes(body.status)) throw createHttpError(409, '线索阶段不允许该变更；成交须关联真实交易')
          if (!lead.assigneeId) throw createHttpError(409, '请先分配接待负责人')
        }
        const updated = await tx.salesLead.update({ where: { id }, data: action === 'assign' ? { assigneeId: body.assigneeId } : { status: body.status } })
        await tx.adminAuditLog.create({ data: { module: 'mall', action: `mall.lead.${action}`, actorId: request.user.sub, targetType: 'sales_lead', targetId: id, reason: body.reason, before: { status: lead.status, assigneeId: lead.assigneeId }, after: { status: updated.status, assigneeId: updated.assigneeId } } })
        return updated
      })
      return success(result)
    })
  }
}
