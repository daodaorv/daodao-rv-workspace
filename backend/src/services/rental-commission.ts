import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { z } from 'zod'
import { vehicleCooperationTermsSchema } from './vehicle-cooperation-terms.js'
import { calculateHostingDistribution, HostingDistributionReview, type HostingDistributionInput, type HostingStore } from './rental-hosting-distribution.js'
import { calculateHostingOwnerShare } from './hosting-commission-basis.js'
import { calculateSegmentedRentalDistribution, readRentalSupplySegments } from './rental-segment-distribution.js'
import { specialOfferOrderSnapshot } from './special-offer-settlement.js'
import { calculateCommissionAllocations, calculateExcludedFeeSummary, type CommissionFeeItem, type CommissionParticipant } from './commission-calculation.js'
import { applyCommissionRefundAdjustment, settleOrderCommission } from './commission-settlement-service.js'
import { calculateVehicleCostAmountCents } from './vehicle-cost-service.js'

const basisPoints = z.number().int().min(0).max(10000)
export const rentalTermsSchema = z.object({
  sourceType: z.enum(['self_operated', 'hosting', 'partner']),
  hostingBasis: z.literal('order_distributable').optional(),
  distributionBasis: z.literal('order_distributable').optional(),
  ownerBasisPoints: basisPoints.optional(),
  cooperationTerms: vehicleCooperationTermsSchema.optional()
}).strict()

export function readRentalPlanTerms(snapshot: unknown) {
  return rentalTermsSchema.safeParse((snapshot as { rentalTerms?: unknown } | null)?.rentalTerms).data
}

export function usesUnifiedRentalBasis(terms: ReturnType<typeof readRentalPlanTerms>) {
  return (terms?.sourceType === 'hosting' ? terms.hostingBasis : terms?.distributionBasis) === 'order_distributable'
}

export function buildRentalCommissionFees(snapshot: unknown, actualAmount: number) {
  const items = (Array.isArray(snapshot) ? snapshot as CommissionFeeItem[] : []).map(item => ({
    ...item,
    excludeFromCommission: item.excludeFromCommission === true
  }))
  const listedCents = items.reduce((sum, item) => sum + item.amountCents, 0)
  if (actualAmount === listedCents) return items
  // Retain item-level detail while reflecting discounts, repricing and extensions in the charged total.
  if (actualAmount > listedCents) return [...items, { id: 'rental_net_adjustment', feeType: 'rental_fee', name: '租赁实收调整', amountCents: actualAmount - listedCents, excludeFromCommission: false }]
  let remaining = listedCents - actualAmount
  const adjusted = items.map(item => ({ ...item }))
  // Apply reductions to the pool first. Only reduce excluded fees when the pool has reached zero.
  for (const excluded of [false, true]) {
    for (const item of adjusted) {
      if (item.excludeFromCommission !== excluded || remaining === 0) continue
      const discount = Math.min(remaining, item.amountCents)
      remaining -= discount
      item.amountCents -= discount
    }
  }
  return adjusted
}

