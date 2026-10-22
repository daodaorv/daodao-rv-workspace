export const pricingUnitLabels = {
  per_order: '元/单',
  per_day: '元/日',
  per_km: '元/公里',
  per_person: '元/人',
  fixed: '元/次'
} as const

export function pricingUnitLabel(value: string) {
  return pricingUnitLabels[value as keyof typeof pricingUnitLabels] || value
}

export const feeTypeLabels: Record<string, string> = {
  insurance: '保险费',
  service: '服务费',
  store_service: '门店服务费',
  additional_service: '附加服务费',
  cross_city_return: '异地还车费',
  cross_store_return: '跨门店还车费'
}

export function feeTypeLabel(value: string) {
  return feeTypeLabels[value] || `待确认类型（${value}）`
}

export function valueFeePriceLabel(item: { priceCents: number; pricingUnit: string; maxDays: number | null }) {
  const price = `${Number((item.priceCents / 100).toFixed(2))}${pricingUnitLabel(item.pricingUnit)}`
  if (item.pricingUnit !== 'per_day') return price
  return item.maxDays === null ? `${price}，不封顶` : `${price}，${item.maxDays}日封顶（最高${Number((item.priceCents * item.maxDays / 100).toFixed(2))}元）`
}

export function buildValueFeeQuery(input: { keyword?: string; businessLine?: string; status?: string; pricingUnit?: string; page?: number; pageSize?: number }) {
  const query = new URLSearchParams()
  if (input.keyword?.trim()) query.set('keyword', input.keyword.trim())
  if (input.businessLine && input.businessLine !== 'all') query.set('businessLine', input.businessLine)
  if (input.status && input.status !== 'all') query.set('status', input.status)
  if (input.pricingUnit && input.pricingUnit !== 'all') query.set('pricingUnit', input.pricingUnit)
  if (input.page) query.set('page', String(input.page))
  if (input.pageSize) query.set('pageSize', String(input.pageSize))
  const encoded = query.toString()
  return encoded ? `?${encoded}` : ''
}

export function normalizeValueFeeDraft(input: { name: string; businessLine: string; feeType: string; pricingUnit: string; priceYuan: number; scopeType: string; scope: Record<string, unknown>; description?: string; required?: boolean; defaultSelected?: boolean; maxDays?: number | null; sort?: number }) {
  return {
    name: input.name.trim(),
    businessLine: input.businessLine,
    feeType: input.feeType.trim(),
    pricingUnit: input.pricingUnit,
    priceCents: Math.round(Number(input.priceYuan) * 100),
    scopeType: input.scopeType,
    scope: input.scope,
    description: input.description?.trim() || '',
    required: Boolean(input.required),
    defaultSelected: Boolean(input.defaultSelected),
    maxDays: input.pricingUnit === 'per_day' ? input.maxDays ?? null : null,
    sort: input.sort ?? 0
  }
}
