import { hostingAllowsNewRental, listedHostingBinding, requireListedHostingForRental } from '../../services/hosting-rental-admission.js'
import { parseVehicleType } from '../../lib/vehicle-type-schema.js'
import { normalizeVehicleType, getVehicleTypeLabel, getVehicleTypeFilterValues } from '../../lib/vehicle-types.js'
import type { Prisma } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { success } from '../../lib/response.js'
import { normalizeRichContent } from '../../lib/rich-content.js'
import { chinaDate, loadActiveRentalPriceRules, quoteVehicleRental, type RentalPriceRule } from '../../services/vehicle-rental-pricing-service.js'

const listQuerySchema = z.object({
  type: z.unknown().transform(value => value === '' ? '' : parseVehicleType(value)).optional(),
  cityId: z.string().optional(),
  storeId: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const favoritesQuerySchema = listQuerySchema.pick({ page: true, pageSize: true }).strict()
const favoriteBodySchema = z.object({ favorited: z.boolean() }).strict()

async function requireFavoriteCustomer(request: FastifyRequest) {
  if (request.user.userType !== 'customer') throw createBusinessHttpError(403, '请使用客户账号管理车辆收藏')
}

function isPublicRentalVehicle(vehicle: { businessForms: Prisma.JsonValue; status: string; brandModelProfile: { status: string } | null }) {
  return Array.isArray(vehicle.businessForms) && vehicle.businessForms.includes('rental') &&
    vehicle.status === 'available' && vehicle.brandModelProfile?.status === 'active'
}

async function loadPublicVehicleRatings(vehicleId: string, page: number, pageSize: number) {
  const where = { type: 'VEHICLE', targetId: vehicleId, status: 'PUBLISHED' }
  const [aggregate, reviews] = await prisma.$transaction([
    prisma.ratingReview.aggregate({ where, _count: { _all: true }, _avg: { rating: true } }),
    prisma.ratingReview.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        rating: true,
        content: true,
        createdAt: true,
        images: true,
        account: { select: { nickname: true, avatarAsset: { select: { url: true } } } }
      }
    })
  ])
  const total = aggregate._count._all
  return {
    list: reviews.map(review => ({
      id: review.id,
      userName: review.account.nickname || '用户',
      userAvatar: review.account.avatarAsset?.url ?? '',
      rating: review.rating,
      content: review.content,
      date: review.createdAt.toISOString().slice(0, 10),
      images: Array.isArray(review.images) ? review.images : []
    })),
    total,
    averageRating: aggregate._avg.rating ?? 0,
    page,
    pageSize,
    hasMore: page * pageSize < total
  }
}

const lockBodySchema = z.object({
  vehicleId: z.string().min(1),
  orderNo: z.string().min(1).optional(),
  startDate: z.string().min(1),
  endDate: z.string().min(1)
})

const unlockBodySchema = z.object({
  lockId: z.string().min(1)
})

function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
function priceDate(value: unknown) { return value === undefined || value === '' ? chinaDate(Date.now()) : dateKey.parse(value) }



function normalizeTransmission(transmission: string) {
  if (transmission === 'automatic') {
    return '自动挡'
  }

  if (transmission === 'manual') {
    return '手动挡'
  }

  return transmission
}

