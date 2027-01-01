import { getMallOfficeScope } from './mall-office-access.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { registerMallLeadActions } from '../services/mall-lead-service.js'
import { registerMallAppointmentActions } from '../services/mall-appointment-actions.js'
import { createHttpError } from './admin-helpers.js'
import { persistMultipartUpload, proofMimeTypes } from '../lib/upload-asset.js'

const listingTypes = ['new_stock', 'new_preorder', 'used'] as const
const statuses = ['draft', 'pending_review', 'approved', 'published', 'reserved', 'sold', 'delivered', 'off_shelf'] as const

async function platformOnly(app: FastifyInstance, request: any) {
  const scope = await getMallOfficeScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '商城车源由平台授权人员管理')
}

async function listingScope(app: FastifyInstance, request: any) {
  const scope = await getMallOfficeScope(app, request)
  if (scope.type === 'store') {
    if (!scope.storeId) throw createHttpError(403, '请先配置授权门店')
    const id = request.params?.id
    if (id) {
      const listing = await app.prisma.salesListing.findUnique({ where: { id }, select: { storeId: true } })
      if (!listing || listing.storeId !== scope.storeId) throw createHttpError(403, '不能操作其他门店车源')
    }
    if (request.body?.storeId && request.body.storeId !== scope.storeId) throw createHttpError(403, '不能创建其他门店车源')
  }
  return scope
}