export function calculateRentalCommission(input: {
  feeItems: CommissionFeeItem[]
  participants: CommissionParticipant[]
  source: { partyId: string; role: string; basisPoints?: number; fixedCents?: number } | null
  sharerAccountId?: string
  channelPartnerId?: string
}) {
  if (input.sharerAccountId && input.channelPartnerId) throw new Error('同一订单只能归属分享用户或渠道')
  if (input.participants.filter(item => ['user', 'distributor'].includes(item.role) && item.basisPoints > 0).length > 1) throw new Error('分享用户与渠道分润只能选一项')
  const summary = calculateExcludedFeeSummary(input.feeItems)
  const source = input.source
  const sourceCents = source ? source.fixedCents ?? Math.round(summary.distributableCents * (source.basisPoints ?? 0) / 10000) : 0
  if (!Number.isSafeInteger(sourceCents) || sourceCents < 0 || sourceCents > 2147483647) throw new Error('供车方应付金额超出有效范围')
  // A fixed payable can exceed order income. The platform absorbs the shortfall without a negative participant payable.
  const platformRemainderCents = summary.distributableCents - sourceCents
  const participants = input.participants.map(participant => {
    if (participant.role === 'user') return { ...participant, partyId: input.sharerAccountId ?? 'platform', role: input.sharerAccountId ? 'user' : 'platform' }
    if (participant.role === 'distributor') return { ...participant, partyId: input.channelPartnerId ?? 'platform', role: input.channelPartnerId ? 'distributor' : 'platform' }
    return participant
  })
  const merged = new Map<string, CommissionParticipant>()
  for (const row of participants) {
    const key = `${row.partyId}:${row.role}`
    merged.set(key, { ...row, basisPoints: (merged.get(key)?.basisPoints ?? 0) + row.basisPoints })
  }
  const { allocations } = calculateCommissionAllocations({
    feeItems: [{ id: 'platform_remainder', feeType: 'rental_fee', name: '平台剩余', amountCents: Math.max(0, platformRemainderCents) }],
    participants: [...merged.values()]
  })
  const positiveAllocations = allocations.filter(item => item.amountCents > 0 || item.role === 'platform')
  if (source && source.role !== 'hosting_owner') positiveAllocations.push({ partyId: source.partyId, role: source.role, amountCents: sourceCents, basisPoints: source.basisPoints ?? 0 })
  return { ...summary, sourceCents, platformRemainderCents, allocations: positiveAllocations }
}

/** Calculates service-party amounts from the order's executable service structure. */
export function calculateRentalServiceAllocations(input: {
  distributableCents: number
  serviceRules?: { directBps?: number; franchiseBps?: number; channelBps?: number; departureBps?: number; returnBps?: number }
  serviceParty?: { partyId: string; role: 'direct_store' | 'franchise_store' | 'channel_store' } | null
  returnServiceParty?: { partyId: string; role: 'direct_store' | 'franchise_store' | 'channel_store' } | null
}) {
  const rules = input.serviceRules ?? {}
  const rate = input.serviceParty?.role === 'direct_store' ? rules.directBps : input.serviceParty?.role === 'franchise_store' ? rules.franchiseBps : rules.channelBps
  const totalBps = Math.max(0, Math.min(10000, rate ?? 0))
  if (!input.serviceParty || totalBps === 0) return []
  if (!input.returnServiceParty || input.returnServiceParty.partyId === input.serviceParty.partyId) return [{ partyId: input.serviceParty.partyId, role: 'store', amountCents: Math.floor(input.distributableCents * totalBps / 10000), basisPoints: totalBps }]
  const departureBps = Math.max(0, Math.min(10000, rules.departureBps ?? 0))
  const returnBps = Math.max(0, Math.min(10000, rules.returnBps ?? 0))
  if (departureBps + returnBps !== 10000) throw new Error('异地还车服务方比例必须合计100%')
  return [
    { partyId: input.serviceParty.partyId, role: 'store', amountCents: Math.floor(input.distributableCents * totalBps * departureBps / 100000000), basisPoints: Math.floor(totalBps * departureBps / 10000) },
    { partyId: input.returnServiceParty.partyId, role: 'store', amountCents: Math.floor(input.distributableCents * totalBps * returnBps / 100000000), basisPoints: Math.floor(totalBps * returnBps / 10000) }
  ].filter(item => item.amountCents > 0)
}

type RentalSourceSnapshot = {
  sourceType: string
  sourceOwnerId: string | null
  terms: z.infer<typeof vehicleCooperationTermsSchema> | null
}

