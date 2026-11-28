import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, resolveDataScope } from './admin-helpers.js'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import { assertAdminValueFeeApplicable, assertManageableFeeScope, feeActions, assertValueFeeVersion, isAdminValueFeeApplicable, listValueFees, toValueFeePayload, valueFeeCreateSchema } from '../services/value-fee-service.js'
import { createValueFee, deleteValueFee, disableValueFee, enableValueFee, listUnconfiguredRentalFees, updateValueFee, valueFeeUpdateSchema } from '../services/value-fee-admin-service.js'

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20),
  keyword: z.string().trim().optional(), businessLine: z.string().trim().optional(),
  status: z.string().trim().optional(), pricingUnit: z.string().trim().optional()
})
const params = z.object({ id: z.string().trim().min(1) })
const versionBody = z.object({ version: z.number().int().positive() }).strict()
const reason = z.string().trim().min(1).max(500)

export async function registerOpsValueFeeRoutes(app: FastifyInstance) {
  async function authorize(request: FastifyRequest, action: string) {
    const account = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { userType: true, status: true, roles: true, adminStoreId: true } })
    if (!account || account.status !== 'active' || !['pc_admin', 'mobile_admin'].includes(account.userType)) throw createHttpError(403, '需要有效管理端账号')
    const roles = normalizeRoleValues(account.roles)
    const permissions = await resolveRolePermissions(app.prisma, roles)
    if (!permissions.includes(action)) throw createHttpError(403, '无费用中心操作权限')
    const scopeType = account.userType === 'mobile_admin' && !roles.some(role => role.code === 'pc_admin')
      ? 'store' : resolveDataScope({ roles, adminStoreId: account.adminStoreId }).type
    return { permissions: permissions.filter(code => code.startsWith('value-fees.')), scope: { scopeType, storeId: scopeType === 'store' ? account.adminStoreId : null } }
  }
  async function scopedFee(request: FastifyRequest, action: string) {
    const { scope, permissions } = await authorize(request, action)
    const { id } = params.parse(request.params)
    const item = await app.prisma.valueFee.findUnique({ where: { id } })
    if (!item) throw createHttpError(404, '增值费用不存在')
    assertAdminValueFeeApplicable(item, scope)
    if (request.method !== 'GET') {
      assertManageableFeeScope(item, scope)
      assertValueFeeVersion(item, versionBody.passthrough().parse(request.body).version)
    }
    return { id, item, scope, permissions }
  }
  const authenticated = { preHandler: [app.authenticate] }
  app.get('/v1/value-fees', authenticated, async request => {
    const { scope, permissions } = await authorize(request, 'value-fees.view')
    const result = await listValueFees(app.prisma, listQuery.parse(request.query), scope)
    const items = result.items.map(item => ({ ...item, actions: feeActions(item, scope, permissions) }))
    return success({ items, pagination: buildPagination(result), permissions, ...scope })
  })
  app.get('/v1/value-fees/rental/pending-config', authenticated, async request => {
    const { scope } = await authorize(request, 'value-fees.view')
    const items = (await listUnconfiguredRentalFees(app.prisma)).filter(item => isAdminValueFeeApplicable(item, scope))
    return success({ items, total: items.length })
  })
  app.get('/v1/value-fees/:id', authenticated, async request => {
    const { item, scope, permissions } = await scopedFee(request, 'value-fees.view')
    return success({ ...toValueFeePayload(item), actions: feeActions(item, scope, permissions) })
  })
  app.post('/v1/value-fees', authenticated, async request => {
    const { scope } = await authorize(request, 'value-fees.create')
    const body = valueFeeCreateSchema.parse(request.body)
    assertManageableFeeScope(body, scope)
    return success(await createValueFee(app.prisma, { body, actorId: request.user.sub }))
  })
  app.patch('/v1/value-fees/:id', authenticated, async request => {
    const { id, scope } = await scopedFee(request, 'value-fees.update')
    const body = valueFeeUpdateSchema.parse(request.body)
    assertManageableFeeScope(body, scope)
    return success(await updateValueFee(app.prisma, { id, body, actorId: request.user.sub }))
  })
  app.post('/v1/value-fees/:id/disable', authenticated, async request => {
    const { id } = await scopedFee(request, 'value-fees.disable')
    const body = versionBody.extend({ reason: reason.default('移动管理端停用费用') }).parse(request.body)
    return success(await disableValueFee(app.prisma, { id, ...body, actorId: request.user.sub }))
  })
  app.post('/v1/value-fees/:id/enable', authenticated, async request => {
    const { id } = await scopedFee(request, 'value-fees.update')
    const body = versionBody.extend({ reason: reason.optional() }).parse(request.body)
    return success(await enableValueFee(app.prisma, { id, ...body, actorId: request.user.sub }))
  })
  app.delete('/v1/value-fees/:id', authenticated, async request => {
    const { id } = await scopedFee(request, 'value-fees.delete')
    const { version } = versionBody.parse(request.body)
    return success(await deleteValueFee(app.prisma, { id, version, actorId: request.user.sub }))
  })
}
