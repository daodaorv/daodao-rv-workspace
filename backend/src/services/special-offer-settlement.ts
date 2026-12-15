import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { quoteVehicleRental } from './vehicle-rental-pricing-service.js'

export function calculateSpecialOfferReturnSettlement(input: {
  rentalCents: number
  paidPackageCents: number
  scheduledRouteCents: number
  wrongRouteCents: number
  transportCents: number
}) {
  const rentalCreditCents = Math.min(input.rentalCents, input.paidPackageCents)
  return {
    ...input,
    rentalCreditCents,
    amountDueCents: input.rentalCents - rentalCreditCents + input.scheduledRouteCents + input.wrongRouteCents + input.transportCents
  }
}

export function calculateSpecialOfferCancellation(packageCents: number, paidCents: number, customerCancellation: boolean) {
  const retainedCents = customerCancellation ? Math.min(packageCents, paidCents) : 0
  return { retainedCents, refundCents: paidCents - retainedCents }
}
export function isSpecialOfferOrder(order: { specialOfferId?: string | null; pricingSnapshot?: unknown }) {
  if (order.specialOfferId) return true
  const snapshot = order.pricingSnapshot
  return Boolean(snapshot && typeof snapshot === 'object' && 'specialOffer' in snapshot && snapshot.specialOffer)
}

type NormalPricingInput = Omit<Parameters<typeof quoteVehicleRental>[0], 'pickupTime' | 'returnTime'>

export type WrongSpecialOfferReturn = {
  actualReturnStoreId: string
  actualReturnStoreName?: string
  actualReturnedAt: string
  transportCents: number
  transportEvidenceAssetIds: string[]
  wrongRouteCents: number
  wrongRoutePricing: Prisma.JsonValue
  recordedById: string
  note: string
  transferCompletedAt?: string
  transferCompletedById?: string
  transferNote?: string
}

export function specialOfferOrderSnapshot(value: unknown) {
  return (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as {
    specialOffer?: { packageFeeCents: number; packagePaidCents: number; ordinaryPricingBasis: NormalPricingInput; originalRouteFeeCents: number }
    specialOfferWrongReturn?: WrongSpecialOfferReturn
    specialOfferReturnSettlement?: ReturnType<typeof calculateSpecialOfferReturnSettlement> & {
      actualReturnedAt: string; actualReturnStoreId: string; reason: 'overdue' | 'wrong_store'; additionalChargeId: string | null
      rentalQuote?: ReturnType<typeof quoteVehicleRental>
    }
  }
}

export async function finalizeSpecialOfferReturn(tx: Prisma.TransactionClient, orderId: string, receivedAt: Date) {
  // 锁定读取当前快照，避免并发重试沿用事务早期读到的未结算版本。
  const [order] = await tx.$queryRaw<Array<{
    specialOfferId: string | null; pricingSnapshot: Prisma.JsonValue
    pickupTime: Date; returnTime: Date; returnStoreId: string
  }>>`SELECT specialOfferId, pricingSnapshot, pickupTime, returnTime, returnStoreId
      FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
  if (!order) throw createBusinessHttpError(404, '租赁订单不存在')
  if (!isSpecialOfferOrder(order)) return
  const snapshot = specialOfferOrderSnapshot(order.pricingSnapshot)
  const wrongReturn = snapshot.specialOfferWrongReturn
  if (wrongReturn && !wrongReturn.transferCompletedAt) throw createBusinessHttpError(409, '错还车辆尚未调回指定还车门店')
  const returnedAt = wrongReturn ? new Date(wrongReturn.actualReturnedAt) : receivedAt
  if (!wrongReturn && returnedAt <= order.returnTime) return
  if (snapshot.specialOfferReturnSettlement) return snapshot.specialOfferReturnSettlement.additionalChargeId
  const specialOffer = snapshot.specialOffer
  if (!specialOffer?.ordinaryPricingBasis || !Number.isSafeInteger(specialOffer.originalRouteFeeCents) || !Number.isSafeInteger(specialOffer.packagePaidCents)) {
    throw createBusinessHttpError(409, '特惠订单缺少冻结的普通租赁计价规则，请核查订单')
  }
  const pickup = await tx.fulfillmentTask.findFirst({ where: { orderId, taskType: 'pickup', status: 'completed' }, orderBy: { completedAt: 'desc' }, select: { completedAt: true } })
  const pickupTime = pickup?.completedAt ?? order.pickupTime
  const rental = quoteVehicleRental({ ...specialOffer.ordinaryPricingBasis, pickupTime, returnTime: returnedAt })
  const payments = await tx.payment.aggregate({ where: { orderId, status: 'success' }, _sum: { amount: true } })
  const refund = await tx.paymentRefund.aggregate({ where: { orderId, status: 'succeeded' }, _sum: { amount: true } })
  const settlement = calculateSpecialOfferReturnSettlement({
    rentalCents: rental.rentalFeeCents,
    paidPackageCents: Math.min(specialOffer.packagePaidCents, Math.max(0, (payments._sum.amount ?? 0) - (refund._sum.amount ?? 0))),
    scheduledRouteCents: specialOffer.originalRouteFeeCents,
    wrongRouteCents: wrongReturn?.wrongRouteCents ?? 0,
    transportCents: wrongReturn?.transportCents ?? 0
  })
  if (settlement.amountDueCents > 2147483647) throw createBusinessHttpError(409, '特惠重算补款超出有效范围')
  const charge = settlement.amountDueCents > 0 ? await tx.rentalAdditionalCharge.create({ data: {
    orderId, amount: settlement.amountDueCents, reason: wrongReturn ? '特惠订单错还重算补款' : '特惠订单逾期重算补款', createdById: 'system'
  } }) : null
  await tx.order.update({ where: { id: orderId }, data: { pricingSnapshot: {
    ...snapshot,
    specialOfferReturnSettlement: {
      ...settlement, rentalQuote: rental, actualReturnStoreId: wrongReturn?.actualReturnStoreId ?? order.returnStoreId,
      actualReturnedAt: returnedAt.toISOString(), reason: wrongReturn ? 'wrong_store' : 'overdue', additionalChargeId: charge?.id ?? null
    }
  } as unknown as Prisma.InputJsonValue } })
  return charge?.id ?? null
}


