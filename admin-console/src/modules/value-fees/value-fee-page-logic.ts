export const pricingUnitLabels = {
  per_order: '每单',
  per_day: '每天',
  per_km: '每公里',
  per_person: '每人',
  fixed: '固定金额'
} as const

export function pricingUnitLabel(value: string) {
  return pricingUnitLabels[value as keyof typeof pricingUnitLabels] || value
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
    maxDays: input.maxDays ?? null,
    sort: input.sort ?? 0
  }
}
