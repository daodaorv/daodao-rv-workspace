import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { compileScript, parse } from '@vue/compiler-sfc'

import {
  STATIC_PARKING_PRICE_FALLBACK,
  deriveStaticParkingStartingPrices,
  formatStaticParkingStartingPrice,
  formatYuanFromCents,
  isSellableStaticParkingPlan
} from '../../utils/static-parking-pricing.ts'
import {
  formatStaticParkingStartingPrice as formatAdminStartingPrice
} from '../../../admin-console/src/modules/hosting/static-parking-pricing.ts'
import {
  formatStaticParkingStartingPrice as formatMobileStartingPrice
} from '../../../mobile-admin/utils/static-parking-pricing.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const require = createRequire(import.meta.url)

async function setupStaticParkingPage() {
  const pageSource = readFileSync(`${root}/pages/hosting-sub/static-parking/index.vue`, 'utf8')
  const script = compileScript(parse(pageSource).descriptor, { id: 'static-parking-pricing-page-test' })
  const result = await build({
    stdin: { contents: script.content, resolveDir: root, sourcefile: 'static-parking-page.ts', loader: 'ts' },
    absWorkingDir: root,
    alias: { '@': root },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['vue'],
    write: false,
    logLevel: 'silent',
    plugins: [{
      name: 'uni-lifecycle-stub',
      setup(plugin) {
        plugin.onResolve({ filter: /\.vue$/ }, () => ({ path: 'component', namespace: 'test' }))
        plugin.onLoad({ filter: /^component$/, namespace: 'test' }, () => ({ contents: 'export default {}', loader: 'js' }))
        plugin.onResolve({ filter: /^@dcloudio\/uni-app$/ }, () => ({ path: 'lifecycle', namespace: 'test' }))
        plugin.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const onShow = () => {}', loader: 'js' }))
      }
    }]
  })
  const mod: { exports: Record<string, any> } = { exports: {} }
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, mod, mod.exports)
  return mod.exports.default.setup({}, { expose() {} })
}

test('formats cents to yuan without trailing .00 while preserving jiao and fen', () => {
  assert.equal(formatYuanFromCents(59800), '598')
  assert.equal(formatYuanFromCents(100000), '1000')
  assert.equal(formatYuanFromCents(59850), '598.5')
  assert.equal(formatYuanFromCents(59805), '598.05')
  assert.equal(formatYuanFromCents(59855), '598.55')
})

test('derives lowest single-month prices and prioritizes single-month over cheaper multi-month total', () => {
  // 必杀变异用例 1：同类型下存在更低总价的 3 个月套餐时，仍必须优先选中单月套餐
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 69800, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 50000, active: true }
    ]),
    '户外 ¥698/月起'
  )

  const plans = [
    { parkingType: 'outdoor', months: 1, packageFee: 68000, active: true },
    { parkingType: 'outdoor', months: 1, packageFee: 49800, active: true },
    { parkingType: 'outdoor', months: 3, packageFee: 30000, active: true },
    { parkingType: 'indoor', months: 1, packageFee: 99800, active: true },
    { parkingType: 'indoor', months: 1, packageFee: 88050, active: true },
    { parkingType: 'indoor', months: 12, packageFee: 880000, active: true }
  ]

  assert.equal(formatStaticParkingStartingPrice(plans), '户外 ¥498/月起 · 室内 ¥880.5/月起')
})

test('never mislabels multi-month package totals and breaks ties by shorter period', () => {
  // 必杀变异用例 2：无单月套餐，12 个月与 3 个月同价且 12 个月排在前面，必须选短周期 3 个月
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 12, packageFee: 150000, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 150000, active: true }
    ]),
    '户外 ¥1500/3个月起'
  )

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
})

test('filters invalid amounts and abnormal 1-cent test records consistently across all three frontends', () => {
  // 必杀变异用例 3 + 三端同数据集一致对照：包含 0、-100、NaN、Infinity、异常 1 分与非法周期
  const sharedDataset = [
    { parkingType: 'outdoor', months: 1, packageFee: 0, active: true },
    { parkingType: 'outdoor', months: 1, packageFee: -100, active: true },
    { parkingType: 'outdoor', months: 1, packageFee: Number.NaN, active: true },
    { parkingType: 'outdoor', months: 1, packageFee: Number.POSITIVE_INFINITY, active: true },
    { parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
    { parkingType: 'outdoor', months: 2, packageFee: 20000, active: true },
    { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
    { parkingType: 'indoor', months: 1, packageFee: 1, active: true },
    { parkingType: 'indoor', months: 1, packageFee: 88800, active: false },
    { parkingType: 'indoor', months: 3, packageFee: 279900, active: true }
  ]

  assert.equal(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 1, active: true }), false)
  assert.equal(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 59800, active: true }), true)

  const miniResult = formatStaticParkingStartingPrice(sharedDataset)
  const adminResult = formatAdminStartingPrice(sharedDataset)
  const mobileResult = formatMobileStartingPrice(sharedDataset)

  assert.equal(miniResult, '户外 ¥598/月起 · 室内 ¥2799/3个月起')
  assert.equal(adminResult, miniResult)
  assert.equal(mobileResult, miniResult)
  assert.doesNotMatch(miniResult, /0\.01/)
})

