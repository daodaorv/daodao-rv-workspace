import type { FastifyInstance } from 'fastify'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'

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
        vehicleCount: store.vehicleCount,
        rating: store.rating,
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
      vehicleCount: store.vehicleCount,
      rating: store.rating,
      reviewCount: store.reviewCount,
      supportsCrossStoreReturn: store.supportsCrossStoreReturn
    })
  })
}