export async function resolveRentalCommissionAtBooking(tx: Prisma.TransactionClient, vehicleId: string, _pickupTime: Date, feeItems: Array<CommissionFeeItem & Prisma.InputJsonObject>): Promise<{
  feeItems: Prisma.InputJsonArray
  rentalSource?: RentalSourceSnapshot
  commissionPlanId?: string
  commissionPlanVersion?: number
  commissionFrozenAt?: Date
  commissionRefundWindowEndsAt?: Date
}> {
  if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') return { feeItems }
  const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: vehicleId }, select: { sourceType: true, sourceOwnerId: true } })
  const sourceType = vehicle.sourceType === 'agency' ? 'partner' : vehicle.sourceType
  const now = new Date()
  const plans = await tx.commissionPlan.findMany({
    where: { businessType: 'vehicle_rental', status: 'approved', effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
    include: { scopes: true },
    orderBy: [{ effectiveFrom: 'desc' }, { id: 'asc' }]
  })
  const matching = plans.filter(plan => {
    const terms = readRentalPlanTerms(plan.snapshot)
    return terms?.sourceType === sourceType && usesUnifiedRentalBasis(terms)
  })
  const plan = matching.find(item => item.scopes.some(scope => scope.resourceType === 'vehicle' && scope.resourceId === vehicleId))
    ?? matching.find(item => item.scopes.length === 0 || item.scopes.some(scope => scope.resourceType === 'product_line' && scope.resourceId === 'vehicle_rental'))
  // Keep the selected version alive until the booking transaction stores its reference.
  if (plan) {
    const active = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM CommissionPlan WHERE id = ${plan.id} AND status = 'approved' AND (effectiveTo IS NULL OR effectiveTo > ${now}) FOR SHARE`
    if (!active.length) throw createBusinessHttpError(409, '分润方案已变更，请重新提交订单')
  }
  const exclusions = new Set(Array.isArray(plan?.excludedFeeTypes) ? plan.excludedFeeTypes.filter((item): item is string => typeof item === 'string') : [])
  const rules = await tx.commissionFeeRule.findMany({
    where: { resourceType: 'vehicle', resourceId: { in: ['rental', vehicleId] }, status: 'active' }
  })
  for (const targetId of ['rental', vehicleId]) {
    for (const rule of rules.filter(rule => rule.resourceId === targetId)) {
      if (rule.excludeFromCommission) exclusions.add(rule.feeType)
      else exclusions.delete(rule.feeType)
    }
  }
  return {
    feeItems: feeItems.map(item => ({ ...item, excludeFromCommission: item.excludeFromCommission === true || (item.feeType !== 'rental_fee' && exclusions.has(item.feeType)) })),
    ...plan ? { commissionPlanId: plan.id, commissionPlanVersion: plan.version, commissionFrozenAt: now, commissionRefundWindowEndsAt: new Date(now.getTime() + plan.refundWindowDays * 86400000) } : {},
    rentalSource: { sourceType, sourceOwnerId: vehicle.sourceOwnerId, terms: null }
  }
}

export async function postRentalCommissionAtCompletion(tx: Prisma.TransactionClient, orderId: string) {
  if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') return
  await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { hostingCompletionSnapshot: true, rentalAdditionalCharges: { where: { status: 'paid' } } } })
  if (!['completed', 'settled'].includes(order.status)) return
  if (!order.commissionPlanId) {
    const frozen = order.attributionSnapshot as { rentalSource?: RentalSourceSnapshot } | null
    if (frozen?.rentalSource) await tx.order.update({ where: { id: orderId }, data: { attributionSnapshot: {
      ...frozen, rentalCommissionReviewReason: frozen.rentalSource.sourceType === 'hosting' ? '订单缺少已批准的托管分润方案' : '订单缺少已批准的租赁分润方案'
    } as Prisma.InputJsonValue } })
    return
  }
  if (order.commissionRefundWindowEndsAt && order.commissionRefundWindowEndsAt > new Date()) return
  const plan = await tx.commissionPlan.findUniqueOrThrow({ where: { id: order.commissionPlanId } })
  const attribution = order.attributionSnapshot as {
    rentalCommissionPostedAt?: string
    rentalFulfillmentSegments?: unknown
    hostingPickup?: { vehicleId?: string; pickup?: HostingStore; dropoff?: HostingStore }
    rentalShareReward?: { status?: string; reason?: string; ruleId?: string; sharerAccountId?: string; basisPoints?: number }
    sharerAccountId?: string
    partners?: Array<{ partnerId: string; relationRole: string; basisPoints?: number; config?: { channelId?: string } }>
    rentalSource?: RentalSourceSnapshot
  } | null
  const rentalSource = attribution?.rentalSource
  if (!rentalSource) return
  const planTerms = readRentalPlanTerms(plan.snapshot)
  const unified = usesUnifiedRentalBasis(planTerms)
  const vehicleCostBasis = unified && planTerms?.sourceType !== 'hosting'
  if (attribution?.rentalCommissionPostedAt) return
  const markReview = async (reason: string) => {
    await tx.order.update({ where: { id: orderId }, data: { attributionSnapshot: { ...attribution, rentalCommissionReviewReason: reason } as Prisma.InputJsonValue } })
  }
  const existing = await tx.commissionAllocation.findFirst({ where: { orderId }, select: { id: true } })
  if (existing && !unified) return
  const hosting = order.hostingCompletionSnapshot
  const terms = rentalSource.terms
  let source: Parameters<typeof calculateRentalCommission>[0]['source'] = null
  let segments: ReturnType<typeof readRentalSupplySegments> | undefined
  if (unified && attribution?.rentalFulfillmentSegments !== undefined) {
    try {
      segments = readRentalSupplySegments(attribution.rentalFulfillmentSegments, attribution.hostingPickup?.vehicleId, order.vehicleId)
    } catch (cause) {
      if (!(cause instanceof HostingDistributionReview)) throw cause
      await markReview(cause.message); return
    }
  } else if (vehicleCostBasis) {
    await markReview('缺少实际交车时的车辆结算凭据'); return
  } else if (unified) {
    if (!hosting || hosting.status !== 'eligible' || !hosting.ownerAccountId || hosting.revenueSharePercent == null || attribution?.hostingPickup?.vehicleId !== order.vehicleId || hosting.vehicleId !== order.vehicleId) {
      await markReview('交车合同、车主比例或实际履约车辆待核对')
      return
    }
  } else if (rentalSource.sourceType === 'hosting') {
    if (hosting?.status !== 'eligible' || !hosting.ownerAccountId || hosting.revenueSharePercent == null) return
    const basisPoints = hosting.revenueSharePercent * 100
    if (readRentalPlanTerms(plan.snapshot)?.ownerBasisPoints !== basisPoints) return
    const ownerCents = calculateHostingOwnerShare(order, hosting.revenueSharePercent)
    if (ownerCents == null) return
    source = { partyId: hosting.ownerAccountId, role: 'hosting_owner', basisPoints, fixedCents: ownerCents }
  } else if (rentalSource.sourceType === 'partner') {
    if (!terms || !rentalSource.sourceOwnerId) return
    const returnedAt = specialOfferOrderSnapshot(order.pricingSnapshot).specialOfferReturnSettlement?.actualReturnedAt
    const days = Math.max(1, Math.ceil(((returnedAt ? new Date(returnedAt) : order.returnTime).getTime() - order.pickupTime.getTime()) / 86400000))
    const vehicleCost = await tx.vehicleCostRecord.findFirst({ where: { vehicleId: order.vehicleId, costType: 'rental_daily', effectiveFrom: { lte: new Date() }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] }, orderBy: [{ priority: 'desc' }, { effectiveFrom: 'desc' }] })
    source = vehicleCost
      ? { partyId: rentalSource.sourceOwnerId, role: 'vehicle_source', fixedCents: calculateVehicleCostAmountCents(vehicleCost, calculateExcludedFeeSummary(buildRentalCommissionFees((Array.isArray(order.commissionFeeSnapshot) ? order.commissionFeeSnapshot as unknown as CommissionFeeItem[] : []), order.actualAmount)).distributableCents) }
      : terms.mode === 'points'
      ? { partyId: rentalSource.sourceOwnerId, role: 'vehicle_source', basisPoints: 10000 - terms.platformBasisPoints }
      : { partyId: rentalSource.sourceOwnerId, role: 'vehicle_source_floor', fixedCents: terms.dailyCents * days }
  }
  const reprice = specialOfferOrderSnapshot(order.pricingSnapshot).specialOfferReturnSettlement
  const additionalFees = order.rentalAdditionalCharges.flatMap(charge => {
    if (charge.id === reprice?.additionalChargeId) {
      const bookedRouteCents = Array.isArray(order.commissionFeeSnapshot)
        ? order.commissionFeeSnapshot.reduce<number>((total, item) => {
          const fee = item as unknown as CommissionFeeItem
          return total + (fee?.feeType === 'cross_store_return_fee' ? fee.amountCents : 0)
        }, 0) : 0
      const excluded = Math.min(charge.amount, Math.max(0, reprice.scheduledRouteCents - bookedRouteCents) + reprice.wrongRouteCents + reprice.transportCents)
      return excluded > 0 ? [{ id: charge.id, feeType: 'cross_store_return_fee', name: '特惠异地还车及调回费用', amountCents: excluded, excludeFromCommission: true }] : []
    }
    const fee = charge.feeSnapshot as { feeType?: string; name?: string; excludeFromCommission?: boolean } | null
    return [{ id: charge.id, feeType: 'service_fee', name: fee?.name ?? '租赁附加费用', amountCents: charge.amount, excludeFromCommission: fee?.excludeFromCommission === true }]
  })
  const fees = Array.isArray(order.commissionFeeSnapshot) ? order.commissionFeeSnapshot : []
  const chargedCents = order.actualAmount + order.rentalAdditionalCharges.reduce((sum, charge) => sum + charge.amount, 0)
  let result: ReturnType<typeof calculateRentalCommission>
  let settledSegments: ReturnType<typeof calculateSegmentedRentalDistribution>['segments'] | undefined
  if (unified && (segments || (hosting?.ownerAccountId && hosting.revenueSharePercent != null))) {
    const pickup = attribution?.hostingPickup?.pickup
    const dropoff = attribution?.hostingPickup?.dropoff
    let promotion: HostingDistributionInput['promotion']
    const reward = attribution?.rentalShareReward
    const channel = vehicleCostBasis ? undefined : attribution?.partners?.find(item => item.relationRole === 'distributor' && item.config?.channelId)
    if (!pickup || !dropoff || pickup.id !== order.pickupStoreId || dropoff.id !== (reprice?.actualReturnStoreId ?? order.returnStoreId)) {
      await markReview('实际取还门店与交车锁定的归属待核对'); return
    }
    if (attribution?.sharerAccountId) {
      if (channel || !reward?.ruleId || reward.sharerAccountId !== attribution.sharerAccountId || reward.basisPoints == null) {
        await markReview(reward?.reason ?? '订单推广规则或归因待核对'); return
      }
      promotion = { role: 'user', partyId: attribution.sharerAccountId, basisPoints: reward.basisPoints }
    } else if (channel) {
      if (channel.basisPoints == null) { await markReview('订单渠道比例待核对'); return }
      promotion = { role: 'distributor', partyId: channel.partnerId, basisPoints: channel.basisPoints }
    }
    try {
      const input = { fees: buildRentalCommissionFees([...fees, ...additionalFees], chargedCents), pickup, dropoff, promotion, serviceRules: (plan.snapshot as { serviceRules?: HostingDistributionInput['serviceRules'] })?.serviceRules ?? {} }
      if (segments) {
        const segmented = calculateSegmentedRentalDistribution(input, segments)
        result = segmented
        settledSegments = segmented.segments
      } else {
        result = calculateHostingDistribution({ ...input, ownerId: hosting!.ownerAccountId!, ownerPercent: hosting!.revenueSharePercent! })
      }
    } catch (cause) {
      if (!(cause instanceof HostingDistributionReview)) throw cause
      await markReview(cause.message); return
    }
  } else {
    const participants = plan.participants as unknown as CommissionParticipant[]
    const storeParties = participants.filter(item => item.role === 'store').map(item => item.partyId)
    const stores = storeParties.length ? await tx.cooperationPartner.findMany({
      where: {
        id: { in: storeParties },
        status: 'active',
        OR: [
          { storeScopeMode: 'all_stores' },
          { stores: { some: { storeId: order.pickupStoreId } } },
          { ownedStores: { some: { id: order.pickupStoreId } } }
        ]
      },
      select: { id: true }
    }) : []
    const storeIds = new Set(stores.map(store => store.id))
    const serviceRules = (plan.snapshot as { serviceRules?: { directBps?: number; franchiseBps?: number; channelBps?: number; departureBps?: number; returnBps?: number } } | null)?.serviceRules
    const servicePartners = storeParties.length ? await tx.cooperationPartner.findMany({ where: { id: { in: storeParties }, status: 'active' }, select: { id: true, roles: { where: { status: 'active' }, select: { role: true } }, stores: { where: { storeId: { in: [order.pickupStoreId, order.returnStoreId] } }, select: { storeId: true } }, ownedStores: { where: { id: { in: [order.pickupStoreId, order.returnStoreId] } }, select: { id: true } } } }) : []
    const resolveServiceParty = (storeId: string) => {
      const partner = servicePartners.find(item => item.stores.some(row => row.storeId === storeId) || item.ownedStores.some(row => row.id === storeId))
      if (!partner) return { partyId: storeId, role: 'direct_store' as const }
      const role = partner.roles.some(item => item.role === 'store') ? 'franchise_store' : partner.roles.some(item => item.role === 'distributor') ? 'channel_store' : 'direct_store'
      return { partyId: partner.id, role: role as 'direct_store' | 'franchise_store' | 'channel_store' }
    }
    const serviceAllocations = calculateRentalServiceAllocations({ distributableCents: calculateExcludedFeeSummary(buildRentalCommissionFees([...fees, ...additionalFees], chargedCents)).distributableCents, serviceRules, serviceParty: resolveServiceParty(order.pickupStoreId), returnServiceParty: order.returnStoreId !== order.pickupStoreId ? resolveServiceParty(order.returnStoreId) : null })
    result = calculateRentalCommission({
      feeItems: buildRentalCommissionFees([...fees, ...additionalFees], chargedCents),
      participants: [...participants.filter(item => item.role !== 'store'), ...serviceAllocations.map(item => ({ partyId: item.partyId, role: item.role, basisPoints: item.basisPoints })) , ...participants.filter(item => item.role === 'store' && !storeIds.has(item.partyId)).map(item => ({ ...item, partyId: 'platform', role: 'platform' }))],
      source,
      sharerAccountId: attribution?.sharerAccountId,
      channelPartnerId: attribution?.partners?.find(item => item.relationRole === 'distributor' && item.config?.channelId)?.partnerId
    })
  }
  if (existing && unified) {
    const prior = await tx.commissionAllocation.findMany({ where: { orderId }, select: { partyId: true, partyRole: true, basisCents: true, basisPoints: true, amountCents: true, planId: true, planVersion: true } })
    const agreesWithSnapshot = prior.every(row => row.planId === plan.id && row.planVersion === plan.version && row.basisCents === result.distributableCents &&
      result.allocations.some(item => item.partyId === row.partyId && item.role === row.partyRole && item.amountCents === row.amountCents && item.basisPoints === row.basisPoints))
    if (!agreesWithSnapshot) {
      await markReview('已有分录与本单冻结依据不一致，请先核对历史入账')
      return
    }
  }
  const postedAt = new Date()
  await settleOrderCommission(tx, order, postedAt, result)
  await tx.order.update({
    where: { id: orderId },
    data: { attributionSnapshot: { ...attribution, ...(settledSegments ? { rentalCommissionSegments: settledSegments } : {}), rentalCommissionReviewReason: null, rentalCommissionPostedAt: postedAt.toISOString() } as unknown as Prisma.InputJsonValue }
  })
  const refunds = await tx.paymentRefund.findMany({ where: { orderId, status: 'succeeded' }, orderBy: [{ succeededAt: 'asc' }, { id: 'asc' }] })
  for (const refund of refunds) {
    await applyCommissionRefundAdjustment(tx, order.id, refund.id, refund.amount, refund.reviewedById ?? refund.accountId, refund.commissionableAmount ?? refund.amount)
  }
}