function toVehicleListItem(
  vehicle: Prisma.VehicleGetPayload<{
    include: {
      store: {
        include: {
          city: true
        }
      },
      brandModelProfile: true
    }
  }>,
  date: string,
  rules: RentalPriceRule[]
) {
  let dailyPriceCents: number | null = null
  if (vehicle.brandModelProfile?.status === 'active') {
    const pickupTime = new Date(`${date}T02:00:00Z`)
    try {
      dailyPriceCents = quoteVehicleRental({ vehicleId: vehicle.id, brandModelProfileId: vehicle.brandModelProfile.id,
        cityId: vehicle.store.cityId, storeId: vehicle.storeId, cityName: vehicle.store.city.name,
        basePriceCents: vehicle.brandModelProfile.rentalBasePriceCents,
        pickupTime, returnTime: new Date(pickupTime.getTime() + 86400000), rules }).days[0].finalDailyPriceCents
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('未配置车辆日租价格')) throw error
    }
  }
  const price = dailyPriceCents === null ? null : centsToYuan(dailyPriceCents)
  const images = Array.isArray(vehicle.images) ? vehicle.images : []
  const features = Array.isArray(vehicle.features) ? vehicle.features : []
  const tags = Array.isArray(vehicle.tags) ? vehicle.tags : []

  return {
    id: vehicle.id,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    type: getVehicleTypeLabel(vehicle.vehicleType),
    typeCode: normalizeVehicleType(vehicle.vehicleType),
    status: vehicle.status,
    price,
    basePrice: price,
    priceUnavailable: price === null,
    rentalPricing: price === null ? null : {
      basePrice: price,
      cityAdjustment: 0,
      seasonAdjustment: 0,
      customAdjustment: 0,
      finalDailyPrice: price
    },
    image: vehicle.image,
    images,
    seats: vehicle.seats,
    beds: vehicle.beds,
    transmission: normalizeTransmission(vehicle.transmission),
    fuelType: vehicle.fuelType,
    richContent: normalizeRichContent(vehicle.richContent),
    features,
    tags,
    rating: vehicle.rating,
    reviewCount: vehicle.reviewCount,
    available: vehicle.status === 'available',
    storeId: vehicle.storeId,
    storeName: vehicle.store.name,
    cityId: vehicle.store.cityId,
    cityName: vehicle.store.city.name,
    store: {
      id: vehicle.store.id,
      name: vehicle.store.name,
      address: vehicle.store.address,
      phone: vehicle.store.phone,
      businessHours: vehicle.store.businessHours
    }
  }
}
function buildVehicleWhere(input: z.infer<typeof listQuerySchema>) {
  const now = new Date()
  const where: Prisma.VehicleWhereInput = {
    ...hostingAllowsNewRental,
    status: 'available',
    businessForms: { array_contains: ['rental'] },
    brandModelProfile: { is: { status: 'active' } }
  }

  if (input.type) where.vehicleType = { in: getVehicleTypeFilterValues(input.type) }

  if (input.cityId) {
    where.store = {
      cityId: input.cityId
    }
  }

  if (input.storeId) {
    where.storeId = input.storeId
  }

  if (input.startDate && input.endDate) {
    const startDate = new Date(input.startDate)
    const endDate = new Date(input.endDate)

    where.locks = {
      none: {
        releasedAt: null,
        expiresAt: {
          gt: now
        },
        startDate: {
          lte: endDate
        },
        endDate: {
          gte: startDate
        }
      }
    }
  } else {
    where.locks = {
      none: {
        releasedAt: null,
        expiresAt: {
          gt: now
        }
      }
    }
  }

  return where
}

