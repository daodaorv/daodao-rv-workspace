import { directStoreShare } from '../services/rental-store-settlement.js'
import { buildRentalCommissionFees, postRentalCommissionAtCompletion, readRentalPlanTerms, rentalTermsSchema, usesUnifiedRentalBasis } from '../services/rental-commission.js'
import { calculateExcludedFeeSummary } from '../services/commission-calculation.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { readExcludedCommissionFees } from '../services/commission-fee-snapshot.js'
import { loadPlatformCommissionBalances } from '../services/platform-commission-balance.js'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { calculateCommissionAllocations, type CommissionFeeItem, type CommissionParticipant } from '../services/commission-calculation.js'
import { createWalletTransaction } from '../services/wallet-service.js'
import { creditWalletFunding, FUNDING_TYPES } from '../services/wallet-funding-service.js'
import { isCommissionFeeTypeAllowed, listCommissionFeeCatalog } from '../services/commission-fee-catalog.js'
import { randomUUID } from 'node:crypto'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { createReadStream, existsSync } from 'node:fs'
import path from 'node:path'
import { env } from '../config/env.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { readOssAssetContent } from '../services/media-asset-service.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'

const batchConflict = () => createHttpError(409, '结算单状态或金额已变化，请刷新后核对')
const reviewSnapshot = z.object({ expectedTotalCents: z.number().int().positive().max(2147483647) })
const paymentSnapshot = reviewSnapshot.extend({ expectedReviewedAt: z.string().datetime() })

const participantRoleSchema = z.enum(['platform', 'partner', 'supplier', 'vehicle_source', 'operator', 'distributor', 'store', 'service_provider', 'user'])

