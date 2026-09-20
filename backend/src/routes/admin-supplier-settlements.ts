import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'

const createSchema = z.object({ subjectId: z.string().trim().min(1), subjectType: z.string().trim().min(1).max(60), sourceType: z.enum(['campsite', 'tour', 'repair', 'maintenance']), sourceId: z.string().trim().min(1), sourceNo: z.string().trim().optional(), quotedCents: z.number().int().nonnegative().max(2147483647).optional(), approvedCents: z.number().int().nonnegative().max(2147483647), privateCostSnapshot: z.record(z.unknown()).default({}) }).strict()
const costRuleSchema = z.object({ resourceType: z.enum(['campsite', 'tour']), resourceId: z.string().trim().min(1), supplierId: z.string().trim().min(1), feeType: z.string().trim().min(1).max(80), quotedCents: z.number().int().nonnegative().max(2147483647), expectedVersion: z.number().int().positive().optional() }).strict()

async function financeOnly(app: FastifyInstance, request: Parameters<typeof getAdminDataScope>[1]) {
  if (request.user.userType !== 'pc_admin') throw createHttpError(403, '仅平台财务可以管理供应商应付')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '供应商应付由平台授权人员管理')
}

export async function registerAdminSupplierSettlementRoutes(app: FastifyInstance) {
  app.get('/v1/settlement-batches', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    return success(await app.prisma.settlementBatch.findMany({ where: { batchType: 'supplier' }, include: { _count: { select: { settlements: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }))
  })
  app.post('/v1/settlement-batches', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const body = z.object({ settlementIds: z.array(z.string().min(1)).min(1).max(500) }).strict().parse(request.body)
    const batch = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SupplierSettlement" WHERE "id" IN (${Prisma.join(body.settlementIds)}) ORDER BY "id" FOR UPDATE`)
      const rows = await tx.supplierSettlement.findMany({ where: { id: { in: body.settlementIds }, status: 'approved', batchId: null }, select: { id: true, approvedCents: true } })
      if (rows.length !== body.settlementIds.length) throw createHttpError(409, '存在未批准、已入批次或不存在的应付记录')
      const created = await tx.settlementBatch.create({ data: { batchNo: `SB-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`, batchType: 'supplier', totalCents: rows.reduce((sum, row) => sum + row.approvedCents, 0), createdById: request.user.sub } })
      const assigned = await tx.supplierSettlement.updateMany({ where: { id: { in: body.settlementIds }, status: 'approved', batchId: null }, data: { batchId: created.id } })
      if (assigned.count !== rows.length) throw createHttpError(409, '应付明细状态已变化，请刷新后重试')
      return created
    })
    return success(batch)
  })
  app.post('/v1/settlement-batches/:id/review', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const updated = await app.prisma.settlementBatch.updateMany({ where: { id, batchType: 'supplier', status: 'draft' }, data: { status: 'approved', reviewedById: request.user.sub, reviewedAt: new Date() } })
    if (updated.count !== 1) throw createHttpError(409, '结算批次不存在或已复核')
    return success(await app.prisma.settlementBatch.findUniqueOrThrow({ where: { id }, include: { _count: { select: { settlements: true } } } }))
  })
  app.post('/v1/settlement-batches/:id/pay', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ paymentReference: z.string().trim().min(1).max(120), paymentProofAssetIds: z.array(z.string().trim().min(1).max(200)).max(20).default([]) }).strict().parse(request.body)
    const batch = await app.prisma.$transaction(async tx => {
      const current = await tx.settlementBatch.findFirst({ where: { id, batchType: 'supplier', status: 'approved' }, select: { id: true, totalCents: true } })
      if (!current) throw createHttpError(409, '结算批次不存在、未复核或已登记付款')
      const settlements = await tx.supplierSettlement.findMany({ where: { batchId: id }, select: { id: true, approvedCents: true, paidCents: true, status: true } })
      if (!settlements.length || settlements.some(item => item.status !== 'approved' || item.paidCents !== 0)) throw createHttpError(409, '批次明细状态异常，无法登记付款')
      const detailTotal = settlements.reduce((sum, item) => sum + item.approvedCents, 0)
      if (detailTotal !== current.totalCents) throw createHttpError(409, '批次总额与明细应付金额不一致')
      const paidAt = new Date()
      for (const settlement of settlements) {
        const result = await tx.supplierSettlement.updateMany({ where: { id: settlement.id, batchId: id, status: 'approved', paidCents: 0 }, data: { paidCents: settlement.approvedCents, status: 'paid', paymentReference: body.paymentReference, paymentProofAssetIds: body.paymentProofAssetIds as Prisma.InputJsonValue, paidAt } })
        if (result.count !== 1) throw createHttpError(409, '应付明细状态已变化，请刷新后重试')
      }
      const updated = await tx.settlementBatch.updateMany({ where: { id, batchType: 'supplier', status: 'approved' }, data: { status: 'paid', paymentReference: body.paymentReference, paymentProofAssetIds: body.paymentProofAssetIds as Prisma.InputJsonValue, paidAt } })
      if (updated.count !== 1) throw createHttpError(409, '结算批次状态已变化，请刷新后重试')
      return tx.settlementBatch.findUniqueOrThrow({ where: { id }, include: { _count: { select: { settlements: true } } } })
    })
    return success(batch)
  })
  app.get('/v1/supplier-cost-rules', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const query = z.object({ resourceType: z.enum(['campsite', 'tour']), resourceId: z.string().trim().min(1) }).parse(request.query)
    return success(await app.prisma.supplierCostRule.findMany({ where: { resourceType: query.resourceType, resourceId: query.resourceId, status: 'active' }, orderBy: { feeType: 'asc' } }))
  })
  app.put('/v1/supplier-cost-rules', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const body = costRuleSchema.parse(request.body)
    const resource = body.resourceType === 'campsite'
      ? await app.prisma.campsite.findUnique({ where: { id: body.resourceId }, select: { id: true } })
      : await app.prisma.tour.findUnique({ where: { id: body.resourceId }, select: { id: true } })
    if (!resource) throw createHttpError(400, '关联产品不存在')
    const supplier = await app.prisma.cooperationPartner.findUnique({ where: { id: body.supplierId }, select: { status: true } })
    if (!supplier || supplier.status !== 'active') throw createHttpError(400, '请选择已生效的合作方')
    const { expectedVersion: _expectedVersion, ...ruleData } = body
    const current = await app.prisma.supplierCostRule.findUnique({ where: { resourceType_resourceId_supplierId_feeType: { resourceType: body.resourceType, resourceId: body.resourceId, supplierId: body.supplierId, feeType: body.feeType } } })
    if (current && body.expectedVersion !== current.version) throw createHttpError(409, '供应商底价规则已更新，请刷新后重试')
    try {
      return success(await app.prisma.$transaction(async tx => {
        if (!current) return tx.supplierCostRule.create({ data: { ...ruleData, createdById: request.user.sub } })
        const updated = await tx.supplierCostRule.updateMany({ where: { id: current.id, version: body.expectedVersion }, data: { quotedCents: body.quotedCents, version: { increment: 1 }, status: 'active' } })
        if (updated.count !== 1) throw createHttpError(409, '供应商底价规则已更新，请刷新后重试')
        return tx.supplierCostRule.findUniqueOrThrow({ where: { id: current.id } })
      }))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '供应商底价规则已创建，请刷新后重试')
      throw error
    }
  })
  app.get('/v1/supplier-settlements', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const query = z.object({ subjectId: z.string().trim().optional(), status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where: Prisma.SupplierSettlementWhereInput = { ...(query.subjectId ? { subjectId: query.subjectId } : {}), ...(query.status ? { status: query.status } : {}) }
    const [items, total] = await Promise.all([app.prisma.supplierSettlement.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.supplierSettlement.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/supplier-settlements', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const body = createSchema.parse(request.body)
    const existing = await app.prisma.supplierSettlement.findUnique({ where: { subjectId_sourceType_sourceId: { subjectId: body.subjectId, sourceType: body.sourceType, sourceId: body.sourceId } } })
    if (existing) throw createHttpError(409, '同一供应商和业务来源已存在应付记录')
    const row = await app.prisma.supplierSettlement.create({ data: { ...body, privateCostSnapshot: body.privateCostSnapshot as Prisma.InputJsonValue, createdById: request.user.sub } })
    return success(row)
  })

  app.post('/v1/supplier-settlements/:id/approve', { preHandler: [app.authenticate] }, async request => {
    await financeOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const row = await app.prisma.supplierSettlement.updateMany({ where: { id, status: 'pending' }, data: { status: 'approved', reviewedById: request.user.sub, reviewedAt: new Date() } })
    if (row.count !== 1) throw createHttpError(409, '应付记录已处理或不存在')
    return success(await app.prisma.supplierSettlement.findUniqueOrThrow({ where: { id } }))
  })
}
