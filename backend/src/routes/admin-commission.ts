import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { calculateCommissionAllocations, type CommissionFeeItem, type CommissionParticipant } from '../services/commission-calculation.js'

const participantSchema = z.object({ partyId: z.string().trim().min(1).max(120), role: z.string().trim().min(1).max(80), basisPoints: z.number().int().min(0).max(10000) }).strict()
function validateParticipants(value: unknown) {
  const participants = z.array(participantSchema).min(1).max(100).parse(value)
  try {
    calculateCommissionAllocations({ feeItems: [], participants })
  } catch (error) {
    throw createHttpError(400, error instanceof Error ? error.message : '分润参与方配置无效')
  }
}
const planSchema = z.object({
  planNo: z.string().trim().min(3).max(80), businessType: z.string().trim().min(1).max(80), basisType: z.string().trim().min(1).max(80),
  participants: z.array(participantSchema).min(1).max(100), applicableFeeTypes: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  excludedFeeTypes: z.array(z.string().trim().min(1).max(80)).max(100).default([]), sourceShareOutsideOperation: z.boolean().default(false),
  settlementTrigger: z.string().trim().min(1).max(80), settlementCycle: z.string().trim().min(1).max(80), refundAdjustmentRule: z.string().trim().min(1).max(120),
  scopes: z.array(z.object({ resourceType: z.string().trim().min(1).max(60), resourceId: z.string().trim().min(1).max(120).optional(), role: z.string().trim().max(60).optional() }).strict()).max(200).default([])
}).strict()

async function platformOnly(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '分润管理尚未完成上线验收')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '分润方案由平台授权人员管理')
}

