import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'
import { hostingContractIsEffective } from './hosting-completion-snapshot.js'

const signedContract = z.object({ vehicleId: z.string(), bindingId: z.string(), contractNo: z.string().min(1), contractSignedAt: z.coerce.date(),
  contractStartDate: z.coerce.date().nullable(), contractEndDate: z.coerce.date().nullable(), onboardedAt: z.coerce.date(),
  contractFileAssetId: z.string().min(1), signatureAssetId: z.string().min(1), revenueSharePercent: z.number().int().min(0).max(100) })
const deliveryMetrics = z.object({ vehicleId: z.string(), acceptanceId: z.string(), version: z.number().int(), contentHash: z.string().min(1) })

/** Recover only from a signed pickup record and a signed, archived contract predating that pickup. */
export async function reviewHostingPickupEvidence(tx: Prisma.TransactionClient, orderId: string, applicationNo: string, actorId: string, reason: string) {
  await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { vehicleId: true, status: true, attributionSnapshot: true, hostingCompletionSnapshot: true } })
  if (!['in_use', 'completed', 'settled'].includes(order.status)) throw createBusinessHttpError(409, '该订单尚无可复核的交车记录')
  const attribution = order.attributionSnapshot && typeof order.attributionSnapshot === 'object' && !Array.isArray(order.attributionSnapshot) ? order.attributionSnapshot : {}
  if (order.hostingCompletionSnapshot?.status === 'eligible' && attribution.hostingPickup) throw createBusinessHttpError(409, '本单已锁定有效交车合同')
  const [paid, allocation, deliveries, application] = await Promise.all([
    tx.walletTransaction.findFirst({ where: { relatedType: 'hosting_order_income', relatedId: orderId }, select: { id: true } }),
    tx.commissionAllocation.findFirst({ where: { orderId }, select: { id: true } }),
    tx.fulfillmentTask.findMany({ where: { orderId, taskType: 'pickup', status: 'completed' }, select: { id: true, completedAt: true, acceptance: { select: { id: true, status: true, version: true, contentHash: true } }, completionResult: { select: { metrics: true } } }, take: 2 }),
    tx.hostingOwnerCarApplication.findUnique({ where: { applicationNo }, select: { id: true, accountId: true, status: true, assetStatus: true, bindingId: true, vehicleId: true, assetSnapshot: true } })
  ])
  if (paid || allocation || attribution.rentalCommissionPostedAt) throw createBusinessHttpError(409, '本单已有资金记录，需通过财务冲正处理')
  const delivery = deliveries[0]
  const pickup = deliveryMetrics.safeParse(delivery?.completionResult?.metrics)
  if (deliveries.length !== 1 || !delivery?.completedAt || !pickup.success || !delivery.acceptance || delivery.acceptance.status !== 'completed' || delivery.acceptance.id !== pickup.data.acceptanceId || delivery.acceptance.version !== pickup.data.version || delivery.acceptance.contentHash !== pickup.data.contentHash || pickup.data.vehicleId !== order.vehicleId) throw createBusinessHttpError(409, '缺少唯一且车辆一致的双方签署交车凭证')
  const contract = signedContract.safeParse(application?.assetSnapshot)
  if (!application || application.status !== 'verified' || application.assetStatus !== 'onboarded' || !contract.success || contract.data.vehicleId !== order.vehicleId || application.vehicleId !== order.vehicleId || application.bindingId !== contract.data.bindingId) throw createBusinessHttpError(409, '签约申请归档与执行车辆不符')
  const at = delivery.completedAt
  const archive = contract.data
  const binding = await tx.hostingVehicleBinding.findUniqueOrThrow({ where: { id: archive.bindingId }, select: { terminatedAt: true, vehicleId: true } })
  if (binding.vehicleId !== order.vehicleId || (binding.terminatedAt && binding.terminatedAt <= at) || archive.onboardedAt > at || archive.contractSignedAt > at || !hostingContractIsEffective({ status: 'active', contractStatus: 'active', terminatedAt: null, contractStartDate: archive.contractStartDate, contractEndDate: archive.contractEndDate }, at)) throw createBusinessHttpError(409, '归档合同在实际交车时尚未生效或已终止')
  const evidence = await tx.fileAssetReference.count({ where: { ownerType: 'hosting_owner_car_application', ownerId: application.id, purpose: 'signed', OR: [ { field: 'contractFileAssetId', assetId: archive.contractFileAssetId }, { field: 'signatureAssetId', assetId: archive.signatureAssetId } ] } })
  if (evidence !== 2) throw createBusinessHttpError(409, '原合同或签名附件的归档引用不完整')
  const previousPickup = attribution.hostingPickup && typeof attribution.hostingPickup === 'object' && !Array.isArray(attribution.hostingPickup) ? attribution.hostingPickup : {}
  const after = { capturedAt: at, vehicleId: order.vehicleId, status: 'eligible', bindingId: archive.bindingId, ownerAccountId: application.accountId, revenueSharePercent: archive.revenueSharePercent, contractNo: archive.contractNo, contractUpdatedAt: archive.onboardedAt }
  await tx.hostingOrderCompletionSnapshot.upsert({ where: { orderId }, create: { orderId, ...after }, update: after })
  await tx.order.update({ where: { id: orderId }, data: { attributionSnapshot: { ...attribution, hostingPickup: { ...previousPickup, vehicleId: order.vehicleId, capturedAt: at.toISOString(), pickupTaskId: delivery.id, applicationNo, reviewedById: actorId } } as Prisma.InputJsonValue } })
  await tx.adminAuditLog.create({ data: { module: 'hosting', action: 'hosting.pickup_contract.review', targetType: 'order', targetId: orderId, actorId, reason,
    before: order.hostingCompletionSnapshot ? JSON.parse(JSON.stringify(order.hostingCompletionSnapshot)) as Prisma.InputJsonValue : undefined,
    after: { applicationNo, pickupTaskId: delivery.id, ...after, capturedAt: at.toISOString(), contractUpdatedAt: archive.onboardedAt.toISOString() } } })
}
