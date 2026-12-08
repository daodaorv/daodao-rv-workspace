import { saveBusinessMedia, uploadBusinessDraft } from '../services/business-draft-media.js'
import { resolveGalleryAssets } from '../services/gallery-media-references.js'
import { richContentSchema } from '../lib/rich-content.js'
import { customAlphabet } from 'nanoid'
import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import { success } from '../lib/response.js'
import {
  toAdminCampsiteBookingPayload,
  toAdminCampsiteDetailPayload,
  campsiteRefundStatusText,
  toAdminCampsitePayload
} from '../services/campsite-service.js'
import { createAdminAuditLog } from './admin-system.js'
import { requestCampsiteRefund, reviewCampsiteRefund, refreshCampsiteRefund } from '../services/campsite-refund-service.js'
import { createHttpError, resolveDataScope } from './admin-helpers.js'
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

async function syncCampsiteImageReferences(prisma: Prisma.TransactionClient | PrismaClient, campsiteId: string, images: string[], coverImage: string) {
  const urls = [...new Set([...images, coverImage])]
  const assets = await resolveGalleryAssets(prisma, urls)
  await prisma.fileAssetReference.deleteMany({ where: { ownerType: 'campsite', ownerId: campsiteId } })
  const data = assets.flatMap(asset => [
    ...(images.includes(asset.url) ? [{ assetId: asset.id, ownerType: 'campsite', ownerId: campsiteId, field: 'images', purpose: 'gallery', sort: images.indexOf(asset.url), visibility: 'public' }] : []),
    ...(asset.url === coverImage ? [{ assetId: asset.id, ownerType: 'campsite', ownerId: campsiteId, field: 'coverImage', purpose: 'cover', sort: 0, visibility: 'public' }] : [])
  ])
  if (data.length) await prisma.fileAssetReference.createMany({ data, skipDuplicates: true })
}

const updateCampsiteSchema = z.object({
  responsibleStoreId: z.string().trim().min(1).optional(),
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
  responsibleStoreId: z.string({ required_error: '请选择责任门店' }).trim().min(1, '请选择责任门店'),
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
  requestKey: z.string().trim().min(8).max(100),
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
    statusText: campsiteRefundStatusText(refund.status),
    reviewRemark: refund.reviewRemark ?? null,
    reviewedAt: refund.reviewedAt?.toISOString() ?? null,
    createdAt: refund.createdAt.toISOString()
  }
}

