import { describe, expect, it } from 'vitest'
import { buildRentalValueFeeCharge } from '../src/services/rental-value-fee-pricing.js'

const fee = { id: 'fee_daily', code: 'rental-service-chair', version: 3, pricingUnit: 'per_day', priceCents: 5000, maxDays: 5 }

describe('rental value fee frozen charges', () => {
  it('caps each selected item at five days, not five days shared across quantities', () => {
    expect(buildRentalValueFeeCharge(fee, 8, 2)).toEqual({
      feeId: 'fee_daily', code: 'rental-service-chair', version: 3,
      pricingUnit: 'per_day', priceCents: 5000, maxDays: 5,
      rentalDays: 8, billableDays: 5, quantity: 2, amountCents: 50000
    })
  })

  it('charges actual days below the cap and preserves unlimited and one-time pricing', () => {
    expect(buildRentalValueFeeCharge(fee, 3).amountCents).toBe(15000)
    expect(buildRentalValueFeeCharge({ ...fee, maxDays: null }, 8).amountCents).toBe(40000)
    expect(buildRentalValueFeeCharge({ ...fee, pricingUnit: 'fixed' }, 8).amountCents).toBe(5000)
  })
})
