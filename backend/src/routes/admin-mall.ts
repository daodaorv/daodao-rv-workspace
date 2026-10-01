import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'

const listingTypes = ['new_stock', 'new_preorder', 'used'] as const
const statuses = ['draft', 'pending_review', 'approved', 'published', 'reserved', 'sold', 'delivered', 'off_shelf'] as const

async function platformOnly(app: FastifyInstance, request: any) {
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '商城车源由平台授权人员管理')
}

export async function registerAdminMallRoutes(app: FastifyInstance) {
  app.get('/v1/mall/leads', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ status: z.string().trim().min(1).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
    const [items, total] = await Promise.all([app.prisma.salesLead.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.salesLead.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.get('/v1/mall/viewing-appointments', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ status: z.string().trim().min(1).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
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
    const body = z.object({ ownerAccountId: z.string().trim().min(1), vehicleId: z.string().trim().min(1).optional(), storeId: z.string().trim().min(1).optional(), evaluation: z.record(z.unknown()).default({}), authorization: z.record(z.unknown()).default({}), settlement: z.record(z.unknown()).default({}) }).strict().parse(request.body)
    if (body.vehicleId && !await app.prisma.vehicle.findUnique({ where: { id: body.vehicleId }, select: { id: true } })) throw createHttpError(400, '寄售车辆不存在')
    return success(await app.prisma.consignmentMandate.create({ data: { ...body, evaluation: body.evaluation as Prisma.InputJsonValue, authorization: body.authorization as Prisma.InputJsonValue, settlement: body.settlement as Prisma.InputJsonValue } }))
  })
  app.post('/v1/mall/consignment-mandates/:id/status', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ status: z.enum(['submitted', 'evaluating', 'pending_authorization', 'authorized', 'vehicle_linked', 'listed', 'sold', 'settlement_pending', 'settled', 'rejected', 'cancelled']), authorization: z.record(z.unknown()).optional(), message: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const current = await app.prisma.consignmentMandate.findUnique({ where: { id } })
    if (!current) throw createHttpError(404, '寄售委托不存在')
    const allowed: Record<string, string[]> = { submitted: ['evaluating', 'rejected'], evaluating: ['pending_authorization', 'rejected'], pending_authorization: ['authorized', 'rejected'], authorized: ['vehicle_linked', 'cancelled'], vehicle_linked: ['listed'], listed: ['sold', 'cancelled'], sold: ['settlement_pending'], settlement_pending: ['settled'], settled: [], rejected: [], cancelled: [] }
    if (!allowed[current.status]?.includes(body.status)) throw createHttpError(409, '寄售委托不允许执行该状态变更')
    const updated = await app.prisma.$transaction(async tx => {
      const result = await tx.consignmentMandate.update({ where: { id }, data: { status: body.status, ...(body.authorization ? { authorization: body.authorization as Prisma.InputJsonValue } : {}) } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.consignment.status.change', actorId: request.user.sub, targetType: 'consignment_mandate', targetId: id, reason: body.message, before: { status: current.status }, after: { status: body.status } } })
      return result
    })
    return success(updated)
  })
  app.get('/v1/mall/listings', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ status: z.enum(statuses).optional(), listingType: z.enum(listingTypes).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { ...(query.status ? { status: query.status } : {}), ...(query.listingType ? { listingType: query.listingType } : {}) }
    const [items, total] = await Promise.all([app.prisma.salesListing.findMany({ where, include: { currentQuote: true }, orderBy: { updatedAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.salesListing.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/mall/listings', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = z.object({ listingType: z.enum(listingTypes), title: z.string().trim().min(1).max(120), brandModelProfileId: z.string().trim().min(1).optional(), vehicleId: z.string().trim().min(1).optional(), storeId: z.string().trim().min(1).optional(), sourceType: z.string().trim().max(40).optional(), media: z.array(z.string().trim().min(1)).max(30).default([]), publicSnapshot: z.record(z.unknown()).default({}), quoteAmountCents: z.number().int().positive().optional(), depositCents: z.number().int().nonnegative().optional() }).strict().parse(request.body)
    if (body.listingType === 'new_stock' || body.listingType === 'used') { if (!body.vehicleId) throw createHttpError(400, '现车或二手车上架必须关联已有车辆') }
    if (body.listingType === 'new_preorder' && body.vehicleId) throw createHttpError(400, '车型预售不能填写虚构或未确认车辆')
    const listing = await app.prisma.$transaction(async tx => {
      if (body.listingType === 'new_preorder' && !body.brandModelProfileId) throw createHttpError(400, '车型预售必须选择已有车型资料')
      if (body.brandModelProfileId && !await tx.brandModelProfile.findUnique({ where: { id: body.brandModelProfileId } })) throw createHttpError(400, '车型资料不存在')
      if (body.vehicleId && !await tx.vehicle.findUnique({ where: { id: body.vehicleId } })) throw createHttpError(400, '车辆不存在，请先完成真实车辆入库')
      if (body.storeId && !await tx.store.findUnique({ where: { id: body.storeId } })) throw createHttpError(400, '门店不存在')
      const created = await tx.salesListing.create({ data: { listingType: body.listingType, title: body.title, brandModelProfileId: body.brandModelProfileId, vehicleId: body.vehicleId, storeId: body.storeId, sourceType: body.sourceType, media: body.media as Prisma.InputJsonValue, publicSnapshot: body.publicSnapshot as Prisma.InputJsonValue, createdById: request.user.sub } })
      if (!body.quoteAmountCents) return created
      const quote = await tx.salesListingQuote.create({ data: { listingId: created.id, version: 1, amountCents: body.quoteAmountCents, depositCents: body.depositCents, snapshot: { amountCents: body.quoteAmountCents, depositCents: body.depositCents ?? null }, createdById: request.user.sub } })
      return tx.salesListing.update({ where: { id: created.id }, data: { currentQuoteId: quote.id } })
    })
    return success(listing)
  })

  app.post('/v1/mall/listings/:id/status', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ status: z.enum(statuses), message: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "SalesListing" WHERE "id" = ${id} FOR UPDATE`
    const item = await tx.salesListing.findUnique({ where: { id }, include: { currentQuote: true } })
    if (!item) throw createHttpError(404, '商城车源不存在')
    const allowed: Record<string, string[]> = { draft: ['pending_review'], pending_review: ['approved', 'draft'], approved: ['published', 'draft'], published: ['reserved', 'off_shelf'], reserved: ['sold', 'off_shelf'], sold: ['delivered'], delivered: [], off_shelf: ['published'] }
    if (!allowed[item.status]?.includes(body.status)) throw createHttpError(409, '商城车源不允许执行该状态变更')
    if (body.status === 'published') {
      if (!item.currentQuote || item.currentQuote.amountCents <= 0) throw createHttpError(409, '请先维护有效报价后再上架')
      if (item.currentQuote.validUntil && item.currentQuote.validUntil <= new Date()) throw createHttpError(409, '报价已过期，请更新报价')
      await tx.salesListingQuote.update({ where: { id: item.currentQuote.id }, data: { status: 'published' } })
    }
    const result = await tx.salesListing.update({ where: { id }, data: { status: body.status } })
    await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.listing.status.change', actorId: request.user.sub, targetType: 'sales_listing', targetId: id, reason: body.message, before: { status: item.status }, after: { status: body.status } } })
    return result
    })
    return success(updated)
  })
}