export async function registerAdminCampsiteRoutes(app: FastifyInstance, mobile = false) {
  async function authorize(request: FastifyRequest, action = 'campsite.resources.manage') {
    const userType = mobile ? 'mobile_admin' : 'pc_admin'
    if (request.user.userType !== userType) throw createHttpError(403, '需要管理端权限')
    const staff = await app.prisma.account.findFirst({ where: { id: request.user.sub, userType, status: 'active' }, select: { roles: true, adminStoreId: true } })
    if (!staff) throw createHttpError(403, '需要在职员工账号')
    const roles = normalizeRoleValues(staff.roles)
    if (!mobile) {
      const storeScope = resolveDataScope(staff).type === 'store'
      if (action === 'campsite.bookings.operate') {
        const archive = (request.body as { status?: string } | undefined)?.status === 'completed'
        if (archive && !storeScope) return null
        if (archive || !staff.adminStoreId) throw createHttpError(403, '需要责任门店的在职员工办理')
        return staff.adminStoreId
      }
      if (!storeScope) return null
      if (action !== 'campsite.bookings.view' || !staff.adminStoreId) throw createHttpError(403, '需要平台资源管理权限')
      return staff.adminStoreId
    }
    if (!(await resolveRolePermissions(app.prisma, roles)).includes(action)) throw createHttpError(403, '无营地操作权限')
    if (action !== 'campsite.bookings.operate' && roles.some(role => role.code === 'pc_admin')) return null
    if (action === 'campsite.resources.manage' || !staff.adminStoreId) throw createHttpError(403, '需要有效责任门店授权')
    return staff.adminStoreId
  }
  app.get('/v1/campsites/store-options', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    return success(await app.prisma.store.findMany({ where: { status: 'active' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }))
  })
  app.get('/v1/campsites', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)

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

  app.get('/v1/campsites/booking-options', { preHandler: [app.authenticate] }, async request => {
    const storeId = await authorize(request, 'campsite.bookings.view')
    return success(await app.prisma.campsite.findMany({ where: storeId ? { responsibleStoreId: storeId } : {}, select: { id: true, name: true }, orderBy: { name: 'asc' } }))
  })
  app.get('/v1/campsites/bookings', { preHandler: [app.authenticate] }, async (request) => {
    const storeId = await authorize(request, 'campsite.bookings.view')

    const query = listAdminBookingsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(storeId ? { campsite: { responsibleStoreId: storeId } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.campsiteId ? { campsiteId: query.campsiteId } : {})
    }

    const [total, bookings, actor] = await Promise.all([
      app.prisma.campsiteBooking.count({ where }),
      app.prisma.campsiteBooking.findMany({
        where,
        include: {
          campsite: true,
          siteType: true,
          refunds: { orderBy: { createdAt: 'desc' } },
          payments: {
            orderBy: {
              createdAt: 'desc'
            }
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      }),
      app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { adminStoreId: true } })
    ])

    return success({
      bookings: bookings.map(booking => ({ ...toAdminCampsiteBookingPayload(booking), refunds: booking.refunds.map(toCampsiteRefundPayload), canOperate: (!mobile && !storeId && booking.status === 'checked_out') || Boolean(actor?.adminStoreId && actor.adminStoreId === booking.campsite.responsibleStoreId) })),
      pagination: {
        current: query.page,
        pageSize: query.pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
      }
    })
  })

  app.post('/v1/campsites/assets/draft', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    return success(await uploadBusinessDraft(app, request, 'campsites'))
  })

  app.post('/v1/campsites', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const body = createCampsiteSchema.parse(request.body)
    const id = body.id ?? `campsite_${Date.now()}`
    const created = await saveBusinessMedia(app, request.user.sub, 'campsites', [{ ownerId: id, title: body.name, urls: [body.coverImage] }], async (tx, urls) => {
      const cover = urls.get(body.coverImage) ?? body.coverImage
      if (!(await tx.store.findFirst({ where: { id: body.responsibleStoreId, status: 'active' } }))) throw createHttpError(400, '请选择有效责任门店')
      const created = await tx.campsite.create({
        data: {
          id,
          responsibleStore: { connect: { id: body.responsibleStoreId } },
          ...(body.cityId ? { city: { connect: { id: body.cityId } } } : {}),
          name: body.name,
          type: body.type,
          address: body.address,
          latitude: body.latitude,
          longitude: body.longitude,
          coverImage: cover,
          minPrice: yuanToCents(body.minPrice),
          description: body.description,
          status: body.status,
          isHot: body.isHot,
          images: [cover],
          tags: [],
          features: [],
          facilities: [],
          checkInNotices: [],
          cancellationPolicy: [],
          reviews: []
        },
        include: { city: { select: { id: true, name: true } }, siteTypes: true, _count: { select: { bookings: true } } }
      })
      await syncCampsiteImageReferences(tx, created.id, [cover], cover)
      await createAdminAuditLog({ prisma: tx }, { ...getActor(request), module: 'campsite', action: 'campsite.create', targetType: 'campsite', targetId: created.id, after: toAdminCampsiteDetailPayload(created) })
      return created
    })
    return success(toAdminCampsiteDetailPayload(created))
  })

  app.get('/v1/campsites/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)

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
      return reply.status(404).send({ code: 404, message: '营地不存在', data: null })
    }

    return success(toAdminCampsiteDetailPayload(campsite))
  })

  app.post('/v1/campsites/:id/images/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const query = z.object({ purpose: z.enum(['gallery', 'cover']).default('gallery') }).parse(request.query)
    const campsite = await app.prisma.campsite.findUnique({ where: { id } })
    if (!campsite) return reply.status(404).send({ code: 404, message: '营地不存在', data: null })
    const uploaded = await persistMultipartUpload(app, request, `campsite-${id}`, {
      allowLibrarySelection: true,
      archive: { domain: 'campsites', ownerId: id, title: campsite.name },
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

  app.patch('/v1/campsites/:id', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)

    const { id } = request.params as { id: string }
    const body = updateCampsiteSchema.parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      if (body.responsibleStoreId && !(await tx.store.findFirst({ where: { id: body.responsibleStoreId, status: 'active' } }))) throw createHttpError(400, '责任门店不存在或已停用')
      const existing = await tx.campsite.findUnique({ where: { id }, select: { id: true, responsibleStoreId: true } })

      if (!existing) {
        throw createHttpError(404, '营地不存在')
      }

      const updated = await tx.campsite.update({
        where: { id },
        data: {
          ...(body.responsibleStoreId ? { responsibleStore: { connect: { id: body.responsibleStoreId } } } : {}),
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
        await syncCampsiteImageReferences(tx, id, Array.isArray(updated.images) ? updated.images.filter((item): item is string => typeof item === 'string') : [], updated.coverImage)
      }
      await createAdminAuditLog({ prisma: tx }, { ...getActor(request), module: 'campsite', action: 'campsite.profile.update', targetType: 'campsite', targetId: id, before: { responsibleStoreId: existing.responsibleStoreId }, after: { responsibleStoreId: updated.responsibleStoreId, changedFields: Object.keys(body) } })
      return updated
    })
    return success(toAdminCampsiteDetailPayload(updated))
  })

  app.post('/v1/campsites/:id/site-types', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const body = updateSiteTypeSchema.required({ name: true, description: true, area: true, capacity: true, price: true, totalStock: true }).parse(request.body)
    const site = await app.prisma.$transaction(async tx => {
      if (!await tx.campsite.findUnique({ where: { id } })) throw createHttpError(404, '营地不存在')
      const created = await tx.campsiteSiteType.create({ data: { ...body, id: 'campsite_site_' + customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 16)(), campsiteId: id, price: yuanToCents(body.price) } })
      await createAdminAuditLog({ prisma: tx }, { ...getActor(request), module: 'campsite', action: 'campsite.site-type.create', targetType: 'campsite_site_type', targetId: created.id, after: { campsiteId: id, name: created.name } })
      return created
    })
    return success({ id: site.id })
  })

  app.patch('/v1/campsites/site-types/:siteTypeId', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)

    const { siteTypeId } = request.params as { siteTypeId: string }
    const body = updateSiteTypeSchema.parse(request.body)
    const existing = await app.prisma.campsiteSiteType.findUnique({
      where: { id: siteTypeId },
      select: { id: true, campsiteId: true }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '营位类型不存在', data: null })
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
    await authorize(request)

    const { id } = request.params as { id: string }
    const body = imageSchema.parse(request.body)
    const campsite = await app.prisma.campsite.findUnique({ where: { id } })
    if (!campsite) {
      return reply.status(404).send({ code: 404, message: '营地不存在', data: null })
    }

    const beforeImages = pickImages(campsite.images)
    const nextImages = insertImage(beforeImages, body.url, body.sort)
    const updated = await app.prisma.$transaction(async tx => {
      const saved = await tx.campsite.update({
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
      await syncCampsiteImageReferences(tx, id, nextImages, saved.coverImage)
      return saved
    })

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
    await authorize(request)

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

    const updated = await app.prisma.$transaction(async tx => {
      const saved = await tx.campsite.update({
        where: { id },
        data: { images: body.images },
        include: {
          city: { select: { id: true, name: true } },
          siteTypes: { orderBy: { sort: 'asc' } },
          _count: { select: { bookings: true } }
        }
      })
      await syncCampsiteImageReferences(tx, id, body.images, saved.coverImage)
      return saved
    })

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
    await authorize(request)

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
    const updated = await app.prisma.$transaction(async tx => {
      const saved = await tx.campsite.update({
        where: { id },
        data: { images: nextImages },
        include: {
          city: { select: { id: true, name: true } },
          siteTypes: { orderBy: { sort: 'asc' } },
          _count: { select: { bookings: true } }
        }
      })
      await syncCampsiteImageReferences(tx, id, nextImages, saved.coverImage)
      return saved
    })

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
    await authorize(request)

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
    await authorize(request)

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

  app.post('/v1/campsites/bookings/:orderNo/refunds', { preHandler: app.authenticate }, async request => {
    await authorize(request, 'campsite.resources.manage')
    const { orderNo } = request.params as { orderNo: string }
    const body = createRefundSchema.parse(request.body)
    const refund = await requestCampsiteRefund(app.prisma, { ...body, orderNo, amount: yuanToCents(body.amount), refundNo: generateCampsiteRefundNo() }, getActor(request))
    return success(toCampsiteRefundPayload(refund))
  })
  app.patch('/v1/campsites/refunds/:refundNo/review', { preHandler: app.authenticate }, async request => {
    await authorize(request, 'campsite.resources.manage')
    const { refundNo } = request.params as { refundNo: string }
    const body = reviewRefundSchema.parse(request.body)
    return success(toCampsiteRefundPayload(await reviewCampsiteRefund(app.prisma, refundNo, body.action, body.remark, getActor(request))))
  })
  app.post('/v1/campsites/refunds/:refundNo/query', { preHandler: app.authenticate }, async request => {
    await authorize(request, 'campsite.resources.manage')
    const { refundNo } = request.params as { refundNo: string }
    return success(toCampsiteRefundPayload(await refreshCampsiteRefund(app.prisma, refundNo)))
  })

  app.patch('/v1/campsites/bookings/:orderNo/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    const storeId = await authorize(request, 'campsite.bookings.operate')

    const { orderNo } = request.params as { orderNo: string }
    const body = updateBookingStatusSchema.parse(request.body)
    const booking = await app.prisma.campsiteBooking.findUnique({
      where: { orderNo }, include: { campsite: { select: { responsibleStoreId: true } } }
    })

    if (!booking || (storeId && booking.campsite.responsibleStoreId !== storeId)) {
      return reply.status(404).send({ code: 404, message: '营地预订不存在', data: null })
    }

    if (mobile && body.status === 'completed') throw createHttpError(403, '归档需由平台办理')
    const statusFlow: Record<string, string[]> = {
      confirmed: ['paid'],
      checked_in: ['confirmed'],
      checked_out: ['checked_in'],
      completed: ['checked_out']
    }

    if (!statusFlow[body.status]?.includes(booking.status)) {
      return reply.status(409).send({ code: 409, message: '营地订单状态流转不合法', data: null })
    }

    await app.prisma.$transaction(async tx => {
      const changed = await tx.campsiteBooking.updateMany({ where: { id: booking.id, status: booking.status, ...(storeId ? { campsite: { responsibleStoreId: storeId } } : {}) }, data: { status: body.status } })
      if (!changed.count) throw createHttpError(409, '订单状态或责任门店已变化，请刷新')
      await createAdminAuditLog({ prisma: tx }, {
        ...getActor(request),
        module: 'campsite',
        action: 'campsite.booking.status.update',
        targetType: 'campsite_booking',
        targetId: booking.id,
        reason: body.remark ?? null,
        before: { orderNo: booking.orderNo, status: booking.status },
        after: { orderNo: booking.orderNo, status: body.status }
      })
    })

    return success({
      orderNo: booking.orderNo,
      status: body.status,
      remark: body.remark ?? null
    })
  })

}
