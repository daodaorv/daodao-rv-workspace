import type { FastifyInstance } from 'fastify'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'

async function summarizeStoreVehicles(storeIds: string[]) {
  const summaries = new Map(storeIds.map(id => [id, { vehicleCount: 0, reviewCount: 0, scoreTotal: 0 }]))
  if (!storeIds.length) return summaries

  const vehicles = await prisma.vehicle.findMany({
    where: { storeId: { in: storeIds }, status: { not: 'retired' } },
    select: { id: true, storeId: true }
  })
  if (!vehicles.length) return summaries

  const ratings = await prisma.ratingReview.groupBy({
    by: ['targetId'],
    where: { type: 'VEHICLE', status: 'PUBLISHED', targetId: { in: vehicles.map(vehicle => vehicle.id) } },
    _sum: { rating: true },
    _count: { _all: true }
  })
  const ratingsByVehicle = new Map(ratings.map(rating => [rating.targetId, rating]))
  for (const vehicle of vehicles) {
    const summary = summaries.get(vehicle.storeId)!
    const rating = ratingsByVehicle.get(vehicle.id)
    summary.vehicleCount += 1
    summary.reviewCount += rating?._count._all ?? 0
    summary.scoreTotal += rating?._sum.rating ?? 0
  }
  return summaries
}

function publicStoreMetrics(summary?: { vehicleCount: number; reviewCount: number; scoreTotal: number }) {
  return {
    vehicleCount: summary?.vehicleCount ?? 0,
    reviewCount: summary?.reviewCount ?? 0,
    rating: summary?.reviewCount ? Math.round(summary.scoreTotal / summary.reviewCount * 10) / 10 : 0
  }
}

export async function registerStoreRoutes(app: FastifyInstance) {
  app.get('/v1/stores/cities', async () => {
    const cities = await prisma.city.findMany({
      include: {
        _count: {
          select: {
            stores: {
              where: { status: 'active' }
            }
          }
        }
      },
      orderBy: { name: 'asc' }
    })

    return success(
      cities.map((city) => ({
        id: city.id,
        name: city.name,
        storeCount: city._count.stores
      }))
    )
  })

  app.get('/v1/stores', async (request) => {
    const query = request.query as { cityId?: string; supportsCrossStoreReturn?: string }
    const stores = await prisma.store.findMany({
      where: {
        status: 'active',
        ...(query.supportsCrossStoreReturn === 'true' ? { supportsCrossStoreReturn: true, NOT: [{ latitude: 0, longitude: 0 }] } : {}),
        ...(query.cityId ? { cityId: query.cityId } : {})
      },
      include: { city: true },
      orderBy: [{ cityId: 'asc' }, { name: 'asc' }]
    })
    const summaries = await summarizeStoreVehicles(stores.map(store => store.id))

    return success(
      stores.map((store) => ({
        id: store.id,
        cityId: store.cityId,
        cityName: store.city.name,
        name: store.name,
        address: store.address,
        phone: store.phone,
        latitude: store.latitude,
        longitude: store.longitude,
        businessHours: store.businessHours,
        images: store.images,
        facilities: store.facilities,
        services: store.services,
        ...publicStoreMetrics(summaries.get(store.id)),
        supportsCrossStoreReturn: store.supportsCrossStoreReturn
      }))
    )
  })

  app.get('/v1/stores/:id', async (request, reply) => {
    const params = request.params as { id: string }
    const store = await prisma.store.findFirst({
      where: {
        id: params.id,
        status: 'active'
      },
      include: { city: true }
    })

    if (!store) {
      return reply.status(404).send({ code: 404, message: '门店不存在', data: null })
    }
    const summaries = await summarizeStoreVehicles([store.id])

    return success({
      id: store.id,
      cityId: store.cityId,
      cityName: store.city.name,
      name: store.name,
      address: store.address,
      phone: store.phone,
      latitude: store.latitude,
      longitude: store.longitude,
      businessHours: store.businessHours,
      openingDate: store.openingDate ?? '',
      description: store.description,
      images: store.images,
      facilities: store.facilities,
      services: store.services,
      ...publicStoreMetrics(summaries.get(store.id)),
      supportsCrossStoreReturn: store.supportsCrossStoreReturn
    })
  })
}
