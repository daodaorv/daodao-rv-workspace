import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensureAdminActionPermission, ensurePcAdminUser } from './admin-helpers.js'
import { assertValueFeeVersion, listValueFees, normalizeValueFeeCode, toValueFeePayload, validateValueFeeRules, valueFeeBaseSchema, valueFeeCreateSchema } from '../services/value-fee-service.js'

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  keyword: z.string().trim().optional(),
  businessLine: z.string().trim().optional(),
  status: z.string().trim().optional(),
  pricingUnit: z.string().trim().optional()
})

const updateSchema = valueFeeBaseSchema.extend({
  version: z.number().int().positive()
}).superRefine(validateValueFeeRules)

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
    const { version: _version, code: requestedCode, ...data } = body
    const updated = await app.prisma.$transaction(async tx => {
      const current = await tx.valueFee.findUnique({ where: { id } })
      if (!current) throw createHttpError(404, '增值费用不存在')
      assertValueFeeVersion(current, body.version)
      const result = await tx.valueFee.updateMany({ where: { id, version: body.version }, data: { ...data, scope: data.scope as never, ...(requestedCode ? { code: requestedCode } : {}), version: { increment: 1 }, updatedById: request.user.sub } })
      if (result.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
      const saved = await tx.valueFee.findUniqueOrThrow({ where: { id } })
      await tx.adminAuditLog.create({ data: { module: 'value-fees', action: 'value-fees.update', actorId: request.user.sub, targetType: 'value_fee', targetId: id, before: current as never, after: saved as never } })
      return saved
    })
    return success(toValueFeePayload(updated))
  })

  app.post('/v1/value-fees/:id/disable', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.disable')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      const current = await tx.valueFee.findUnique({ where: { id } })
      if (!current) throw createHttpError(404, '增值费用不存在')
      assertValueFeeVersion(current, body.version)
      const result = await tx.valueFee.updateMany({ where: { id, version: body.version }, data: { status: 'inactive', version: { increment: 1 }, updatedById: request.user.sub } })
      if (result.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
      const saved = await tx.valueFee.findUniqueOrThrow({ where: { id } })
      await tx.adminAuditLog.create({ data: { module: 'value-fees', action: 'value-fees.disable', actorId: request.user.sub, targetType: 'value_fee', targetId: id, reason: body.reason, before: current as never, after: saved as never } })
      return saved
    })
    return success(toValueFeePayload(updated))
  })

  app.post('/v1/value-fees/:id/enable', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.update')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(500).optional() }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      const current = await tx.valueFee.findUnique({ where: { id } })
      if (!current) throw createHttpError(404, '增值费用不存在')
      assertValueFeeVersion(current, body.version)
      const result = await tx.valueFee.updateMany({ where: { id, version: body.version }, data: { status: 'active', version: { increment: 1 }, updatedById: request.user.sub } })
      if (result.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
      const saved = await tx.valueFee.findUniqueOrThrow({ where: { id } })
      await tx.adminAuditLog.create({ data: { module: 'value-fees', action: 'value-fees.enable', actorId: request.user.sub, targetType: 'value_fee', targetId: id, reason: body.reason ?? '重新启用增值费用', before: current as never, after: saved as never } })
      return saved
    })
    return success(toValueFeePayload(updated))
  })

  app.delete('/v1/value-fees/:id', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'value-fees.delete')
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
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
