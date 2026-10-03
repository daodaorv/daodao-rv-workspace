export type OrderPricingReconciliationInput = {
  currentPayableCents: number
  successfulPaymentCents: number
  successfulRefundCents: number
  depositCents?: number
  violationDepositCents?: number
}

export type OrderPricingReconciliation = {
  netPaidCents: number
  topUpCents: number
  refundCents: number
  depositCents: number
  violationDepositCents: number
}

function nonNegativeInteger(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return 0
  return value
}

export function calculateOrderPricingReconciliation(
  input: OrderPricingReconciliationInput
): OrderPricingReconciliation {
  const currentPayableCents = nonNegativeInteger(input.currentPayableCents)
  const netPaidCents = Math.max(
    0,
    nonNegativeInteger(input.successfulPaymentCents) - nonNegativeInteger(input.successfulRefundCents)
  )

  return {
    netPaidCents,
    topUpCents: Math.max(0, currentPayableCents - netPaidCents),
    refundCents: Math.max(0, netPaidCents - currentPayableCents),
    depositCents: nonNegativeInteger(input.depositCents),
    violationDepositCents: nonNegativeInteger(input.violationDepositCents)
  }
}
