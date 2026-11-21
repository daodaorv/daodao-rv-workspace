import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'

/** 租赁订单不再执行会员押金减免；会员权益不得改变保证金金额。 */
export const rentalBenefitSelectionSchema = z.array(z.never()).max(0)
export type RentalBenefitSelection = z.infer<typeof rentalBenefitSelectionSchema>
export async function listRentalMembershipBenefits(_db?: unknown, _accountId?: string) {
  return [] as const
}

export async function reserveRentalMembershipBenefits(_tx: Prisma.TransactionClient, input: { accountId?: string; orderId?: string; benefitSelection?: unknown }) {
  const selections = rentalBenefitSelectionSchema.safeParse(input.benefitSelection ?? [])
  if (!selections.success || selections.data.length) throw createBusinessHttpError(409, '租赁订单不支持会员减免保证金')
  return [] as const
}

export async function transitionRentalMembershipBenefits(_tx: Prisma.TransactionClient, _orderId: string, _action: 'consume' | 'release') {
  return
}
