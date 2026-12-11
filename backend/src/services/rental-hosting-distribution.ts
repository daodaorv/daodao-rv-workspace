import { calculateExcludedFeeSummary, type CommissionAllocation, type CommissionFeeItem } from './commission-calculation.js'

export type HostingStore = { id: string; name: string; storeType: string; ownerPartnerId: string | null }
export type HostingDistributionInput = {
  fees: CommissionFeeItem[]
  pickup: HostingStore
  dropoff: HostingStore
  serviceRules: { directBps?: number; franchiseBps?: number; channelBps?: number; departureBps?: number; returnBps?: number }
  promotion?: { partyId: string; basisPoints: number; role: 'user' | 'distributor' }
} & ({ ownerId: string; ownerPercent: number } | { ownerId?: never; ownerPercent?: never })

export class HostingDistributionReview extends Error {}
function rate(value: number | undefined) {
  if (value == null || !Number.isInteger(value) || value < 0 || value > 10000) throw new HostingDistributionReview('缺少有效分润比例')
  return value
}
function beneficiary(store: HostingStore) {
  if (store.storeType === 'direct') return store.id
  if (!['partner', 'agency'].includes(store.storeType) || !store.ownerPartnerId) throw new HostingDistributionReview('执行门店类型或收款归属待核对')
  return store.ownerPartnerId
}

export function calculateHostingDistribution(input: HostingDistributionInput) {
  const summary = calculateExcludedFeeSummary(input.fees)
  const base = summary.distributableCents
  const rules = input.serviceRules
  const ownerBps = rate((input.ownerPercent ?? 0) * 100)
  const storeBps = rate(input.pickup.storeType === 'direct' ? rules.directBps : input.pickup.storeType === 'partner' ? rules.franchiseBps : rules.channelBps)
  const promotionBps = rate(input.promotion?.basisPoints ?? 0)
  const platformBps = 10000 - ownerBps - storeBps - promotionBps
  if (platformBps < 0) throw new HostingDistributionReview('各方比例合计超过订单可分配金额的100%')
  const sourceCents = Math.round(base * ownerBps / 10000)
  const storeCents = Math.floor(base * storeBps / 10000)
  const promoCents = Math.floor(base * promotionBps / 10000)
  const platformRemainderCents = base - sourceCents - storeCents - promoCents
  const split = input.pickup.id !== input.dropoff.id
  const departureBps = split && storeBps ? rate(rules.departureBps) : 10000
  if (split && storeBps && departureBps + rate(rules.returnBps) !== 10000) throw new HostingDistributionReview('异地还车服务费拆分合计须为100%')
  const departureCents = Math.floor(storeCents * departureBps / 10000)
  const pickupBps = Math.floor(storeBps * departureBps / 10000)
  const stores = [{ ...input.pickup, partyId: beneficiary(input.pickup), basisPoints: pickupBps, amountCents: departureCents }]
  if (split) stores.push({ ...input.dropoff, partyId: beneficiary(input.dropoff), basisPoints: storeBps - pickupBps, amountCents: storeCents - departureCents })
  const allocations: CommissionAllocation[] = [{ role: 'platform', partyId: 'platform', basisPoints: platformBps, amountCents: platformRemainderCents }]
  if (input.ownerId) allocations.push({ role: 'hosting_owner', partyId: input.ownerId, basisPoints: ownerBps, amountCents: sourceCents })
  for (const store of stores) {
    if (!store.amountCents) continue
    const prior = allocations.find(row => row.role === 'store' && row.partyId === store.partyId)
    if (prior) { prior.amountCents += store.amountCents; prior.basisPoints += store.basisPoints }
    else allocations.push({ role: 'store', partyId: store.partyId, amountCents: store.amountCents, basisPoints: store.basisPoints })
  }
  if (input.promotion && promoCents) allocations.push({ ...input.promotion, amountCents: promoCents })
  return { ...summary, sourceCents, platformRemainderCents, stores, storeCents, allocations }
}
