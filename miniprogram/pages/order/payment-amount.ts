export function remainingCashAmount(orderAmount: number, deductionAmount: number) {
  const orderCents = Math.round(orderAmount * 100)
  const deductionCents = Math.round(deductionAmount * 100)
  return Math.max(0, orderCents - deductionCents) / 100
}
