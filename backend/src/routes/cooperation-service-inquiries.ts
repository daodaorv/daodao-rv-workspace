import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { resolveOssConfig } from '../services/oss-config-service.js'
import { capabilityCoversStores } from '../services/cooperation-service-capabilities.js'
import { requireActiveCooperationPartner } from '../services/cooperation-partner-identity-service.js'
import { ensureUnifiedServiceWorkOrder } from '../services/service-work-order-service.js'

const serviceTypes = ['repair', 'maintenance', 'campsite', 'tour'] as const
const createSchema = z.object({
  businessType: z.enum(['service', 'campsite', 'tour']),
  serviceType: z.enum(serviceTypes),
  serviceName: z.string().trim().min(2).max(160),
  storeIds: z.array(z.string().trim().min(1)).min(1).max(200).refine(ids => new Set(ids).size === ids.length),
  partnerIds: z.array(z.string().trim().min(1)).min(1).max(100).refine(ids => new Set(ids).size === ids.length),
  requirement: z.object({ description: z.string().trim().min(2).max(5000), serviceCatalogItemId: z.string().trim().min(1).optional(), supplierProductId: z.string().trim().min(1).optional() }).catchall(z.unknown()),
  responseDueAt: z.string().datetime({ offset: true }).optional(),
}).strict().refine(body => body.businessType === (['repair', 'maintenance'].includes(body.serviceType) ? 'service' : body.serviceType), '服务项目与采购业务类型不一致')
const replySchema = z.object({
  priceCents: z.number().int().nonnegative().max(2147483647),
  pricingUnit: z.enum(['fixed', 'per_service', 'per_day', 'per_hour', 'per_item', 'per_person', 'per_group']).default('fixed'),
  note: z.string().trim().max(5000).default(''),
}).strict()
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['published', 'awarded', 'cancelled']).optional(),
  storeId: z.string().trim().min(1).optional(),
  sourceNo: z.string().trim().min(1).max(120).optional(),
}).strict()
const paramsSchema = z.object({ id: z.string().min(1) })

function requireEnabled() {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
}
async function requirePlatform(app: FastifyInstance, request: FastifyRequest) {
  requireEnabled()
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '供应商采购询价由平台授权人员管理')
}
async function requirePartner(app: FastifyInstance, request: FastifyRequest) {
  requireEnabled()
  return requireActiveCooperationPartner(app.prisma, request.user.sub)
}

// Every recipient must cover the requested stores and have a live matching supply capability.
async function findEligiblePartners(db: Prisma.TransactionClient, partnerIds: string[] | null, serviceType: string, storeIds: string[]) {
  const now = new Date()
  const partners = await db.cooperationPartner.findMany({ where: { ...(partnerIds ? { id: { in: partnerIds } } : {}), status: 'active' }, include: {
    stores: true,
    serviceCapabilities: { where: { status: 'active', AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: now } }] }, { OR: [{ validTo: null }, { validTo: { gte: now } }] }], serviceCatalogItem: { serviceCode: serviceType, status: 'active' } } },
    supplierProducts: { where: { status: 'active', businessType: serviceType, AND: [{ OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] }, { OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }] } },
  } })
  return partners.filter(partner => {
    if (partner.storeScopeMode !== 'all_stores' && storeIds.some(id => !partner.stores.some(store => store.storeId === id))) return false
    if (serviceType === 'campsite' || serviceType === 'tour') return partner.supplierProducts.length > 0
    return partner.serviceCapabilities.some(capability => capabilityCoversStores(capability, storeIds))
  })
}
async function requireEligiblePartners(db: Prisma.TransactionClient, partnerIds: string[], serviceType: string, storeIds: string[]) {
  const eligible = await findEligiblePartners(db, partnerIds, serviceType, storeIds)
  if (eligible.length !== partnerIds.length) throw createHttpError(400, '供应商已停用、未开通对应服务能力或不覆盖询价门店')
}

export async function registerAdminCooperationInquiryRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/service-inquiries/options', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const query = z.object({ serviceType: z.enum(serviceTypes), storeIds: z.string().min(1).max(15000).transform(value => value.split(',')).refine(ids => ids.length <= 200 && ids.every(Boolean) && new Set(ids).size === ids.length) }).strict().parse(request.query)
    if (await app.prisma.store.count({ where: { id: { in: query.storeIds } } }) !== query.storeIds.length) throw createHttpError(400, '询价门店不存在')
    const partners = await findEligiblePartners(app.prisma, null, query.serviceType, query.storeIds)
    const products = partners.flatMap(partner => partner.supplierProducts.map(product => ({ id: product.id, partnerId: partner.id, code: product.code, name: product.name, businessType: product.businessType })))
    return success({ partners: partners.map(partner => ({ id: partner.id, name: partner.name, partnerNo: partner.partnerNo })), products })
  })
  app.get('/v1/cooperation/service-inquiries', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const query = listSchema.parse(request.query)
    const where: Prisma.CooperationServiceInquiryWhereInput = { ...(query.status ? { status: query.status } : {}), ...(query.storeId ? { storeIds: { array_contains: [query.storeId] } } : {}), ...(query.sourceNo ? await insensitiveWhere(app.prisma, 'CooperationServiceInquiry', ['inquiryNo'], query.sourceNo) : {}) }
    const [items, total] = await Promise.all([
      app.prisma.cooperationServiceInquiry.findMany({ where, skip: (query.page - 1) * query.pageSize, take: query.pageSize, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { responses: { include: { partner: { select: { id: true, name: true, partnerNo: true } } }, orderBy: { createdAt: 'asc' } } } }),
      app.prisma.cooperationServiceInquiry.count({ where }),
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/cooperation/service-inquiries', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const body = createSchema.parse(request.body)
    if (body.responseDueAt && Date.parse(body.responseDueAt) <= Date.now()) throw createHttpError(400, '询价回复截止时间必须晚于当前时间')
    return success(await app.prisma.$transaction(async tx => {
      if (await tx.store.count({ where: { id: { in: body.storeIds } } }) !== body.storeIds.length) throw createHttpError(400, '询价门店不存在')
      let normalizedServiceName = body.serviceName
      if (body.serviceType === 'repair' || body.serviceType === 'maintenance') {
        const catalogId = body.requirement.serviceCatalogItemId
        const catalog = catalogId ? await tx.serviceCatalogItem.findUnique({ where: { id: catalogId } }) : await tx.serviceCatalogItem.findUnique({ where: { serviceCode: body.serviceType } })
        if (!catalog || catalog.status !== 'active' || catalog.serviceCode !== body.serviceType) throw createHttpError(400, '请选择有效的平台服务项目')
        normalizedServiceName = catalog.name
      } else {
        const productId = body.requirement.supplierProductId
        const product = productId ? await tx.cooperationSupplierProduct.findUnique({ where: { id: productId } }) : await tx.cooperationSupplierProduct.findFirst({ where: { partnerId: { in: body.partnerIds }, status: 'active', businessType: body.serviceType } })
        if (!product || product.status !== 'active' || product.businessType !== body.serviceType || !body.partnerIds.includes(product.partnerId)) throw createHttpError(400, '请选择有效的合作方供应产品，并确认供应商已选中')
        normalizedServiceName = product.name
      }
      await requireEligiblePartners(tx, body.partnerIds, body.serviceType, body.storeIds)
      const row = await tx.cooperationServiceInquiry.create({ data: {
        inquiryNo: `INQ-${randomUUID().replaceAll('-', '').toUpperCase()}`,
        businessType: body.businessType, serviceType: body.serviceType, serviceName: normalizedServiceName,
        storeIds: body.storeIds, requirement: body.requirement as Prisma.InputJsonValue,
        responseDueAt: body.responseDueAt ? new Date(body.responseDueAt) : null, createdById: request.user.sub,
        responses: { create: body.partnerIds.map(partnerId => ({ partnerId })) },
      }, include: { responses: true } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.inquiry.create', actorId: request.user.sub, targetType: 'cooperation_inquiry', targetId: row.id, after: { partnerIds: body.partnerIds, serviceType: body.serviceType, storeIds: body.storeIds } } })
      return row
    }))
  })

  app.post('/v1/cooperation/service-inquiries/:id/select', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const { id } = paramsSchema.parse(request.params)
    const body = z.object({ responseId: z.string().min(1), reason: z.string().trim().min(2).max(1000) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceInquiry\` WHERE \`id\` = ${id} FOR UPDATE`
      const inquiry = await tx.cooperationServiceInquiry.findUnique({ where: { id } })
      if (!inquiry) throw createHttpError(404, '询价单不存在')
      if (inquiry.status === 'awarded' && (inquiry.selectionSnapshot as Record<string, unknown>).responseId === body.responseId) return inquiry
      if (inquiry.status !== 'published') throw createHttpError(409, '当前询价单不允许选定报价')
      const quote = await tx.cooperationServiceInquiryResponse.findFirst({ where: { id: body.responseId, inquiryId: id, status: 'submitted' } })
      if (!quote || quote.priceCents === null) throw createHttpError(409, '只能选定本询价单已提交的报价')
      await requireEligiblePartners(tx, [quote.partnerId], inquiry.serviceType, inquiry.storeIds as string[])
      const selectedAt = new Date()
      const selectionSnapshot = { responseId: quote.id, partnerId: quote.partnerId, priceCents: quote.priceCents, pricingUnit: quote.pricingUnit, note: quote.note, submittedAt: quote.submittedAt?.toISOString(), reason: body.reason, selectedAt: selectedAt.toISOString() }
      await tx.cooperationServiceInquiryResponse.updateMany({ where: { inquiryId: id }, data: { status: 'not_selected' } })
      await tx.cooperationServiceInquiryResponse.update({ where: { id: quote.id }, data: { status: 'selected' } })
      const row = await tx.cooperationServiceInquiry.update({ where: { id }, data: { status: 'awarded', selectionSnapshot, selectedAt, selectedById: request.user.sub } })
      const procurement = await tx.cooperationProcurementOrder.create({ data: {
        id: randomUUID(), procurementNo: `PO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
        inquiryId: inquiry.id, responseId: quote.id, partnerId: quote.partnerId, businessType: inquiry.businessType, serviceType: inquiry.serviceType,
        serviceName: inquiry.serviceName, storeIds: inquiry.storeIds as Prisma.InputJsonValue, requirementSnapshot: inquiry.requirement as Prisma.InputJsonValue,
        quotedCents: quote.priceCents, pricingUnit: quote.pricingUnit, quoteSnapshot: selectionSnapshot,
        createdById: request.user.sub, updatedById: request.user.sub,
      } })
      const taskInput = {
        sourceType: 'supplier_procurement', sourceId: procurement.id, sourceNo: procurement.procurementNo,
        storeId: (inquiry.storeIds as string[]).length === 1 ? (inquiry.storeIds as string[])[0] : null,
        status: 'pending_source', createdById: request.user.sub,
        requirementSnapshot: { procurementOrderId: procurement.id, inquiryId: inquiry.id, storeIds: inquiry.storeIds, requirement: inquiry.requirement } as Prisma.InputJsonValue,
        executorSnapshot: { subjectType: 'partner', partnerId: quote.partnerId },
      }
      // Supplier products are not platform catalog services; keep their product snapshot.
      const workOrder = ['repair', 'maintenance'].includes(inquiry.serviceType)
        ? await ensureUnifiedServiceWorkOrder(tx, { ...taskInput, serviceCode: inquiry.serviceType })
        : await tx.serviceWorkOrder.create({ data: { ...taskInput, id: randomUUID(), workOrderNo: `SW-${randomUUID().replaceAll('-', '').toUpperCase()}`, serviceType: inquiry.serviceType, publishedAmountCents: 0, executorAmountCents: 0, platformFeeCents: 0, materialAmountCents: 0, feeSnapshot: [] } })
      await tx.cooperationProcurementOrder.update({ where: { id: procurement.id }, data: { workOrderId: workOrder.id } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.inquiry.select', actorId: request.user.sub, targetType: 'cooperation_inquiry', targetId: id, reason: body.reason, after: selectionSnapshot } })
      return row
    }))
  })

  app.get('/v1/cooperation/procurement-orders', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const query = z.object({ status: z.enum(['pending_fulfillment', 'in_progress', 'pending_acceptance', 'returned_for_rework', 'completed', 'cancelled']).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20), storeId: z.string().trim().min(1).optional(), sourceNo: z.string().trim().min(1).max(120).optional() }).parse(request.query)
    const where: Prisma.CooperationProcurementOrderWhereInput = { ...(query.status ? { status: query.status } : {}), ...(query.storeId ? { storeIds: { array_contains: [query.storeId] } } : {}), ...(query.sourceNo ? { OR: [await insensitiveWhere(app.prisma, 'CooperationProcurementOrder', ['procurementNo'], query.sourceNo), { inquiry: await insensitiveWhere(app.prisma, 'CooperationServiceInquiry', ['inquiryNo'], query.sourceNo) }] } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.cooperationProcurementOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: { partner: { select: { id: true, name: true, partnerNo: true } }, workOrder: { select: { id: true, workOrderNo: true, status: true } } } }),
      app.prisma.cooperationProcurementOrder.count({ where }),
    ])
    return success({ items: items.map(item => ({ ...item, fulfillmentTaskId: item.workOrder?.id ?? null, fulfillmentTaskStatus: item.workOrder?.status ?? null })), total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/cooperation/procurement-orders/:id/accept', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const { id } = paramsSchema.parse(request.params)
    const body = z.object({ note: z.string().trim().min(2).max(1000).default('已验收供应商履约') }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationProcurementOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const order = await tx.cooperationProcurementOrder.findUnique({ where: { id } })
      if (!order) throw createHttpError(404, '采购履约单不存在')
      if (order.status === 'completed') return order
      if (order.status !== 'pending_acceptance') throw createHttpError(409, '采购履约单尚未提交完工或状态不可验收')
      const acceptedAt = new Date()
      const acceptanceSnapshot = { acceptedAt: acceptedAt.toISOString(), acceptedById: request.user.sub, note: body.note, quotedCents: order.quotedCents, evidenceAssetIds: order.evidenceAssetIds }
      const updated = await tx.cooperationProcurementOrder.update({ where: { id }, data: { status: 'completed', acceptedAt, acceptedById: request.user.sub, acceptanceSnapshot, updatedById: request.user.sub } })
      if (!order.workOrderId) throw createHttpError(409, '采购履约单缺少关联工单，请先核对数据')
      await tx.serviceWorkOrder.update({ where: { id: order.workOrderId }, data: { status: 'completed', acceptanceSnapshot, acceptedAt, acceptedById: request.user.sub } })
      await tx.supplierSettlement.upsert({
        where: { subjectId_sourceType_sourceId: { subjectId: order.partnerId, sourceType: 'supplier_procurement', sourceId: order.id } },
        create: { subjectId: order.partnerId, subjectType: 'partner', sourceType: 'supplier_procurement', sourceId: order.id, sourceNo: order.procurementNo, quotedCents: order.quotedCents, approvedCents: order.quotedCents, privateCostSnapshot: { procurementNo: order.procurementNo, inquiryId: order.inquiryId, serviceType: order.serviceType, serviceName: order.serviceName, pricingUnit: order.pricingUnit, quoteSnapshot: order.quoteSnapshot, completionNote: order.completionNote, evidenceAssetIds: order.evidenceAssetIds, acceptanceSnapshot }, createdById: request.user.sub },
        update: {},
      })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.procurement.accept', actorId: request.user.sub, targetType: 'cooperation_procurement_order', targetId: id, reason: body.note, before: { status: order.status }, after: { status: updated.status, settlementSourceType: 'supplier_procurement' } } })
      return updated
    }))
  })

  app.post('/v1/cooperation/procurement-orders/:id/return', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const { id } = paramsSchema.parse(request.params)
    const body = z.object({ note: z.string().trim().min(2).max(1000) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationProcurementOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const order = await tx.cooperationProcurementOrder.findUnique({ where: { id } })
      if (!order) throw createHttpError(404, '采购履约单不存在')
      if (order.status === 'returned_for_rework') return order
      if (order.status !== 'pending_acceptance' || !order.workOrderId) throw createHttpError(409, '只有待验收且已关联工单的采购单可退回整改')
      const returnedAt = new Date().toISOString()
      const history = Array.isArray((order.acceptanceSnapshot as Record<string, unknown> | null)?.reworkHistory) ? (order.acceptanceSnapshot as Record<string, Prisma.InputJsonValue>).reworkHistory as Prisma.InputJsonValue[] : []
      const acceptanceSnapshot = { reworkHistory: [...history, { note: body.note, returnedAt, returnedById: request.user.sub, completionNote: order.completionNote, evidenceAssetIds: order.evidenceAssetIds, completedAt: order.completedAt?.toISOString() ?? null }] } as Prisma.InputJsonValue
      const updated = await tx.cooperationProcurementOrder.update({ where: { id }, data: { status: 'returned_for_rework', acceptanceSnapshot, updatedById: request.user.sub } })
      await tx.serviceWorkOrder.update({ where: { id: order.workOrderId }, data: { status: 'returned_for_rework', acceptanceSnapshot } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.procurement.return', actorId: request.user.sub, targetType: 'cooperation_procurement_order', targetId: id, reason: body.note, before: { status: order.status }, after: { status: updated.status, workOrderId: order.workOrderId, acceptanceSnapshot } } })
      return updated
    }))
  })

  app.post('/v1/cooperation/service-inquiries/:id/cancel', { preHandler: [app.authenticate] }, async request => {
    await requirePlatform(app, request)
    const { id } = paramsSchema.parse(request.params)
    const body = z.object({ reason: z.string().trim().min(2).max(1000) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceInquiry\` WHERE \`id\` = ${id} FOR UPDATE`
      const inquiry = await tx.cooperationServiceInquiry.findUnique({ where: { id } })
      if (!inquiry) throw createHttpError(404, '询价单不存在')
      if (inquiry.status === 'cancelled') return inquiry
      if (inquiry.status !== 'published') throw createHttpError(409, '已选定的采购不能通过取消询价撤销')
      const row = await tx.cooperationServiceInquiry.update({ where: { id }, data: { status: 'cancelled' } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.inquiry.cancel', actorId: request.user.sub, targetType: 'cooperation_inquiry', targetId: id, reason: body.reason, after: { status: row.status } } })
      return row
    }))
  })
}

export async function registerPartnerCooperationInquiryRoutes(app: FastifyInstance) {
  app.get('/v1/cooperation/my-service-inquiries', { preHandler: [app.authenticate] }, async request => {
    const partner = await requirePartner(app, request)
    const query = listSchema.parse(request.query)
    const where = { ...(query.status ? { status: query.status } : {}), responses: { some: { partnerId: partner.id } } }
    const [items, total] = await Promise.all([
      app.prisma.cooperationServiceInquiry.findMany({ where, skip: (query.page - 1) * query.pageSize, take: query.pageSize, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, inquiryNo: true, businessType: true, serviceType: true, serviceName: true, storeIds: true, requirement: true, status: true, responseDueAt: true, createdAt: true, responses: { where: { partnerId: partner.id }, select: { id: true, partnerId: true, priceCents: true, pricingUnit: true, note: true, status: true, submittedAt: true } } } }),
      app.prisma.cooperationServiceInquiry.count({ where }),
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/cooperation/my-service-inquiries/:id/responses', { preHandler: [app.authenticate] }, async request => {
    const partner = await requirePartner(app, request)
    const { id } = paramsSchema.parse(request.params)
    const body = replySchema.parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceInquiry\` WHERE \`id\` = ${id} FOR UPDATE`
      const invitation = await tx.cooperationServiceInquiryResponse.findUnique({ where: { inquiryId_partnerId: { inquiryId: id, partnerId: partner.id } }, include: { inquiry: true } })
      if (!invitation) throw createHttpError(404, '询价单不存在或未邀请当前合作方')
      const inquiry = invitation.inquiry
      if (inquiry.status !== 'published' || (inquiry.responseDueAt && inquiry.responseDueAt <= new Date())) throw createHttpError(409, '询价已截止、取消或已选定报价')
      await requireEligiblePartners(tx, [partner.id], inquiry.serviceType, inquiry.storeIds as string[])
      const row = await tx.cooperationServiceInquiryResponse.update({ where: { id: invitation.id }, data: { ...body, status: 'submitted', submittedAt: new Date(), submittedById: request.user.sub } })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.inquiry.respond', actorId: request.user.sub, targetType: 'cooperation_inquiry', targetId: id, before: { priceCents: invitation.priceCents, status: invitation.status }, after: { responseId: row.id, partnerId: partner.id, ...body } } })
      return row
    }))
  })

  app.get('/v1/cooperation/my-procurement-orders', { preHandler: [app.authenticate] }, async request => {
    const partner = await requirePartner(app, request)
    const query = z.object({ status: z.enum(['pending_fulfillment', 'in_progress', 'pending_acceptance', 'returned_for_rework', 'completed', 'cancelled']).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { partnerId: partner.id, ...(query.status ? { status: query.status } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.cooperationProcurementOrder.findMany({ where, select: { id: true, procurementNo: true, inquiryId: true, businessType: true, serviceType: true, serviceName: true, storeIds: true, requirementSnapshot: true, quotedCents: true, pricingUnit: true, quoteSnapshot: true, status: true, completionNote: true, evidenceAssetIds: true, completedAt: true, acceptanceSnapshot: true, acceptedAt: true, createdAt: true, workOrderId: true, workOrder: { select: { id: true, workOrderNo: true, status: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.cooperationProcurementOrder.count({ where }),
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/cooperation/my-procurement-orders/:id/evidence/upload', { preHandler: [app.authenticate] }, async request => {
    const partner = await requirePartner(app, request)
    const { id } = paramsSchema.parse(request.params)
    const order = await app.prisma.cooperationProcurementOrder.findFirst({ where: { id, partnerId: partner.id }, select: { id: true, status: true } })
    if (!order) throw createHttpError(404, '采购履约单不存在或不属于当前合作方')
    if (!['pending_fulfillment', 'in_progress', 'returned_for_rework'].includes(order.status)) throw createHttpError(409, '当前履约单不允许上传完工证据')
    return success(await persistMultipartUpload(app, request, `cooperation-procurement-order-${id}`, {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'cooperation-procurement-orders', entityId: id, purpose: 'completion-evidence', visibility: 'private' }
    }))
  })

  app.post('/v1/cooperation/my-procurement-orders/:id/complete', { preHandler: [app.authenticate] }, async request => {
    const partner = await requirePartner(app, request)
    const { id } = paramsSchema.parse(request.params)
    const body = z.object({ completionNote: z.string().trim().min(2).max(5000), evidenceAssetIds: z.array(z.string().trim().min(1).max(200)).min(1).max(50) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationProcurementOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const order = await tx.cooperationProcurementOrder.findFirst({ where: { id, partnerId: partner.id } })
      if (!order) throw createHttpError(404, '采购履约单不存在或不属于当前合作方')
      if (!['pending_fulfillment', 'in_progress', 'returned_for_rework'].includes(order.status)) {
        if (order.status === 'pending_acceptance' || order.status === 'completed') return order
        throw createHttpError(409, '当前采购履约单不能提交完工')
      }
      const pathPrefix = (await resolveOssConfig(tx as any)).pathPrefix
      const candidates = await tx.fileAsset.findMany({ where: { id: { in: body.evidenceAssetIds }, uploadedBy: request.user.sub, storageProvider: 'oss' }, select: { id: true, objectKey: true } })
      const assets = candidates.filter(asset => matchesMediaObjectKey(asset.objectKey, { domain: 'cooperation-procurement-orders', entityId: id, purpose: 'completion-evidence', visibility: 'private' }, pathPrefix))
      if (assets.length !== new Set(body.evidenceAssetIds).size) throw createHttpError(400, '完工证据必须使用当前合作方上传的私有媒体，不能提交 URL 或其他履约单资产')
      const completedAt = new Date()
      const updated = await tx.cooperationProcurementOrder.update({ where: { id }, data: { status: 'pending_acceptance', completionNote: body.completionNote, evidenceAssetIds: body.evidenceAssetIds, completedAt, updatedById: request.user.sub } })
      if (!order.workOrderId) throw createHttpError(409, '采购履约单缺少关联工单，请先核对数据')
      await tx.serviceWorkOrder.update({ where: { id: order.workOrderId }, data: { status: 'pending_acceptance', completedAt, evidence: body.evidenceAssetIds } })
      await tx.fileAssetReference.deleteMany({ where: { ownerType: 'cooperation_procurement_order', ownerId: id, field: 'completionEvidence' } })
      await tx.fileAssetReference.createMany({ data: body.evidenceAssetIds.map((assetId, sort) => ({ assetId, ownerType: 'cooperation_procurement_order', ownerId: id, field: 'completionEvidence', purpose: 'completion-evidence', sort, visibility: 'private' })), skipDuplicates: true })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.procurement.complete', actorId: request.user.sub, targetType: 'cooperation_procurement_order', targetId: id, after: { status: updated.status, evidenceCount: body.evidenceAssetIds.length } } })
      return updated
    }))
  })
}
