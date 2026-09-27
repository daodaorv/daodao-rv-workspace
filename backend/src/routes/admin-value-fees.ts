import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensureAdminActionPermission, ensurePcAdminUser } from './admin-helpers.js'
import { assertValueFeeVersion, listValueFees, normalizeValueFeeCode, toValueFeePayload, valueFeeBaseSchema, valueFeeCreateSchema } from '../services/value-fee-service.js'

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  keyword: z.string().trim().optional(),
  businessLine: z.string().trim().optional(),
  status: z.string().trim().optional(),
  pricingUnit: z.string().trim().optional()
})

const updateSchema = valueFeeBaseSchema.extend({
  version: z.number().int().positive(),
  sort: z.number().int().min(0).max(100000).default(0)
})

async function uniqueCode(app: FastifyInstance, requested: string | undefined, name: string, businessLine: string) {
  const base = normalizeValueFeeCode(requested, name, businessLine)
  let code = base
  let suffix = 2
  while (await app.prisma.valueFee.findUnique({ where: { code }, select: { id: true } })) {
    code = `${base}-${suffix++}`
  }
  return code
}

export async function registerAdminValueFeeRoutes(app: FastifyInstance) {
  app.get('/v1/value-fees', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.view')
    const query = listQuerySchema.parse(request.query)
    const result = await listValueFees(app.prisma, query)
    return success({ items: result.items, pagination: buildPagination({ page: result.page, pageSize: result.pageSize, total: result.total }) })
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
    const body = valueFeeCreateSchema.parse(request.body)
    const code = await uniqueCode(app, body.code, body.name, body.businessLine)
    const created = await app.prisma.valueFee.create({ data: { ...body, scope: body.scope as never, code, updatedById: request.user.sub, createdById: request.user.sub } })
    await app.prisma.adminAuditLog.create({ data: { module: 'value-fees', action: 'value-fees.create', actorId: request.user.sub, targetType: 'value_fee', targetId: created.id, after: created as never } })
    return success(toValueFeePayload(created))
  })

  app.patch('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.update')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = updateSchema.parse(request.body)
    const current = await app.prisma.valueFee.findUnique({ where: { id } })
    if (!current) throw createHttpError(404, '增值费用不存在')
    assertValueFeeVersion(current, body.version)
    const { version: _version, code: requestedCode, ...data } = body
    const updated = await app.prisma.valueFee.update({ where: { id }, data: { ...data, scope: data.scope as never, ...(requestedCode ? { code: requestedCode } : {}), version: { increment: 1 }, updatedById: request.user.sub } })
    await app.prisma.adminAuditLog.create({ data: { module: 'value-fees', action: 'value-fees.update', actorId: request.user.sub, targetType: 'value_fee', targetId: updated.id, before: current as never, after: updated as never } })
    return success(toValueFeePayload(updated))
  })

  app.post('/v1/value-fees/:id/disable', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.disable')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500) }).strict().parse(request.body)
    const current = await app.prisma.valueFee.findUnique({ where: { id } })
    if (!current) throw createHttpError(404, '增值费用不存在')
    assertValueFeeVersion(current, body.version)
    const updated = await app.prisma.valueFee.update({ where: { id }, data: { status: 'inactive', version: { increment: 1 }, updatedById: request.user.sub } })
    await app.prisma.adminAuditLog.create({ data: { module: 'value-fees', action: 'value-fees.disable', actorId: request.user.sub, targetType: 'value_fee', targetId: updated.id, reason: body.reason, before: current as never, after: updated as never } })
    return success(toValueFeePayload(updated))
  })
}
