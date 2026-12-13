import type { Order, Prisma } from '@prisma/client'
import { resolveResourceAttribution } from './cooperation-attribution-service.js'
import { resolveRentalCommissionAtBooking } from './rental-commission.js'
import { freezeRentalShareReward } from './rental-share-reward.js'
import type { CommissionFeeItem } from './commission-calculation.js'

/** Re-evaluate a changed vehicle at the same transaction boundary as the rental price and contract. */
export async function rebindChangedRentalCommission(tx: Prisma.TransactionClient, order: Order, vehicleId: string, rentalFeeCents: number) {
  if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') return {}
  const original = order.attributionSnapshot && typeof order.attributionSnapshot === 'object' && !Array.isArray(order.attributionSnapshot) ? order.attributionSnapshot : {}
  const previous = Array.isArray(order.commissionFeeSnapshot) ? order.commissionFeeSnapshot as unknown as (CommissionFeeItem & Prisma.InputJsonObject)[] : []
  const fees = previous.map(row => row.feeType === 'rental_fee' ? { ...row, amountCents: rentalFeeCents } : row)
  const { rentalSource, feeItems, ...matched } = await resolveRentalCommissionAtBooking(tx, vehicleId, order.pickupTime, fees)
  const resource = await resolveResourceAttribution(tx, 'vehicle', vehicleId)
  const retainedChannels = Array.isArray(original.partners) ? original.partners.filter(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || row.relationRole !== 'distributor') return false
    const config = row.config
    return config && typeof config === 'object' && !Array.isArray(config) && typeof config.channelId === 'string'
  }) : []
  const attributionSnapshot = {
    ...original, ...resource, partners: [...resource.partners, ...retainedChannels], rentalSource,
    ...(rentalSource && typeof original.sharerAccountId === 'string' && !original.rentalShareReward
      ? { rentalShareReward: await freezeRentalShareReward(tx, original.sharerAccountId) } : {}),
    rentalCommissionReviewReason: matched.commissionPlanId || rentalSource?.sourceType !== 'hosting' ? null : '改派后的托管车辆缺少可用分润方案'
  }
  return { commissionFeeSnapshot: feeItems, commissionPlanId: matched.commissionPlanId ?? null, commissionPlanVersion: matched.commissionPlanVersion ?? null,
    commissionFrozenAt: matched.commissionFrozenAt ?? null, commissionRefundWindowEndsAt: matched.commissionRefundWindowEndsAt ?? null,
    attributionSnapshot: attributionSnapshot as unknown as Prisma.InputJsonValue }
}
