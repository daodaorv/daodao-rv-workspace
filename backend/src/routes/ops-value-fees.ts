import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError } from './admin-helpers.js'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import { assertAdminValueFeeApplicable, isAdminValueFeeApplicable, listValueFees } from '../services/value-fee-service.js'
import { createValueFee, disableValueFee, listUnconfiguredRentalFees, updateValueFee } from '../services/value-fee-admin-service.js'
const listQuery = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20), keyword: z.string().trim().optional(), businessLine: z.string().trim().optional(), status: z.string().trim().optional(), pricingUnit: z.string().trim().optional() })
export async function registerOpsValueFeeRoutes(app: FastifyInstance) {
  async function authorize(request: any, action: string) {
    const account = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { userType: true, status: true, roles: true, adminStoreId: true } })
    if (!account || account.status !== 'active' || !['pc_admin', 'mobile_admin'].includes(account.userType)) throw createHttpError(403, '需要有效管理端账号')
    const permissions = await resolveRolePermissions(app.prisma, normalizeRoleValues(account.roles ?? request.user.roles))
    if (!permissions.includes(action)) throw createHttpError(403, '无费用中心操作权限')
    return { account, scopeType: account.userType === 'pc_admin' && normalizeRoleValues(account.roles).some(role => role.code === 'pc_admin') ? 'platform' as const : 'store' as const }
  }
  app.get('/v1/value-fees', { preHandler: [app.authenticate] }, async request => { const auth = await authorize(request, 'value-fees.view'); const result = await listValueFees(app.prisma, listQuery.parse(request.query)); const items = result.items.filter(item => isAdminValueFeeApplicable(item, { scopeType: auth.scopeType, storeId: auth.account.adminStoreId })); return success({ items, pagination: buildPagination({ page: result.page, pageSize: result.pageSize, total: items.length }) }) })
  app.get('/v1/value-fees/rental/pending-config', { preHandler: [app.authenticate] }, async request => { const auth = await authorize(request, 'value-fees.view'); const items = (await listUnconfiguredRentalFees(app.prisma)).filter(item => isAdminValueFeeApplicable(item, { scopeType: auth.scopeType, storeId: auth.account.adminStoreId })); return success({ items, total: items.length }) })
  app.post('/v1/value-fees', { preHandler: [app.authenticate] }, async request => { await authorize(request, 'value-fees.create'); return success(await createValueFee(app.prisma, { body: request.body, actorId: request.user.sub })) })
  app.patch('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => { const auth = await authorize(request, 'value-fees.update'); const { id } = z.object({ id: z.string().min(1) }).parse(request.params); const current = await app.prisma.valueFee.findUnique({ where: { id }, select: { scopeType: true, scope: true } }); if (!current) throw createHttpError(404, '增值费用不存在'); assertAdminValueFeeApplicable(current, { scopeType: auth.scopeType, storeId: auth.account.adminStoreId }); return success(await updateValueFee(app.prisma, { id, body: request.body, actorId: request.user.sub })) })
  app.post('/v1/value-fees/:id/disable', { preHandler: [app.authenticate] }, async request => { const auth = await authorize(request, 'value-fees.disable'); const { id } = z.object({ id: z.string().min(1) }).parse(request.params); const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500).default('移动管理端停用费用') }).parse(request.body); const current = await app.prisma.valueFee.findUnique({ where: { id }, select: { scopeType: true, scope: true } }); if (!current) throw createHttpError(404, '增值费用不存在'); assertAdminValueFeeApplicable(current, { scopeType: auth.scopeType, storeId: auth.account.adminStoreId }); return success(await disableValueFee(app.prisma, { id, ...body, actorId: request.user.sub })) })
}