async function ensureVehicleLockable(tx: Prisma.TransactionClient, vehicleId: string, startDate: Date, endDate: Date) {
  await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${vehicleId} FOR UPDATE`
  const vehicle = await tx.vehicle.findUnique({
    where: { id: vehicleId }
  })

  if (!vehicle) {
    return { ok: false as const, statusCode: 404, message: '车辆不存在' }
  }

  if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) {
    return { ok: false as const, statusCode: 409, message: '该车辆未开放租赁业务' }
  }

  await requireListedHostingForRental(tx, vehicleId)

  if (vehicle.status !== 'available') {
    return { ok: false as const, statusCode: 409, message: '车辆当前不可锁定' }
  }

  const activeLock = await tx.vehicleLock.findFirst({
    where: {
      vehicleId,
      releasedAt: null,
      expiresAt: {
        gt: new Date()
      },
      startDate: {
        lte: endDate
      },
      endDate: {
        gte: startDate
      }
    }
  })

  if (activeLock) {
    return { ok: false as const, statusCode: 409, message: '车辆库存已锁定' }
  }

  return { ok: true as const }
}

export async function registerVehicleRoutes(app: FastifyInstance) {
  app.get('/v1/vehicles', async (request) => {
    const query = listQuerySchema.parse(request.query)
    const date = priceDate(query.startDate)
    const where = buildVehicleWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, vehicles, rules] = await Promise.all([
      prisma.vehicle.count({ where }),
      prisma.vehicle.findMany({
        where,
        include: {
          store: {
            include: {
              city: true
            }
          },
          brandModelProfile: true
        },
        orderBy: [{ storeId: 'asc' }, { brandModelProfile: { rentalBasePriceCents: 'asc' } }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      }),
      loadActiveRentalPriceRules(prisma)
    ])

    return success({
      list: vehicles.map(vehicle => toVehicleListItem(vehicle, date, rules as RentalPriceRule[])),
      total,
      page: query.page,
      pageSize: query.pageSize
    })
  })

  app.get('/v1/vehicles/:id/pricing-calendar', async (request, reply) => {
    const { id } = request.params as { id: string }
    const query = z.object({ startDate: dateKey, endDate: dateKey }).parse(request.query)
    const start = Date.parse(`${query.startDate}T02:00:00Z`)
    const end = Date.parse(`${query.endDate}T02:00:00Z`)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start >= 550 * 86400000) {
      return reply.status(400).send({ code: 400, message: '日期范围最多 550 天', data: null })
    }
    const vehicle = await prisma.vehicle.findFirst({ where: { id, ...hostingAllowsNewRental }, include: { store: { include: { city: true } }, brandModelProfile: true } })
    if (!vehicle || !Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    const rules = await loadActiveRentalPriceRules(prisma)
    const days = []
    for (let time = start; time <= end; time += 86400000) {
      const date = chinaDate(time)
      let price: number | null = null
      if (vehicle.brandModelProfile?.status === 'active') {
        try {
          price = centsToYuan(quoteVehicleRental({ vehicleId: id, brandModelProfileId: vehicle.brandModelProfile.id,
            cityId: vehicle.store.cityId, storeId: vehicle.storeId, cityName: vehicle.store.city.name, basePriceCents: vehicle.brandModelProfile.rentalBasePriceCents,
            pickupTime: new Date(time), returnTime: new Date(time + 86400000), rules }).days[0].finalDailyPriceCents)
        } catch (error) {
          if (!(error instanceof Error) || !error.message.includes('未配置车辆日租价格')) throw error
        }
      }
      days.push({ date, price, priceUnavailable: price === null })
    }
    return success({ vehicleId: id, days })
  })

  app.get('/v1/vehicles/:id/ratings', async (request, reply) => {
    const { id } = request.params as { id: string }
    const { page, pageSize } = listQuerySchema.pick({ page: true, pageSize: true }).parse(request.query)
    const vehicle = await prisma.vehicle.findFirst({
      where: { id, ...hostingAllowsNewRental },
      select: { businessForms: true, status: true, brandModelProfile: { select: { status: true } } }
    })
    if (!vehicle || !isPublicRentalVehicle(vehicle)) {
      return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    }
    return success(await loadPublicVehicleRatings(id, page, pageSize))
  })

  app.get('/v1/vehicles/:id', async (request, reply) => {
    const params = request.params as { id: string }
    const date = priceDate((request.query as { startDate?: string }).startDate)
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: params.id, ...hostingAllowsNewRental },
      include: {
        store: {
          include: {
            city: true
          }
        },
        brandModelProfile: true
      }
    })

    if (!vehicle || !isPublicRentalVehicle(vehicle)) {
      return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    }

    const [priceRules, vehicleRatings] = await Promise.all([
      loadActiveRentalPriceRules(prisma),
      loadPublicVehicleRatings(vehicle.id, 1, 10)
    ])
    const summary = toVehicleListItem(vehicle, date, priceRules as RentalPriceRule[])

    return success({
      ...summary,
      richContent: normalizeRichContent(vehicle.richContent),
      parameters: vehicle.parameters ?? {},
      dimensions: vehicle.dimensions ?? {},
      sleepCapacity: vehicle.beds,
      gallery: summary.images,
      weeklyDiscount: 0.9,
      monthlyDiscount: 0.8,
      specifications: {
        fuelType: vehicle.fuelType,
        transmission: summary.transmission,
        seats: vehicle.seats,
        beds: vehicle.beds,
        dimensions: vehicle.dimensions ?? {}
      },
      equipment: summary.features,
      insurance: {
        basic: 50,
        standard: 80,
        comprehensive: 120
      },
      services: [
        { id: 'pickup', name: '门店交付', price: 0, description: '按预约时间到店取车' },
        { id: 'support', name: '客服支持', price: 0, description: '订单周期内在线支持' }
      ],
      rating: vehicleRatings.averageRating,
      ratingInfo: {
        average: vehicleRatings.averageRating,
        count: vehicleRatings.total
      },
      reviews: vehicleRatings.list,
      announcement: '库存锁定 15 分钟，支持订单创建前价格确认。'
    })
  })

  app.get('/v1/vehicles/:id/favorite', { preHandler: [app.authenticate, requireFavoriteCustomer] }, async (request) => {
    const { id: vehicleId } = request.params as { id: string }
    const favorite = await prisma.vehicleFavorite.findUnique({
      where: { accountId_vehicleId: { accountId: request.user.sub, vehicleId } },
      select: { id: true }
    })
    return success({ vehicleId, favorited: Boolean(favorite) })
  })

  app.put('/v1/vehicles/:id/favorite', { preHandler: [app.authenticate, requireFavoriteCustomer] }, async (request, reply) => {
    const { id: vehicleId } = request.params as { id: string }
    const { favorited } = favoriteBodySchema.parse(request.body)
    const accountId = request.user.sub
    if (favorited) {
      const vehicle = await prisma.vehicle.findFirst({
        where: { id: vehicleId, ...hostingAllowsNewRental },
        select: { businessForms: true, status: true, brandModelProfile: { select: { status: true } } }
      })
      if (!vehicle || !isPublicRentalVehicle(vehicle)) {
        return reply.status(404).send({ code: 404, message: '车辆已不可预订', data: null })
      }
      await prisma.vehicleFavorite.createMany({ data: [{ accountId, vehicleId }], skipDuplicates: true })
    } else {
      await prisma.vehicleFavorite.deleteMany({ where: { accountId, vehicleId } })
    }
    return success({ vehicleId, favorited }, favorited ? '收藏成功' : '已取消收藏')
  })

  app.get('/v1/vehicles/favorites', { preHandler: [app.authenticate, requireFavoriteCustomer] }, async (request) => {
    const query = favoritesQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize

    const [total, favorites, rules] = await Promise.all([
      prisma.vehicleFavorite.count({
        where: { accountId: request.user.sub }
      }),
      prisma.vehicleFavorite.findMany({
        where: { accountId: request.user.sub },
        include: {
          vehicle: {
            include: {
              store: {
                include: {
                  city: true
                }
              },
              brandModelProfile: true,
              _count: { select: { hostingBindings: true } },
              hostingBindings: { where: listedHostingBinding, select: { id: true }, take: 1 }
            }
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      }),
      loadActiveRentalPriceRules(prisma)
    ])

    return success({
      list: favorites.map((item) => ({
        id: item.id,
        vehicleId: item.vehicleId,
        favoritedAt: item.createdAt.toISOString(),
        vehicle: isPublicRentalVehicle(item.vehicle) && (!item.vehicle._count.hostingBindings || item.vehicle.hostingBindings.length) ? {
          ...toVehicleListItem(item.vehicle, chinaDate(Date.now()), rules as RentalPriceRule[]),
          isFavorite: true
        } : null
      })),
      total,
      page: query.page,
      pageSize: query.pageSize
    })
  })

  app.post('/v1/vehicles/lock', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = lockBodySchema.parse(request.body)
    const startDate = new Date(body.startDate)
    const endDate = new Date(body.endDate)

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
      return reply.status(400).send({ code: 400, message: '锁定时间范围无效', data: null })
    }

    const lock = await prisma.$transaction(async tx => {
      if (body.orderNo) {
        await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`orderNo\` = ${body.orderNo} FOR UPDATE`
        const order = await tx.order.findUnique({ where: { orderNo: body.orderNo } })
        if (!order || order.accountId !== request.user.sub || order.vehicleId !== body.vehicleId) throw createBusinessHttpError(403, '无权锁定该订单车辆')
        if (order.status !== 'pending') throw createBusinessHttpError(409, '当前订单状态不可临时锁定车辆')
      }
      const lockable = await ensureVehicleLockable(tx, body.vehicleId, startDate, endDate)
      if (!lockable.ok) throw createBusinessHttpError(lockable.statusCode, lockable.message)
      return tx.vehicleLock.create({ data: {
        vehicleId: body.vehicleId, accountId: request.user.sub, orderNo: body.orderNo,
        startDate, endDate, expiresAt: new Date(Date.now() + 15 * 60 * 1000), lockType: 'customer_temporary'
      } })
    }, { isolationLevel: 'ReadCommitted' })

    return success(
      {
        lockId: lock.id,
        expiresAt: lock.expiresAt.toISOString()
      },
      '库存锁定成功'
    )
  })

  app.post('/v1/vehicles/unlock', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = unlockBodySchema.parse(request.body)
    const reference = await prisma.vehicleLock.findFirst({
      where: {
        id: body.lockId,
        accountId: request.user.sub
      }
    })

    if (!reference) {
      return reply.status(404).send({ code: 404, message: '库存锁不存在', data: null })
    }

    const unlocked = await prisma.$transaction(async tx => {
      if (reference.orderNo) await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`orderNo\` = ${reference.orderNo} FOR UPDATE`
      await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${reference.vehicleId} FOR UPDATE`
      const lock = await tx.vehicleLock.findUniqueOrThrow({ where: { id: reference.id } })
      if (lock.accountId !== request.user.sub || lock.lockType !== 'customer_temporary') throw createBusinessHttpError(409, '正式订单库存锁不可在此释放')
      if (lock.releasedAt) return lock
      return tx.vehicleLock.update({ where: { id: lock.id }, data: { releasedAt: new Date() } })
    })

    return success(
      {
        lockId: unlocked.id,
        unlocked: true,
        unlockedAt: unlocked.releasedAt?.toISOString()
      },
      '库存已释放'
    )
  })
}


