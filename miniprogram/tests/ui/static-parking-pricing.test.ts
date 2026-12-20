import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  STATIC_PARKING_PRICE_FALLBACK,
  deriveStaticParkingStartingPrices,
  formatStaticParkingStartingPrice,
  formatYuanFromCents
} from '../../utils/static-parking-pricing.ts'

test('formats cents to yuan without trailing .00 while preserving jiao and fen', () => {
  assert.equal(formatYuanFromCents(59800), '598')
  assert.equal(formatYuanFromCents(100000), '1000')
  assert.equal(formatYuanFromCents(59850), '598.5')
  assert.equal(formatYuanFromCents(59805), '598.05')
  assert.equal(formatYuanFromCents(59855), '598.55')
})

test('derives lowest single-month prices for both outdoor and indoor active plans', () => {
  const plans = [
    { parkingType: 'outdoor', months: 1, packageFee: 68000, active: true },
    { parkingType: 'outdoor', months: 1, packageFee: 49800, active: true },
    { parkingType: 'outdoor', months: 3, packageFee: 140000, active: true },
    { parkingType: 'indoor', months: 1, packageFee: 99800, active: true },
    { parkingType: 'indoor', months: 1, packageFee: 88050, active: true },
    { parkingType: 'indoor', months: 12, packageFee: 880000, active: true }
  ]

  assert.equal(formatStaticParkingStartingPrice(plans), '户外 ¥498/月起 · 室内 ¥880.5/月起')
})

test('never mislabels multi-month package totals as monthly starting prices', () => {
  const plans = [
    { parkingType: 'outdoor', months: 1, packageFee: 45000, active: false },
    { parkingType: 'outdoor', months: 3, packageFee: 168000, active: true },
    { parkingType: 'outdoor', months: 12, packageFee: 580000, active: true },
    { parkingType: 'indoor', months: 12, packageFee: 998000, active: true }
  ]

  const derived = deriveStaticParkingStartingPrices(plans)
  assert.deepEqual(
    derived.map((item) => ({ parkingType: item.parkingType, months: item.months, displayText: item.displayText })),
    [
      { parkingType: 'outdoor', months: 3, displayText: '户外 ¥1680/3个月起' },
      { parkingType: 'indoor', months: 12, displayText: '室内 ¥9980/12个月起' }
    ]
  )
  assert.equal(formatStaticParkingStartingPrice(plans), '户外 ¥1680/3个月起 · 室内 ¥9980/12个月起')
})

test('handles single parking type and customer plans without explicit active flag', () => {
  assert.equal(
    formatStaticParkingStartingPrice([{ parkingType: 'outdoor', months: 1, packageFee: 59800 }]),
    '户外 ¥598/月起'
  )
  assert.equal(
    formatStaticParkingStartingPrice([{ parkingType: 'indoor', months: 3, packageFee: 279900 }]),
    '室内 ¥2799/3个月起'
  )
})

test('falls back cleanly when plans are empty, inactive, or invalid', () => {
  assert.equal(formatStaticParkingStartingPrice([]), STATIC_PARKING_PRICE_FALLBACK)
  assert.equal(formatStaticParkingStartingPrice(null), STATIC_PARKING_PRICE_FALLBACK)
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false },
      { parkingType: 'indoor', months: 0, packageFee: 99800, active: true },
      { parkingType: 'indoor', months: 1.5, packageFee: 99800, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 0, active: true },
      { parkingType: 'unknown', months: 1, packageFee: 59800, active: true }
    ]),
    STATIC_PARKING_PRICE_FALLBACK
  )
})

test('miniprogram static parking page binds dynamic pricing summary without hardcoded 598/998', () => {
  const source = readFileSync(new URL('../../pages/hosting-sub/static-parking/index.vue', import.meta.url), 'utf8')
  assert.match(source, /formatStaticParkingStartingPrice\(plans\.value\)/)
  assert.match(source, /\{\{\s*pricingSummary\s*\}\}/)
  assert.doesNotMatch(source, /户外\s*598\s*元|室内\s*998\s*元/)
})
