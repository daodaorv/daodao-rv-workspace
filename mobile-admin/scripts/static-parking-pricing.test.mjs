import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import {
  STATIC_PARKING_PRICE_FALLBACK,
  deriveStaticParkingStartingPrices,
  formatStaticParkingStartingPrice,
  formatYuanFromCents,
  isSellableStaticParkingPlan
} from '../utils/static-parking-pricing.mjs'

test('移动端静态停放动态起步价派生严格镜像后端公开可售口径与必杀变异边界', () => {
  assert.equal(formatYuanFromCents(59800), '598')
  assert.equal(formatYuanFromCents(100000), '1000')
  assert.equal(formatYuanFromCents(59850), '598.5')
  assert.equal(formatYuanFromCents(59805), '598.05')
  assert.equal(formatYuanFromCents(50), '0.5')

  // 严格 active === true 布尔边界
  for (const invalidActive of [false, undefined, null, '', 'false', 'true', 1]) {
    assert.equal(
      isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 59800, active: invalidActive }),
      false
    )
  }

  // 必杀变异 1：单月优先于总价更低的多月套餐
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 50000, active: true }
    ]),
    '户外 ¥598/月起'
  )

  // 必杀变异 2：无单月套餐且同价时必须选中更短周期
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 12, packageFee: 150000, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 150000, active: true }
    ]),
    '户外 ¥1500/3个月起'
  )

  // 必杀变异 3 + 后端公开口径镜像：允许 50 分季度套餐，排除 0/-100/NaN/Infinity、1 分单月与 50000 分非定额单月
  assert.equal(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 3, packageFee: 50, active: true }), true)
  assert.equal(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 50000, active: true }), false)
  assert.equal(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 1, active: true }), false)
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 0, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: -100, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: Number.NaN, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: Number.POSITIVE_INFINITY, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 50000, active: true },
      { parkingType: 'outdoor', months: 2, packageFee: 20000, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 50, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 1, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 99800, active: undefined },
      { parkingType: 'indoor', months: 3, packageFee: 279900, active: true }
    ]),
    '户外 ¥0.5/3个月起 · 室内 ¥2799/3个月起'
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
    formatStaticParkingStartingPrice([{ parkingType: 'outdoor', months: 1, packageFee: 59800, active: true }]),
    '户外 ¥598/月起'
  )
  assert.equal(formatStaticParkingStartingPrice([]), STATIC_PARKING_PRICE_FALLBACK)
})

test('static-parking-management 顶栏刷新时不闪回兜底、乱序保护且刷新失败清空旧数据', async () => {
  const filename = new URL('../pages/hosting/static-parking-management.vue', import.meta.url)
  const source = readFileSync(filename, 'utf8')
  assert.doesNotMatch(source, /户外\s*598\s*元|室内\s*998\s*元/)
  assert.match(source, /\{\{\s*pricingSummary\s*\}\}/)

  const script = parse(source).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const pending = []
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
    request: (url) => new Promise((resolve, reject) => {
      pending.push({ url, resolve, reject })
    })
  })

  runInContext(script, ctx)

  // 1. 首次切到套餐页签，加载前显示兜底，加载后展示真实起步价（忽略 1 分异常单月、50000 非定额单月与已下架记录）
  const firstLoad = runInContext("switchTab('plans')", ctx)
  assert.equal(runInContext('pricingSummary.value', ctx), STATIC_PARKING_PRICE_FALLBACK)
  pending.shift().resolve([
    { id: 'bad-1', parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
    { id: 'bad-2', parkingType: 'outdoor', months: 1, packageFee: 50000, active: true },
    { id: 'p1', parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
    { id: 'p2', parkingType: 'indoor', months: 3, packageFee: 279900, active: true },
    { id: 'p3', parkingType: 'indoor', months: 1, packageFee: 99800, active: false }
  ])
  await firstLoad
  assert.equal(runInContext('pricingSummary.value', ctx), '户外 ¥598/月起 · 室内 ¥2799/3个月起')

  // 2. 刷新进行中不得先闪退成兜底提示
  const secondLoad = runInContext('refresh()', ctx)
  assert.equal(runInContext('pricingSummary.value', ctx), '户外 ¥598/月起 · 室内 ¥2799/3个月起')
  pending.shift().resolve([
    { id: 'p1', parkingType: 'outdoor', months: 3, packageFee: 168000, active: true }
  ])
  await secondLoad
  assert.equal(runInContext('pricingSummary.value', ctx), '户外 ¥1680/3个月起')

  // 3. 乱序慢请求保护：更早的 load() 晚归（成功或失败）不得覆盖更新的 load()
  const slowLoad = runInContext('load()', ctx)
  const fastLoad = runInContext('load()', ctx)
  const slowReq = pending.shift()
  const fastReq = pending.shift()
  fastReq.resolve([
    { id: 'p-new', parkingType: 'indoor', months: 1, packageFee: 99800, active: true }
  ])
  await fastLoad
  assert.equal(runInContext('pricingSummary.value', ctx), '室内 ¥998/月起')

  slowReq.resolve([
    { id: 'p-old', parkingType: 'outdoor', months: 1, packageFee: 59800, active: true }
  ])
  await slowLoad
  assert.equal(runInContext('pricingSummary.value', ctx), '室内 ¥998/月起')

  // 4. 最新刷新失败时清空旧数据并回到兜底提示
  const failedRefresh = runInContext('refresh()', ctx)
  pending.shift().reject(new Error('网络中断'))
  await failedRefresh
  assert.equal(runInContext('pricingSummary.value', ctx), STATIC_PARKING_PRICE_FALLBACK)
  assert.equal(runInContext('error.value', ctx), '网络中断')
})