export async function registerAdminCommissionRoutes(app: FastifyInstance) {
  app.get('/v1/commission/plans', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ businessType: z.string().trim().optional(), status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where: Prisma.CommissionPlanWhereInput = { ...(query.businessType ? { businessType: query.businessType } : {}), ...(query.status ? { status: query.status } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.commissionPlan.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.commissionPlan.count({ where })
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/commission/fee-rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ resourceType: z.string().trim().min(1), resourceId: z.string().trim().min(1) }).parse(request.query)
    return success(await app.prisma.commissionFeeRule.findMany({ where: { resourceType: query.resourceType, resourceId: query.resourceId, status: 'active' }, orderBy: { feeType: 'asc' } }))
  })

  app.put('/v1/commission/fee-rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = z.object({ resourceType: z.enum(['vehicle', 'campsite', 'tour', 'service']), resourceId: z.string().trim().min(1), feeType: z.string().trim().min(1).max(80), excludeFromCommission: z.boolean(), expectedVersion: z.number().int().positive().optional() }).strict().parse(request.body)
    const current = await app.prisma.commissionFeeRule.findUnique({ where: { resourceType_resourceId_feeType: { resourceType: body.resourceType, resourceId: body.resourceId, feeType: body.feeType } } })
    if (current && body.expectedVersion !== current.version) throw createHttpError(409, '收费项规则已更新，请刷新后重试')
    const saved = await app.prisma.commissionFeeRule.upsert({
      where: { resourceType_resourceId_feeType: { resourceType: body.resourceType, resourceId: body.resourceId, feeType: body.feeType } },
      create: { resourceType: body.resourceType, resourceId: body.resourceId, feeType: body.feeType, excludeFromCommission: body.excludeFromCommission, createdById: request.user.sub },
      update: { excludeFromCommission: body.excludeFromCommission, version: { increment: 1 }, status: 'active' }
    })
    await app.prisma.adminAuditLog.create({ data: { module: 'commission', action: 'commission.fee_rule.update', actorId: request.user.sub, targetType: 'commission_fee_rule', targetId: saved.id, after: saved as unknown as Prisma.InputJsonValue } })
    return success(saved)
  })

  app.post('/v1/commission/plans', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = planSchema.parse(request.body)
    validateParticipants(body.participants)
    const last = await app.prisma.commissionPlan.findFirst({ where: { planNo: body.planNo }, orderBy: { version: 'desc' } })
    const version = (last?.version ?? 0) + 1
    const created = await app.prisma.commissionPlan.create({ data: {
      planNo: body.planNo, version, businessType: body.businessType, basisType: body.basisType,
      participants: body.participants as Prisma.InputJsonValue, applicableFeeTypes: body.applicableFeeTypes, excludedFeeTypes: body.excludedFeeTypes,
      sourceShareOutsideOperation: body.sourceShareOutsideOperation, settlementTrigger: body.settlementTrigger, settlementCycle: body.settlementCycle,
      refundAdjustmentRule: body.refundAdjustmentRule, snapshot: body as unknown as Prisma.InputJsonValue, createdById: request.user.sub,
      scopes: { create: body.scopes.map(scope => ({ resourceType: scope.resourceType, resourceId: scope.resourceId ?? null, role: scope.role ?? null })) }
    } })
    await app.prisma.adminAuditLog.create({ data: { module: 'commission', action: 'commission.plan.create', actorId: request.user.sub, targetType: 'commission_plan', targetId: created.id, after: created as unknown as Prisma.InputJsonValue } })
    return success(await app.prisma.commissionPlan.findUniqueOrThrow({ where: { id: created.id }, include: { scopes: true } }))
  })

  app.post('/v1/commission/preview', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = z.object({ feeItems: z.array(z.object({ id: z.string(), feeType: z.string(), name: z.string(), amountCents: z.number().int().nonnegative(), excludeFromCommission: z.boolean().optional() })).max(200), participants: z.array(participantSchema).min(1).max(100) }).strict().parse(request.body)
    return success(calculateCommissionAllocations({ feeItems: body.feeItems as CommissionFeeItem[], participants: body.participants as CommissionParticipant[] }))
  })

  app.post('/v1/commission/plans/:id/approve', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const plan = await app.prisma.commissionPlan.findUnique({ where: { id } })
    if (!plan || plan.status !== 'draft') throw createHttpError(409, '方案不存在或已审批')
    validateParticipants(plan.participants)
    const updated = await app.prisma.commissionPlan.updateMany({ where: { id, status: 'draft' }, data: { status: 'approved', approvedById: request.user.sub, approvedAt: new Date(), effectiveFrom: new Date() } })
    if (updated.count !== 1) throw createHttpError(409, '方案不存在或已审批')
    return success(await app.prisma.commissionPlan.findUniqueOrThrow({ where: { id } }))
  })

  app.get('/v1/commission/allocations', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ orderId: z.string().trim().optional(), partyId: z.string().trim().optional(), partyRole: z.string().trim().optional(), businessType: z.string().trim().optional(), planId: z.string().trim().optional(), status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query)
    const where: Prisma.CommissionAllocationWhereInput = { ...(query.orderId ? { orderId: query.orderId } : {}), ...(query.partyId ? { partyId: query.partyId } : {}), ...(query.partyRole ? { partyRole: query.partyRole } : {}), ...(query.planId ? { planId: query.planId } : {}), ...(query.businessType ? { plan: { businessType: query.businessType } } : {}), ...(query.status ? { status: query.status } : {}) }
    const [items, total] = await Promise.all([app.prisma.commissionAllocation.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.commissionAllocation.count({ where })])
    const partyIds = [...new Set(items.map(item => item.partyId).filter(id => id !== 'platform'))]
    const planIds = [...new Set(items.map(item => item.planId))]
    const [partners, accounts, plans] = await Promise.all([
      app.prisma.cooperationPartner.findMany({ where: { id: { in: partyIds } }, select: { id: true, partnerNo: true, name: true } }),
      app.prisma.account.findMany({ where: { id: { in: partyIds } }, select: { id: true, nickname: true, phone: true } }),
      app.prisma.commissionPlan.findMany({ where: { id: { in: planIds } }, select: { id: true, businessType: true } })
    ])
    const names = new Map<string, string>(partners.map(item => [item.id, `${item.name}（${item.partnerNo}）`]))
    for (const account of accounts) names.set(account.id, account.nickname || account.phone)
    const businessTypes = new Map(plans.map(item => [item.id, item.businessType]))
    return success({ items: items.map(item => {
      const feeSnapshot = Array.isArray(item.feeSnapshot) ? item.feeSnapshot as Array<{ excludeFromCommission?: boolean; amountCents?: number }> : []
      const excludedCents = feeSnapshot.filter(fee => fee.excludeFromCommission === true).reduce((sum, fee) => sum + (fee.amountCents ?? 0), 0)
      return { ...item, businessType: businessTypes.get(item.planId) ?? null, partyName: item.partyId === 'platform' ? '平台' : (names.get(item.partyId) ?? item.partyId), excludedCents, payableCents: item.amountCents - item.adjustmentCents }
    }), total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/commission/allocations/:id/approve', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const updated = await app.prisma.commissionAllocation.updateMany({ where: { id, status: 'pending_review' }, data: { status: 'approved' } })
    if (updated.count !== 1) throw createHttpError(409, '分润记录不存在或已处理')
    return success(await app.prisma.commissionAllocation.findUniqueOrThrow({ where: { id } }))
  })
}
