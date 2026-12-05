import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { listCustomerValueFeeOptions } from '../../services/customer-value-fee-service.js'

const optionsQuery = z.object({
  businessLine: z.enum(['rental', 'campsite', 'tour', 'cooperation', 'hosting']),
  scene: z.string().trim().min(1).max(80),
  storeId: z.string().trim().optional(),
  resourceType: z.string().trim().optional(),
  resourceId: z.string().trim().optional()
}).strict()

export async function registerCustomerValueFeeRoutes(app: FastifyInstance) {
  app.get('/v1/value-fees/options', async request => {
    const query = optionsQuery.parse(request.query)
    const items = await listCustomerValueFeeOptions(app.prisma, query)
    return success({ items: items.map(item => ({
      id: item.id,
      code: item.code,
      version: item.version,
      name: item.name,
      description: item.description,
      descriptionContent: item.descriptionContent,
      businessLine: item.businessLine,
      feeType: item.feeType,
      quantityUnit: item.quantityUnit,
      pricingUnit: item.pricingUnit,
      priceCents: item.priceCents,
      maxQuantity: item.maxQuantity,
      excludeFromCommission: item.excludeFromCommission,
      maxDays: item.maxDays,
      required: item.required,
      defaultSelected: item.defaultSelected,
      sort: item.sort
    })) })
  })
}
