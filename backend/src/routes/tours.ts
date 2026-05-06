import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  toAdminTourBookingPayload,
  toAdminTourDetailPayload,
  toAdminTourPayload
} from '../services/tour-service.js'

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

const updateTourSchema = z.object({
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

const updateTourBatchSchema = z.object({
  departureDate: z.string().trim().optional(),
  status: z.enum(['recruiting', 'confirmed', 'departed', 'completed', 'cancelled']).optional(),
  maxPeople: z.coerce.number().int().min(1).optional()
})

function yuanToCents(value: number) {
  return Math.round(value * 100)
}

function parseDepartureDate(value: string) {
  const date = new Date(`${value}T09:00:00+08:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

export async function registerAdminTourRoutes(app: FastifyInstance) {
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
}
