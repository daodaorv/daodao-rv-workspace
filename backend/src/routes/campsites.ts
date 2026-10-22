import { richContentSchema } from '../lib/rich-content.js'
import { customAlphabet } from 'nanoid'
import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  toAdminCampsiteBookingPayload,
  toAdminCampsiteDetailPayload,
  toAdminCampsitePayload
} from '../services/campsite-service.js'
import { createAdminAuditLog } from './admin-system.js'
import { applyCommissionRefundAdjustment } from '../services/commission-settlement-service.js'
import { recoverInviteRewardForRefund } from '../services/invite-reward-recovery-service.js'
import { createHttpError } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'

const listAdminCampsitesQuerySchema = z.object({
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const listAdminBookingsQuerySchema = z.object({
  status: z.string().trim().optional(),
  campsiteId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const facilitySchema = z.object({
  name: z.string().trim().min(1).max(40),
  icon: z.string().trim().max(40).optional()
})

const cancellationPolicySchema = z.object({
  condition: z.string().trim().min(1).max(120),
  result: z.string().trim().min(1).max(120)
})

const supplierTypeSchema = z.enum(['direct', 'agency', 'partner', 'other'])

async function syncCampsiteImageReferences(prisma: Prisma.TransactionClient | PrismaClient, campsiteId: string, images: string[], coverImage: string) {
  const urls = [...new Set([...images, coverImage])]
  const assets = await prisma.fileAsset.findMany({ where: { url: { in: urls } }, select: { id: true, url: true } })
  await prisma.fileAssetReference.deleteMany({ where: { ownerType: 'campsite', ownerId: campsiteId } })
  const data = assets.flatMap(asset => [
    ...(images.includes(asset.url) ? [{ assetId: asset.id, ownerType: 'campsite', ownerId: campsiteId, field: 'images', purpose: 'gallery', sort: images.indexOf(asset.url), visibility: 'public' }] : []),
    ...(asset.url === coverImage ? [{ assetId: asset.id, ownerType: 'campsite', ownerId: campsiteId, field: 'coverImage', purpose: 'cover', sort: 0, visibility: 'public' }] : [])
  ])
  if (data.length) await prisma.fileAssetReference.createMany({ data, skipDuplicates: true })
}

const updateCampsiteSchema = z.object({
  supplierType: supplierTypeSchema.optional(),
  supplierName: z.string().trim().max(120).nullable().optional(),
  supplierContactName: z.string().trim().max(80).nullable().optional(),
  supplierContactPhone: z.string().trim().max(40).nullable().optional(),
  supplierProductName: z.string().trim().max(120).nullable().optional(),
  supplierProductCode: z.string().trim().max(80).nullable().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  type: z.string().trim().min(1).max(40).optional(),
  address: z.string().trim().min(1).max(200).optional(),
  coverImage: z.string().trim().min(1).max(300).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  isHot: z.boolean().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  announcement: z.string().trim().max(300).nullable().optional(),
  description: z.string().trim().min(1).max(1000).optional(),
  richContent: richContentSchema.optional(),
  images: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
  features: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  facilities: z.array(facilitySchema).max(30).optional(),
  checkInNotices: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  cancellationPolicy: z.array(cancellationPolicySchema).max(20).optional()
})

const createCampsiteSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  cityId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(40),
  address: z.string().trim().min(1).max(200),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  coverImage: z.string().trim().url().max(300),
  minPrice: z.coerce.number().min(0),
  description: z.string().trim().min(1).max(1000),
  status: z.enum(['active', 'inactive']).default('inactive'),
  isHot: z.boolean().default(false)
})

const updateSiteTypeSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().min(1).max(300).optional(),
  area: z.coerce.number().int().min(1).optional(),
  capacity: z.coerce.number().int().min(1).max(50).optional(),
  price: z.coerce.number().min(0).optional(),
  totalStock: z.coerce.number().int().min(0).optional(),
  sort: z.coerce.number().int().min(0).optional(),
  status: z.enum(['active', 'inactive']).optional()
})

