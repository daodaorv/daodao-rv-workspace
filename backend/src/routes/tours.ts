import { customAlphabet } from 'nanoid'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  toAdminTourBookingPayload,
  toAdminTourDetailPayload,
  toAdminTourPayload
} from '../services/tour-service.js'
import { createAdminAuditLog } from './admin-system.js'
import { applyCommissionRefundAdjustment } from '../services/commission-settlement-service.js'
import { recoverInviteRewardForRefund } from '../services/invite-reward-recovery-service.js'
import { createHttpError } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'

const listAdminToursQuerySchema = z.object({
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const listAdminBookingsQuerySchema = z.object({
  status: z.string().trim().optional(),
  batchStatus: z.string().trim().optional(),
  tourId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const cancellationPolicySchema = z.object({
  condition: z.string().trim().min(1).max(120),
  result: z.string().trim().min(1).max(120)
})

const supplierTypeSchema = z.enum(['direct', 'agency', 'partner', 'other'])

const updateTourSchema = z.object({
  supplierType: supplierTypeSchema.optional(),
  supplierName: z.string().trim().max(120).nullable().optional(),
  supplierContactName: z.string().trim().max(80).nullable().optional(),
  supplierContactPhone: z.string().trim().max(40).nullable().optional(),
  supplierProductName: z.string().trim().max(120).nullable().optional(),
  supplierProductCode: z.string().trim().max(80).nullable().optional(),
  pricePerPerson: z.coerce.number().min(0).optional(),
  childPrice: z.coerce.number().min(0).optional(),
  minPeople: z.coerce.number().int().min(1).optional(),
  maxPeople: z.coerce.number().int().min(1).optional(),
  isHot: z.boolean().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  announcement: z.string().trim().max(300).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
  priceIncludes: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  priceExcludes: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  bookingNotices: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  cancellationPolicy: z.array(cancellationPolicySchema).max(20).optional()
})

const createTourSchema = z.object({
  id: z.string().trim().min(3).max(80).optional(),
  title: z.string().trim().min(2).max(160),
  destination: z.string().trim().min(1).max(160),
  coverImage: z.string().trim().url().max(300),
  images: z.array(z.string().trim().url().max(300)).min(1).max(20),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  days: z.number().int().min(1).max(90),
  minPeople: z.number().int().min(1).max(1000),
  maxPeople: z.number().int().min(1).max(1000),
  pricePerPerson: z.number().min(0),
  childPrice: z.number().min(0),
  announcement: z.string().trim().max(300).nullable().optional(),
  itinerary: z.array(z.unknown()).default([]),
  priceIncludes: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  priceExcludes: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  bookingNotices: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
  cancellationPolicy: z.array(cancellationPolicySchema).max(20).default([]),
  status: z.enum(['active', 'inactive']).default('inactive')
}).strict()

const tourSupplierLineSchema = z.object({
  supplierProductId: z.string().trim().min(1),
  role: z.string().trim().min(1).max(60),
  costRule: z.record(z.unknown()).default({}),
  basisPoints: z.number().int().min(0).max(10000).nullable().optional(),
  effectiveFrom: z.string().datetime({ offset: true }).nullable().optional(),
  effectiveTo: z.string().datetime({ offset: true }).nullable().optional(),
  status: z.enum(['active', 'inactive']).default('active')
}).strict()


const updateTourBatchSchema = z.object({
  departureDate: z.string().trim().optional(),
  status: z.enum(['recruiting', 'confirmed', 'departed', 'completed', 'cancelled']).optional(),
  maxPeople: z.coerce.number().int().min(1).optional()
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

const tourCalendarItemSchema = z.object({
  date: z.string().trim().min(1),
  adultPrice: z.coerce.number().min(0),
  childPrice: z.coerce.number().min(0),
  stock: z.coerce.number().int().min(0),
  status: z.enum(['available', 'closed']).default('available'),
  remark: z.string().trim().max(200).optional()
})

const updateTourCalendarSchema = z.object({
  items: z.array(tourCalendarItemSchema).min(1).max(90)
})

const createRefundSchema = z.object({
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(1).max(300)
})

const reviewRefundSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional()
})

const updateTourBookingStatusSchema = z.object({
  status: z.enum(['confirmed', 'departed', 'completed']),
  remark: z.string().trim().max(300).optional()
})

const tourRefundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

function generateTourRefundNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TR${y}${m}${d}${tourRefundNoAlphabet()}`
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

function toTourCalendarPayload(item: { date: Date; adultPrice: number; childPrice: number; stock: number; status: string; remark: string | null }) {
  return {
    date: toDateOnlyString(item.date),
    adultPrice: centsToYuan(item.adultPrice),
    childPrice: centsToYuan(item.childPrice),
    stock: item.stock,
    status: item.status,
    remark: item.remark ?? undefined
  }
}

function toTourRefundPayload(refund: {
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

async function syncTourImageReferences(prisma: Prisma.TransactionClient | PrismaClient, tourId: string, images: string[], coverImage: string) {
  const urls = [...new Set([...images, coverImage])]
  const assets = await prisma.fileAsset.findMany({ where: { url: { in: urls } }, select: { id: true, url: true } })
  await prisma.fileAssetReference.deleteMany({ where: { ownerType: 'tour', ownerId: tourId } })
  const data = assets.flatMap(asset => [
    ...(images.includes(asset.url) ? [{ assetId: asset.id, ownerType: 'tour', ownerId: tourId, field: 'images' }] : []),
    ...(asset.url === coverImage ? [{ assetId: asset.id, ownerType: 'tour', ownerId: tourId, field: 'coverImage' }] : [])
  ])
  if (data.length) await prisma.fileAssetReference.createMany({ data, skipDuplicates: true })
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

function parseDepartureDate(value: string) {
  const date = new Date(`${value}T09:00:00+08:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

export async function registerAdminTourRoutes(app: FastifyInstance) {
  app.post('/v1/tours', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }
    const body = createTourSchema.parse(request.body)
    if (body.maxPeople < body.minPeople) return reply.status(400).send({ code: 400, message: 'maxPeople must be greater than or equal to minPeople', data: null })
    const id = body.id ?? `tour_${customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 12)()}`
    const created = await app.prisma.tour.create({
      data: {
        id,
        title: body.title,
        destination: body.destination,
        coverImage: body.coverImage,
        images: body.images,
        tags: body.tags,
        days: body.days,
        minPeople: body.minPeople,
        maxPeople: body.maxPeople,
        pricePerPerson: yuanToCents(body.pricePerPerson),
        childPrice: yuanToCents(body.childPrice),
        announcement: body.announcement ?? null,
        itinerary: body.itinerary as Prisma.InputJsonValue,
        priceIncludes: body.priceIncludes,
        priceExcludes: body.priceExcludes,
        bookingNotices: body.bookingNotices,
        cancellationPolicy: body.cancellationPolicy,
        status: body.status
      },
      include: { batches: { orderBy: { departureDate: 'asc' } }, _count: { select: { bookings: true } } }
    })
    await syncTourImageReferences(app.prisma, id, body.images, body.coverImage)
    await createAdminAuditLog(app, { ...getActor(request), module: 'tour', action: 'tour.create', targetType: 'tour', targetId: id, after: { title: body.title, status: body.status } })
    return success(toAdminTourDetailPayload(created as Parameters<typeof toAdminTourDetailPayload>[0]))
  })

  app.get('/v1/tours/:id/suppliers', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    return success(await app.prisma.tourSupplierLine.findMany({ where: { tourId: id }, include: { supplierProduct: { include: { partner: { select: { id: true, partnerNo: true, name: true } } } } }, orderBy: { createdAt: 'asc' } }))
  })

  const migratedTourFees = async (_request: FastifyRequest, reply: FastifyReply) => {
    return reply.status(410).send({ code: 410, message: '旅游费用已迁移到增值费用中心', data: null })
  }
  app.all('/v1/tours/:id/fees', { preHandler: [app.authenticate] }, migratedTourFees)
  app.all('/v1/tours/:id/fees/:feeId', { preHandler: [app.authenticate] }, migratedTourFees)

  app.post('/v1/tours/:id/suppliers', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = tourSupplierLineSchema.parse(request.body)
    const tour = await app.prisma.tour.findUnique({ where: { id }, select: { id: true } })
    if (!tour) return reply.status(404).send({ code: 404, message: 'tour not found', data: null })
    const product = await app.prisma.cooperationSupplierProduct.findUnique({ where: { id: body.supplierProductId }, select: { id: true, businessType: true, status: true } })
    if (!product || product.businessType !== 'tour' || product.status !== 'active') return reply.status(400).send({ code: 400, message: '供应产品不存在、未启用或不适用于旅游', data: null })
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom) > new Date(body.effectiveTo)) return reply.status(400).send({ code: 400, message: '供应关系生效时间不能晚于失效时间', data: null })
    return success(await app.prisma.tourSupplierLine.upsert({
      where: { tourId_supplierProductId_role: { tourId: id, supplierProductId: body.supplierProductId, role: body.role } },
      create: { tourId: id, supplierProductId: body.supplierProductId, role: body.role, costRule: body.costRule as Prisma.InputJsonValue, basisPoints: body.basisPoints ?? null, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null, status: body.status },
      update: { costRule: body.costRule as Prisma.InputJsonValue, basisPoints: body.basisPoints ?? null, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null, status: body.status }
    }))
  })

  app.delete('/v1/tours/:id/suppliers/:lineId', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    const { id, lineId } = z.object({ id: z.string().min(1), lineId: z.string().min(1) }).parse(request.params)
    const line = await app.prisma.tourSupplierLine.findFirst({ where: { id: lineId, tourId: id } })
    if (!line) return reply.status(404).send({ code: 404, message: '供应关系不存在', data: null })
    return success(await app.prisma.tourSupplierLine.update({ where: { id: lineId }, data: { status: 'inactive' } }))
  })

  app.get('/v1/tours', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const query = listAdminToursQuerySchema.parse(request.query)
    const tours = await app.prisma.tour.findMany({
      where: {
        ...(query.status && query.status !== 'all' ? { status: query.status } : query.status === 'all' ? {} : { status: 'active' }),
        ...(query.keyword
          ? {
              OR: [
                { title: { contains: query.keyword } },
                { destination: { contains: query.keyword } }
              ]
            }
          : {})
      },
      include: {
        batches: {
          orderBy: {
            departureDate: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      },
      orderBy: [{ isHot: 'desc' }, { sort: 'asc' }, { createdAt: 'desc' }]
    })

    return success(tours.map(toAdminTourPayload))
  })

  app.get('/v1/tours/bookings', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const query = listAdminBookingsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.tourId ? { tourId: query.tourId } : {}),
      ...(query.batchStatus ? { batch: { status: query.batchStatus } } : {})
    }

    const [total, bookings] = await Promise.all([
      app.prisma.tourBooking.count({ where }),
      app.prisma.tourBooking.findMany({
        where,
        include: {
          tour: true,
          batch: true,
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
      bookings: bookings.map(toAdminTourBookingPayload),
      pagination: {
        current: query.page,
        pageSize: query.pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
      }
    })
  })

  app.get('/v1/tours/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const tour = await app.prisma.tour.findUnique({
      where: { id },
      include: {
        batches: {
          orderBy: {
            departureDate: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      }
    })

    if (!tour) {
      return reply.status(404).send({ code: 404, message: 'tour not found', data: null })
    }

    return success(toAdminTourDetailPayload(tour))
  })

  app.patch('/v1/tours/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = updateTourSchema.parse(request.body)
    const existing = await app.prisma.tour.findUnique({
      where: { id },
      select: {
        id: true,
        minPeople: true,
        maxPeople: true
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'tour not found', data: null })
    }

    const nextMinPeople = body.minPeople ?? existing.minPeople
    const nextMaxPeople = body.maxPeople ?? existing.maxPeople
    if (nextMaxPeople < nextMinPeople) {
      return reply.status(400).send({ code: 400, message: 'maxPeople must be greater than or equal to minPeople', data: null })
    }

    const updated = await app.prisma.tour.update({
      where: { id },
      data: {
        ...(body.supplierType !== undefined ? { supplierType: body.supplierType } : {}),
        ...(body.supplierName !== undefined ? { supplierName: body.supplierName || null } : {}),
        ...(body.supplierContactName !== undefined ? { supplierContactName: body.supplierContactName || null } : {}),
        ...(body.supplierContactPhone !== undefined ? { supplierContactPhone: body.supplierContactPhone || null } : {}),
        ...(body.supplierProductName !== undefined ? { supplierProductName: body.supplierProductName || null } : {}),
        ...(body.supplierProductCode !== undefined ? { supplierProductCode: body.supplierProductCode || null } : {}),
        ...(body.pricePerPerson !== undefined ? { pricePerPerson: yuanToCents(body.pricePerPerson) } : {}),
        ...(body.childPrice !== undefined ? { childPrice: yuanToCents(body.childPrice) } : {}),
        ...(body.minPeople !== undefined ? { minPeople: body.minPeople } : {}),
        ...(body.maxPeople !== undefined ? { maxPeople: body.maxPeople } : {}),
        ...(body.isHot !== undefined ? { isHot: body.isHot } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.announcement !== undefined ? { announcement: body.announcement || null } : {}),
        ...(body.tags !== undefined ? { tags: body.tags } : {}),
        ...(body.priceIncludes !== undefined ? { priceIncludes: body.priceIncludes } : {}),
        ...(body.priceExcludes !== undefined ? { priceExcludes: body.priceExcludes } : {}),
        ...(body.bookingNotices !== undefined ? { bookingNotices: body.bookingNotices } : {}),
        ...(body.cancellationPolicy !== undefined ? { cancellationPolicy: body.cancellationPolicy } : {})
      },
      include: {
        batches: {
          orderBy: {
            departureDate: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      }
    })

    return success(toAdminTourDetailPayload(updated))
  })

  app.patch('/v1/tours/batches/:batchId', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { batchId } = request.params as { batchId: string }
    const body = updateTourBatchSchema.parse(request.body)
    const existing = await app.prisma.tourBatch.findUnique({
      where: { id: batchId },
      select: {
        id: true,
        tourId: true,
        currentPeople: true
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'tour batch not found', data: null })
    }

    if (body.maxPeople !== undefined && body.maxPeople < existing.currentPeople) {
      return reply.status(400).send({ code: 400, message: 'maxPeople cannot be lower than currentPeople', data: null })
    }

    const departureDate = body.departureDate !== undefined ? parseDepartureDate(body.departureDate) : undefined
    if (body.departureDate !== undefined && !departureDate) {
      return reply.status(400).send({ code: 400, message: 'departureDate is invalid', data: null })
    }

    await app.prisma.tourBatch.update({
      where: { id: batchId },
      data: {
        ...(departureDate ? { departureDate } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.maxPeople !== undefined ? { maxPeople: body.maxPeople } : {})
      }
    })

    const tour = await app.prisma.tour.findUnique({
      where: { id: existing.tourId },
      include: {
        batches: {
          orderBy: {
            departureDate: 'asc'
          }
        },
        _count: {
          select: {
            bookings: true
          }
        }
      }
    })

    return success(tour ? toAdminTourDetailPayload(tour) : null)
  })
  app.post('/v1/tours/:id/images', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = imageSchema.parse(request.body)
    const tour = await app.prisma.tour.findUnique({ where: { id } })
    if (!tour) {
      return reply.status(404).send({ code: 404, message: '旅游线路不存在', data: null })
    }

    const beforeImages = pickImages(tour.images)
    const nextImages = insertImage(beforeImages, body.url, body.sort)
    const updated = await app.prisma.$transaction(async tx => {
      const saved = await tx.tour.update({
        where: { id },
        data: { images: nextImages },
        include: { batches: { orderBy: { departureDate: 'asc' } }, _count: { select: { bookings: true } } }
      })
      await syncTourImageReferences(tx, id, nextImages, tour.coverImage)
      return saved
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'tour',
      action: 'tour.images.add',
      targetType: 'tour',
      targetId: id,
      reason: body.url,
      before: { images: beforeImages },
      after: { images: nextImages },
      metadata: { sort: body.sort ?? null }
    })

    return success(toAdminTourDetailPayload(updated))
  })

  app.post('/v1/tours/:id/images/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const query = z.object({ purpose: z.enum(['gallery', 'cover']).default('gallery') }).parse(request.query)
    const tour = await app.prisma.tour.findUnique({ where: { id } })
    if (!tour) return reply.status(404).send({ code: 404, message: '旅游线路不存在', data: null })
    const uploaded = await persistMultipartUpload(app, request, `tour-${id}`, {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'tours', entityId: id, purpose: query.purpose, visibility: 'public' }
      ,imageOnly: true
    })
    let updated
    try {
      updated = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`Tour\` WHERE \`id\` = ${id} FOR UPDATE`
        const current = await tx.tour.findUniqueOrThrow({ where: { id } })
        const nextImages = insertImage(pickImages(current.images), uploaded.url)
        const saved = await tx.tour.update({
          where: { id },
          data: { images: nextImages, ...(query.purpose === 'cover' ? { coverImage: uploaded.url } : {}) },
          include: { batches: { orderBy: { departureDate: 'asc' } }, _count: { select: { bookings: true } } }
        })
        await syncTourImageReferences(tx, id, nextImages, saved.coverImage)
        return saved
      })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '旅游图片业务保存失败且 OSS 补偿清理失败') }
      throw error
    }
    return success({ assetId: uploaded.id, url: uploaded.url, tour: toAdminTourDetailPayload(updated) })
  })

  app.patch('/v1/tours/:id/images/order', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = imageOrderSchema.parse(request.body)
    const tour = await app.prisma.tour.findUnique({ where: { id } })
    if (!tour) {
      return reply.status(404).send({ code: 404, message: '旅游线路不存在', data: null })
    }

    const existingImages = pickImages(tour.images)
    const unknownImage = body.images.find((item) => !existingImages.includes(item))
    if (unknownImage) {
      return reply.status(400).send({ code: 400, message: '图片排序包含不存在的图片', data: null })
    }

    const updated = await app.prisma.$transaction(async tx => {
      const saved = await tx.tour.update({
        where: { id },
        data: { images: body.images },
        include: { batches: { orderBy: { departureDate: 'asc' } }, _count: { select: { bookings: true } } }
      })
      await syncTourImageReferences(tx, id, body.images, tour.coverImage)
      return saved
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'tour',
      action: 'tour.images.order',
      targetType: 'tour',
      targetId: id,
      before: { images: existingImages },
      after: { images: body.images }
    })

    return success(toAdminTourDetailPayload(updated))
  })

  app.delete('/v1/tours/:id/images', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { id } = request.params as { id: string }
    const body = deleteImageSchema.parse(request.body)
    const tour = await app.prisma.tour.findUnique({ where: { id } })
    if (!tour) {
      return reply.status(404).send({ code: 404, message: '旅游线路不存在', data: null })
    }

    if (body.url === tour.coverImage) {
      return reply.status(409).send({ code: 409, message: '封面图不能直接删除，请先更换封面图', data: null })
    }

    const beforeImages = pickImages(tour.images)
    const nextImages = beforeImages.filter((item) => item !== body.url)
    const updated = await app.prisma.$transaction(async tx => {
      const saved = await tx.tour.update({
        where: { id },
        data: { images: nextImages },
        include: { batches: { orderBy: { departureDate: 'asc' } }, _count: { select: { bookings: true } } }
      })
      await tx.fileAssetReference.deleteMany({ where: { ownerType: 'tour', ownerId: id, field: 'images', asset: { url: body.url } } })
      return saved
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'tour',
      action: 'tour.images.delete',
      targetType: 'tour',
      targetId: id,
      reason: body.url,
      before: { images: beforeImages },
      after: { images: nextImages }
    })

    return success(toAdminTourDetailPayload(updated))
  })

  app.put('/v1/tours/batches/:batchId/calendar', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { batchId } = request.params as { batchId: string }
    const body = updateTourCalendarSchema.parse(request.body)
    const batch = await app.prisma.tourBatch.findUnique({ where: { id: batchId }, select: { id: true, currentPeople: true } })
    if (!batch) {
      return reply.status(404).send({ code: 404, message: '旅游团期不存在', data: null })
    }

    const invalidStock = body.items.find((item) => item.stock < batch.currentPeople)
    if (invalidStock) {
      return reply.status(400).send({ code: 400, message: '库存不能低于当前已报名人数', data: null })
    }

    for (const item of body.items) {
      const date = parseDateOnly(item.date)
      if (!date) {
        return reply.status(400).send({ code: 400, message: '日历日期无效', data: null })
      }

      await app.prisma.tourBatchCalendar.upsert({
        where: { batchId_date: { batchId, date } },
        update: {
          adultPrice: yuanToCents(item.adultPrice),
          childPrice: yuanToCents(item.childPrice),
          stock: item.stock,
          status: item.status,
          remark: item.remark ?? null
        },
        create: {
          batchId,
          date,
          adultPrice: yuanToCents(item.adultPrice),
          childPrice: yuanToCents(item.childPrice),
          stock: item.stock,
          status: item.status,
          remark: item.remark ?? null
        }
      })
    }

    const items = await app.prisma.tourBatchCalendar.findMany({
      where: { batchId },
      orderBy: { date: 'asc' }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'tour',
      action: 'tour.calendar.update',
      targetType: 'tour_batch',
      targetId: batchId,
      after: { items: body.items.map((item) => ({ ...item })) },
      metadata: { itemCount: body.items.length, currentPeople: batch.currentPeople }
    })

    return success({ batchId, currentPeople: batch.currentPeople, items: items.map(toTourCalendarPayload) })
  })

  app.post('/v1/tours/bookings/:orderNo/refunds', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { orderNo } = request.params as { orderNo: string }
    const body = createRefundSchema.parse(request.body)
    const booking = await app.prisma.tourBooking.findUnique({
      where: { orderNo },
      include: { payments: { orderBy: { createdAt: 'desc' } } }
    })

    if (!booking) {
      return reply.status(404).send({ code: 404, message: '旅游报名不存在', data: null })
    }

    if (booking.status !== 'paid') {
      return reply.status(409).send({ code: 409, message: '仅已支付旅游订单可发起退款', data: null })
    }

    const payment = booking.payments.find((item) => item.status === 'success')
    if (!payment) {
      return reply.status(409).send({ code: 409, message: '旅游订单缺少成功支付单', data: null })
    }

    const amount = yuanToCents(body.amount)
    if (amount > payment.amount) {
      return reply.status(400).send({ code: 400, message: '退款金额不能超过已支付金额', data: null })
    }

    const refundNo = generateTourRefundNo()
    const refund = await app.prisma.tourBookingRefund.create({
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
      module: 'tour',
      action: 'tour.refund.create',
      targetType: 'tour_refund',
      targetId: refund.refundNo,
      reason: body.reason,
      after: { orderNo: booking.orderNo, paymentNo: payment.paymentNo, amount: body.amount, status: refund.status }
    })

    return success(toTourRefundPayload(refund))
  })

  app.patch('/v1/tours/bookings/:orderNo/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { orderNo } = request.params as { orderNo: string }
    const body = updateTourBookingStatusSchema.parse(request.body)
    const booking = await app.prisma.tourBooking.findUnique({
      where: { orderNo },
      include: {
        batch: true
      }
    })

    if (!booking) {
      return reply.status(404).send({ code: 404, message: '旅游报名不存在', data: null })
    }

    const statusFlow: Record<string, string[]> = {
      confirmed: ['paid'],
      departed: ['confirmed'],
      completed: ['departed']
    }
    const requiredBatchStatus: Record<string, string> = {
      confirmed: 'confirmed',
      departed: 'departed',
      completed: 'completed'
    }

    if (!statusFlow[body.status]?.includes(booking.status)) {
      return reply.status(409).send({ code: 409, message: '旅游订单状态流转不合法', data: null })
    }

    if (booking.batch.status !== requiredBatchStatus[body.status]) {
      return reply.status(409).send({
        code: 409,
        message: `团期状态需先更新为 ${requiredBatchStatus[body.status]} 后才能推进订单`,
        data: null
      })
    }

    const updated = await app.prisma.tourBooking.update({
      where: { id: booking.id },
      data: {
        status: body.status
      }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'tour',
      action: 'tour.booking.status.update',
      targetType: 'tour_booking',
      targetId: booking.id,
      reason: body.remark ?? null,
      before: { orderNo: booking.orderNo, status: booking.status, batchStatus: booking.batch.status },
      after: { orderNo: updated.orderNo, status: updated.status, batchStatus: booking.batch.status }
    })

    return success({
      orderNo: updated.orderNo,
      status: updated.status,
      batchStatus: booking.batch.status,
      remark: body.remark ?? null
    })
  })

  app.patch('/v1/tours/refunds/:refundNo/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (request.user.userType !== 'pc_admin') {
      return reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    }

    const { refundNo } = request.params as { refundNo: string }
    const body = reviewRefundSchema.parse(request.body)
    const refund = await app.prisma.tourBookingRefund.findUnique({ where: { refundNo }, include: { booking: { select: { id: true, orderNo: true, actualAmount: true, commissionFeeSnapshot: true } } } })
    if (!refund) {
      return reply.status(404).send({ code: 404, message: '退款申请不存在', data: null })
    }

    if (refund.status !== 'pending') {
      return reply.status(409).send({ code: 409, message: '退款申请已审核，不能重复处理', data: null })
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`TourBookingRefund\` WHERE \`id\` = ${refund.id} FOR UPDATE`
      const locked = await tx.tourBookingRefund.findUnique({ where: { id: refund.id }, include: { booking: { select: { id: true, orderNo: true, actualAmount: true, commissionFeeSnapshot: true } } } })
      if (!locked || locked.status !== 'pending') throw createHttpError(409, '退款申请已审核，不能重复处理')
      const next = await tx.tourBookingRefund.update({ where: { id: refund.id }, data: { status: body.action === 'approve' ? 'succeeded' : 'rejected', reviewRemark: body.remark ?? null, reviewedAt: new Date(), reviewedById: request.user.sub } })
      if (body.action === 'approve') {
        await applyCommissionRefundAdjustment(tx, locked.booking.id, locked.refundNo, locked.amount, request.user.sub, commissionableRefundCents(locked.booking.commissionFeeSnapshot, locked.amount))
        await recoverInviteRewardForRefund(tx, { orderType: 'tour', orderId: locked.booking.id, orderNo: locked.booking.orderNo, refundReference: locked.refundNo, refundAmountCents: locked.amount, paidAmountCents: locked.booking.actualAmount, actorId: request.user.sub })
      }
      return next
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'tour',
      action: 'tour.refund.review',
      targetType: 'tour_refund',
      targetId: refundNo,
      reason: body.remark ?? null,
      before: { status: refund.status },
      after: { status: updated.status, action: body.action, reviewRemark: updated.reviewRemark }
    })

    return success(toTourRefundPayload(updated))
  })
}
