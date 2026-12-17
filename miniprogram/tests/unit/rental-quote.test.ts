import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getRentalQuoteAmounts, normalizeSpecialOfferQuote } from '../../utils/rental-quote.ts'

test('uses capped server insurance and final payable amount without multiplying client daily rates', () => {
  assert.deepEqual(getRentalQuoteAmounts({ rentalFee: 1000, insuranceFee: 250, serviceFee: 50, totalAmount: 1300, actualAmount: 1200, couponDiscount: 100 }), {
    rentalFee: 1000, insuranceFee: 250, serviceFee: 50, couponDiscount: 100, payableAmount: 1200
  })
})

test('normalizes special-offer capped quote into the same display contract', () => {
  const result = getRentalQuoteAmounts(normalizeSpecialOfferQuote({ vehicleId: 'v1', packageFee: 1280, insuranceFee: 50, serviceFee: 0, discount: 20, totalAmount: 1310 }))
  assert.deepEqual(result, { rentalFee: 1280, insuranceFee: 50, serviceFee: 0, couponDiscount: 20, payableAmount: 1310 })
})

test('四天套餐总租金只计一次，参考价和两项保证金不计入应付', () => {
  const quote = normalizeSpecialOfferQuote({ vehicleId: 'v1', packageFee: 1880, ordinaryReferencePrice: 2360, insuranceFee: 80, serviceFee: 20, discount: 50, totalAmount: 1930, vehicleDepositAmount: 5000, violationDepositAmount: 1000 })
  assert.equal(quote.ordinaryReferencePrice, 2360)
  assert.equal(quote.rentalFee, 1880)
  assert.equal(quote.totalAmount, 1980)
  assert.equal(getRentalQuoteAmounts(quote).payableAmount, 1930)
})

test('选定门店的套餐说明和门店服务费随报价展示，门店费已包含在服务费内', () => {
  const quote = normalizeSpecialOfferQuote({ vehicleId: 'v1', packageFee: 1880, insuranceFee: 0, serviceFee: 20, storeServiceFee: 20, discount: 0, totalAmount: 1900, templateVersion: 3, announcement: '上海店还车', bookingNotices: ['预约时间还车'] })
  assert.equal(quote.storeServiceFee, 20)
  assert.equal(quote.totalAmount, 1900)
  assert.equal(quote.templateVersion, 3)
  assert.equal(quote.announcement, '上海店还车')
  assert.deepEqual(quote.bookingNotices, ['预约时间还车'])
})
