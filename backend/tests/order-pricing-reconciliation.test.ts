import { describe, expect, it } from 'vitest'
import { calculateOrderPricingReconciliation } from '../src/services/order-pricing-reconciliation.js'

describe('order pricing reconciliation', () => {
  it('excludes security deposits from the payable amount and calculates a top-up', () => {
    expect(calculateOrderPricingReconciliation({
      currentPayableCents: 138000,
      successfulPaymentCents: 128000,
      successfulRefundCents: 0,
      depositCents: 200000,
      violationDepositCents: 100000
    })).toEqual({
      netPaidCents: 128000,
      topUpCents: 10000,
      refundCents: 0,
      depositCents: 200000,
      violationDepositCents: 100000
    })
  })

  it('returns the overpayment as a refund and never folds deposits into the refund', () => {
    expect(calculateOrderPricingReconciliation({
      currentPayableCents: 118000,
      successfulPaymentCents: 128000,
      successfulRefundCents: 0,
      depositCents: 200000,
      violationDepositCents: 100000
    })).toEqual({
      netPaidCents: 128000,
      topUpCents: 0,
      refundCents: 10000,
      depositCents: 200000,
      violationDepositCents: 100000
    })
  })
})