export async function registerAdminMallRoutes(app: FastifyInstance) {
  await registerMallLeadActions(app)
  await registerMallAppointmentActions(app)
  app.get('/v1/mall/leads', { preHandler: [app.authenticate] }, async request => {
    const scope = await getMallOfficeScope(app, request)
    if (scope.type === 'store' && !scope.storeId) throw createHttpError(403, '请先配置授权门店')
    const query = z.object({ status: z.string().trim().min(1).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { ...(query.status ? { status: query.status } : {}), ...(scope.type === 'store' ? { listing: { storeId: scope.storeId! } } : {}) }
    const [items, total] = await Promise.all([app.prisma.salesLead.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.salesLead.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.get('/v1/mall/viewing-appointments', { preHandler: [app.authenticate] }, async request => {
    const scope = await getMallOfficeScope(app, request)
    if (scope.type === 'store' && !scope.storeId) throw createHttpError(403, '请先配置授权门店')
    const query = z.object({ status: z.string().trim().min(1).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { ...(query.status ? { status: query.status } : {}), ...(scope.type === 'store' ? { storeId: scope.storeId! } : {}) }
    const [items, total] = await Promise.all([app.prisma.vehicleViewingAppointment.findMany({ where, orderBy: { startsAt: 'asc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.vehicleViewingAppointment.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.get('/v1/mall/sell-applications', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ status: z.string().trim().min(1).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
    const [items, total] = await Promise.all([app.prisma.vehicleSaleApplication.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.vehicleSaleApplication.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.get('/v1/mall/consignment-mandates', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ status: z.string().trim().min(1).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
    const [items, total] = await Promise.all([app.prisma.consignmentMandate.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.consignmentMandate.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.post('/v1/mall/consignment-mandates', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = z.object({ ownerAccountId: z.string().trim().min(1), vehicleId: z.string().trim().min(1).optional(), storeId: z.string().trim().min(1).optional(), evaluation: z.record(z.string(), z.unknown()).default({}), authorization: z.record(z.string(), z.unknown()).default({}), settlement: z.record(z.string(), z.unknown()).default({}) }).strict().parse(request.body)
    const mandate = await app.prisma.$transaction(async tx => {
      if (!await tx.account.findUnique({ where: { id: body.ownerAccountId }, select: { id: true } })) throw createHttpError(400, '寄售车主账号不存在')
      if (body.storeId && !await tx.store.findUnique({ where: { id: body.storeId }, select: { id: true } })) throw createHttpError(400, '寄售门店不存在')
      if (body.vehicleId) {
        const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, select: { id: true, storeId: true } })
        if (!vehicle) throw createHttpError(400, '寄售车辆不存在')
        if (body.storeId && body.storeId !== vehicle.storeId) throw createHttpError(400, '寄售门店与车辆所在门店不一致')
      }
      const created = await tx.consignmentMandate.create({ data: { ...body, evaluation: body.evaluation as Prisma.InputJsonValue, authorization: {} as Prisma.InputJsonValue, settlement: body.settlement as Prisma.InputJsonValue } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.create', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: created.id, after: { ownerAccountId: created.ownerAccountId, vehicleId: created.vehicleId, storeId: created.storeId } } })
      return created
    })
    return success(mandate)
  })
  app.post('/v1/mall/sell-applications/:id/consignment-mandate', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ storeId: z.string().trim().min(1).optional(), evaluation: z.record(z.string(), z.unknown()).default({}), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const mandate = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`VehicleSaleApplication\` WHERE \`id\` = ${id} FOR UPDATE`
      const application = await tx.vehicleSaleApplication.findUnique({ where: { id } })
      if (!application) throw createHttpError(404, '卖车申请不存在')
      const existing = await tx.consignmentMandate.findUnique({ where: { applicationId: id } })
      if (existing) throw createHttpError(409, '该卖车申请已建立寄售委托')
      if (application.status !== 'submitted') throw createHttpError(409, '当前卖车申请状态不允许建立寄售委托')
      const storeId = body.storeId ?? application.storeId
      if (!storeId) throw createHttpError(400, '请先指定寄售门店')
      const store = await tx.store.findUnique({ where: { id: storeId }, select: { id: true } })
      if (!store) throw createHttpError(400, '寄售门店不存在')
      if (application.vehicleId) {
        const vehicle = await tx.vehicle.findUnique({ where: { id: application.vehicleId }, select: { id: true, storeId: true } })
        if (!vehicle) throw createHttpError(400, '申请车辆不存在')
        if (vehicle.storeId !== storeId) throw createHttpError(400, '寄售门店必须与申请车辆所在门店一致')
      }
      const created = await tx.consignmentMandate.create({ data: { applicationId: id, ownerAccountId: application.accountId, vehicleId: application.vehicleId, storeId, evaluation: body.evaluation as Prisma.InputJsonValue, authorization: {}, settlement: {} } })
      await tx.vehicleSaleApplication.update({ where: { id }, data: { status: 'reviewing' } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.from_sell_application', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: created.id, after: { applicationId: id, reason: body.reason } } })
      return created
    })
    return success(mandate)
  })
  app.get('/v1/mall/consignment-mandates/:id/signed-contracts', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const mandate = await app.prisma.consignmentMandate.findUnique({ where: { id }, select: { ownerAccountId: true, storeId: true } })
    if (!mandate) throw createHttpError(404, '寄售委托不存在')
    if (!mandate.storeId) return success([])
    return success(await app.prisma.electronicContract.findMany({
      where: { businessType: 'consignment', businessId: id, accountId: mandate.ownerAccountId, storeId: mandate.storeId, status: { in: ['signed', 'preserved'] } },
      select: { id: true, title: true, version: true }, orderBy: [{ version: 'desc' }, { id: 'asc' }]
    }))
  })
  app.post('/v1/mall/consignment-mandates/:id/authorization-asset', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const mandate = await app.prisma.consignmentMandate.findUnique({ where: { id }, select: { id: true } })
    if (!mandate) throw createHttpError(404, '寄售委托不存在')
    const uploaded = await persistMultipartUpload(app, request, `mall-consignment-authorization-${id}`, { mediaOnly: false, allowedMimeTypes: proofMimeTypes, maxBytes: 15 * 1024 * 1024, mediaDescriptor: { domain: 'mall', entityId: id, purpose: 'authorization', visibility: 'private' } })
    await app.prisma.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'consignment_mandate', ownerId: id, field: 'authorization', purpose: 'authorization', visibility: 'private' } })
    return success({ assetId: uploaded.id, mimeType: uploaded.mimeType })
  })
  app.post('/v1/mall/consignment-mandates/:id/status', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ status: z.enum(['submitted', 'evaluating', 'pending_authorization', 'authorized', 'vehicle_linked', 'listed', 'sold', 'settlement_pending', 'settled', 'rejected', 'cancelled']), authorization: z.record(z.string(), z.unknown()).optional(), message: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${id} FOR UPDATE`
    const current = await tx.consignmentMandate.findUnique({ where: { id } })
    if (!current) throw createHttpError(404, '寄售委托不存在')
    const allowed: Record<string, string[]> = { submitted: ['evaluating', 'rejected'], evaluating: ['pending_authorization', 'rejected'], pending_authorization: ['authorized', 'rejected'], authorized: ['vehicle_linked', 'cancelled'], vehicle_linked: [], listed: [], sold: ['settlement_pending'], settlement_pending: [], settled: [], rejected: [], cancelled: [] }
    if (!allowed[current.status]?.includes(body.status)) throw createHttpError(409, '寄售委托不允许执行该状态变更')
      let authorization: Prisma.InputJsonValue | undefined
      if (body.status === 'authorized') {
        const electronic = z.object({ method: z.literal('electronic_contract'), signedContractId: z.string().trim().min(1), validUntil: z.coerce.date(), scope: z.string().trim().min(1).max(300) }).strict().safeParse(body.authorization)
        if (electronic.success) {
          if (electronic.data.validUntil <= new Date()) throw createHttpError(400, '授权协议已过期')
          const contract = await tx.electronicContract.findUnique({ where: { id: electronic.data.signedContractId } })
          if (!contract || contract.businessType !== 'consignment' || contract.businessId !== id || contract.accountId !== current.ownerAccountId || contract.storeId !== current.storeId || !['signed', 'preserved'].includes(contract.status)) throw createHttpError(409, '寄售协议尚未签署或不属于当前委托')
          if (contract.createdBy === request.user.sub) throw createHttpError(403, '授权协议经办人与复核人必须分离')
          authorization = { ...electronic.data, validUntil: electronic.data.validUntil.toISOString(), reviewedById: request.user.sub, reviewedAt: new Date().toISOString() }
        } else {
        const parsed = z.object({ method: z.literal('manual_document'), reference: z.string().trim().min(3).max(120), evidenceAssetId: z.string().trim().min(1), validUntil: z.coerce.date(), scope: z.string().trim().min(1).max(300) }).strict().safeParse(body.authorization)
        if (!parsed.success) throw createHttpError(400, '授权需提供已核对的委托凭证、授权范围和有效期')
        if (parsed.data.validUntil <= new Date()) throw createHttpError(400, '授权凭证已过期')
        const evidence = await tx.fileAsset.findFirst({ where: { id: parsed.data.evidenceAssetId, kind: `mall-consignment-authorization-${id}`, uploadedBy: request.user.sub }, select: { id: true, mimeType: true } })
        if (!evidence) throw createHttpError(403, '授权凭证不存在、未受控或不属于当前委托')
        authorization = { ...parsed.data, validUntil: parsed.data.validUntil.toISOString(), reviewedById: request.user.sub, reviewedAt: new Date().toISOString() }
        }
      } else if (body.authorization) throw createHttpError(400, '授权凭证只能在授权复核时登记')
      if (body.status === 'vehicle_linked' && (!current.vehicleId || !await tx.vehicle.findUnique({ where: { id: current.vehicleId }, select: { id: true } }))) throw createHttpError(409, '请先关联真实车辆档案')
      const result = await tx.consignmentMandate.update({ where: { id }, data: { status: body.status, ...(authorization ? { authorization } : {}) } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.status.change', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: id, reason: body.message, before: { status: current.status }, after: { status: body.status } } })
      return result
    })
    return success(updated)
  })
  app.post('/v1/mall/consignment-mandates/:id/assessment', { preHandler: [app.authenticate] }, async request => {
    await getMallOfficeScope(app, request, 'mall.consignments.manage')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ mileage: z.number().int().nonnegative().optional(), conditionGrade: z.string().trim().min(1).max(40), estimatedValueCents: z.number().int().positive().optional(), findings: z.string().trim().min(1).max(1000), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${id} FOR UPDATE`
      const mandate = await tx.consignmentMandate.findUnique({ where: { id }, select: { id: true, status: true, evaluation: true } })
      if (!mandate) throw createHttpError(404, '寄售委托不存在')
      if (!['submitted', 'evaluating'].includes(mandate.status)) throw createHttpError(409, '当前委托状态不允许更新评估')
      const evaluation = { ...(mandate.evaluation as Record<string, unknown>), mileage: body.mileage ?? null, conditionGrade: body.conditionGrade, estimatedValueCents: body.estimatedValueCents ?? null, findings: body.findings, assessedById: request.user.sub, assessedAt: new Date().toISOString(), reason: body.reason }
      const result = await tx.consignmentMandate.update({ where: { id }, data: { status: 'evaluating', evaluation: evaluation as Prisma.InputJsonValue } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.assessment.update', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: id, reason: body.reason, after: evaluation as Prisma.InputJsonValue } })
      return result
    })
    return success(updated)
  })
  app.post('/v1/mall/consignment-mandates/:id/settlement', { preHandler: [app.authenticate] }, async request => {
    await getMallOfficeScope(app, request, 'mall.settlements.submit')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reason: z.string().trim().min(1).max(300), commissionCents: z.number().int().nonnegative().optional(), commissionPercentBps: z.number().int().min(0).max(10000).optional(), expenseCents: z.number().int().nonnegative().default(0), minimumOwnerCents: z.number().int().nonnegative().optional() }).strict().parse(request.body)
    if (body.commissionCents !== undefined && body.commissionPercentBps !== undefined) throw createHttpError(400, '固定佣金与比例佣金只能选择一种')
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${id} FOR UPDATE`
      const mandate = await tx.consignmentMandate.findUnique({ where: { id } })
      if (!mandate || !['sold', 'settlement_pending'].includes(mandate.status)) throw createHttpError(409, '寄售委托尚未达到可结算状态')
      const currentSettlement = mandate.settlement as Record<string, unknown> | null
      if (['pending_review', 'approved', 'paid_recorded'].includes(String(currentSettlement?.status))) throw createHttpError(409, '已有待复核、已批准或已付款结算，不可覆盖；复核拒绝后才能重新申请')
      const order = await tx.salesTransactionOrder.findFirst({ where: { consignmentMandateId: id, status: { in: ['delivered', 'completed'] } }, orderBy: { updatedAt: 'desc' }, select: { id: true, orderNo: true, totalAmountCents: true, paidAmountCents: true, refundedAmountCents: true } })
      if (!order) throw createHttpError(409, '寄售委托尚未找到已交付销售订单')
      const grossCents = order.paidAmountCents - order.refundedAmountCents
      const commissionCents = body.commissionCents ?? Math.floor(grossCents * (body.commissionPercentBps ?? 0) / 10000)
      const ownerCents = grossCents - commissionCents - body.expenseCents
      if (ownerCents < 0 || (body.minimumOwnerCents !== undefined && ownerCents < body.minimumOwnerCents)) throw createHttpError(400, '结算后车主应得金额不满足约定')
      const previous = await tx.consignmentSettlementRevision.findFirst({ where: { mandateId: id }, orderBy: { version: 'desc' }, select: { version: true } })
      const settlement = { version: (previous?.version ?? 0) + 1, status: 'pending_review', orderId: order.id, orderNo: order.orderNo, grossCents, commissionCents, commissionPercentBps: body.commissionPercentBps ?? null, expenseCents: body.expenseCents, ownerCents, minimumOwnerCents: body.minimumOwnerCents ?? null, calculatedById: request.user.sub, calculatedAt: new Date().toISOString(), reason: body.reason }
      await tx.consignmentSettlementRevision.create({ data: { mandateId: id, version: settlement.version, status: settlement.status, snapshot: settlement as Prisma.InputJsonValue, createdById: request.user.sub } })
      const updated = await tx.consignmentMandate.update({ where: { id }, data: { status: 'settlement_pending', settlement: settlement as Prisma.InputJsonValue } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.settlement.submit', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: id, reason: body.reason, after: settlement } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/mall/consignment-mandates/:id/settlement/review', { preHandler: [app.authenticate] }, async request => {
    await getMallOfficeScope(app, request, 'mall.settlements.review')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive(), approved: z.boolean(), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${id} FOR UPDATE`
      const mandate = await tx.consignmentMandate.findUnique({ where: { id } })
      const settlement = mandate?.settlement as Record<string, unknown> | undefined
      if (!mandate || mandate.status !== 'settlement_pending' || settlement?.status !== 'pending_review') throw createHttpError(409, '寄售结算不存在或已复核')
      if (settlement.version !== body.expectedVersion) throw createHttpError(409, '结算版本已更新，请刷新并核对金额')
      if (settlement.calculatedById === request.user.sub) throw createHttpError(403, '结算申请人与复核人必须不同')
      const next = { ...settlement, status: body.approved ? 'approved' : 'rejected', reviewedById: request.user.sub, reviewedAt: new Date().toISOString(), reviewReason: body.reason }
      await tx.consignmentSettlementRevision.update({ where: { mandateId_version: { mandateId: id, version: Number(settlement.version) } }, data: { status: next.status, snapshot: next as Prisma.InputJsonValue, reviewedById: request.user.sub } })
      const result = await tx.consignmentMandate.update({ where: { id }, data: { settlement: next as Prisma.InputJsonValue } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.settlement.review', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: id, reason: body.reason, after: { status: next.status } } })
      return result
    })
    return success(updated)
  })
  app.post('/v1/mall/consignment-mandates/:id/settlement/payment-evidence/upload', { preHandler: [app.authenticate] }, async request => {
    await getMallOfficeScope(app, request, 'mall.settlements.payment-record')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const mandate = await app.prisma.consignmentMandate.findUnique({ where: { id }, select: { status: true, settlement: true } })
    const settlement = z.object({ status: z.literal('approved'), version: z.number().int().positive() }).safeParse(mandate?.settlement)
    if (mandate?.status !== 'settlement_pending' || !settlement.success) throw createHttpError(409, '寄售结算尚未复核通过')
    const uploaded = await persistMultipartUpload(app, request, `mall-consignment-settlement-${id}`, { mediaOnly: true, maxBytes: 10 * 1024 * 1024, mediaDescriptor: { domain: 'mall', entityId: id, purpose: 'settlement', visibility: 'private' } })
    await app.prisma.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'consignment_mandate', ownerId: id, field: `settlement:${settlement.data.version}`, purpose: 'settlement', visibility: 'private' } })
    return success({ assetId: uploaded.id, mimeType: uploaded.mimeType })
  })
  app.post('/v1/mall/consignment-mandates/:id/settlement/payment-record', { preHandler: [app.authenticate] }, async request => {
    await getMallOfficeScope(app, request, 'mall.settlements.payment-record')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive(), paymentReference: z.string().trim().min(3).max(120), paymentProofAssetId: z.string().trim().min(1), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${id} FOR UPDATE`
      const mandate = await tx.consignmentMandate.findUnique({ where: { id } })
      const settlement = mandate?.settlement as Record<string, unknown> | undefined
      if (!mandate || mandate.status !== 'settlement_pending' || settlement?.status !== 'approved') throw createHttpError(409, '寄售结算尚未复核通过或已登记付款')
      if (settlement.version !== body.expectedVersion) throw createHttpError(409, '结算版本已更新，请刷新并核对金额')
      if (settlement.reviewedById === request.user.sub) throw createHttpError(403, '结算复核人与付款登记人必须不同')
      const asset = await tx.fileAsset.findFirst({
        where: {
          id: body.paymentProofAssetId,
          kind: `mall-consignment-settlement-${id}`,
          uploadedBy: request.user.sub,
          references: { some: { ownerType: 'consignment_mandate', ownerId: id, field: `settlement:${body.expectedVersion}`, purpose: 'settlement', visibility: 'private' } }
        },
        select: { id: true }
      })
      if (!asset) throw createHttpError(403, '请上传与当前结算版本对应的付款凭证')
      const next = { ...settlement, status: 'paid_recorded', paymentReference: body.paymentReference, paymentProofAssetId: asset.id, paidRecordedById: request.user.sub, paidRecordedAt: new Date().toISOString(), paymentReason: body.reason }
      await tx.consignmentSettlementRevision.update({ where: { mandateId_version: { mandateId: id, version: Number(settlement.version) } }, data: { status: next.status, snapshot: next as Prisma.InputJsonValue, paidRecordedById: request.user.sub } })
      const result = await tx.consignmentMandate.update({ where: { id }, data: { status: 'settled', settlement: next as Prisma.InputJsonValue } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.settlement.payment_record', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: id, reason: body.reason, after: { status: 'settled', paymentReference: body.paymentReference } } })
      return result
    })
    return success(updated)
  })
  app.get('/v1/mall/listings', { preHandler: [app.authenticate] }, async request => {
    const scope = await listingScope(app, request)
    const query = z.object({ status: z.enum(statuses).optional(), listingType: z.enum(listingTypes).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { ...(query.status ? { status: query.status } : {}), ...(query.listingType ? { listingType: query.listingType } : {}), ...(scope.type === 'store' ? { storeId: scope.storeId! } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.salesListing.findMany({ where, include: {
        currentQuote: true,
        pendingRevision: { include: { quote: { select: { version: true, amountCents: true, depositCents: true, validUntil: true } } } },
        publishedRevision: true
      }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.salesListing.count({ where })
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/mall/listings/options', { preHandler: [app.authenticate] }, async request => {
    const scope = await getMallOfficeScope(app, request, 'mall.listings.edit')
    const { kind, keyword, page } = z.object({
      kind: z.enum(['vehicle', 'profile']), keyword: z.string().trim().max(80).default(''),
      page: z.coerce.number().int().min(1).max(10000).default(1)
    }).parse(request.query)
    const pagination = { skip: (page - 1) * 20, take: 21 }
    if (kind === 'profile') {
      const rows = await app.prisma.brandModelProfile.findMany({
        ...pagination, where: { status: 'active', OR: [{ brand: { contains: keyword } }, { model: { contains: keyword } }] },
        orderBy: [{ brand: 'asc' }, { model: 'asc' }, { id: 'asc' }], select: { id: true, brand: true, model: true }
      })
      return success({ items: rows.slice(0, 20).map(row => ({ id: row.id, label: row.brand + ' ' + row.model })), hasMore: rows.length > 20 })
    }
    const rows = await app.prisma.vehicle.findMany({
      ...pagination, where: { ...(scope.type === 'store' ? { storeId: scope.storeId! } : {}), status: { not: 'retired' },
        OR: [{ name: { contains: keyword } }, { licensePlate: { contains: keyword } }] },
      orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true, licensePlate: true, store: { select: { name: true } } }
    })
    return success({ items: rows.slice(0, 20).map(row => ({ id: row.id, label: [row.name, row.licensePlate, row.store.name].filter(Boolean).join(' · ') })), hasMore: rows.length > 20 })
  })

  app.post('/v1/mall/listings', { preHandler: [app.authenticate] }, async request => {
    const scope = await listingScope(app, request)
    const body = z.object({ listingType: z.enum(listingTypes), title: z.string().trim().min(1).max(120), brandModelProfileId: z.string().trim().min(1).optional(), vehicleId: z.string().trim().min(1).optional(), storeId: z.string().trim().min(1).optional(), sourceType: z.enum(['owned', 'consignment']).default('owned'), consignmentMandateId: z.string().trim().min(1).optional(), media: z.array(z.string().trim().min(1)).max(30).default([]), publicSnapshot: z.record(z.string(), z.unknown()).default({}), quoteAmountCents: z.number().int().positive().optional(), depositCents: z.number().int().nonnegative().optional() }).strict().parse(request.body)
    if (body.listingType === 'new_stock' || body.listingType === 'used') { if (!body.vehicleId) throw createHttpError(400, '现车或二手车上架必须关联已有车辆') }
    if (body.listingType === 'new_preorder' && body.vehicleId) throw createHttpError(400, '车型预售不能填写虚构或未确认车辆')
    if (scope.type === 'store') body.storeId = scope.storeId!
    const listing = await app.prisma.$transaction(async tx => {
      if (body.brandModelProfileId) {
        await tx.$queryRaw`SELECT \`id\` FROM \`BrandModelProfile\` WHERE \`id\` = ${body.brandModelProfileId} FOR SHARE`
      }
      if (body.listingType === 'new_preorder' && !body.brandModelProfileId) throw createHttpError(400, '车型预售必须选择已有车型资料')
      if (body.brandModelProfileId && !await tx.brandModelProfile.findUnique({ where: { id: body.brandModelProfileId } })) throw createHttpError(400, '车型资料不存在')
      if (body.vehicleId) {
        const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, select: { storeId: true } })
        if (!vehicle) throw createHttpError(400, '车辆不存在，请先完成真实车辆入库')
        if (body.storeId && body.storeId !== vehicle.storeId) throw createHttpError(scope.type === 'store' ? 403 : 400, '车辆与上架门店不一致')
        body.storeId = vehicle.storeId
      }
      if (body.storeId && !await tx.store.findUnique({ where: { id: body.storeId } })) throw createHttpError(400, '门店不存在')
      if (body.sourceType === 'consignment') {
        if (body.listingType !== 'used' || !body.consignmentMandateId) throw createHttpError(400, '寄售来源必须是二手车并关联授权委托')
        await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${body.consignmentMandateId} FOR UPDATE`
        const mandate = await tx.consignmentMandate.findUnique({ where: { id: body.consignmentMandateId } })
        if (!mandate || mandate.status !== 'vehicle_linked') throw createHttpError(409, '寄售委托未完成授权及车辆建档')
        if (mandate.vehicleId !== body.vehicleId || mandate.storeId !== (body.storeId ?? null)) throw createHttpError(400, '寄售车源车辆或门店与委托不一致')
        const authorization = mandate.authorization as Record<string, unknown>
        if (typeof authorization.validUntil !== 'string' || !Number.isFinite(Date.parse(authorization.validUntil)) || Date.parse(authorization.validUntil) <= Date.now() || !authorization.reviewedById) throw createHttpError(409, '寄售授权无效或已过期')
        if (await tx.salesListing.findFirst({ where: { consignmentMandateId: mandate.id, status: { notIn: ['off_shelf', 'delivered'] } }, select: { id: true } })) throw createHttpError(409, '该委托已有有效车源资料')
      } else if (body.consignmentMandateId) throw createHttpError(400, '普通车源不能关联寄售委托')
      const created = await tx.salesListing.create({ data: { listingType: body.listingType, title: body.title, brandModelProfileId: body.brandModelProfileId, vehicleId: body.vehicleId, storeId: body.storeId, sourceType: body.sourceType, consignmentMandateId: body.consignmentMandateId, media: body.media as Prisma.InputJsonValue, publicSnapshot: body.publicSnapshot as Prisma.InputJsonValue, createdById: request.user.sub } })
      if (!body.quoteAmountCents) return created
      const quote = await tx.salesListingQuote.create({ data: { listingId: created.id, version: 1, amountCents: body.quoteAmountCents, depositCents: body.depositCents, snapshot: { amountCents: body.quoteAmountCents, depositCents: body.depositCents ?? null }, createdById: request.user.sub } })
      return tx.salesListing.update({ where: { id: created.id }, data: { currentQuoteId: quote.id } })
    })
    return success(listing)
  })

  app.post('/v1/mall/listings/:id/status', { preHandler: [app.authenticate] }, async request => {
    await listingScope(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ status: z.enum(statuses), message: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${id} FOR UPDATE`
    const item = await tx.salesListing.findUnique({ where: { id }, include: { currentQuote: true } })
    if (!item) throw createHttpError(404, '商城车源不存在')
    await getMallOfficeScope(app, request, body.status === 'approved' || (item.status === 'pending_review' && body.status === 'draft') ? 'mall.listings.review' : ['published', 'off_shelf'].includes(body.status) ? 'mall.listings.publish' : 'mall.listings.edit')
    const allowed: Record<string, string[]> = { draft: ['pending_review'], pending_review: ['approved', 'draft'], approved: ['published', 'draft'], published: ['off_shelf'], reserved: [], sold: [], delivered: [], off_shelf: ['pending_review'] }
    if (!allowed[item.status]?.includes(body.status)) throw createHttpError(409, '商城车源不允许执行该状态变更')
    if (body.status === 'approved' && item.createdById === request.user.sub) throw createHttpError(403, '车源提交人与审核人必须不同')
    if (item.vehicleId && ['pending_review', 'approved', 'published', 'reserved'].includes(body.status)) {
      const competing = await tx.salesListing.findFirst({ where: { vehicleId: item.vehicleId, id: { not: id }, status: { in: ['pending_review', 'approved', 'published', 'reserved'] } }, select: { id: true } })
      if (competing) throw createHttpError(409, '该车辆已有有效上架资料，请先撤回原车源')
    }
    if (body.status === 'published') {
      if (item.sourceType === 'consignment') {
        if (!item.consignmentMandateId) throw createHttpError(409, '寄售车源缺少授权委托')
        await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${item.consignmentMandateId} FOR UPDATE`
        const mandate = await tx.consignmentMandate.findUnique({ where: { id: item.consignmentMandateId } })
        if (!mandate || !['vehicle_linked', 'listed'].includes(mandate.status) || mandate.vehicleId !== item.vehicleId || mandate.storeId !== item.storeId) throw createHttpError(409, '寄售委托状态或车辆门店关系已变化')
        const authorization = mandate.authorization as Record<string, unknown>
        if (!authorization.reviewedById || typeof authorization.validUntil !== 'string' || !Number.isFinite(Date.parse(authorization.validUntil)) || Date.parse(authorization.validUntil) <= Date.now()) throw createHttpError(409, '寄售授权无效或已过期，请重新复核')
        await tx.consignmentMandate.update({ where: { id: mandate.id }, data: { status: 'listed' } })
      }
      if (!item.currentQuote || item.currentQuote.amountCents <= 0) throw createHttpError(409, '请先维护有效报价后再上架')
      if (item.currentQuote.validUntil && item.currentQuote.validUntil <= new Date()) throw createHttpError(409, '报价已过期，请更新报价')
      await tx.salesListingQuote.update({ where: { id: item.currentQuote.id }, data: { status: 'published' } })
    }
    const result = await tx.salesListing.update({ where: { id }, data: { status: body.status } })
    await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.listing.status.change', actorId: request.user.sub, targetType: 'sales_listing', targetId: id, reason: body.message, before: { status: item.status }, after: { status: body.status } } })
    return result
    }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '该车辆已有有效上架资料，请刷新后重试')
      throw error
    })
    return success(updated)
  })
  app.post('/v1/mall/listings/:id/revisions', { preHandler: [app.authenticate] }, async request => {
    await listingScope(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ title: z.string().trim().min(1).max(120), media: z.array(z.string().trim().min(1)).max(30).optional(), publicSnapshot: z.record(z.string(), z.unknown()).optional(), quoteId: z.string().trim().min(1).optional(), newQuote: z.object({ amountCents: z.number().int().positive().max(2147483647), depositCents: z.number().int().nonnegative() }).strict().optional(), expectedVersion: z.coerce.date(), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const revision = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${id} FOR UPDATE`
      const listing = await tx.salesListing.findUnique({ where: { id }, include: { currentQuote: true } })
      if (!listing) throw createHttpError(404, '商城车源不存在')
      if (listing.updatedAt.getTime() !== body.expectedVersion.getTime()) throw createHttpError(409, '车源已被其他人员修改，请刷新后重试')
      if (!['draft', 'off_shelf', 'published'].includes(listing.status)) throw createHttpError(409, '当前车源不允许修改展示版本')
      if (listing.pendingRevisionId) throw createHttpError(409, '请先处理当前待发布版本')
      let quote = body.quoteId ? await tx.salesListingQuote.findUnique({ where: { id: body.quoteId } }) : listing.currentQuote
      if (body.newQuote) {
        const { amountCents, depositCents } = body.newQuote
        if (body.quoteId || depositCents > amountCents) throw createHttpError(400, '请核对报价及定金')
        const latestQuote = await tx.salesListingQuote.findFirst({ where: { listingId: id }, orderBy: { version: 'desc' }, select: { version: true } })
        quote = await tx.salesListingQuote.create({ data: {
          listingId: id, version: (latestQuote?.version ?? 0) + 1, amountCents, depositCents,
          snapshot: { amountCents, depositCents, validUntil: null }, createdById: request.user.sub
        } })
        await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.quote.create', actorId: request.user.sub, targetType: 'sales_listing', targetId: id, reason: body.reason, after: { quoteId: quote.id, version: quote.version, amountCents } } })
      }
      if (!quote || quote.listingId !== id) throw createHttpError(409, '报价不存在或不属于该车源')
      const latest = await tx.salesListingRevision.findFirst({ where: { listingId: id }, orderBy: { version: 'desc' }, select: { version: true } })
      const created = await tx.salesListingRevision.create({ data: { listingId: id, version: (latest?.version ?? 0) + 1, title: body.title, media: (body.media ?? listing.media) as Prisma.InputJsonValue, publicSnapshot: (body.publicSnapshot ?? listing.publicSnapshot) as Prisma.InputJsonValue, quoteId: quote.id, createdById: request.user.sub } })
      await tx.salesListing.update({ where: { id }, data: { pendingRevisionId: created.id } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.listing.revision.create', actorId: request.user.sub, targetType: 'sales_listing', targetId: id, reason: body.reason, after: { revisionId: created.id, version: created.version } } })
      return created
    })
    return success(revision)
  })
  app.post('/v1/mall/listings/:id/revisions/:revisionId/review', { preHandler: [app.authenticate] }, async request => {
    await listingScope(app, request)
    const params = z.object({ id: z.string().min(1), revisionId: z.string().min(1) }).parse(request.params)
    const body = z.object({ decision: z.enum(['approved', 'rejected']), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const revision = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${params.id} FOR UPDATE`
      const current = await tx.salesListingRevision.findUnique({ where: { id: params.revisionId } })
      if (!current || current.listingId !== params.id || current.status !== 'pending_review') throw createHttpError(409, '展示资料版本不存在或已处理')
      if (current.createdById === request.user.sub) throw createHttpError(403, '展示资料提交人与审核人必须不同')
      const listing = await tx.salesListing.findUnique({ where: { id: params.id } })
      if (listing?.pendingRevisionId !== current.id) throw createHttpError(409, '该版本已不属于当前审核任务')
      const updated = await tx.salesListingRevision.update({ where: { id: current.id }, data: { status: body.decision, reviewedById: request.user.sub, reviewReason: body.reason, reviewedAt: new Date() } })
      if (body.decision === 'rejected') await tx.salesListing.update({ where: { id: params.id }, data: { pendingRevisionId: null } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.listing.revision.review', actorId: request.user.sub, targetType: 'sales_listing', targetId: params.id, reason: body.reason, after: { revisionId: current.id, status: body.decision } } })
      return updated
    })
    return success(revision)
  })
  app.post('/v1/mall/listings/:id/publish', { preHandler: [app.authenticate] }, async request => {
    await listingScope(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ revisionId: z.string().min(1), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${id} FOR UPDATE`
      const listing = await tx.salesListing.findUnique({ where: { id } })
      const revision = await tx.salesListingRevision.findUnique({ where: { id: body.revisionId }, include: { quote: true } })
      if (!listing || !revision || revision.listingId !== id || revision.status !== 'approved') throw createHttpError(409, '只有已审核通过的展示版本可以发布')
      if (!['draft', 'off_shelf', 'published'].includes(listing.status) || listing.pendingRevisionId !== revision.id) throw createHttpError(409, '车源已锁定、成交或该版本已过时，不能重新发布')
      if (revision.quote.listingId !== id || revision.quote.amountCents <= 0 || (revision.quote.validUntil && revision.quote.validUntil <= new Date())) throw createHttpError(409, '报价无效或已过期')
      if (listing.sourceType === 'consignment') {
        if (!listing.consignmentMandateId) throw createHttpError(409, '寄售车源缺少授权委托')
        await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${listing.consignmentMandateId} FOR UPDATE`
        const mandate = await tx.consignmentMandate.findUnique({ where: { id: listing.consignmentMandateId } })
        const authorization = mandate?.authorization as Record<string, unknown> | undefined
        if (!mandate || !['vehicle_linked', 'listed'].includes(mandate.status) || mandate.vehicleId !== listing.vehicleId || mandate.storeId !== listing.storeId || !authorization?.reviewedById || typeof authorization.validUntil !== 'string' || !Number.isFinite(Date.parse(authorization.validUntil)) || Date.parse(authorization.validUntil) <= Date.now()) throw createHttpError(409, '寄售授权或车辆门店关系无效')
        await tx.consignmentMandate.update({ where: { id: mandate.id }, data: { status: 'listed' } })
      }
      await tx.salesListingQuote.update({ where: { id: revision.quoteId }, data: { status: 'published' } })
      await tx.salesListingRevision.update({ where: { id: revision.id }, data: { status: 'published' } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.listing.revision.publish', actorId: request.user.sub, targetType: 'sales_listing', targetId: id, reason: body.reason, before: { revisionId: listing.publishedRevisionId }, after: { revisionId: revision.id } } })
      return tx.salesListing.update({ where: { id }, data: { title: revision.title, media: revision.media as Prisma.InputJsonValue, publicSnapshot: revision.publicSnapshot as Prisma.InputJsonValue, currentQuoteId: revision.quoteId, publishedRevisionId: revision.id, pendingRevisionId: null, status: 'published' } })
    })
    return success(result)
  })
  app.patch('/v1/mall/listings/:id', { preHandler: [app.authenticate] }, async request => {
    await listingScope(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ title: z.string().trim().min(1).max(120).optional(), media: z.array(z.string().trim().min(1)).max(30).optional(), publicSnapshot: z.record(z.string(), z.unknown()).optional(), updatedAt: z.coerce.date(), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${id} FOR UPDATE`
      const current = await tx.salesListing.findUnique({ where: { id } })
      if (!current) throw createHttpError(404, '商城车源不存在')
      if (!['draft', 'off_shelf'].includes(current.status)) throw createHttpError(409, '请先下架车源再编辑资料，已锁定或成交资料不能修改')
      if (current.updatedAt.getTime() !== body.updatedAt.getTime()) throw createHttpError(409, '车源已被其他人员修改，请刷新后重试')
      const updated = await tx.salesListing.update({ where: { id }, data: { title: body.title, media: body.media as Prisma.InputJsonValue | undefined, publicSnapshot: body.publicSnapshot as Prisma.InputJsonValue | undefined, status: 'draft' } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.listing.edit', actorId: request.user.sub, targetType: 'sales_listing', targetId: id, reason: body.reason, before: { status: current.status, title: current.title }, after: { status: updated.status, title: updated.title } } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/mall/listings/:id/quotes', { preHandler: [app.authenticate] }, async request => {
    await listingScope(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ amountCents: z.number().int().positive().max(2147483647), depositCents: z.number().int().nonnegative().optional(), validUntil: z.coerce.date().optional(), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    if ((body.depositCents ?? 0) > body.amountCents) throw createHttpError(400, '定金不能超过报价')
    if (body.validUntil && body.validUntil <= new Date()) throw createHttpError(400, '报价有效期必须晚于当前时间')
    const quote = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${id} FOR UPDATE`
      const listing = await tx.salesListing.findUnique({ where: { id } })
      if (!listing) throw createHttpError(404, '商城车源不存在')
      if (!['draft', 'off_shelf', 'published'].includes(listing.status)) throw createHttpError(409, '已锁定或成交车源不能修改报价')
      const latest = await tx.salesListingQuote.findFirst({ where: { listingId: id }, orderBy: { version: 'desc' }, select: { version: true } })
      const created = await tx.salesListingQuote.create({ data: { listingId: id, version: (latest?.version ?? 0) + 1, amountCents: body.amountCents, depositCents: body.depositCents, validUntil: body.validUntil, snapshot: { amountCents: body.amountCents, depositCents: body.depositCents ?? null, validUntil: body.validUntil?.toISOString() ?? null }, createdById: request.user.sub } })
      const updatedListing = listing.status === 'published' ? listing : await tx.salesListing.update({ where: { id }, data: { currentQuoteId: created.id, status: 'draft' } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.quote.create', actorId: request.user.sub, targetType: 'sales_listing', targetId: id, reason: body.reason, after: { quoteId: created.id, version: created.version, amountCents: created.amountCents } } })
      return { ...created, listingUpdatedAt: updatedListing.updatedAt }
    })
    return success(quote)
  })
}
