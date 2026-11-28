import { createHash } from 'node:crypto'
import type { Order, Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { getCouponApplicableProducts } from './coupon-service.js'
import { calculateDailyRentalRedemption } from './daily-rental-coupon.js'
import { loadVehicleRentalQuote } from './vehicle-rental-pricing-service.js'

export async function priceRentalVehicleChange(tx: Prisma.TransactionClient, order: Order, vehicleId: string) {
  const snapshot = order.pricingSnapshot
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) || typeof snapshot.rentalFeeCents !== 'number') {
    throw createBusinessHttpError(409, '原订单缺少租金快照，请先核对订单金额')
  }
  const [rental, coupon, payments, refunds] = await Promise.all([
    loadVehicleRentalQuote(tx, { vehicleId, pickupTime: order.pickupTime, returnTime: order.returnTime }),
    order.couponId ? tx.coupon.findUnique({ where: { id: order.couponId } }) : null,
    tx.payment.findMany({ where: { orderId: order.id, status: 'success' }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] }),
    tx.paymentRefund.findMany({ where: { orderId: order.id, status: { in: ['pending', 'approved', 'submitting', 'processing', 'succeeded'] } } })
  ])
  if (refunds.some(refund => refund.status !== 'succeeded')) throw createBusinessHttpError(409, '订单退款尚未完成，请处理后再换车')
  const otherFeesCents = order.totalAmount - snapshot.rentalFeeCents
  const originalDiscount = typeof snapshot.couponDiscountCents === 'number' ? snapshot.couponDiscountCents : 0
  const manualAdjustment = order.actualAmount - Math.max(0, order.totalAmount - originalDiscount)
  const totalAmount = rental.rentalFeeCents + otherFeesCents
  const days = typeof snapshot.dailyRentalRedeemedDays === 'number' ? snapshot.dailyRentalRedeemedDays : 0
  let couponDiscountCents = originalDiscount
  if (order.couponId && originalDiscount > 0) {
    if (!coupon) throw createBusinessHttpError(409, '原订单优惠规则缺失，请先核对')
    const products = getCouponApplicableProducts(coupon)
    if (totalAmount < coupon.minAmount || (products.length && !products.includes('vehicle'))) {
      throw createBusinessHttpError(409, '新车价格不满足原订单优惠条件，请先核对')
    }
    if (days) couponDiscountCents = calculateDailyRentalRedemption(rental.days.map(day => day.finalDailyPriceCents), days).discountCents
  }
  const actualAmount = Math.max(0, totalAmount - couponDiscountCents + manualAdjustment)
  if (![totalAmount, actualAmount].every(amount => Number.isSafeInteger(amount) && amount >= 0 && amount <= 2147483647)) {
    throw createBusinessHttpError(409, '换车金额超出有效范围')
  }
  const netPaidAmount = payments.reduce((sum, payment) => sum + payment.amount, 0) - refunds.reduce((sum, refund) => sum + refund.amount, 0)
  const topUpAmount = Math.max(0, actualAmount - netPaidAmount)
  const refundAmount = Math.max(0, netPaidAmount - actualAmount)
  const quoteVersion = createHash('sha256').update(JSON.stringify([
    order.id, order.vehicleId, order.pricingVersion, rental, totalAmount, actualAmount, netPaidAmount
  ])).digest('hex')
  return { rental, snapshot, couponDiscountCents, otherFeesCents, totalAmount, actualAmount, topUpAmount, refundAmount, quoteVersion, payments, refunds }
}
