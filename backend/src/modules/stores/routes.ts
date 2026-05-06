import { FastifyInstance } from "fastify";

export async function storeRoutes(app: FastifyInstance) {
  app.get("/v1/stores/cities", async () => {
    const cities = await app.prisma.city.findMany({
      include: {
        _count: {
          select: { stores: true }
        }
      },
      orderBy: { id: "asc" }
    });

    return {
      code: 0,
      message: "success",
      data: cities.map((city) => ({
        id: city.id,
        name: city.name,
        storeCount: city._count.stores
      }))
    };
  });

  app.get("/v1/stores", async (request) => {
    const cityId = (request.query as { cityId?: string }).cityId;
    const stores = await app.prisma.store.findMany({
      where: cityId ? { cityId } : undefined,
      include: { city: true },
      orderBy: { id: "asc" }
    });

    return {
      code: 0,
      message: "success",
      data: stores.map((store) => ({
        id: store.id,
        name: store.name,
        cityId: store.cityId,
        cityName: store.city.name,
        address: store.address,
        phone: store.phone,
        latitude: store.latitude,
        longitude: store.longitude,
        businessHours: store.businessHours,
        vehicleCount: store.vehicleCount,
        rating: store.rating,
        images: store.images,
        facilities: store.facilities,
        services: store.services
      }))
    };
  });

  app.get("/v1/stores/:id", async (request) => {
    const { id } = request.params as { id: string };
    const store = await app.prisma.store.findUniqueOrThrow({
      where: { id },
      include: { city: true }
    });

    return {
      code: 0,
      message: "success",
      data: {
        id: store.id,
        name: store.name,
        cityId: store.cityId,
        cityName: store.city.name,
        address: store.address,
        phone: store.phone,
        latitude: store.latitude,
        longitude: store.longitude,
        businessHours: store.businessHours,
        description: store.description,
        images: store.images,
        facilities: store.facilities,
        services: store.services,
        vehicleCount: store.vehicleCount,
        rating: store.rating,
        reviewCount: store.reviewCount
      }
    };
  });
}
