import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import {
  STATIC_PARKING_PRICE_FALLBACK,
  deriveStaticParkingStartingPrices,
  formatStaticParkingStartingPrice,
  formatYuanFromCents
} from '../utils/static-parking-pricing.mjs'

test('移动端静态停放动态起步价派生覆盖单月、多周期防误标、单类及空态兜底', () => {
  assert.equal(formatYuanFromCents(59800), '598')
  assert.equal(formatYuanFromCents(100000), '1000')
  assert.equal(formatYuanFromCents(59850), '598.5')
  assert.equal(formatYuanFromCents(59805), '598.05')

  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 68000, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 99800, active: true }
    ]),
    '户外 ¥598/月起 · 室内 ¥998/月起'
  )

  const multiPeriod = deriveStaticParkingStartingPrices([
    { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false },
    { parkingType: 'outdoor', months: 3, packageFee: 168000, active: true },
    { parkingType: 'indoor', months: 12, packageFee: 998000, active: true }
  ])
  assert.deepEqual(
    multiPeriod.map((item) => item.displayText),
    ['户外 ¥1680/3个月起', '室内 ¥9980/12个月起']
  )

  assert.equal(
    formatStaticParkingStartingPrice([{ parkingType: 'outdoor', months: 1, packageFee: 52000, active: true }]),
    '户外 ¥520/月起'
  )
  assert.equal(formatStaticParkingStartingPrice([]), STATIC_PARKING_PRICE_FALLBACK)
})

test('static-parking-management 页面顶栏按当前在售套餐实时派生起步价且无硬编码', async () => {
  const filename = new URL('../pages/hosting/static-parking-management.vue', import.meta.url)
  const source = readFileSync(filename, 'utf8')
  assert.doesNotMatch(source, /户外\s*598\s*元|室内\s*998\s*元/)
  assert.match(source, /\{\{\s*pricingSummary\s*\}\}/)

  const script = parse(source).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const ctx = createContext({
    ref: (value) => ({ value }),
    computed: (getter) => ({ get value() { return getter() } }),
    onShow() {},
    requireSession: () => true,
    useStaffIdentity: () => ({ identity: { value: { permissions: [] } } }),
    VEHICLE_TYPE_OPTIONS: [],
    getVehicleTypeLabel: (value) => value,
    STATIC_PARKING_PRICE_FALLBACK,
    formatStaticParkingStartingPrice,
    request: async (url) => {
      if (url.endsWith('/plans')) {
        return [
          { id: 'p1', parkingType: 'outdoor', months: 1, packageFee: 62000, active: true },
          { id: 'p2', parkingType: 'indoor', months: 3, packageFee: 279900, active: true },
          { id: 'p3', parkingType: 'indoor', months: 1, packageFee: 88800, active: false }
        ]
      }
      return []
    }
  })

  runInContext(script, ctx)
  await runInContext("switchTab('plans')", ctx)
  assert.equal(runInContext('pricingSummary.value', ctx), '户外 ¥620/月起 · 室内 ¥2799/3个月起')
})