test('handles single parking type and empty/invalid fallback cleanly', () => {
  assert.equal(
    formatStaticParkingStartingPrice([{ parkingType: 'outdoor', months: 1, packageFee: 59800 }]),
    '户外 ¥598/月起'
  )
  assert.equal(formatStaticParkingStartingPrice([]), STATIC_PARKING_PRICE_FALLBACK)
  assert.equal(formatStaticParkingStartingPrice(null), STATIC_PARKING_PRICE_FALLBACK)
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false },
      { parkingType: 'unknown', months: 1, packageFee: 59800, active: true }
    ]),
    STATIC_PARKING_PRICE_FALLBACK
  )
})

test('miniprogram static parking page guards against out-of-order loads and clears stale plans on failure', async () => {
  const source = readFileSync(new URL('../../pages/hosting-sub/static-parking/index.vue', import.meta.url), 'utf8')
  assert.match(source, /formatStaticParkingStartingPrice\(plans\.value\)/)
  assert.match(source, /\{\{\s*pricingSummary\s*\}\}/)
  assert.doesNotMatch(source, /户外\s*598\s*元|室内\s*998\s*元/)

  const originalUni = (globalThis as any).uni
  try {
    const page = await setupStaticParkingPage()
    const pendingPlansRequests: Array<(payload: any, fail?: boolean) => void> = []

    ;(globalThis as any).uni = {
      getStorageSync: () => 'test-token',
      request(options: any) {
        if (options.url.endsWith('/v1/logs/error')) {
          options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: {} } })
          return
        }
        if (options.url.endsWith('/v1/hosting/static-parking/plans')) {
          pendingPlansRequests.push((payload, fail = false) => {
            if (fail) {
              options.fail({ errMsg: 'network error' })
              return
            }
            options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: { plans: payload } } })
          })
          return
        }
        if (options.url.endsWith('/v1/hosting/static-parking/addons')) {
          options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: { items: [] } } })
          return
        }
        if (options.url.endsWith('/v1/stores/cities') || options.url.endsWith('/v1/hosting/static-parking/stores')) {
          options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: [] } })
          return
        }
        if (options.url.endsWith('/v1/hosting/static-parking/applications')) {
          options.success({
            statusCode: 200,
            header: {},
            data: { code: 0, message: 'success', data: { applications: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } } }
          })
          return
        }
        assert.fail(`Unexpected request: ${options.url}`)
      }
    }

    // 乱序测试：请求 A（旧价格）晚于请求 B（新价格）返回，不能覆盖 B
    const loadA = page.load()
    const loadB = page.load()
    assert.equal(pendingPlansRequests.length, 2)

    pendingPlansRequests[1]([
      { id: 'new-1', name: '新户外月', parkingType: 'outdoor', vehicleType: 'motorhome_b', months: 1, packageFee: 69800, active: true, benefits: [] }
    ])
    await loadB
    assert.equal(page.pricingSummary.value, '户外 ¥698/月起')

    pendingPlansRequests[0]([
      { id: 'old-1', name: '旧户外月', parkingType: 'outdoor', vehicleType: 'motorhome_b', months: 1, packageFee: 59800, active: true, benefits: [] }
    ])
    await loadA
    assert.equal(page.pricingSummary.value, '户外 ¥698/月起')

    // 乱序失败测试：更早的慢请求 C 失败晚归，不能清空最新请求 D 的价格
    const loadC = page.load()
    const loadD = page.load()
    pendingPlansRequests[3]([
      { id: 'latest-1', name: '最新室内月', parkingType: 'indoor', vehicleType: 'motorhome_b', months: 1, packageFee: 99800, active: true, benefits: [] }
    ])
    await loadD
    assert.equal(page.pricingSummary.value, '室内 ¥998/月起')

    pendingPlansRequests[2](null, true)
    await loadC
    assert.equal(page.pricingSummary.value, '室内 ¥998/月起')

    // 最新请求失败清理：不能继续残留旧价格
    const loadFail = page.load()
    pendingPlansRequests[4](null, true)
    await loadFail
    assert.deepEqual(page.plans.value, [])
    assert.equal(page.pricingSummary.value, STATIC_PARKING_PRICE_FALLBACK)
  } finally {
    ;(globalThis as any).uni = originalUni
  }
})