const imageSchema = z.object({
  url: z.string().trim().url().max(300),
  sort: z.coerce.number().int().min(0).optional()
})

const imageOrderSchema = z.object({
  images: z.array(z.string().trim().url().max(300)).min(1).max(20)
})

const deleteImageSchema = z.object({
  url: z.string().trim().url().max(300)
})

const calendarQuerySchema = z.object({
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional()
})

const calendarItemSchema = z.object({
  date: z.string().trim().min(1),
  price: z.coerce.number().min(0),
  stock: z.coerce.number().int().min(0),
  status: z.enum(['available', 'closed']).default('available'),
  remark: z.string().trim().max(200).optional()
})

const updateCalendarSchema = z.object({
  items: z.array(calendarItemSchema).min(1).max(90)
})

const createRefundSchema = z.object({
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(1).max(300)
})

const reviewRefundSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional()
})

const updateBookingStatusSchema = z.object({
  status: z.enum(['confirmed', 'checked_in', 'checked_out', 'completed']),
  remark: z.string().trim().max(300).optional()
})

const campsiteRefundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

function generateCampsiteRefundNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `CR${y}${m}${d}${campsiteRefundNoAlphabet()}`
}

function yuanToCents(value: number) {
  return Math.round(value * 100)
}

function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

function getActor(request: FastifyRequest) {
  return {
    actorId: request.user.sub,
    actorPhone: request.user.phone,
    actorName: request.user.phone
  }
}

