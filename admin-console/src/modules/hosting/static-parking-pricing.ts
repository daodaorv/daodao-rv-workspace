export const STATIC_PARKING_PRICE_FALLBACK = '套餐价格以下方实时上架配置为准'
export const STATIC_PARKING_SELLABLE_MONTHS = [1, 3, 12] as const
// 严格镜像 backend/src/lib/static-parking-pricing.ts 的公开可售单月定额（单位：分）
export const STATIC_PARKING_MONTHLY_FEE_CENTS = {
  outdoor: 59_800,
  indoor: 99_800
} as const
export const MAX_SELLABLE_PACKAGE_FEE_CENTS = 100_000_000

export interface StaticParkingPlanLike {
  parkingType?: string | null
  months?: number | null
  packageFee?: number | null
  active?: boolean | null
}

export interface StaticParkingStartingPriceItem {
  parkingType: 'outdoor' | 'indoor'
  label: '户外' | '室内'
  months: number
  packageFee: number
  formattedPrice: string
  displayText: string
}

interface NormalizedSellablePlan {
  parkingType: 'outdoor' | 'indoor'
  months: 1 | 3 | 12
  packageFee: number
}

export function formatYuanFromCents(cents: number): string {
  const rounded = Math.round(cents)
  const yuan = Math.floor(rounded / 100)
  const rem = rounded % 100
  if (rem === 0) {
    return String(yuan)
  }
  if (rem % 10 === 0) {
    return `${yuan}.${rem / 10}`
  }
  return `${yuan}.${String(rem).padStart(2, '0')}`
}

function normalizeSellablePlan(plan: StaticParkingPlanLike | null | undefined): NormalizedSellablePlan | null {
  if (!plan || typeof plan !== 'object') {
    return null
  }
  // 严格镜像 backend/src/lib/static-parking-pricing.ts: active: true
  if (plan.active !== true) {
    return null
  }
  const parkingType = typeof plan.parkingType === 'string' ? plan.parkingType.trim().toLowerCase() : ''
  if (parkingType !== 'outdoor' && parkingType !== 'indoor') {
    return null
  }
  const months = typeof plan.months === 'number' ? plan.months : Number.NaN
  if (months !== 1 && months !== 3 && months !== 12) {
    return null
  }
  const packageFee = typeof plan.packageFee === 'number' ? plan.packageFee : Number.NaN
  if (!Number.isSafeInteger(packageFee) || packageFee <= 0 || packageFee > MAX_SELLABLE_PACKAGE_FEE_CENTS) {
    return null
  }
  // 严格镜像 backend/src/lib/static-parking-pricing.ts:
  // 3/12 个月套餐允许任意正整数分；1 个月套餐仅公开户外 59800 分 / 室内 99800 分
  if (months === 1 && packageFee !== STATIC_PARKING_MONTHLY_FEE_CENTS[parkingType]) {
    return null
  }
  return { parkingType, months, packageFee }
}

export function isSellableStaticParkingPlan(plan: StaticParkingPlanLike | null | undefined): boolean {
  return normalizeSellablePlan(plan) !== null
}

function pickBestPlan(candidates: NormalizedSellablePlan[]): NormalizedSellablePlan | null {
  if (candidates.length === 0) {
    return null
  }
  const monthlyPlans = candidates.filter((item) => item.months === 1)
  const pool = monthlyPlans.length > 0 ? monthlyPlans : candidates
  return pool.reduce((best, current) => {
    if (current.packageFee < best.packageFee) {
      return current
    }
    if (current.packageFee === best.packageFee && current.months < best.months) {
      return current
    }
    return best
  })
}

export function deriveStaticParkingStartingPrices(
  plans: readonly StaticParkingPlanLike[] | null | undefined
): StaticParkingStartingPriceItem[] {
  if (!Array.isArray(plans) || plans.length === 0) {
    return []
  }

  const normalized = plans
    .map((plan) => normalizeSellablePlan(plan))
    .filter((plan): plan is NormalizedSellablePlan => plan !== null)

  const groups: Array<{ parkingType: 'outdoor' | 'indoor'; label: '户外' | '室内' }> = [
    { parkingType: 'outdoor', label: '户外' },
    { parkingType: 'indoor', label: '室内' }
  ]

  const result: StaticParkingStartingPriceItem[] = []
  for (const group of groups) {
    const best = pickBestPlan(normalized.filter((item) => item.parkingType === group.parkingType))
    if (!best) {
      continue
    }
    const formattedPrice = formatYuanFromCents(best.packageFee)
    const unit = best.months === 1 ? '月起' : `${best.months}个月起`
    result.push({
      parkingType: group.parkingType,
      label: group.label,
      months: best.months,
      packageFee: best.packageFee,
      formattedPrice,
      displayText: `${group.label} ¥${formattedPrice}/${unit}`
    })
  }

  return result
}

export function formatStaticParkingStartingPrice(
  plans: readonly StaticParkingPlanLike[] | null | undefined
): string {
  const items = deriveStaticParkingStartingPrices(plans)
  if (items.length === 0) {
    return STATIC_PARKING_PRICE_FALLBACK
  }
  return items.map((item) => item.displayText).join(' · ')
}