export function matchesCommissionSettlementProofKey(objectKey: string | null | undefined, batchId: string, pathPrefix = '') {
  return matchesMediaObjectKey(objectKey, { domain: 'finance', entityId: batchId, purpose: 'transfer-proof', visibility: 'private' }, pathPrefix)
}
const participantSchema = z.object({ partyId: z.string().trim().min(1).max(120), role: participantRoleSchema, basisPoints: z.number().int().min(0).max(10000) }).strict()
function validateParticipants(value: unknown) {
  const participants = z.array(participantSchema).min(1).max(100).parse(value)
  try {
    calculateCommissionAllocations({ feeItems: [], participants })
  } catch (error) {
    throw createHttpError(400, error instanceof Error ? error.message : '分润参与方配置无效')
  }
}
async function validateParticipantParties(app: FastifyInstance, value: unknown, rental = false) {
  const participants = z.array(participantSchema).min(1).max(100).parse(value)
  const platformRows = participants.filter(item => item.role === 'platform')
  if (platformRows.length !== 1 || platformRows[0]?.partyId !== 'platform') throw createHttpError(400, '分润方案必须且只能包含一个平台主体')
  const partnerRows = participants.filter(item => !(rental && item.partyId === 'attributed') && item.role !== 'platform' && item.role !== 'user')
  const partnerIds = [...new Set(partnerRows.map(item => item.partyId))]
  const partners = await app.prisma.cooperationPartner.findMany({
    where: { id: { in: partnerIds }, status: 'active' },
    select: { id: true, roles: { where: { status: 'active' }, select: { role: true } } }
  })
  const partnerRoles = new Map(partners.map(partner => [partner.id, new Set(partner.roles.map(item => item.role))]))
  const roleMapping: Record<string, string> = { partner: 'operator', supplier: 'supplier', vehicle_source: 'vehicle_source', operator: 'operator', distributor: 'distributor', store: 'store', service_provider: 'service_provider' }
  for (const participant of partnerRows) {
    if (!partnerRoles.get(participant.partyId)?.has(roleMapping[participant.role]!)) throw createHttpError(400, `分润主体未登记有效的${participant.role}身份`)
  }
  const userIds = [...new Set(participants.filter(item => item.role === 'user' && !(rental && item.partyId === 'attributed')).map(item => item.partyId))]
  if (userIds.length > 0 && await app.prisma.account.count({ where: { id: { in: userIds }, status: 'active' } }) !== userIds.length) throw createHttpError(400, '用户分润主体不存在或已停用')
}
type PlanScope = { resourceType: string; resourceId: string | null; role: string | null }
function planScopesOverlap(left: PlanScope[], right: PlanScope[]) {
  if (left.length === 0 || right.length === 0) return true
  return left.some(a => right.some(b =>
    a.resourceType === b.resourceType &&
    a.resourceId === b.resourceId &&
    (!a.role || !b.role || a.role === b.role)
  ))
}
// A vehicle override may coexist with the product-wide fallback. Conflicts are within each priority level.
function rentalScopesOverlap(left: PlanScope[], right: PlanScope[]) {
  const usesFallback = (scopes: PlanScope[]) => scopes.length === 0 || scopes.some(scope => scope.resourceType === 'product_line')
  return (usesFallback(left) && usesFallback(right)) || left.some(scope => scope.resourceType === 'vehicle' && right.some(other => other.resourceType === 'vehicle' && other.resourceId === scope.resourceId))
}
const planSchema = z.object({
  planNo: z.string().trim().min(3).max(80), businessType: z.string().trim().min(1).max(80), basisType: z.string().trim().min(1).max(80),
  serviceRules: z.object({ directBps: z.number().int().min(0).max(10000).optional(), franchiseBps: z.number().int().min(0).max(10000).optional(), channelBps: z.number().int().min(0).max(10000).optional(), departureBps: z.number().int().min(0).max(10000).optional(), returnBps: z.number().int().min(0).max(10000).optional() }).strict().optional(),
  participants: z.array(participantSchema).min(1).max(100), applicableFeeTypes: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  excludedFeeTypes: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  settlementTrigger: z.literal('order_completed_refund_window'), settlementCycle: z.string().trim().min(1).max(80), refundAdjustmentRule: z.string().trim().min(1).max(120), refundWindowDays: z.number().int().min(0).max(3650),
  rentalTerms: rentalTermsSchema.optional(),
  scopes: z.array(z.object({ resourceType: z.enum(['product_line', 'vehicle', 'campsite', 'tour', 'service']), resourceId: z.string().trim().min(1).max(120), role: z.string().trim().max(60).optional() }).strict()).max(200).default([])
}).strict().superRefine((plan, context) => {
  const split = plan.serviceRules
  if ((split?.departureBps != null || split?.returnBps != null) && (split?.departureBps ?? 0) + (split?.returnBps ?? 0) !== 10000) context.addIssue({ code: z.ZodIssueCode.custom, path: ['serviceRules'], message: '异地还车发车与还车比例必须合计100%' })
  if (plan.businessType === 'vehicle_rental') {
    const terms = plan.rentalTerms
    const validTerms = usesUnifiedRentalBasis(terms) && terms?.ownerBasisPoints == null && !terms?.cooperationTerms &&
      (terms?.sourceType === 'hosting' ? !terms.distributionBasis : !terms?.hostingBasis)
    if (plan.participants.some(item => item.role !== 'platform')) context.addIssue({ code: z.ZodIssueCode.custom, message: '租赁订单的受益人由车辆、执行门店和推广归因确定' })
    if (plan.scopes.some(scope => !['vehicle', 'product_line'].includes(scope.resourceType) || scope.role)) context.addIssue({ code: z.ZodIssueCode.custom, message: '租赁方案仅支持车辆或租赁业务范围' })
    if (plan.excludedFeeTypes.includes('rental_fee')) context.addIssue({ code: z.ZodIssueCode.custom, message: '车辆租赁费必须进入分润池' })
    if (!validTerms) context.addIssue({ code: z.ZodIssueCode.custom, message: '租赁方案须按订单可分配金额分润，供车条款取自实际交付车辆' })
  } else if (plan.rentalTerms) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '车辆锁定条件仅适用于租赁方案' })
  }
  const keys = new Set<string>()
  for (const [index, scope] of plan.scopes.entries()) {
    const key = `${scope.resourceType}:${scope.resourceId}:${scope.role ?? ''}`
    if (keys.has(key)) context.addIssue({ code: z.ZodIssueCode.custom, path: ['scopes', index], message: '适用范围不能重复' })
    keys.add(key)
    if (scope.resourceType === 'product_line' && scope.resourceId !== plan.businessType) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['scopes', index, 'resourceId'], message: '业务线范围必须与方案业务类型一致' })
    }
  }
})
function parsePlan(value: unknown) {
  const parsed = planSchema.safeParse(value)
  if (!parsed.success) throw createHttpError(400, parsed.error.issues[0]?.message ?? '分润方案内容无效')
  return parsed.data
}
const allocationQuerySchema = z.object({ orderId: z.string().trim().optional(), partyId: z.string().trim().optional(), partyRole: z.string().trim().optional(), businessType: z.string().trim().optional(), planId: z.string().trim().optional(), status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) })
function dateEndExclusive(value?: string) { if (!value) return undefined; const date = new Date(`${value}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + 1); return date }
function nextMonthFifteenth(value?: Date | null) { const base = value ? new Date(value) : new Date(); return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 15, 0, 0, 0, 0)) }

async function platformOnly(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '分润管理尚未完成上线验收')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '分润方案由平台授权人员管理')
}

async function referencedRentalPlanIds(tx: Prisma.TransactionClient, ids: string[]) {
  if (!ids.length) return new Set<string>()
  const [orders, allocations, reassignments] = await Promise.all([
    tx.order.groupBy({ by: ['commissionPlanId'], where: { commissionPlanId: { in: ids } } }),
    tx.commissionAllocation.groupBy({ by: ['planId'], where: { planId: { in: ids } } }),
    tx.adminAuditLog.groupBy({ by: ['targetId'], where: { targetType: 'commission_plan', action: 'commission.plan.order_reassigned', targetId: { in: ids } } })
  ])
  return new Set([...orders.map(order => order.commissionPlanId), ...allocations.map(row => row.planId), ...reassignments.map(row => row.targetId)])
}

export async function registerAdminCommissionRoutes(app: FastifyInstance) {
  app.get('/v1/commission/fee-catalog', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ resourceType: z.enum(['vehicle', 'campsite', 'tour', 'service']) }).parse(request.query)
    return success(listCommissionFeeCatalog(query.resourceType))
  })

  app.get('/v1/commission/plans', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ businessType: z.string().trim().optional(), status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where: Prisma.CommissionPlanWhereInput = {
      ...(query.businessType && { businessType: query.businessType }),
      ...(query.status ? { status: query.status } : { NOT: { businessType: 'vehicle_rental', status: 'disabled' } })
    }
    const [items, total] = await Promise.all([
      app.prisma.commissionPlan.findMany({ where, include: { scopes: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.commissionPlan.count({ where })
    ])
    const referenced = await referencedRentalPlanIds(app.prisma, items.filter(item => item.businessType === 'vehicle_rental').map(item => item.id))
    return success({ items: items.map(item => ({ ...item, ...(item.businessType === 'vehicle_rental' && { isReferenced: referenced.has(item.id) }) })), total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/commission/fee-rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ resourceType: z.string().trim().min(1), resourceId: z.string().trim().min(1) }).parse(request.query)
    if (!['vehicle', 'campsite', 'tour', 'service'].includes(query.resourceType)) throw createHttpError(400, `不支持的分润业务线：${query.resourceType}`)
    return success(await app.prisma.commissionFeeRule.findMany({ where: { resourceType: query.resourceType, resourceId: query.resourceId, status: 'active' }, orderBy: { feeType: 'asc' } }))
  })

  app.put('/v1/commission/fee-rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = z.object({ resourceType: z.enum(['vehicle', 'campsite', 'tour', 'service']), resourceId: z.string().trim().min(1), feeType: z.string().trim().min(1).max(80), excludeFromCommission: z.boolean(), expectedVersion: z.number().int().positive().optional() }).strict().parse(request.body)
    if (!isCommissionFeeTypeAllowed(body.resourceType, body.feeType)) throw createHttpError(400, `收费项不在${body.resourceType}标准目录中：${body.feeType}`)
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
    const body = parsePlan(request.body)
    validateParticipants(body.participants)
    await validateParticipantParties(app, body.participants, body.businessType === 'vehicle_rental')
    const last = await app.prisma.commissionPlan.findFirst({ where: { planNo: body.planNo }, orderBy: { version: 'desc' } })
    const version = (last?.version ?? 0) + 1
    const created = await app.prisma.commissionPlan.create({ data: {
      planNo: body.planNo, version, businessType: body.businessType, basisType: body.basisType,
      participants: body.participants as Prisma.InputJsonValue, applicableFeeTypes: body.applicableFeeTypes, excludedFeeTypes: body.excludedFeeTypes,
      settlementTrigger: body.settlementTrigger, settlementCycle: body.settlementCycle,
      refundAdjustmentRule: body.refundAdjustmentRule, refundWindowDays: body.refundWindowDays, snapshot: body as unknown as Prisma.InputJsonValue, createdById: request.user.sub,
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

  app.delete('/v1/commission/plans/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { expectedAction } = z.object({ expectedAction: z.enum(['deleted', 'disabled']) }).parse(request.query)
    return success(await app.prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM CommissionPlan WHERE id = ${id} AND businessType = 'vehicle_rental' FOR UPDATE`
      if (!rows.length) throw createHttpError(404, '租赁分润方案版本不存在')
      const plan = await tx.commissionPlan.findUniqueOrThrow({ where: { id }, include: { scopes: true } })
      if (plan.status === 'disabled' && expectedAction === 'disabled') return { action: 'disabled' }
      const referenced = (await referencedRentalPlanIds(tx, [id])).has(id)
      if (plan.status === 'disabled' || expectedAction !== (referenced ? 'disabled' : 'deleted')) throw createHttpError(409, '方案引用状态已变化，请刷新后重新确认')
      if (referenced) {
        const now = new Date()
        await tx.commissionPlan.update({ where: { id }, data: { status: 'disabled', effectiveTo: plan.effectiveTo && plan.effectiveTo < now ? plan.effectiveTo : now } })
      } else {
        await tx.commissionPlanScope.deleteMany({ where: { planId: id } })
        await tx.commissionPlan.delete({ where: { id } })
      }
      await tx.adminAuditLog.create({ data: { module: 'commission', action: referenced ? 'commission.plan.disable' : 'commission.plan.delete', actorId: request.user.sub, targetType: 'commission_plan', targetId: id, before: JSON.parse(JSON.stringify(plan)) as Prisma.InputJsonValue } })
      return { action: referenced ? 'disabled' : 'deleted' }
    }, { isolationLevel: 'ReadCommitted' }))
  })

  app.post('/v1/commission/plans/:id/approve', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reason: z.string().trim().min(5).max(1000) }).strict().parse(request.body)
    const plan = await app.prisma.commissionPlan.findUnique({ where: { id }, include: { scopes: true } })
    if (!plan || plan.status !== 'draft') throw createHttpError(409, '方案不存在或已审批')
    const draftTerms = readRentalPlanTerms(plan.snapshot)
    if (plan.businessType === 'vehicle_rental' && !usesUnifiedRentalBasis(draftTerms)) throw createHttpError(409, '请先将旧版租赁方案复制为新版本，再批准使用')
    validateParticipants(plan.participants)
    await validateParticipantParties(app, plan.participants, plan.businessType === 'vehicle_rental')
    const approved = await app.prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, `commission-plan:${plan.businessType}`)
      const now = new Date()
      const activePlans = await tx.commissionPlan.findMany({
        where: {
          id: { not: id }, businessType: plan.businessType, status: 'approved',
          OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }],
          AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] }]
        },
        include: { scopes: true }
      })
      const terms = readRentalPlanTerms(plan.snapshot)
      const conflicting = activePlans.find(candidate => {
        if (candidate.planNo === plan.planNo) return false
        const other = readRentalPlanTerms(candidate.snapshot)
        const sameRentalScope = terms?.sourceType === other?.sourceType
        if (plan.businessType === 'vehicle_rental') return sameRentalScope && usesUnifiedRentalBasis(other) && rentalScopesOverlap(plan.scopes, candidate.scopes)
        return planScopesOverlap(plan.scopes, candidate.scopes)
      })
      if (conflicting) throw createHttpError(409, `适用范围与已生效方案${conflicting.planNo}重叠，请先调整范围或结束旧方案`)
      await tx.commissionPlan.updateMany({ where: { planNo: plan.planNo, status: 'approved', effectiveTo: null, id: { not: id } }, data: { effectiveTo: now } })
      const updated = await tx.commissionPlan.updateMany({ where: { id, status: 'draft' }, data: { status: 'approved', approvedById: request.user.sub, approvedAt: now, effectiveFrom: now } })
      if (updated.count !== 1) throw createHttpError(409, '方案不存在或已审批')
      await tx.adminAuditLog.create({ data: { module: 'commission', action: 'commission.plan.approve', actorId: request.user.sub, targetType: 'commission_plan', targetId: id, reason: body.reason, after: { status: 'approved', replacedVersions: activePlans.filter(item => item.planNo === plan.planNo).map(item => item.version) } } })
      return tx.commissionPlan.findUniqueOrThrow({ where: { id } })
    })
    return success(approved)
  })

  app.get('/v1/commission/rental-parties', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { purpose } = z.object({ purpose: z.enum(['plan', 'filter']) }).parse(request.query)
    const planning = purpose === 'plan'
    const partners = await app.prisma.cooperationPartner.findMany({
      where: planning ? { status: 'active', roles: { some: { status: 'active', role: { in: ['store', 'operator'] } } } } : {},
      select: { id: true, name: true, partnerNo: true, roles: { where: { status: 'active' }, select: { role: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }]
    })
    const items = partners.map(partner => ({
      id: partner.id, name: partner.name, label: `${partner.name} · ${partner.partnerNo}`, roles: partner.roles.map(row => row.role)
    }))
    if (planning) return success({ items })

    const [vehicles, snapshots] = await Promise.all([
      app.prisma.vehicle.findMany({ where: { sourceType: 'hosting', sourceOwnerId: { not: null } }, distinct: ['sourceOwnerId'], select: { sourceOwnerId: true } }),
      app.prisma.hostingOrderCompletionSnapshot.findMany({ where: { ownerAccountId: { not: null } }, distinct: ['ownerAccountId'], select: { ownerAccountId: true } })
    ])
    const ids = [...new Set([...vehicles.map(row => row.sourceOwnerId), ...snapshots.map(row => row.ownerAccountId)])]
      .filter((id): id is string => Boolean(id))
    const owners = await app.prisma.account.findMany({
      where: { id: { in: ids } }, select: { id: true, nickname: true }, orderBy: [{ nickname: 'asc' }, { id: 'asc' }]
    })
    return success({ items: [...items, ...owners.map(owner => ({
      id: owner.id, name: owner.nickname || '未命名车主', label: `${owner.nickname || '未命名车主'} · 托管车主`, roles: []
    }))] })
  })

  app.get('/v1/commission/rental-orders', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({
      orderNo: z.string().trim().optional(),
      vehicleId: z.string().trim().optional(),
      sourceType: z.enum(['self_operated', 'hosting', 'partner']).optional(),
      partyId: z.string().trim().optional(),
      mode: z.enum(['points', 'floor']).optional(),
      status: z.enum(['posted', 'pending', 'review']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50)
    }).parse(request.query)
    const and: Prisma.OrderWhereInput[] = []
    if (query.sourceType) and.push({ OR: [
      { attributionSnapshot: { path: '$.rentalFulfillmentSegments', array_contains: [{ sourceType: query.sourceType }] } },
      { attributionSnapshot: { path: '$.rentalSource.sourceType', equals: query.sourceType } },
      { AND: [{ attributionSnapshot: { path: '$.rentalSource', equals: Prisma.AnyNull } }, { vehicle: { sourceType: query.sourceType } }] }
    ] })
    if (query.partyId) {
      const allocations = await app.prisma.commissionAllocation.findMany({
        where: {
          partyId: query.partyId, partyRole: { in: ['vehicle_source', 'vehicle_source_floor', 'distributor', 'store', 'operator', 'user', 'hosting_owner'] },
          status: { in: ['pending_review', 'approved', 'settled', 'adjusted'] }
        },
        distinct: ['orderId'], select: { orderId: true }
      })
      and.push({ OR: [
        { attributionSnapshot: { path: '$.rentalFulfillmentSegments', array_contains: [{ partyId: query.partyId }] } },
        { attributionSnapshot: { path: '$.rentalSource.sourceOwnerId', equals: query.partyId } },
        { hostingCompletionSnapshot: { ownerAccountId: query.partyId } },
        { AND: [
          { attributionSnapshot: { path: '$.rentalSource', equals: Prisma.AnyNull } },
          { vehicle: { sourceOwnerId: query.partyId } }
        ] },
        { id: { in: allocations.map(row => row.orderId) }, attributionSnapshot: { path: '$.rentalCommissionPostedAt', not: Prisma.AnyNull } }
      ] })
    }
    if (query.mode) and.push({ OR: [
      { attributionSnapshot: { path: '$.rentalSource.terms.mode', equals: query.mode } },
      { attributionSnapshot: { path: '$.rentalFulfillmentSegments', array_contains: [{ sourceType: 'partner', role: query.mode === 'points' ? 'vehicle_source' : 'vehicle_source_floor' }] } }
    ] })
    if (query.status === 'posted') and.push({ attributionSnapshot: { path: '$.rentalCommissionPostedAt', not: Prisma.AnyNull } })
    if (query.status === 'review') and.push({ attributionSnapshot: { path: '$.rentalCommissionReviewReason', not: Prisma.AnyNull } })
    if (query.status === 'pending') and.push({ OR: [
      { attributionSnapshot: { equals: Prisma.DbNull } },
      { attributionSnapshot: { path: '$.rentalCommissionPostedAt', equals: Prisma.AnyNull } }
    ] })
    const where: Prisma.OrderWhereInput = {
      ...(query.orderNo ? { orderNo: { contains: query.orderNo } } : {}),
      ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
      AND: and
    }
    const [orders, total] = await Promise.all([
      app.prisma.order.findMany({ where, include: {
        vehicle: { select: { id: true, name: true, licensePlate: true, sourceType: true, sourceOwnerId: true } },
        pickupStore: { select: { name: true } }, returnStore: { select: { name: true } },
        hostingCompletionSnapshot: { select: { status: true, ownerAccountId: true, revenueSharePercent: true, vehicleId: true, capturedAt: true, contractNo: true } }
      }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.order.count({ where })
    ])
    const allocations = await app.prisma.commissionAllocation.findMany({ where: { orderId: { in: orders.map(order => order.id) } }, orderBy: [{ orderId: 'asc' }, { partyRole: 'asc' }] })
    const planRows = await app.prisma.commissionPlan.findMany({ where: { id: { in: [...new Set(orders.flatMap(order => order.commissionPlanId ? [order.commissionPlanId] : []))] } }, select: { id: true, planNo: true, snapshot: true } })
    const plans = new Map(planRows.map(plan => [plan.id, plan]))
    const partyIds = [...new Set(allocations.map(row => row.partyId).concat(orders.flatMap(order => {
      const source = (order.attributionSnapshot as { rentalSource?: { sourceOwnerId?: string } } | null)?.rentalSource
      return [source?.sourceOwnerId, order.vehicle.sourceOwnerId, order.hostingCompletionSnapshot?.ownerAccountId].filter((id): id is string => Boolean(id))
    })))]
    const [partners, accounts] = await Promise.all([
      app.prisma.cooperationPartner.findMany({ where: { id: { in: partyIds } }, select: { id: true, name: true } }),
      app.prisma.account.findMany({ where: { id: { in: partyIds } }, select: { id: true, nickname: true } })
    ])
    const names = new Map<string, string>([['platform', '平台'], ...partners.map(partner => [partner.id, partner.name] as const), ...accounts.map(account => [account.id, account.nickname || '分享用户'] as const)])
    return success({ items: orders.map(order => {
      const rows = allocations.filter(row => row.orderId === order.id).map(row => ({ ...row, partyName: names.get(row.partyId) ?? directStoreShare(row)?.name ?? row.partyId }))
      const plan = plans.get(order.commissionPlanId ?? '')
      const hosting = order.hostingCompletionSnapshot
      const ownerAllocations = rows.filter(row => row.partyRole === 'hosting_owner')
      const attribution = order.attributionSnapshot as { hostingPickup?: { pickup?: { name: string }; dropoff?: { name: string } }; rentalCommissionPostedAt?: string; rentalCommissionReviewReason?: string; rentalShareReward?: { ruleId?: string; basisPoints?: number; ruleUpdatedAt?: string } } | null
      const segments = (order.attributionSnapshot as { rentalCommissionSegments?: unknown[] } | null)?.rentalCommissionSegments ?? []
      const postedAt = attribution?.rentalCommissionPostedAt
      const ownerBasisPoints = hosting?.status === 'eligible' && hosting.revenueSharePercent != null ? hosting.revenueSharePercent * 100 : null
      const snapshot = (postedAt ? rows[0]?.feeSnapshot : undefined) as unknown as ReturnType<typeof calculateExcludedFeeSummary> & { sourceCents?: number; platformRemainderCents?: number; stores?: Array<{ id: string; name: string; amountCents: number; basisPoints: number; storeType: string }> } | undefined
      const source = (order.attributionSnapshot as { rentalSource?: { sourceType?: string; sourceOwnerId?: string; terms?: { mode: string; platformBasisPoints?: number; dailyCents?: number } } } | null)?.rentalSource
      const { orderTotalCents, distributableCents, excludedItems } = snapshot ?? calculateExcludedFeeSummary(buildRentalCommissionFees(order.commissionFeeSnapshot, order.actualAmount))
      const planTerms = readRentalPlanTerms(plan?.snapshot)
      const unifiedBasis = usesUnifiedRentalBasis(planTerms)
      const sourceOwnerId = unifiedBasis ? (planTerms?.sourceType === 'hosting' ? hosting?.ownerAccountId : source?.sourceOwnerId) : hosting?.ownerAccountId ?? source?.sourceOwnerId ?? order.vehicle.sourceOwnerId
      return { id: order.id, orderNo: order.orderNo, vehicle: order.vehicle, sourceType: source?.sourceType ?? order.vehicle.sourceType,
        sourceOwnerId: sourceOwnerId ?? null,
        sourceOwnerName: names.get(sourceOwnerId ?? '') ?? null,
        planName: plan?.planNo ?? null, planVersion: order.commissionPlanVersion,
        pickupStoreName: attribution?.hostingPickup?.pickup?.name ?? order.pickupStore.name, returnStoreName: attribution?.hostingPickup?.dropoff?.name ?? order.returnStore.name,
        contractNo: hosting?.contractNo ?? null, contractCapturedAt: hosting?.capturedAt ?? null,
        storeShares: snapshot?.stores ?? [], promotionRule: attribution?.rentalShareReward?.ruleId ? attribution.rentalShareReward : null,
        reviewReason: attribution?.rentalCommissionReviewReason ?? null,
        unifiedBasis,
        mode: source?.terms?.mode ?? null, terms: source?.terms ?? null,
        orderTotalCents, excludedItems, distributableCents, platformRemainderCents: snapshot?.platformRemainderCents ?? null,
        segments, hostingOwnerBasisPoints: segments.length ? null : ownerBasisPoints, hostingOwnerCents: ownerAllocations.length ? ownerAllocations.reduce((sum, row) => sum + Math.max(0, row.amountCents - row.adjustmentCents), 0) : source?.sourceType === 'hosting' ? snapshot?.sourceCents ?? null : null, orderStatus: order.status,
        status: postedAt && rows.length ? 'posted' : attribution?.rentalCommissionReviewReason ? 'review' : 'pending', allocations: postedAt ? rows : [] }
    }), total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/commission/rental-orders/:id/retry', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { reason } = z.object({ reason: z.string().trim().min(2).max(300) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`)
      const order = await tx.order.findUnique({ where: { id }, select: { attributionSnapshot: true, commissionPlanId: true, status: true, commissionRefundWindowEndsAt: true } })
      if (!order) throw createHttpError(404, '订单不存在')
      const plan = order.commissionPlanId && await tx.commissionPlan.findUnique({ where: { id: order.commissionPlanId } })
      if (!plan || !usesUnifiedRentalBasis(readRentalPlanTerms(plan.snapshot))) throw createHttpError(409, '仅支持使用统一分润基数的租赁订单复核')
      if (!['completed', 'settled'].includes(order.status)) throw createHttpError(409, '请在完单后复核分账')
      if (order.commissionRefundWindowEndsAt && order.commissionRefundWindowEndsAt > new Date()) throw createHttpError(409, '尚未超过退款窗口')
      const before = order.attributionSnapshot as Prisma.JsonObject | null
      if (before?.rentalCommissionPostedAt) return { posted: true, reason: null }
      await postRentalCommissionAtCompletion(tx, id)
      const latest = await tx.order.findUniqueOrThrow({ where: { id }, select: { attributionSnapshot: true } })
      const after = latest.attributionSnapshot as Prisma.JsonObject | null
      const result = { posted: Boolean(after?.rentalCommissionPostedAt), reason: typeof after?.rentalCommissionReviewReason === 'string' ? after.rentalCommissionReviewReason : null }
      await tx.adminAuditLog.create({ data: { module: 'commission', action: 'commission.rental.retry', actorId: request.user.sub, targetType: 'order', targetId: id, reason, before: { reviewReason: before?.rentalCommissionReviewReason ?? null }, after: result } })
      return result
    }))
  })

  app.get('/v1/commission/allocations', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = allocationQuerySchema.parse(request.query)
    const where: Prisma.CommissionAllocationWhereInput = { ...(query.orderId ? { orderId: query.orderId } : {}), ...(query.partyId ? { partyId: query.partyId } : {}), ...(query.partyRole ? { partyRole: query.partyRole } : {}), ...(query.planId ? { planId: query.planId } : {}), ...(query.businessType ? { plan: { businessType: query.businessType } } : {}), ...(query.status ? { status: query.status } : {}) }
    const [items, total] = await Promise.all([app.prisma.commissionAllocation.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.commissionAllocation.count({ where })])
    const platformBalances = await loadPlatformCommissionBalances(app.prisma, items)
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
    return success({ items: items.map(row => {
      const item = { ...row, settlementMethod: row.partyRole === 'hosting_owner' ? 'hosting_income' : directStoreShare(row) ? 'internal' : row.partyId === 'platform' || row.partyRole === 'platform' ? 'internal' : partners.some(partner => partner.id === row.partyId) ? 'bank_transfer' : 'wallet' }
      const excludedItems = readExcludedCommissionFees(item.feeSnapshot)
      const excludedCents = excludedItems.reduce((sum, fee) => sum + fee.amountCents, 0)
      return { ...item, platformBalance: item.partyId === 'platform' && item.partyRole === 'platform' ? platformBalances.get(item.orderId) ?? null : null, businessType: businessTypes.get(item.planId) ?? null, partyName: item.partyId === 'platform' ? '平台' : (names.get(item.partyId) ?? directStoreShare(item)?.name ?? item.partyId), excludedItems, excludedCents, payableCents: item.partyId === 'platform' || item.partyRole === 'platform' || directStoreShare(item) ? 0 : Math.max(0, item.amountCents - item.adjustmentCents) }
    }), total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/commission/allocations/export', { preHandler: [app.authenticate] }, async (request, reply) => {
    await platformOnly(app, request)
    const query = allocationQuerySchema.omit({ page: true, pageSize: true }).parse(request.query)
    const where: Prisma.CommissionAllocationWhereInput = { ...(query.orderId ? { orderId: query.orderId } : {}), ...(query.partyId ? { partyId: query.partyId } : {}), ...(query.partyRole ? { partyRole: query.partyRole } : {}), ...(query.planId ? { planId: query.planId } : {}), ...(query.businessType ? { plan: { businessType: query.businessType } } : {}), ...(query.status ? { status: query.status } : {}) }
    const items = await app.prisma.commissionAllocation.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 10000 })
    const platformBalances = await loadPlatformCommissionBalances(app.prisma, items)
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
    const cell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const rows = [['订单号', '业务线', '分润主体', '主体身份', '分润基数（元）', '分润金额（元）', '退款调整（元）', '可结算（元）', '状态', '创建时间', '结算时间', '平台分佣后余额（元，未扣供应商应付）', '车辆履约分段（含合同、分润基数与金额，单位分）'], ...items.map(item => [item.orderNo ?? item.orderId, businessTypes.get(item.planId) ?? '', item.partyId === 'platform' ? '平台' : (names.get(item.partyId) ?? directStoreShare(item)?.name ?? item.partyId), item.partyRole, (item.basisCents / 100).toFixed(2), (item.amountCents / 100).toFixed(2), (item.adjustmentCents / 100).toFixed(2), ((item.partyId === 'platform' || item.partyRole === 'platform' || directStoreShare(item) ? 0 : Math.max(0, item.amountCents - item.adjustmentCents)) / 100).toFixed(2), item.status, item.createdAt.toISOString(), item.settledAt?.toISOString() ?? '', item.partyId === 'platform' && item.partyRole === 'platform' ? (platformBalances.get(item.orderId) ? (platformBalances.get(item.orderId)!.retainedCents / 100).toFixed(2) : '待核对') : '', JSON.stringify((item.feeSnapshot as { segments?: unknown[] } | null)?.segments ?? [])])]
    const csv = '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
    return reply.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="commission-allocations-${new Date().toISOString().slice(0, 10)}.csv"`).send(csv)
  })

  app.get('/v1/commission/settlement-batches', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ partyId: z.string().trim().optional(), partyRole: z.string().trim().optional(), status: z.string().trim().optional(), from: z.string().date().optional(), to: z.string().date().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query)
    const where = { ...(query.partyId ? { partyId: query.partyId } : {}), ...(query.partyRole ? { partyRole: query.partyRole } : {}), ...(query.status ? { status: query.status } : {}), ...((query.from || query.to) ? { createdAt: { ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}), ...(query.to ? { lt: dateEndExclusive(query.to) } : {}) } } : {}) }
    // 同一快照内计算筛选合计与当前页各批金额，避免退款恰好落在两次查询之间。
    return app.prisma.$transaction(async tx => {
      const total = await tx.commissionSettlementBatch.count({ where })
      const summary = await tx.commissionAdjustment.aggregate({
        where: { recoveryBatchId: { not: null }, recoveryBatch: { is: where } }, _sum: { pendingRecoveryCents: true }
      })
      const batches = await tx.commissionSettlementBatch.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        include: { _count: { select: { allocations: true } }, settlementAccount: { select: { id: true, accountType: true, accountName: true, accountNumber: true, bankName: true, status: true } } } })
      const sums = await tx.commissionAdjustment.groupBy({ by: ['recoveryBatchId'],
        where: { recoveryBatchId: { in: batches.map(row => row.id) } }, _sum: { pendingRecoveryCents: true } })
      const amounts = new Map(sums.map(row => [row.recoveryBatchId, row._sum.pendingRecoveryCents]))
      const items = batches.map(row => ({ ...row, pendingRecoveryCents: amounts.get(row.id) ?? 0 }))
      return success({ items, total, page: query.page, pageSize: query.pageSize, pendingRecoveryTotalCents: summary._sum.pendingRecoveryCents ?? 0 })
    }, { isolationLevel: 'RepeatableRead' })
  })

  app.get('/v1/commission/settlement-batches/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const batch = await app.prisma.$transaction(tx => tx.commissionSettlementBatch.findUnique({ where: { id }, include: {
      settlementAccount: { select: { id: true, accountType: true, accountName: true, accountNumber: true, bankName: true, status: true } },
      allocations: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      pendingRecoveries: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: {
        id: true, allocationId: true, orderId: true, sourceReference: true, recoveryRefundNo: true, pendingRecoveryCents: true, createdAt: true
      } }
    } }), { isolationLevel: 'RepeatableRead' })
    if (!batch) throw createHttpError(404, '分润结算单不存在')
    const orderNos = new Map(batch.allocations.map(row => [row.id, row.orderNo]))
    const pendingRecoveries = batch.pendingRecoveries.map(row => ({
      id: row.id, allocationId: row.allocationId, orderId: row.orderId, orderNo: orderNos.get(row.allocationId) ?? null,
      partyId: batch.partyId, partyRole: batch.partyRole, settlementBatchId: batch.id, createdAt: row.createdAt,
      refundId: row.sourceReference, refundNo: row.recoveryRefundNo, amountCents: row.pendingRecoveryCents!
    }))
    return success({ ...batch, pendingRecoveries, pendingRecoveryCents: pendingRecoveries.reduce((sum, row) => sum + row.amountCents, 0) })
  })

  app.post('/v1/commission/settlement-batches', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = z.object({ allocationIds: z.array(z.string().min(1)).min(1).max(500), periodFrom: z.string().datetime().optional(), periodTo: z.string().datetime().optional() }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT \`id\` FROM \`CommissionAllocation\` WHERE \`id\` IN (${Prisma.join(body.allocationIds)}) ORDER BY \`id\` FOR UPDATE`)
      const allocations = await tx.commissionAllocation.findMany({ where: { id: { in: body.allocationIds } }, orderBy: { id: 'asc' } })
      if (allocations.length !== body.allocationIds.length || allocations.length === 0) throw createHttpError(409, '存在不存在的分润记录')
      const first = allocations[0]!
      if (allocations.some(directStoreShare)) throw createHttpError(409, '直营门店服务分润不得通过个人钱包或合作方账户付款')
      if (first.partyRole === 'hosting_owner') throw createHttpError(409, '托管车主收益请在托管订单收益中结算')
      if (first.partyId === 'platform' || first.partyRole === 'platform') throw createHttpError(409, '平台经营分录不能生成结算单')
      if (allocations.some(item => item.status !== 'approved' || item.settlementBatchId || item.partyId !== first.partyId || item.partyRole !== first.partyRole || item.amountCents <= item.adjustmentCents)) throw createHttpError(409, '分润记录状态、主体或可结算金额不一致')
       const totalCents = allocations.reduce((sum, item) => sum + Math.max(0, item.amountCents - item.adjustmentCents), 0)
       await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${first.partyId} FOR SHARE`
       await tx.$queryRaw`SELECT \`id\` FROM \`CooperationSettlementAccount\` WHERE \`partnerId\` = ${first.partyId} ORDER BY \`id\` FOR SHARE`
       const partner = await tx.cooperationPartner.findUnique({ where: { id: first.partyId }, select: { id: true, status: true, settlementAccounts: { where: { status: 'active', isDefault: true, accountType: 'bank' }, take: 1, select: { id: true, accountName: true, accountNumber: true, bankName: true } } } })
       const bank = partner?.settlementAccounts[0]
       if (partner && (partner.status !== 'active' || !bank?.accountName.trim() || !bank.accountNumber.trim() || !bank.bankName?.trim())) throw createHttpError(409, '合作方未启用或尚未配置有效的默认银行结算账户')
       const periodTo = body.periodTo ? new Date(body.periodTo) : null
       const batch = await tx.commissionSettlementBatch.create({ data: { statementNo: `CS-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`, partyId: first.partyId, partyRole: first.partyRole, periodFrom: body.periodFrom ? new Date(body.periodFrom) : null, periodTo, settlementDueAt: nextMonthFifteenth(periodTo), totalCents, settlementAccountId: partner?.settlementAccounts[0]?.id ?? null, createdById: request.user.sub } })
      const attached = await tx.commissionAllocation.updateMany({ where: { id: { in: allocations.map(item => item.id) }, status: 'approved', settlementBatchId: null }, data: { settlementBatchId: batch.id } })
      if (attached.count !== allocations.length) throw createHttpError(409, '分润记录已变化，请刷新后重试')
      await tx.adminAuditLog.create({ data: { module: 'commission', action: 'commission.settlement_batch.create', actorId: request.user.sub, targetType: 'commission_settlement_batch', targetId: batch.id, after: { totalCents, settlementAccountId: batch.settlementAccountId, allocationIds: allocations.map(item => item.id) } } })
      return tx.commissionSettlementBatch.findUniqueOrThrow({ where: { id: batch.id }, include: { allocations: true } })
    })
    return success(result)
  })

  app.post('/v1/commission/settlement-batches/:id/review', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const snapshot = reviewSnapshot.strict().safeParse(request.body)
    if (!snapshot.success) throw batchConflict()
    const result = await app.prisma.$transaction(async tx => {
      const updated = await tx.commissionSettlementBatch.updateMany({ where: { id, status: 'draft', totalCents: snapshot.data.expectedTotalCents }, data: { status: 'approved', reviewedById: request.user.sub, reviewedAt: new Date() } })
      if (updated.count !== 1) throw batchConflict()
      await tx.adminAuditLog.create({ data: { module: 'commission', action: 'commission.settlement_batch.review', actorId: request.user.sub, targetType: 'commission_settlement_batch', targetId: id, before: { status: 'draft' }, after: { status: 'approved' } } })
      return tx.commissionSettlementBatch.findUniqueOrThrow({ where: { id }, include: { allocations: true } })
    })
    return success(result)
  })

  app.post('/v1/commission/settlement-batches/:id/payment-proofs', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const batch = await app.prisma.commissionSettlementBatch.findUnique({ where: { id }, select: { status: true, totalCents: true, reviewedAt: true } })
    if (!batch || batch.status !== 'approved' || batch.totalCents <= 0 || !batch.reviewedAt) throw batchConflict()
    const uploaded = await persistMultipartUpload(app, request, `commission-settlement-${id}`, {
      mediaOnly: true, maxBytes: 10 * 1024 * 1024,
      mediaDescriptor: { domain: 'finance', entityId: id, purpose: 'transfer-proof', visibility: 'private' },
      // 上传期间不持锁。落库前锁定原审批快照，失败由 persistOssAsset 补偿删除本次对象。
      persistMediaAsset: data => app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`CommissionSettlementBatch\` WHERE \`id\` = ${id} FOR UPDATE`
        const current = await tx.commissionSettlementBatch.findFirst({ where: { id, ...batch }, select: { id: true } })
        if (!current) throw batchConflict()
        const asset = await tx.fileAsset.create({ data, select: { id: true } })
        return { ...data, id: asset.id }
      })
    })
    return success({ id: uploaded.id, mimeType: uploaded.mimeType, url: `/api/admin/v1/commission/settlement-batches/${encodeURIComponent(id)}/payment-proofs/${encodeURIComponent(uploaded.id)}` })
  })

  app.get('/v1/commission/settlement-batches/:id/payment-proofs/:assetId', { preHandler: [app.authenticate] }, async (request, reply) => {
    await platformOnly(app, request)
    const { id, assetId } = z.object({ id: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: `commission-settlement-${id}` } })
    const batch = await app.prisma.commissionSettlementBatch.findFirst({ where: { id, paymentProofAssetIds: { array_contains: [assetId] } }, select: { id: true } })
    if (!asset || !batch) throw createHttpError(404, '付款凭证不存在')
    if (asset.storageProvider === 'oss' && asset.objectKey) {
      const config = await resolveOssConfig(app.prisma)
      if (!matchesCommissionSettlementProofKey(asset.objectKey, id, config.pathPrefix)) throw createHttpError(404, '付款凭证目录无效')
      const client = createOssClient(config)
      if (!client || !isOssConfigUsable(config)) throw createHttpError(502, 'OSS 配置不可用')
      const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: key => client.get(key) } })
      return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(content)
    }
    const uploadRoot = `${path.resolve(env.UPLOAD_BASE_DIR)}${path.sep}`
    const resolvedAssetPath = path.resolve(asset.path)
    if (!resolvedAssetPath.startsWith(uploadRoot) || !existsSync(resolvedAssetPath)) throw createHttpError(404, '付款凭证文件不存在')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(createReadStream(resolvedAssetPath))
  })

  app.post('/v1/commission/settlement-batches/:id/pay', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    if (!paymentSnapshot.safeParse(request.body).success) throw batchConflict()
    const body = paymentSnapshot.extend({ paymentReference: z.string().trim().min(3).max(120), paymentProofAssetIds: z.array(z.string().min(1)).max(10).default([]) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CommissionAllocation\` WHERE \`settlementBatchId\` = ${id} ORDER BY \`id\` FOR UPDATE`
      await tx.$queryRaw`SELECT \`id\` FROM \`CommissionSettlementBatch\` WHERE \`id\` = ${id} FOR UPDATE`
      const batch = await tx.commissionSettlementBatch.findUnique({ where: { id }, include: { allocations: true } })
      if (!batch || batch.status !== 'approved' || batch.totalCents !== body.expectedTotalCents ||
        batch.reviewedAt?.toISOString() !== body.expectedReviewedAt) throw batchConflict()
      if (batch.allocations.some(directStoreShare)) throw createHttpError(409, '直营门店服务分润不得通过个人钱包或合作方账户付款')
      if (batch.partyRole === 'hosting_owner') throw createHttpError(409, '托管车主收益请在托管订单收益中结算')
      if (batch.partyId === 'platform' || batch.partyRole === 'platform') throw createHttpError(409, '平台经营分录仅用于内部核算，不能付款')
      // 同批中销售或工单已全退的行仅保留关联，按方案业务线核实，其他业务仍沿用原校验。
      const zeroPlanIds = batch.allocations.filter(item => item.amountCents === item.adjustmentCents).map(item => item.planId)
      const refundablePlans = new Set(zeroPlanIds.length ? (await tx.commissionPlan.findMany({
        where: { id: { in: zeroPlanIds }, businessType: { in: ['new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale', 'service'] } }, select: { id: true }
      })).map(plan => plan.id) : [])
      if (!batch.allocations.length || batch.allocations.some(item => item.status !== 'approved' || item.settledAt || item.partyId !== batch.partyId || item.partyRole !== batch.partyRole ||
        item.amountCents <= 0 || item.amountCents < item.adjustmentCents || item.adjustmentCents < 0 ||
        (item.amountCents === item.adjustmentCents && !refundablePlans.has(item.planId) && !(item.attributionSnapshot as { rentalSource?: unknown } | null)?.rentalSource))) throw createHttpError(409, '结算单明细状态、主体或金额异常')
      // 同批全退的分录保留关联，但不记付款时间或零额钱包流水。
      const payable = batch.allocations.filter(item => item.amountCents > item.adjustmentCents)
      const payableTotal = payable.reduce((sum, item) => sum + Math.max(0, item.amountCents - item.adjustmentCents), 0)
      if (payableTotal <= 0 || payableTotal !== batch.totalCents) throw createHttpError(409, '结算单金额与当前明细不一致，请重新生成结算单')
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${batch.partyId} FOR SHARE`
      const partner = await tx.cooperationPartner.findUnique({ where: { id: batch.partyId }, select: { id: true, status: true } })
      if (partner && body.paymentProofAssetIds.length === 0) throw createHttpError(400, '银行付款必须提供至少一个付款凭证')
      if (body.paymentProofAssetIds.length > 0) {
        const proofs = await tx.fileAsset.findMany({ where: { id: { in: body.paymentProofAssetIds }, kind: `commission-settlement-${id}` }, select: { id: true } })
        if (proofs.length !== body.paymentProofAssetIds.length) throw createHttpError(400, '付款凭证不存在或不属于当前结算单')
      }
      if (partner || batch.settlementAccountId) {
        if (!partner || partner.status !== 'active' || !batch.settlementAccountId) throw createHttpError(409, '合作方未启用或结算单未绑定银行结算账户，请重新生成结算单')
        await tx.$queryRaw`SELECT \`id\` FROM \`CooperationSettlementAccount\` WHERE \`id\` = ${batch.settlementAccountId} FOR SHARE`
        const bank = await tx.cooperationSettlementAccount.findFirst({ where: { id: batch.settlementAccountId, partnerId: batch.partyId, status: 'active', accountType: 'bank' } })
        if (!bank?.accountName.trim() || !bank.accountNumber.trim() || !bank.bankName?.trim()) throw createHttpError(409, '银行结算账户无效、已停用或不属于当前合作方')
      }
      if (!partner) {
        const accountId = batch.partyId
        const account = (await tx.$queryRaw<Array<{ id: string; balance: number }>>`SELECT \`id\`, \`balance\` FROM \`Account\` WHERE \`id\` = ${accountId} FOR UPDATE`)[0]
        if (!account) throw createHttpError(409, '收款账号不存在')
        let balance = account.balance
        for (const allocation of payable) {
          const amount = Math.max(0, allocation.amountCents - allocation.adjustmentCents)
          const description = `分润结算单${batch.statementNo}`
          const source = { relatedType: 'commission_allocation', relatedId: allocation.id }
          await creditWalletFunding(tx, {
            accountId, fundingType: FUNDING_TYPES.COMMISSION, amount,
            sourceType: source.relatedType, sourceId: source.relatedId,
            refundable: false, withdrawable: true, description, ...source
          })
          balance += amount
          await createWalletTransaction(tx, { accountId, type: 'INCOME', source: 'commission', status: 'success', amount, balanceAfter: balance, description, ...source })
        }
      }
      const paidAt = new Date()
      await tx.commissionAllocation.updateMany({ where: { settlementBatchId: id, id: { in: payable.map(item => item.id) } }, data: { status: 'settled', settledAt: paidAt } })
      await tx.adminAuditLog.create({ data: { module: 'commission', action: 'commission.settlement_batch.pay', actorId: request.user.sub, targetType: 'commission_settlement_batch', targetId: id, before: { status: batch.status }, after: { status: 'paid', totalCents: payableTotal, settlementMethod: partner ? 'bank_transfer' : 'wallet', settlementAccountId: batch.settlementAccountId, paymentReference: body.paymentReference, paymentProofAssetIds: body.paymentProofAssetIds } } })
      return tx.commissionSettlementBatch.update({ where: { id }, data: { status: 'paid', paymentReference: body.paymentReference, paymentProofAssetIds: body.paymentProofAssetIds as Prisma.InputJsonValue, paidAt }, include: { allocations: true } })
    })
    return success(result)
  })

  app.post('/v1/commission/allocations/:id/approve', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const updated = await app.prisma.commissionAllocation.updateMany({ where: { id, status: 'pending_review', partyRole: { not: 'hosting_owner' } }, data: { status: 'approved' } })
    if (updated.count !== 1) throw createHttpError(409, '分润记录不存在或已处理')
    return success(await app.prisma.commissionAllocation.findUniqueOrThrow({ where: { id } }))
  })

  app.post('/v1/commission/allocations/:id/adjustment-review', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ approved: z.boolean(), reason: z.string().trim().min(5).max(500) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const allocation = await tx.commissionAllocation.findUnique({ where: { id } })
      if (!allocation || allocation.status !== 'adjusted') throw createHttpError(409, '分润记录不是待调整复核状态')
      await tx.commissionAdjustment.updateMany({
        where: { allocationId: id, status: { in: ['pending', 'approved'] } },
        data: { reviewedById: request.user.sub, reviewedAt: new Date(), reason: body.reason, status: body.approved ? 'approved' : 'rejected' }
      })
      await tx.adminAuditLog.create({ data: {
        module: 'commission', action: body.approved ? 'commission.adjustment.approve' : 'commission.adjustment.reject',
        actorId: request.user.sub, targetType: 'commission_allocation', targetId: id, reason: body.reason,
        after: { status: body.approved ? 'approved' : 'adjusted', adjustmentCents: allocation.adjustmentCents } as Prisma.InputJsonValue
      } })
      return tx.commissionAllocation.update({ where: { id }, data: { status: body.approved ? 'approved' : 'adjusted' } })
    })
    return success(result)
  })

  app.post('/v1/commission/allocations/:id/settle', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const result = await app.prisma.$transaction(async tx => {
      // Serialize settlement with other settlements and refund adjustments.
      await tx.$queryRaw`SELECT \`id\` FROM \`CommissionAllocation\` WHERE \`id\` = ${id} FOR UPDATE`
      const allocation = await tx.commissionAllocation.findUnique({ where: { id } })
      if (!allocation || allocation.status !== 'approved') throw createHttpError(409, '分润记录未审核、待调整复核或已结算')
      if (directStoreShare(allocation)) throw createHttpError(409, '直营门店服务分润不得结算入个人钱包')
      if (allocation.partyRole === 'hosting_owner') throw createHttpError(409, '托管车主收益请在托管订单收益中结算')
      if (allocation.partyId === 'platform' || allocation.partyRole === 'platform') throw createHttpError(409, '平台经营分录仅用于内部核算，不能结算入钱包')
      if (allocation.settlementBatchId) throw createHttpError(409, '分润记录已加入结算单，请通过结算单付款')
      const partner = await tx.cooperationPartner.findUnique({ where: { id: allocation.partyId }, select: { id: true } })
      if (partner) throw createHttpError(409, '合作方分润必须通过银行结算单登记付款流水和凭证，不能单条结算入钱包')
      const accountId = allocation.partyId
      const payableCents = Math.max(0, allocation.amountCents - allocation.adjustmentCents)
      if (payableCents <= 0) throw createHttpError(409, '分润可结算金额为零')
      const existing = await tx.walletTransaction.findFirst({ where: { relatedType: 'commission_allocation', relatedId: allocation.id }, select: { id: true } })
      if (existing) return tx.commissionAllocation.findUniqueOrThrow({ where: { id } })
      const account = await tx.account.findUnique({ where: { id: accountId }, select: { id: true, balance: true } })
      if (!account) throw createHttpError(409, '收款账号不存在')
      await creditWalletFunding(tx, { accountId: account.id, fundingType: FUNDING_TYPES.COMMISSION, amount: payableCents, sourceType: 'commission_allocation', sourceId: allocation.id, refundable: false, withdrawable: true, description: '订单分润结算入钱包', relatedType: 'commission_allocation', relatedId: allocation.id })
      const updated = await tx.account.findUniqueOrThrow({ where: { id: account.id }, select: { balance: true } })
      await createWalletTransaction(tx, { accountId: account.id, type: 'INCOME', source: 'commission', status: 'success', amount: payableCents, balanceAfter: updated.balance, description: '订单分润结算入钱包', relatedType: 'commission_allocation', relatedId: allocation.id })
      return tx.commissionAllocation.update({ where: { id }, data: { status: 'settled', settledAt: new Date() } })
    })
    return success(result)
  })
}
