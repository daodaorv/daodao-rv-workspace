import { vehicleTypeSchema } from '../lib/vehicle-type-schema.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { ensurePcAdminUser } from './admin-helpers.js'

const profileSchema = z.object({
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  vehicleType: vehicleTypeSchema,
  images: z.array(z.string().trim()).default([]),
  seats: z.coerce.number().int().min(0).default(0),
  beds: z.coerce.number().int().min(0).default(0),
  dimensions: z.object({
    lengthMm: z.number().int().positive().optional(),
    widthMm: z.number().int().positive().optional(),
    heightMm: z.number().int().positive().optional()
  }).strict().default({}),
  fuelType: z.string().trim().max(40).default(''),
  transmission: z.string().trim().max(40).default(''),
  features: z.array(z.string().trim()).default([]),
  description: z.string().trim().max(20000).default(''),
  status: z.enum(['active', 'disabled']).default('active')
})

const listSchema = z.object({
  keyword: z.string().trim().optional(),
  vehicleType: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

export async function registerAdminBrandModelRoutes(app: FastifyInstance) {
  app.get('/v1/brand-models', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listSchema.parse(request.query)
    const where = {
      ...(query.vehicleType ? { vehicleType: query.vehicleType } : {}),
      ...(query.keyword ? { OR: [{ brand: { contains: query.keyword } }, { model: { contains: query.keyword } }] } : {})
    }
    const [total, items] = await Promise.all([
      app.prisma.brandModelProfile.count({ where }),
      app.prisma.brandModelProfile.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize })
    ])
    return success({ items, pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.post('/v1/brand-models', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = profileSchema.parse(request.body)
    const item = await app.prisma.brandModelProfile.create({ data: body })
    return success(item)
  })

  app.patch('/v1/brand-models/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = profileSchema.partial().parse(request.body)
    const item = await app.prisma.brandModelProfile.update({ where: { id: (request.params as { id: string }).id }, data: body })
    return success(item)
  })
}
