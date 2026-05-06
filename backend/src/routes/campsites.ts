import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  toAdminCampsiteBookingPayload,
  toAdminCampsiteDetailPayload,
  toAdminCampsitePayload
} from '../services/campsite-service.js'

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

const updateCampsiteSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  type: z.string().trim().min(1).max(40).optional(),
  address: z.string().trim().min(1).max(200).optional(),
  coverImage: z.string().trim().min(1).max(300).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  isHot: z.boolean().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  announcement: z.string().trim().max(300).nullable().optional(),
  description: z.string().trim().min(1).max(1000).optional(),
  descriptionHtml: z.string().trim().max(4000).nullable().optional(),
  images: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
  features: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  facilities: z.array(facilitySchema).max(30).optional(),
  checkInNotices: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  cancellationPolicy: z.array(cancellationPolicySchema).max(20).optional()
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

function yuanToCents(value: number) {
  return Math.round(value * 100)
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
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.type !== undefined ? { type: body.type } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.coverImage !== undefined ? { coverImage: body.coverImage } : {}),
        ...(body.minPrice !== undefined ? { minPrice: yuanToCents(body.minPrice) } : {}),
        ...(body.isHot !== undefined ? { isHot: body.isHot } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.announcement !== undefined ? { announcement: body.announcement || null } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.descriptionHtml !== undefined ? { descriptionHtml: body.descriptionHtml || null } : {}),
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
}
