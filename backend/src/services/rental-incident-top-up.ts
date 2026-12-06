import { hasUnresolvedReturnDamage } from './return-condition.js'
import { postRentalCommissionAtCompletion } from './rental-commission.js'
import { scheduleRentalReturnSms } from './rental-return-sms-service.js'
import type { Prisma } from '@prisma/client'
import { captureHostingContractAtCompletion } from './hosting-completion-snapshot.js'
import { releaseRentalGuaranteeAfterClean } from './fulfillment-service.js'
import { specialOfferOrderSnapshot } from './special-offer-settlement.js'

// Both payment paths hold the parent order lock before calling this function.
export async function advanceRentalAfterIncidentTopUp(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { id: true, orderNo: true, accountId: true, pricingSnapshot: true, returnTime: true } })
  const repriceCharge = specialOfferOrderSnapshot(order.pricingSnapshot).specialOfferReturnSettlement?.additionalChargeId
  if (repriceCharge && !await tx.rentalAdditionalCharge.findFirst({ where: { id: repriceCharge, status: 'paid' }, select: { id: true } })) return
  const returned = await tx.fulfillmentTask.findFirst({
    where: { orderId, taskType: 'return', status: 'completed' },
    orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
    select: { completedAt: true, completionResult: { select: { issueReports: true, metrics: true } } }
  })
  const result = returned?.completionResult
  const metrics = result?.metrics
  const hasException = (Array.isArray(result?.issueReports) && result.issueReports.length > 0) ||
    (metrics !== null && typeof metrics === 'object' && !Array.isArray(metrics) && hasUnresolvedReturnDamage(metrics.damages))
  const settledAfterReturn = returned?.completedAt && hasException ? await tx.orderIncidentTopUp.findFirst({
    where: { orderId, status: 'paid', resolution: { incident: { createdAt: { gte: returned.completedAt } }, status: 'settled' } },
    select: { id: true }
  }) : null
  // A completed return task is not proof of a clean handover. Existing debt
  // payment cannot close the additional issue documented during that return.
  const unresolvedIncident = returned ? await tx.orderIncidentReport.findFirst({
    where: { orderId, status: { in: ['reported', 'processing'] }, OR: [
      { resolutionLedgers: { none: { status: 'settled' } } },
      { resolutionLedgers: { some: { status: { notIn: ['settled', 'cancelled'] } } } }
    ] }, select: { id: true }
  }) : null
  const status = !returned ? 'in_use' : unresolvedIncident || (hasException && !settledAfterReturn) ? 'suspended' : 'completed'
  const changed = await tx.order.updateMany({
    where: { id: orderId, status: 'settled_pending_payment', rentalAdditionalCharges: { none: { status: { in: ['pending_review', 'pending_confirmation', 'pending_payment'] }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } }, incidentTopUps: { none: { status: { in: ['pending', 'expired'] } } } },
    data: { status }
  })
  if (changed.count && status === 'in_use') await scheduleRentalReturnSms(tx, order)
  if (changed.count && status === 'completed') {
    if (!hasException) await releaseRentalGuaranteeAfterClean(tx, orderId, order.orderNo, order.accountId)
    await captureHostingContractAtCompletion(tx, orderId)
    await postRentalCommissionAtCompletion(tx, orderId)
  }
  if (changed.count) await tx.orderStatusLog.create({ data: {
    orderId, status, message: status === 'completed' ? '补款已付清，租赁订单已完成'
      : status === 'suspended' ? '原补款已付清，还车发现的新异常仍需处理' : '异常补款已付清，车辆仍待还车验收'
  } })
}
