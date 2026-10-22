import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getRentalQuoteAmounts, normalizeSpecialOfferQuote } from '../../utils/rental-quote.ts'

test('uses capped server insurance and final payable amount without multiplying client daily rates', () => {
  assert.deepEqual(getRentalQuoteAmounts({ rentalFee: 1000, insuranceFee: 250, serviceFee: 50, totalAmount: 1300, actualAmount: 1200, couponDiscount: 100 }), {
    rentalFee: 1000, insuranceFee: 250, serviceFee: 50, couponDiscount: 100, payableAmount: 1200
  })
})

test('normalizes special-offer capped quote into the same display contract', () => {
  const result = getRentalQuoteAmounts(normalizeSpecialOfferQuote({ packageFee: 1280, insuranceFee: 50, serviceFee: 0, discount: 20, totalAmount: 1310 }))
  assert.deepEqual(result, { rentalFee: 1280, insuranceFee: 50, serviceFee: 0, couponDiscount: 20, payableAmount: 1310 })
})
