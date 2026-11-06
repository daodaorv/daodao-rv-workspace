import { parseVehicleType } from '../../lib/vehicle-type-schema.js'
import { normalizeVehicleType, getVehicleTypeLabel, getVehicleTypeFilterValues } from '../../lib/vehicle-types.js'
import type { Prisma } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import { normalizeRichContent } from '../../lib/rich-content.js'

const listQuerySchema = z.object({
  type: z.unknown().transform(value => value === '' ? '' : parseVehicleType(value)).optional(),
  cityId: z.string().optional(),
  storeId: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const favoritesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
})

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
      }
    }
  }>
) {
  const price = centsToYuan(vehicle.rentalBasePriceCents)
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
    rentalPricing: {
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
    status: 'available',
    businessForms: { array_contains: ['rental'] }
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

async function ensureVehicleLockable(vehicleId: string, startDate: Date, endDate: Date) {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId }
  })

  if (!vehicle) {
    return { ok: false as const, statusCode: 404, message: '车辆不存在' }
  }

  if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) {
    return { ok: false as const, statusCode: 409, message: '该车辆未开放租赁业务' }
  }

  if (vehicle.status !== 'available') {
    return { ok: false as const, statusCode: 409, message: '车辆当前不可锁定' }
  }

  const activeLock = await prisma.vehicleLock.findFirst({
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
    const where = buildVehicleWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, vehicles] = await Promise.all([
      prisma.vehicle.count({ where }),
      prisma.vehicle.findMany({
        where,
        include: {
          store: {
            include: {
              city: true
            }
          }
        },
        orderBy: [{ storeId: 'asc' }, { rentalBasePriceCents: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      list: vehicles.map(toVehicleListItem),
      total,
      page: query.page,
      pageSize: query.pageSize
    })
  })

  app.get('/v1/vehicles/:id', async (request, reply) => {
    const params = request.params as { id: string }
    const vehicle = await prisma.vehicle.findUnique({
      where: { id: params.id },
      include: {
        store: {
          include: {
            city: true
          }
        }
      }
    })

    if (!vehicle || !Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) {
      return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    }

    const summary = toVehicleListItem(vehicle)
    const reviewWhere = { type: 'VEHICLE', targetId: vehicle.id, status: 'PUBLISHED' }
    const [vehicleReviewAggregate, vehicleReviews] = await Promise.all([
      prisma.ratingReview.aggregate({ where: reviewWhere, _count: { _all: true }, _avg: { rating: true } }),
      prisma.ratingReview.findMany({
        where: reviewWhere,
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { account: { select: { nickname: true, avatarAsset: { select: { url: true } } } } }
      })
    ])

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
      rating: vehicleReviewAggregate._avg.rating ?? vehicle.rating,
      ratingInfo: {
        average: vehicleReviewAggregate._avg.rating ?? vehicle.rating,
        count: vehicleReviewAggregate._count._all
      },
      reviews: vehicleReviews.map((review) => ({
        id: review.id,
        userName: review.account.nickname || '用户',
        userAvatar: review.account.avatarAsset?.url ?? '',
        rating: review.rating,
        content: review.content,
        date: review.createdAt.toISOString().slice(0, 10),
        images: Array.isArray(review.images) ? review.images : []
      })),
      announcement: '库存锁定 15 分钟，支持订单创建前价格确认。'
    })
  })

  app.post('/v1/vehicles/:id/favorite', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const accountId = request.user.sub
    const vehicle = await prisma.vehicle.findUnique({
      where: { id: params.id }
    })

    if (!vehicle || !Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) {
      return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    }

    const existing = await prisma.vehicleFavorite.findUnique({
      where: {
        accountId_vehicleId: {
          accountId,
          vehicleId: params.id
        }
      }
    })

    if (existing) {
      await prisma.vehicleFavorite.delete({
        where: { id: existing.id }
      })

      return success({ favorited: false }, '取消收藏成功')
    }

    await prisma.vehicleFavorite.create({
      data: {
        accountId,
        vehicleId: params.id
      }
    })

    return success({ favorited: true }, '收藏成功')
  })

  app.get('/v1/vehicles/favorites', { preHandler: [app.authenticate] }, async (request) => {
    const query = favoritesQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.limit

    const [total, favorites] = await Promise.all([
      prisma.vehicleFavorite.count({
        where: { accountId: request.user.sub, vehicle: { businessForms: { array_contains: ['rental'] } } }
      }),
      prisma.vehicleFavorite.findMany({
        where: { accountId: request.user.sub, vehicle: { businessForms: { array_contains: ['rental'] } } },
        include: {
          vehicle: {
            include: {
              store: {
                include: {
                  city: true
                }
              }
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit
      })
    ])

    return success({
      list: favorites.map((item) => ({
        id: item.id,
        vehicleId: item.vehicleId,
        favoritedAt: item.createdAt.toISOString(),
        vehicle: {
          ...toVehicleListItem(item.vehicle),
          isFavorite: true
        }
      })),
      total,
      page: query.page,
      limit: query.limit
    })
  })

  app.post('/v1/vehicles/lock', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = lockBodySchema.parse(request.body)
    const startDate = new Date(body.startDate)
    const endDate = new Date(body.endDate)

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
      return reply.status(400).send({ code: 400, message: '锁定时间范围无效', data: null })
    }

    const lockable = await ensureVehicleLockable(body.vehicleId, startDate, endDate)
    if (!lockable.ok) {
      return reply.status(lockable.statusCode).send({ code: lockable.statusCode, message: lockable.message, data: null })
    }

    const lock = await prisma.vehicleLock.create({
      data: {
        vehicleId: body.vehicleId,
        accountId: request.user.sub,
        orderNo: body.orderNo,
        startDate,
        endDate,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000)
      }
    })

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
    const lock = await prisma.vehicleLock.findFirst({
      where: {
        id: body.lockId,
        accountId: request.user.sub
      }
    })

    if (!lock) {
      return reply.status(404).send({ code: 404, message: '库存锁不存在', data: null })
    }

    const unlocked = await prisma.vehicleLock.update({
      where: { id: lock.id },
      data: {
        releasedAt: new Date()
      }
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


