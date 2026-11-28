import { Prisma } from '@prisma/client'
import { z } from 'zod'

export const rentalSourceSchema = z.enum(['ordinary', 'special-offer', 'special-offer-return-exception'])

export function rentalSourceWhere(source: z.infer<typeof rentalSourceSchema>): Prisma.OrderWhereInput {
  if (source === 'ordinary') return { specialOfferId: null }
  if (source === 'special-offer') return { specialOfferId: { not: null } }
  return { specialOfferId: { not: null }, OR: [
    { pricingSnapshot: { path: '$.specialOfferWrongReturn.actualReturnStoreId', not: Prisma.AnyNull } },
    { pricingSnapshot: { path: '$.specialOfferReturnSettlement.reason', equals: 'overdue' } },
    { status: 'in_use', returnTime: { lt: new Date() } }
  ] }
}
