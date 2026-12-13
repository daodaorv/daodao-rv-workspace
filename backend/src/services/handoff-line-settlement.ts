export interface HandoffCharge {
  id: string
  externalCents: number
  storeCents: number
  approvedDiscountBps?: number
}

/** Each cent of the order discount is attributed to a single service line. */
export function priceExternalHandoffLines(lines: HandoffCharge[], payerDiscountBps = 10_000) {
  const divisor = 10_000n
  const amounts = lines.map(line => {
    const rate = line.approvedDiscountBps ?? payerDiscountBps
    if (!Number.isInteger(rate) || rate < 0 || rate > 10_000) throw new RangeError('折扣超出范围')
    if (![line.externalCents, line.storeCents].every(value => Number.isSafeInteger(value) && value >= 0)) {
      throw new RangeError('服务金额必须为非负整数分')
    }
    const numerator = BigInt(line.externalCents) * BigInt(rate)
    return { line, numerator, payable: numerator / divisor, remainder: numerator % divisor }
  })
  const total = amounts.reduce((sum, row) => sum + row.numerator, 0n)
  const floorTotal = amounts.reduce((sum, row) => sum + row.payable, 0n)
  const extra = Number((total + divisor / 2n) / divisor - floorTotal)
  const ranked = [...amounts].sort((a, b) => Number(b.remainder - a.remainder) ||
    (a.line.id < b.line.id ? -1 : a.line.id > b.line.id ? 1 : 0))
  for (const row of ranked.slice(0, extra)) row.payable += 1n
  return amounts.map(({line, payable}) => {
    const payerCents = Number(payable)
    const storeCents = Math.min(payerCents, line.storeCents)
    return { id: line.id, payerCents, storeCents, platformCents: payerCents - storeCents }
  })
}
