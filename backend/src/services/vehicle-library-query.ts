import type { Prisma } from '@prisma/client'
import { z } from 'zod'

export const businessFormSchema = z.enum(['rental', 'new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale', 'hosting', 'static_hosting'])

export const listVehiclesQuerySchema = z.object({
  businessForm: businessFormSchema.optional(),
  keyword: z.string().trim().optional(),
  storeId: z.string().trim().optional(),
  cityId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  sourceType: z.enum(['self_operated', 'hosting', 'partner', 'agency']).optional(),
  sourceOwnerId: z.string().trim().min(1).optional(),
  cooperationMode: z.enum(['points', 'floor']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

export function buildVehicleWhere(query: z.infer<typeof listVehiclesQuerySchema>) {
  const where: Prisma.VehicleWhereInput = {}
  if (query.sourceType) where.sourceType = query.sourceType
  if (query.sourceOwnerId) where.sourceOwnerId = query.sourceOwnerId
  if (query.cooperationMode) where.cooperationTerms = { path: '$.mode', equals: query.cooperationMode }
  if (query.businessForm) where.businessForms = { array_contains: [query.businessForm] }

  if (query.status) {
    where.status = query.status
  }

  if (query.storeId) {
    where.storeId = query.storeId
  }

  if (query.cityId) {
    where.store = {
      cityId: query.cityId
    }
  }

  if (query.keyword) {
    where.OR = [
      { id: { contains: query.keyword } },
      { name: { contains: query.keyword } },
      { brand: { contains: query.keyword } },
      { model: { contains: query.keyword } },
      { licensePlate: { contains: query.keyword } },
    ]
  }

  return where
}
