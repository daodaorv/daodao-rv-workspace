export interface CustomerValueFeeOption {
  feeId: string
  code: string
  name: string
  feeType: string
  pricingUnit: string
  version: number
  required: boolean
  defaultSelected: boolean
  price?: number
  description?: string
  unitLabel?: string
}

export function normalizeValueFeeOptions(input: Array<Record<string, unknown>>): CustomerValueFeeOption[] {
  return input.map((fee) => ({
    feeId: String(fee.feeId ?? fee.id),
    code: String(fee.code ?? ''),
    name: String(fee.name ?? ''),
    feeType: String(fee.feeType ?? ''),
    pricingUnit: String(fee.pricingUnit ?? 'per_order'),
    version: Number(fee.version ?? 1),
    required: Boolean(fee.required),
    defaultSelected: Boolean(fee.defaultSelected),
    ...(fee.priceCents == null && fee.price == null ? {} : { price: fee.priceCents == null ? Number(fee.price) : Number(fee.priceCents) / 100 }),
    ...(fee.description == null ? {} : { description: String(fee.description) }),
    ...(fee.unitLabel == null ? {} : { unitLabel: String(fee.unitLabel) })
  }))
}

export function buildFeeSelections(input: Array<{ feeId: string; version: number; quantity?: number; selected?: boolean }>) {
  return input
    .filter((item) => item.selected !== false)
    .map(({ feeId, version, quantity }) => ({ feeId: String(feeId), version: Number(version), quantity: Number(quantity ?? 1) }))
}
