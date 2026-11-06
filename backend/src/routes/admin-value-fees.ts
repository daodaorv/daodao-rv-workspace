import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensureAdminActionPermission, ensurePcAdminUser, getAdminAuthorizationContext } from './admin-helpers.js'
import { assertValueFeeVersion, isAdminValueFeeApplicable, listValueFees, toValueFeePayload } from '../services/value-fee-service.js'
import { createValueFee, disableValueFee, enableValueFee, listUnconfiguredRentalFees, updateValueFee } from '../services/value-fee-admin-service.js'

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  keyword: z.string().trim().optional(),
  businessLine: z.string().trim().optional(),
  status: z.string().trim().optional(),
  pricingUnit: z.string().trim().optional()
})


export async function registerAdminValueFeeRoutes(app: FastifyInstance) {
  async function ensureFeeScope(request: any, id: string) {
    const context = await getAdminAuthorizationContext(app, request)
    const current = await app.prisma.valueFee.findUnique({ where: { id }, select: { scopeType: true, scope: true } })
    if (!current) throw createHttpError(404, '增值费用不存在')
    if (!isAdminValueFeeApplicable(current, { scopeType: context.dataScope.type, storeId: context.dataScope.storeId })) throw createHttpError(403, '无权操作其他数据范围的费用')
  }
  app.get('/v1/value-fees', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.view')
    const query = listQuerySchema.parse(request.query)
    const result = await listValueFees(app.prisma, query)
    const context = await getAdminAuthorizationContext(app, request)
    const items = result.items.filter(item => isAdminValueFeeApplicable(item, { scopeType: context.dataScope.type, storeId: context.dataScope.storeId }))
    return success({ items, pagination: buildPagination({ page: result.page, pageSize: result.pageSize, total: items.length }) })
  })
  app.get('/v1/value-fees/rental/pending-config', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.view')
    const context = await getAdminAuthorizationContext(app, request)
    const items = (await listUnconfiguredRentalFees(app.prisma)).filter(item => isAdminValueFeeApplicable(item, { scopeType: context.dataScope.type, storeId: context.dataScope.storeId }))
    return success({ items, total: items.length })
  })

  app.get('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.view')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const item = await app.prisma.valueFee.findUnique({ where: { id } })
    if (!item) throw createHttpError(404, '增值费用不存在')
    return success(toValueFeePayload(item))
  })

  app.post('/v1/value-fees', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.create')
    return success(await createValueFee(app.prisma, { body: request.body, actorId: request.user.sub }))
  })

  app.patch('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.update')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    await ensureFeeScope(request, id)
    return success(await updateValueFee(app.prisma, { id, body: request.body, actorId: request.user.sub }))
  })

  app.post('/v1/value-fees/:id/disable', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.disable')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    await ensureFeeScope(request, id)
    const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500) }).strict().parse(request.body)
    return success(await disableValueFee(app.prisma, { id, ...body, actorId: request.user.sub }))
  })

  app.post('/v1/value-fees/:id/enable', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.update')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    await ensureFeeScope(request, id)
    const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500).optional() }).strict().parse(request.body)
    return success(await enableValueFee(app.prisma, { id, ...body, actorId: request.user.sub }))
  })

  app.delete('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.delete')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    await ensureFeeScope(request, id)
    const body = z.object({ version: z.number().int().positive() }).strict().parse(request.body)
    await app.prisma.$transaction(async tx => {
      const current = await tx.valueFee.findUnique({ where: { id } })
      if (!current) throw createHttpError(404, '增值费用不存在')
      assertValueFeeVersion(current, body.version)
      const removed = await tx.valueFee.deleteMany({ where: { id, version: body.version } })
      if (removed.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
      await tx.adminAuditLog.create({ data: { module: 'value-fees', action: 'value-fees.delete', actorId: request.user.sub, targetType: 'value_fee', targetId: id, before: current as never } })
    })
    return success({ id, deleted: true })
  })
}
