import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'
import { assertAdminValueFeeApplicable, assertManageableFeeScope, feeActions, assertValueFeeVersion, isAdminValueFeeApplicable, listValueFees, toValueFeePayload, valueFeeCreateSchema } from '../services/value-fee-service.js'
import { createValueFee, deleteValueFee, disableValueFee, enableValueFee, listUnconfiguredRentalFees, updateValueFee, valueFeeUpdateSchema } from '../services/value-fee-admin-service.js'

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  keyword: z.string().trim().optional(),
  businessLine: z.string().trim().optional(),
  status: z.string().trim().optional(),
  pricingUnit: z.string().trim().optional()
})


export async function registerAdminValueFeeRoutes(app: FastifyInstance) {
  async function ensureFeeScope(request: FastifyRequest, id: string, action: string) {
    const context = await getAdminAuthorizationContext(app, request, action)
    const current = await app.prisma.valueFee.findUnique({ where: { id }, select: { scopeType: true, scope: true, version: true } })
    if (!current) throw createHttpError(404, '增值费用不存在')
    const scope = { scopeType: context.dataScope.type, storeId: context.dataScope.storeId }
    assertManageableFeeScope(current, scope)
    assertValueFeeVersion(current, z.object({ version: z.number().int().positive() }).parse(request.body).version)
    return scope
  }
  app.get('/v1/value-fees', { preHandler: [app.authenticate] }, async request => {
    const query = listQuerySchema.parse(request.query)
    const context = await getAdminAuthorizationContext(app, request, 'value-fees.view')
    const result = await listValueFees(app.prisma, query, { scopeType: context.dataScope.type, storeId: context.dataScope.storeId })
    const scope = { scopeType: context.dataScope.type, storeId: context.dataScope.storeId }
    const items = result.items.map(item => ({ ...item, actions: feeActions(item, scope, context.permissions) }))
    return success({ items, pagination: buildPagination(result), ...scope, permissions: context.permissions.filter(code => code.startsWith('value-fees.')) })
  })
  app.get('/v1/value-fees/rental/pending-config', { preHandler: [app.authenticate] }, async request => {
    const context = await getAdminAuthorizationContext(app, request, 'value-fees.view')
    const items = (await listUnconfiguredRentalFees(app.prisma)).filter(item => isAdminValueFeeApplicable(item, { scopeType: context.dataScope.type, storeId: context.dataScope.storeId }))
    return success({ items, total: items.length })
  })

  app.get('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const { dataScope, permissions } = await getAdminAuthorizationContext(app, request, 'value-fees.view')
    const item = await app.prisma.valueFee.findUnique({ where: { id } })
    if (!item) throw createHttpError(404, '增值费用不存在')
    const scope = { scopeType: dataScope.type, storeId: dataScope.storeId }
    assertAdminValueFeeApplicable(item, scope)
    return success({ ...toValueFeePayload(item), actions: feeActions(item, scope, permissions) })
  })

  app.post('/v1/value-fees', { preHandler: [app.authenticate] }, async request => {
    const { dataScope } = await getAdminAuthorizationContext(app, request, 'value-fees.create')
    const body = valueFeeCreateSchema.parse(request.body)
    assertManageableFeeScope(body, { scopeType: dataScope.type, storeId: dataScope.storeId })
    return success(await createValueFee(app.prisma, { body, actorId: request.user.sub }))
  })

  app.patch('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const scope = await ensureFeeScope(request, id, 'value-fees.update')
    const body = valueFeeUpdateSchema.parse(request.body)
    assertManageableFeeScope(body, scope)
    return success(await updateValueFee(app.prisma, { id, body, actorId: request.user.sub }))
  })

  app.post('/v1/value-fees/:id/disable', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    await ensureFeeScope(request, id, 'value-fees.disable')
    const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500) }).strict().parse(request.body)
    return success(await disableValueFee(app.prisma, { id, ...body, actorId: request.user.sub }))
  })

  app.post('/v1/value-fees/:id/enable', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    await ensureFeeScope(request, id, 'value-fees.update')
    const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500).optional() }).strict().parse(request.body)
    return success(await enableValueFee(app.prisma, { id, ...body, actorId: request.user.sub }))
  })

  app.delete('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    await ensureFeeScope(request, id, 'value-fees.delete')
    const body = z.object({ version: z.number().int().positive() }).strict().parse(request.body)
    return success(await deleteValueFee(app.prisma, { id, version: body.version, actorId: request.user.sub }))
  })
}
