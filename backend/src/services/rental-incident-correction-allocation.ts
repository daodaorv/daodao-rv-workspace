export type IncidentRefundSource = {
  id: string
  method: 'wallet' | 'wechat' | 'alipay'
  collected: number
  reserved: number
}

/** Allocate in integer cents over remaining capacity; remainder ties follow source ID. */
export function allocateIncidentCorrection(amount: number, sources: readonly IncidentRefundSource[]) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError('更正退款金额必须为正整数分')
  const ids = new Set<string>()
  const remaining = sources.map(source => {
    if (!source.id || ids.has(source.id) || !Number.isSafeInteger(source.collected) || !Number.isSafeInteger(source.reserved) || source.reserved < 0 || source.reserved > source.collected) {
      throw new RangeError('原付款来源或退款预留无效')
    }
    ids.add(source.id)
    return { source, capacity: BigInt(source.collected - source.reserved) }
  })
  const total = remaining.reduce((sum, item) => sum + item.capacity, 0n)
  const requested = BigInt(amount)
  if (requested > total) throw new RangeError('更正退款金额超过原付款可退金额')
  const shares = remaining.filter(item => item.capacity > 0n).map(({ source, capacity }) => ({ source, amount: Number(requested * capacity / total), remainder: requested * capacity % total }))
  shares.sort((a, b) => a.remainder === b.remainder ? (a.source.id < b.source.id ? -1 : 1) : a.remainder > b.remainder ? -1 : 1)
  const residual = amount - shares.reduce((sum, item) => sum + item.amount, 0)
  for (let i = 0; i < residual; i++) shares[i].amount++
  return shares.filter(item => item.amount > 0).map(({ source, amount }) => ({ sourceId: source.id, method: source.method, amount }))
}
