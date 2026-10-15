import type { ValueFee } from '@prisma/client'

export type Coordinates = { latitude: number; longitude: number }

export type CrossStoreReturnRule = {
  feeId: string
  version: number
  baseFeeCents: number
  freeDistanceKm: number
  perKmFeeCents: number
  roundingKm: number
}

function nonNegativeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

export function parseCrossStoreReturnRule(item: Pick<ValueFee, 'version' | 'priceCents' | 'scope'> & { id?: string }): CrossStoreReturnRule {
  const scope = item.scope && typeof item.scope === 'object' && !Array.isArray(item.scope) ? item.scope as Record<string, unknown> : {}
  const baseFeeCentsValue = nonNegativeNumber(scope.baseFeeCents)
  const baseFeeYuan = nonNegativeNumber(scope.baseFee)
  const baseFeeCents = baseFeeCentsValue ?? (baseFeeYuan === null ? null : Math.round(baseFeeYuan * 100))
  const freeDistanceKm = nonNegativeNumber(scope.freeDistanceKm)
  const perKmFeeCentsValue = nonNegativeNumber(scope.perKmFeeCents)
  const perKmFeeYuan = nonNegativeNumber(scope.perKmFee)
  const perKmFeeCents = perKmFeeCentsValue ?? (perKmFeeYuan === null ? null : Math.round(perKmFeeYuan * 100))
  const roundingKm = nonNegativeNumber(scope.roundingKm)
  if (baseFeeCents === null || freeDistanceKm === null || perKmFeeCents === null || roundingKm === null || roundingKm <= 0) {
    throw new Error('异地还车费用规则不完整')
  }
  return { feeId: item.id ?? '', version: item.version, baseFeeCents, freeDistanceKm, perKmFeeCents, roundingKm }
}

export function haversineDistanceKm(from: Coordinates, to: Coordinates) {
  const earthRadiusKm = 6371
  const latitudeDelta = (to.latitude - from.latitude) * Math.PI / 180
  const longitudeDelta = (to.longitude - from.longitude) * Math.PI / 180
  const latitude1 = from.latitude * Math.PI / 180
  const latitude2 = to.latitude * Math.PI / 180
  const a = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
}

export function calculateCrossStoreReturnFee(rule: CrossStoreReturnRule, distanceKm: number) {
  const normalizedDistance = Number.isFinite(distanceKm) && distanceKm >= 0 ? distanceKm : 0
  const rawBillableDistance = Math.max(0, normalizedDistance - rule.freeDistanceKm)
  const billableDistanceKm = Math.ceil(rawBillableDistance / rule.roundingKm) * rule.roundingKm
  return {
    amountCents: rule.baseFeeCents + Math.round(billableDistanceKm * rule.perKmFeeCents),
    billableDistanceKm,
    distanceKm: normalizedDistance
  }
}
