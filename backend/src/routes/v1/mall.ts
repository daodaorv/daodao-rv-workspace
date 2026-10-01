import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { success } from '../../lib/response.js'
import { createHttpError } from '../admin-helpers.js'

const listingQuery = z.object({
  listingType: z.enum(['new_stock', 'new_preorder', 'used']).optional(),
  storeId: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const publicListing = (item: any) => ({
  id: item.id,
  listingType: item.listingType,
  title: item.title,
  storeId: item.storeId,
  publicSnapshot: item.publicSnapshot,
  media: item.media,
  quote: item.currentQuote && item.currentQuote.status === 'published'
    ? { amountCents: item.currentQuote.amountCents, depositCents: item.currentQuote.depositCents, validUntil: item.currentQuote.validUntil }
    : null
})

export async function registerMallRoutes(app: FastifyInstance) {
  app.get('/v1/mall/listings', async request => {
    const query = listingQuery.parse(request.query)
    const where = {
      status: 'published',
      ...(query.listingType ? { listingType: query.listingType } : {}),
      ...(query.storeId ? { storeId: query.storeId } : {})
    }
    const [items, total] = await Promise.all([
      app.prisma.salesListing.findMany({
        where,
        include: { currentQuote: true } as never,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize
      }),
      app.prisma.salesListing.count({ where })
    ])
    return success({ items: items.map(publicListing), total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/mall/listings/:id', async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const item = await app.prisma.salesListing.findFirst({ where: { id, status: 'published' }, include: { currentQuote: true } as never })
    if (!item) throw createHttpError(404, '商城车源不存在或已下架')
    return success(publicListing(item))
  })

  app.post('/v1/mall/leads', { preHandler: [app.authenticate] }, async request => {
    const body = z.object({ listingId: z.string().trim().min(1).optional(), message: z.string().trim().max(500).optional() }).strict().parse(request.body)
    if (body.listingId) {
      const listing = await app.prisma.salesListing.findFirst({ where: { id: body.listingId, status: 'published' }, select: { id: true } })
      if (!listing) throw createHttpError(404, '商城车源不存在或已下架')
    }
    const lead = await app.prisma.salesLead.create({ data: { accountId: request.user.sub, listingId: body.listingId, message: body.message ?? null } })
    return success(lead)
  })

  app.get('/v1/mall/me/leads', { preHandler: [app.authenticate] }, async request => {
    return success(await app.prisma.salesLead.findMany({ where: { accountId: request.user.sub }, orderBy: { createdAt: 'desc' } }))
  })

  app.post('/v1/mall/viewing-appointments', { preHandler: [app.authenticate] }, async request => {
    const body = z.object({ listingId: z.string().trim().min(1), storeId: z.string().trim().min(1).optional(), startsAt: z.coerce.date(), endsAt: z.coerce.date(), contact: z.record(z.unknown()) }).strict().parse(request.body)
    if (body.endsAt <= body.startsAt) throw createHttpError(400, '看车结束时间必须晚于开始时间')
    const listing = await app.prisma.salesListing.findFirst({ where: { id: body.listingId, status: 'published' }, select: { id: true } })
    if (!listing) throw createHttpError(404, '商城车源不存在或已下架')
    const conflict = await app.prisma.vehicleViewingAppointment.findFirst({ where: { listingId: body.listingId, status: { in: ['requested', 'confirmed'] }, startsAt: { lt: body.endsAt }, endsAt: { gt: body.startsAt } }, select: { id: true } })
    if (conflict) throw createHttpError(409, '该车源当前时段已有预约，请选择其他时间')
    const appointment = await app.prisma.vehicleViewingAppointment.create({ data: { accountId: request.user.sub, listingId: body.listingId, storeId: body.storeId, startsAt: body.startsAt, endsAt: body.endsAt, contact: body.contact as Prisma.InputJsonValue } })
    return success(appointment)
  })

  app.get('/v1/mall/me/viewing-appointments', { preHandler: [app.authenticate] }, async request => {
    return success(await app.prisma.vehicleViewingAppointment.findMany({ where: { accountId: request.user.sub }, orderBy: { startsAt: 'desc' } }))
  })

  app.post('/v1/mall/sell-applications', { preHandler: [app.authenticate] }, async request => {
    const body = z.object({ vehicleId: z.string().trim().min(1).optional(), brandModelText: z.string().trim().max(200).optional(), contact: z.record(z.unknown()), vehicleInfo: z.record(z.unknown()), imageUrls: z.array(z.string().trim().min(1)).max(20).default([]), storeId: z.string().trim().min(1).optional() }).strict().parse(request.body)
    if (!body.vehicleId && !body.brandModelText) throw createHttpError(400, '请填写车辆或品牌型号资料')
    const application = await app.prisma.vehicleSaleApplication.create({ data: { accountId: request.user.sub, vehicleId: body.vehicleId, brandModelText: body.brandModelText, contact: body.contact as Prisma.InputJsonValue, vehicleInfo: body.vehicleInfo as Prisma.InputJsonValue, imageUrls: body.imageUrls as Prisma.InputJsonValue, storeId: body.storeId } })
    return success(application)
  })

  app.get('/v1/mall/me/sell-applications', { preHandler: [app.authenticate] }, async request => {
    return success(await app.prisma.vehicleSaleApplication.findMany({ where: { accountId: request.user.sub }, orderBy: { createdAt: 'desc' } }))
  })
}