function parseDateOnly(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

function toDateOnlyString(value: Date) {
  return value.toISOString().slice(0, 10)
}

function pickImages(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function insertImage(images: string[], image: string, sort?: number) {
  const nextImages = images.filter((item) => item !== image)
  const position = Math.max(0, Math.min(sort ?? nextImages.length, nextImages.length))
  nextImages.splice(position, 0, image)
  return nextImages
}

function toCampsiteCalendarPayload(item: { date: Date; price: number; stock: number; status: string; remark: string | null }) {
  return {
    date: toDateOnlyString(item.date),
    price: centsToYuan(item.price),
    stock: item.stock,
    status: item.status,
    remark: item.remark ?? undefined
  }
}

function toCampsiteRefundPayload(refund: {
  refundNo: string
  orderNo: string
  paymentNo: string
  amount: number
  reason: string
  status: string
  reviewRemark: string | null
  reviewedAt: Date | null
  createdAt: Date
}) {
  return {
    refundNo: refund.refundNo,
    orderNo: refund.orderNo,
    paymentNo: refund.paymentNo,
    amount: centsToYuan(refund.amount),
    reason: refund.reason,
    status: refund.status,
    reviewRemark: refund.reviewRemark ?? null,
    reviewedAt: refund.reviewedAt?.toISOString() ?? null,
    createdAt: refund.createdAt.toISOString()
  }
}

function commissionableRefundCents(snapshot: unknown, refundCents: number) {
  const items = snapshot && typeof snapshot === 'object' && Array.isArray((snapshot as { feeItems?: unknown }).feeItems)
    ? (snapshot as { feeItems: Array<{ amountCents?: unknown; excludeFromCommission?: unknown }> }).feeItems
    : Array.isArray(snapshot) ? snapshot as Array<{ amountCents?: unknown; excludeFromCommission?: unknown }> : []
  const total = items.reduce((sum, item) => sum + Math.max(0, Number(item.amountCents ?? 0)), 0)
  if (total <= 0) return refundCents
  const commissionable = items.reduce((sum, item) => sum + (item.excludeFromCommission === true ? 0 : Math.max(0, Number(item.amountCents ?? 0))), 0)
  return Math.min(refundCents, Math.floor(refundCents * commissionable / total))
}

export async function registerAdminCampsiteRoutes(app: FastifyInstance) {
  app.get('/v1/campsites', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const query = listAdminCampsitesQuerySchema.parse(request.query)
    const campsites = await app.prisma.campsite.findMany({
      where: {
        ...(query.status && query.status !== 'all' ? { status: query.status } : query.status === 'all' ? {} : { status: 'active' }),
        ...(query.keyword
          ? {
              OR: [
                { name: { contains: query.keyword } },
                { address: { contains: query.keyword } },
                { city: { name: { contains: query.keyword } } }
              ]
            }
          : {})
      },
      include: {
        city: {
          select: {
            id: true,
            name: true
          }
        },
        siteTypes: {
          where: {
            status: 'active'
          },
          orderBy: {
            sort: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      },
      orderBy: [{ isHot: 'desc' }, { minPrice: 'asc' }, { createdAt: 'desc' }]
    })

    return success(campsites.map(toAdminCampsitePayload))
  })

  app.get('/v1/campsites/bookings', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const query = listAdminBookingsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.campsiteId ? { campsiteId: query.campsiteId } : {})
    }

    const [total, bookings] = await Promise.all([
      app.prisma.campsiteBooking.count({ where }),
      app.prisma.campsiteBooking.findMany({
        where,
        include: {
          campsite: true,
          siteType: true,
          payments: {
            orderBy: {
              createdAt: 'desc'
            }
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      bookings: bookings.map(toAdminCampsiteBookingPayload),
      pagination: {
        current: query.page,
        pageSize: query.pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
      }
    })
  })

  app.post('/v1/campsites', { preHandler: [app.authenticate] }, async request => {
    if (request.user.userType !== 'pc_admin') {
      throw createHttpError(403, 'pc admin permission required')
    }
    const body = createCampsiteSchema.parse(request.body)
    const created = await app.prisma.campsite.create({
      data: {
        id: body.id ?? `campsite_${Date.now()}`,
        ...(body.cityId ? { city: { connect: { id: body.cityId } } } : {}),
        name: body.name,
        type: body.type,
        address: body.address,
        latitude: body.latitude,
        longitude: body.longitude,
        coverImage: body.coverImage,
        minPrice: yuanToCents(body.minPrice),
        description: body.description,
        status: body.status,
        isHot: body.isHot,
        images: [body.coverImage],
        tags: [],
        features: [],
        facilities: [],
        checkInNotices: [],
        cancellationPolicy: [],
        reviews: []
      },
      include: { city: { select: { id: true, name: true } }, siteTypes: true, _count: { select: { bookings: true } } }
    })
    await syncCampsiteImageReferences(app.prisma, created.id, [body.coverImage], body.coverImage)
    await createAdminAuditLog(app, { ...getActor(request), module: 'campsite', action: 'campsite.create', targetType: 'campsite', targetId: created.id, after: toAdminCampsiteDetailPayload(created) })
    return success(toAdminCampsiteDetailPayload(created))
  })

  app.get('/v1/campsites/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const campsite = await app.prisma.campsite.findUnique({
      where: { id },
      include: {
        city: {
          select: {
            id: true,
            name: true
          }
        },
        siteTypes: {
          orderBy: {
            sort: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      }
    })

    if (!campsite) {
      return reply.status(404).send({ code: 404, message: 'campsite not found', data: null })
    }

    return success(toAdminCampsiteDetailPayload(campsite))
  })

  app.post('/v1/campsites/:id/images/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const query = z.object({ purpose: z.enum(['gallery', 'cover']).default('gallery') }).parse(request.query)
    const campsite = await app.prisma.campsite.findUnique({ where: { id } })
    if (!campsite) return reply.status(404).send({ code: 404, message: '营地不存在', data: null })
    const uploaded = await persistMultipartUpload(app, request, `campsite-${id}`, {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'campsites', entityId: id, purpose: query.purpose, visibility: 'public' }
      ,imageOnly: true
    })
    let updated
    try {
      updated = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`Campsite\` WHERE \`id\` = ${id} FOR UPDATE`
        const current = await tx.campsite.findUniqueOrThrow({ where: { id } })
        const nextImages = insertImage(pickImages(current.images), uploaded.url)
        const saved = await tx.campsite.update({
          where: { id },
          data: { images: nextImages, ...(query.purpose === 'cover' ? { coverImage: uploaded.url } : {}) },
          include: { city: { select: { id: true, name: true } }, siteTypes: { orderBy: { sort: 'asc' } }, _count: { select: { bookings: true } } }
        })
        await syncCampsiteImageReferences(tx, id, nextImages, saved.coverImage)
        return saved
      })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '营地图片业务保存失败且 OSS 补偿清理失败') }
      throw error
    }
    return success({ assetId: uploaded.id, url: uploaded.url, campsite: toAdminCampsiteDetailPayload(updated) })
  })

  app.patch('/v1/campsites/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = updateCampsiteSchema.parse(request.body)
    const existing = await app.prisma.campsite.findUnique({ where: { id }, select: { id: true } })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'campsite not found', data: null })
    }

    const updated = await app.prisma.campsite.update({
      where: { id },
      data: {
        ...(body.supplierType !== undefined ? { supplierType: body.supplierType } : {}),
        ...(body.supplierName !== undefined ? { supplierName: body.supplierName || null } : {}),
        ...(body.supplierContactName !== undefined ? { supplierContactName: body.supplierContactName || null } : {}),
        ...(body.supplierContactPhone !== undefined ? { supplierContactPhone: body.supplierContactPhone || null } : {}),
        ...(body.supplierProductName !== undefined ? { supplierProductName: body.supplierProductName || null } : {}),
        ...(body.supplierProductCode !== undefined ? { supplierProductCode: body.supplierProductCode || null } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.type !== undefined ? { type: body.type } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.coverImage !== undefined ? { coverImage: body.coverImage } : {}),
        ...(body.minPrice !== undefined ? { minPrice: yuanToCents(body.minPrice) } : {}),
        ...(body.isHot !== undefined ? { isHot: body.isHot } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.announcement !== undefined ? { announcement: body.announcement || null } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.richContent !== undefined ? { richContent: body.richContent } : {}),
        ...(body.images !== undefined ? { images: body.images } : {}),
        ...(body.tags !== undefined ? { tags: body.tags } : {}),
        ...(body.features !== undefined ? { features: body.features } : {}),
        ...(body.facilities !== undefined ? { facilities: body.facilities } : {}),
        ...(body.checkInNotices !== undefined ? { checkInNotices: body.checkInNotices } : {}),
        ...(body.cancellationPolicy !== undefined ? { cancellationPolicy: body.cancellationPolicy } : {})
      },
      include: {
        city: {
          select: {
            id: true,
            name: true
          }
        },
        siteTypes: {
          orderBy: {
            sort: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      }
    })
    if (body.images !== undefined || body.coverImage !== undefined) {
      await syncCampsiteImageReferences(app.prisma, id, Array.isArray(updated.images) ? updated.images.filter((item): item is string => typeof item === 'string') : [], updated.coverImage)
    }

    return success(toAdminCampsiteDetailPayload(updated))
  })

  app.patch('/v1/campsites/site-types/:siteTypeId', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { siteTypeId } = request.params as { siteTypeId: string }
    const body = updateSiteTypeSchema.parse(request.body)
    const existing = await app.prisma.campsiteSiteType.findUnique({
      where: { id: siteTypeId },
      select: { id: true, campsiteId: true }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'site type not found', data: null })
    }

    await app.prisma.campsiteSiteType.update({
      where: { id: siteTypeId },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.area !== undefined ? { area: body.area } : {}),
        ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
        ...(body.price !== undefined ? { price: yuanToCents(body.price) } : {}),
        ...(body.totalStock !== undefined ? { totalStock: body.totalStock } : {}),
        ...(body.sort !== undefined ? { sort: body.sort } : {}),
        ...(body.status !== undefined ? { status: body.status } : {})
      }
    })

    const campsite = await app.prisma.campsite.findUnique({
      where: { id: existing.campsiteId },
      include: {
        city: {
          select: {
            id: true,
            name: true
          }
        },
        siteTypes: {
          orderBy: {
            sort: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      }
    })

    return success(campsite ? toAdminCampsiteDetailPayload(campsite) : null)
  })
  app.post('/v1/campsites/:id/images', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = imageSchema.parse(request.body)
    const campsite = await app.prisma.campsite.findUnique({ where: { id } })
    if (!campsite) {
      return reply.status(404).send({ code: 404, message: '营地不存在', data: null })
    }

    const beforeImages = pickImages(campsite.images)
    const nextImages = insertImage(beforeImages, body.url, body.sort)
    const updated = await app.prisma.campsite.update({
      where: { id },
      data: {
        images: nextImages
      },
      include: {
        city: { select: { id: true, name: true } },
        siteTypes: { orderBy: { sort: 'asc' } },
        _count: { select: { bookings: true } }
      }
    })
    await syncCampsiteImageReferences(app.prisma, id, nextImages, updated.coverImage)

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'campsite',
      action: 'campsite.images.add',
      targetType: 'campsite',
      targetId: id,
      reason: body.url,
      before: { images: beforeImages },
      after: { images: nextImages },
      metadata: { sort: body.sort ?? null }
    })

    return success(toAdminCampsiteDetailPayload(updated))
  })

  app.patch('/v1/campsites/:id/images/order', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = imageOrderSchema.parse(request.body)
    const campsite = await app.prisma.campsite.findUnique({ where: { id } })
    if (!campsite) {
      return reply.status(404).send({ code: 404, message: '营地不存在', data: null })
    }

    const existingImages = pickImages(campsite.images)
    const unknownImage = body.images.find((item) => !existingImages.includes(item))
    if (unknownImage) {
      return reply.status(400).send({ code: 400, message: '图片排序包含不存在的图片', data: null })
    }

    const updated = await app.prisma.campsite.update({
      where: { id },
      data: { images: body.images },
      include: {
        city: { select: { id: true, name: true } },
        siteTypes: { orderBy: { sort: 'asc' } },
        _count: { select: { bookings: true } }
      }
    })
    await syncCampsiteImageReferences(app.prisma, id, body.images, updated.coverImage)

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'campsite',
      action: 'campsite.images.order',
      targetType: 'campsite',
      targetId: id,
      before: { images: existingImages },
      after: { images: body.images }
    })

    return success(toAdminCampsiteDetailPayload(updated))
  })

  app.delete('/v1/campsites/:id/images', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = deleteImageSchema.parse(request.body)
    const campsite = await app.prisma.campsite.findUnique({ where: { id } })
    if (!campsite) {
      return reply.status(404).send({ code: 404, message: '营地不存在', data: null })
    }

    if (body.url === campsite.coverImage) {
      return reply.status(409).send({ code: 409, message: '封面图不能直接删除，请先更换封面图', data: null })
    }

    const beforeImages = pickImages(campsite.images)
    const nextImages = beforeImages.filter((item) => item !== body.url)
    const updated = await app.prisma.campsite.update({
      where: { id },
      data: { images: nextImages },
      include: {
        city: { select: { id: true, name: true } },
        siteTypes: { orderBy: { sort: 'asc' } },
        _count: { select: { bookings: true } }
      }
    })
    await syncCampsiteImageReferences(app.prisma, id, nextImages, updated.coverImage)

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'campsite',
      action: 'campsite.images.delete',
      targetType: 'campsite',
      targetId: id,
      reason: body.url,
      before: { images: beforeImages },
      after: { images: nextImages }
    })

    return success(toAdminCampsiteDetailPayload(updated))
  })

  app.get('/v1/campsites/site-types/:siteTypeId/calendar', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { siteTypeId } = request.params as { siteTypeId: string }
    const query = calendarQuerySchema.parse(request.query)
    const siteType = await app.prisma.campsiteSiteType.findUnique({ where: { id: siteTypeId }, select: { id: true } })
    if (!siteType) {
      return reply.status(404).send({ code: 404, message: '营位类型不存在', data: null })
    }

    const startDate = query.startDate ? parseDateOnly(query.startDate) : null
    const endDate = query.endDate ? parseDateOnly(query.endDate) : null
    const items = await app.prisma.campsiteSiteCalendar.findMany({
      where: {
        siteTypeId,
        ...(startDate ? { date: { gte: startDate } } : {}),
        ...(endDate ? { date: { ...(startDate ? { gte: startDate } : {}), lte: endDate } } : {})
      },
      orderBy: { date: 'asc' }
    })

    return success({ siteTypeId, items: items.map(toCampsiteCalendarPayload) })
  })

  app.put('/v1/campsites/site-types/:siteTypeId/calendar', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { siteTypeId } = request.params as { siteTypeId: string }
    const body = updateCalendarSchema.parse(request.body)
    const siteType = await app.prisma.campsiteSiteType.findUnique({ where: { id: siteTypeId }, select: { id: true } })
    if (!siteType) {
      return reply.status(404).send({ code: 404, message: '营位类型不存在', data: null })
    }

    for (const item of body.items) {
      const date = parseDateOnly(item.date)
      if (!date) {
        return reply.status(400).send({ code: 400, message: '日历日期无效', data: null })
      }

      await app.prisma.campsiteSiteCalendar.upsert({
        where: { siteTypeId_date: { siteTypeId, date } },
        update: {
          price: yuanToCents(item.price),
          stock: item.stock,
          status: item.status,
          remark: item.remark ?? null
        },
        create: {
          siteTypeId,
          date,
          price: yuanToCents(item.price),
          stock: item.stock,
          status: item.status,
          remark: item.remark ?? null
        }
      })
    }

    const items = await app.prisma.campsiteSiteCalendar.findMany({
      where: { siteTypeId },
      orderBy: { date: 'asc' }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'campsite',
      action: 'campsite.calendar.update',
      targetType: 'campsite_site_type',
      targetId: siteTypeId,
      after: { items: body.items.map((item) => ({ ...item })) },
      metadata: { itemCount: body.items.length }
    })

    return success({ siteTypeId, items: items.map(toCampsiteCalendarPayload) })
  })

  app.post('/v1/campsites/bookings/:orderNo/refunds', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { orderNo } = request.params as { orderNo: string }
    const body = createRefundSchema.parse(request.body)
    const booking = await app.prisma.campsiteBooking.findUnique({
      where: { orderNo },
      include: { payments: { orderBy: { createdAt: 'desc' } } }
    })

    if (!booking) {
      return reply.status(404).send({ code: 404, message: '营地预订不存在', data: null })
    }

    if (booking.status !== 'paid') {
      return reply.status(409).send({ code: 409, message: '仅已支付营地订单可发起退款', data: null })
    }

    const payment = booking.payments.find((item) => item.status === 'success')
    if (!payment) {
      return reply.status(409).send({ code: 409, message: '营地订单缺少成功支付单', data: null })
    }

    const amount = yuanToCents(body.amount)
    if (amount > payment.amount) {
      return reply.status(400).send({ code: 400, message: '退款金额不能超过已支付金额', data: null })
    }

    const refundNo = generateCampsiteRefundNo()
    const refund = await app.prisma.campsiteBookingRefund.create({
      data: {
        refundNo,
        bookingId: booking.id,
        orderNo: booking.orderNo,
        paymentId: payment.id,
        paymentNo: payment.paymentNo,
        accountId: booking.accountId,
        amount,
        reason: body.reason,
        status: 'pending'
      }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'campsite',
      action: 'campsite.refund.create',
      targetType: 'campsite_refund',
      targetId: refund.refundNo,
      reason: body.reason,
      after: { orderNo: booking.orderNo, paymentNo: payment.paymentNo, amount: body.amount, status: refund.status }
    })

    return success(toCampsiteRefundPayload(refund))
  })

  app.patch('/v1/campsites/bookings/:orderNo/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { orderNo } = request.params as { orderNo: string }
    const body = updateBookingStatusSchema.parse(request.body)
    const booking = await app.prisma.campsiteBooking.findUnique({
      where: { orderNo }
    })

    if (!booking) {
      return reply.status(404).send({ code: 404, message: '营地预订不存在', data: null })
    }

    const statusFlow: Record<string, string[]> = {
      confirmed: ['paid'],
      checked_in: ['confirmed'],
      checked_out: ['checked_in'],
      completed: ['checked_out']
    }

    if (!statusFlow[body.status]?.includes(booking.status)) {
      return reply.status(409).send({ code: 409, message: '营地订单状态流转不合法', data: null })
    }

    const updated = await app.prisma.campsiteBooking.update({
      where: { id: booking.id },
      data: {
        status: body.status
      }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'campsite',
      action: 'campsite.booking.status.update',
      targetType: 'campsite_booking',
      targetId: booking.id,
      reason: body.remark ?? null,
      before: { orderNo: booking.orderNo, status: booking.status },
      after: { orderNo: updated.orderNo, status: updated.status }
    })

    return success({
      orderNo: updated.orderNo,
      status: updated.status,
      remark: body.remark ?? null
    })
  })

  app.patch('/v1/campsites/refunds/:refundNo/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { refundNo } = request.params as { refundNo: string }
    const body = reviewRefundSchema.parse(request.body)
    const refund = await app.prisma.campsiteBookingRefund.findUnique({ where: { refundNo }, include: { booking: { select: { id: true, orderNo: true, actualAmount: true, commissionFeeSnapshot: true } } } })
    if (!refund) {
      return reply.status(404).send({ code: 404, message: '退款申请不存在', data: null })
    }

    if (refund.status !== 'pending') {
      return reply.status(409).send({ code: 409, message: '退款申请已审核，不能重复处理', data: null })
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CampsiteBookingRefund\` WHERE \`id\` = ${refund.id} FOR UPDATE`
      const locked = await tx.campsiteBookingRefund.findUnique({ where: { id: refund.id }, include: { booking: { select: { id: true, orderNo: true, actualAmount: true, commissionFeeSnapshot: true } } } })
      if (!locked || locked.status !== 'pending') throw createHttpError(409, '退款申请已审核，不能重复处理')
      const next = await tx.campsiteBookingRefund.update({ where: { id: refund.id }, data: { status: body.action === 'approve' ? 'succeeded' : 'rejected', reviewRemark: body.remark ?? null, reviewedAt: new Date(), reviewedById: request.user.sub } })
      if (body.action === 'approve') {
        await applyCommissionRefundAdjustment(tx, locked.booking.id, locked.refundNo, locked.amount, request.user.sub, commissionableRefundCents(locked.booking.commissionFeeSnapshot, locked.amount))
        await recoverInviteRewardForRefund(tx, { orderType: 'campsite', orderId: locked.booking.id, orderNo: locked.booking.orderNo, refundReference: locked.refundNo, refundAmountCents: locked.amount, paidAmountCents: locked.booking.actualAmount, actorId: request.user.sub })
      }
      return next
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'campsite',
      action: 'campsite.refund.review',
      targetType: 'campsite_refund',
      targetId: refundNo,
      reason: body.remark ?? null,
      before: { status: refund.status },
      after: { status: updated.status, action: body.action, reviewRemark: updated.reviewRemark }
    })

    return success(toCampsiteRefundPayload(updated))
  })
}
