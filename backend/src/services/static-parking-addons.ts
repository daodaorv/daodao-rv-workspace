import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'
import { quoteCustomerValueFees } from './customer-value-fee-service.js'

export const staticParkingAddonCategory = 'static_parking_custody'
export const staticParkingAddonSelections = z.array(z.object({
  feeId: z.string().min(1),
  version: z.number().int().positive()
}).strict()).max(50).default([])

type Db = PrismaClient | Prisma.TransactionClient
type Selection = z.infer<typeof staticParkingAddonSelections>[number]
const context = { businessLine: 'static_parking', scene: 'static_parking' }

export function listStaticParkingAddons(db: Db) {
  return db.valueFee.findMany({
    where: {
      businessLine: context.businessLine, feeType: staticParkingAddonCategory,
      status: 'active', pricingUnit: 'per_order', scopeType: 'platform',
      required: false, defaultSelected: false
    },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    select: { id: true, version: true, code: true, name: true, description: true, descriptionContent: true, businessLine: true,
      feeType: true, pricingUnit: true, priceCents: true, scopeType: true, scope: true,
      required: true, defaultSelected: true, sort: true, maxDays: true, status: true }
  })
}

export async function priceStaticParking(db: Db, packageFee: number, selections: Selection[], confirmedAmount?: number) {
  const fees = selections.length ? await listStaticParkingAddons(db) : []
  const quote = quoteCustomerValueFees({ ...context, fees, selections, measures: {} })
  const amount = packageFee + quote.totalAmountCents
  if (amount > 2147483647 || (confirmedAmount !== undefined && confirmedAmount !== amount)) {
    throw createBusinessHttpError(409, '套餐或保管增值价格已更新，请重新确认金额')
  }
  if (selections.length && confirmedAmount === undefined) {
    throw createBusinessHttpError(400, '请确认套餐及保管增值合计金额')
  }
  return {
    amount,
    feeSnapshot: { packageFee, items: quote.items }
  }
}
