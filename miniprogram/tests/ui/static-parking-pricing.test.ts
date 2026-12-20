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
  formatStaticParkingStartingPrice as formatAdminStartingPrice,
  isSellableStaticParkingPlan as isAdminSellablePlan
} from '../../../admin-console/src/modules/hosting/static-parking-pricing.ts'
import {
  formatStaticParkingStartingPrice as formatMobileStartingPrice,
  isSellableStaticParkingPlan as isMobileSellablePlan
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
  assert.equal(formatYuanFromCents(50), '0.5')
})

test('prioritizes single-month sellable plans over cheaper multi-month totals', () => {
  // 必杀变异用例 1：同类型下同时存在合规单月（59800）与更低总价的 3 个月（50000），必须优先单月 ¥598/月起
  assert.equal(
    formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 50000, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 99800, active: true },
      { parkingType: 'indoor', months: 3, packageFee: 80000, active: true }
    ]),
    '户外 ¥598/月起 · 室内 ¥998/月起'
  )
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
    { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false },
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

test('strictly requires boolean active === true and mirrors backend sellableStaticParkingPlan across all 3 frontends', () => {
  // 严格 active 边界断言：拒绝 false / undefined / null / "" / "false" / "true"
  for (const invalidActive of [false, undefined, null, '', 'false', 'true', 1] as unknown[]) {
    const candidate = { parkingType: 'outdoor', months: 1, packageFee: 59800, active: invalidActive as boolean }
    assert.equal(isSellableStaticParkingPlan(candidate), false, `miniprogram 不应接受 active=${String(invalidActive)}`)
    assert.equal(isAdminSellablePlan(candidate), false, `admin 不应接受 active=${String(invalidActive)}`)
    assert.equal(isMobileSellablePlan(candidate), false, `mobile 不应接受 active=${String(invalidActive)}`)
  }

  // 与 backend/src/lib/static-parking-pricing.ts 100% 一致的边界数据集：
  // - 允许 50 分 3 个月套餐（months in [3,12] && packageFee > 0）
  // - 排除 50000 分户外单月、1 分单月（months===1 必须匹配户外 59800 / 室内 99800）
  // - 排除 0 / -100 / NaN / Infinity 与非法周期 months: 2
  const backendMirrorCases = [
    // 场景 A：50 分季度套餐合法，50000 分与 1 分户外单月均被排除 -> 展示 户外 ¥0.5/3个月起
    {
      name: '50分季度套餐合法且非定额单月被排除',
      dataset: [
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
      ],
      expected: '户外 ¥0.5/3个月起 · 室内 ¥2799/3个月起'
    },
    // 场景 B：标准户外 59800 / 室内 99800 单月与异常单月并存 -> 三端一致输出 户外 ¥598/月起 · 室内 ¥998/月起
    {
      name: '标准单月与异常单月并存',
      dataset: [
        { parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
        { parkingType: 'outdoor', months: 1, packageFee: 50000, active: true },
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
        { parkingType: 'indoor', months: 1, packageFee: 1, active: true },
        { parkingType: 'indoor', months: 1, packageFee: 88800, active: true },
        { parkingType: 'indoor', months: 1, packageFee: 99800, active: true }
      ],
      expected: '户外 ¥598/月起 · 室内 ¥998/月起'
    },
    // 场景 C：仅有非法单月/未激活套餐 -> 三端一致兜底
    {
      name: '无公开可售套餐兜底',
      dataset: [
        { parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
        { parkingType: 'outdoor', months: 1, packageFee: 50000, active: true },
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false },
        { parkingType: 'indoor', months: 1, packageFee: 99800, active: null }
      ],
      expected: STATIC_PARKING_PRICE_FALLBACK
    }
  ]

  for (const item of backendMirrorCases) {
    const miniResult = formatStaticParkingStartingPrice(item.dataset)
    const adminResult = formatAdminStartingPrice(item.dataset)
    const mobileResult = formatMobileStartingPrice(item.dataset)
    assert.equal(miniResult, item.expected, `[miniprogram] ${item.name}`)
    assert.equal(adminResult, item.expected, `[admin] ${item.name}`)
    assert.equal(mobileResult, item.expected, `[mobile] ${item.name}`)
    assert.doesNotMatch(miniResult, /0\.01/)
  }
})

test('miniprogram static parking page: staged failure preserves plans on applications error and clears plans on plans error', async () => {
  const source = readFileSync(new URL('../../pages/hosting-sub/static-parking/index.vue', import.meta.url), 'utf8')
  assert.match(source, /formatStaticParkingStartingPrice\(plans\.value\)/)
  assert.match(source, /\{\{\s*pricingSummary\s*\}\}/)
  assert.doesNotMatch(source, /户外\s*598\s*元|室内\s*998\s*元/)

  const originalUni = (globalThis as any).uni
  try {
    const page = await setupStaticParkingPage()
    let failApplications = false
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
              options.fail({ errMsg: 'plans network error' })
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
          if (failApplications) {
            options.fail({ errMsg: 'applications failed' })
            return
          }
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

    // 1. 乱序保护：请求 A 晚于请求 B 返回，不能覆盖 B
    const loadA = page.load()
    const loadB = page.load()
    assert.equal(pendingPlansRequests.length, 2)
    pendingPlansRequests[1]([
      { id: 'in-1', name: '室内月', parkingType: 'indoor', vehicleType: 'motorhome_b', months: 1, packageFee: 99800, active: true, benefits: [] }
    ])
    await loadB
    assert.equal(page.pricingSummary.value, '室内 ¥998/月起')

    pendingPlansRequests[0]([
      { id: 'out-1', name: '户外月', parkingType: 'outdoor', vehicleType: 'motorhome_b', months: 1, packageFee: 59800, active: true, benefits: [] }
    ])
    await loadA
    assert.equal(page.pricingSummary.value, '室内 ¥998/月起')

    // 2. 分阶段失败：套餐加载成功、但申请列表加载失败 -> 必须保留 plans 与顶栏起步价，仅展示错误提示
    failApplications = true
    const loadAppsFail = page.load()
    pendingPlansRequests[2]([
      { id: 'out-1', name: '户外月', parkingType: 'outdoor', vehicleType: 'motorhome_b', months: 1, packageFee: 59800, active: true, benefits: [] }
    ])
    await loadAppsFail
    assert.equal(page.plans.value.length, 1)
    assert.equal(page.pricingSummary.value, '户外 ¥598/月起')
    assert.ok(page.error.value.length > 0)

    // 3. 套餐请求本身失败 -> 清空 plans 并回到兜底文案
    failApplications = false
    const loadPlansFail = page.load()
    pendingPlansRequests[3](null, true)
    await loadPlansFail
    assert.deepEqual([...page.plans.value], [])
    assert.equal(page.pricingSummary.value, STATIC_PARKING_PRICE_FALLBACK)
  } finally {
    ;(globalThis as any).uni = originalUni
  }
})

test('miniprogram static parking renewal confirmation exits immediately when superseded by refresh without showing stale price modal', async () => {
  const originalUni = (globalThis as any).uni
  try {
    const page = await setupStaticParkingPage()
    const oldPlan = { id: 'out-3', name: '户外季', parkingType: 'outdoor', vehicleType: 'motorhome_b', months: 3, packageFee: 168000, active: true, benefits: [] }
    const newPlan = { ...oldPlan, packageFee: 178000 }
    const application = { id: 'app-1', plan: oldPlan, status: 'APPROVED', paymentStatus: 'PAID' }

    const pendingPlansRequests: Array<(payload: any) => void> = []
    const modalContents: string[] = []

    ;(globalThis as any).uni = {
      getStorageSync: () => 'test-token',
      showModal(options: any) {
        modalContents.push(String(options.content || ''))
        options.success?.({ confirm: false })
      },
      showToast() {},
      request(options: any) {
        if (options.url.endsWith('/v1/logs/error')) {
          options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: {} } })
          return
        }
        if (options.url.endsWith('/v1/hosting/static-parking/plans')) {
          pendingPlansRequests.push((payload) => {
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
            data: { code: 0, message: 'success', data: { applications: [application], pagination: { current: 1, pageSize: 20, total: 1, pages: 1 } } }
          })
          return
        }
        assert.fail(`Unexpected request: ${options.url}`)
      }
    }

    // 打开续费面板，初始缓存 1680 元
    page.applications.value = [application]
    const beginPromise = page.beginRenew(application)
    pendingPlansRequests.shift()!([oldPlan])
    await beginPromise
    assert.equal(page.renewalSelection.value.packageFee, 168000)

    // 发起续费确认请求（挂起）
    const confirmPromise = page.confirmRenewal(application)
    assert.equal(pendingPlansRequests.length, 1)
    const confirmPlansResolver = pendingPlansRequests.shift()!

    // 续费确认在途时用户点击刷新，触发新一轮 load() 并拉回涨价后的 1780 元
    const refreshPromise = page.load()
    assert.equal(pendingPlansRequests.length, 1)
    const refreshPlansResolver = pendingPlansRequests.shift()!

    // 此时旧的续费确认 /plans 响应先返回（哪怕返回旧价 1680 元），因已被刷新代际取代，必须直接退出且绝不弹出 1680 元确认框
    confirmPlansResolver([oldPlan])
    await confirmPromise
    assert.deepEqual(modalContents, [])
    assert.equal(page.busy.value, false)

    // 新的刷新返回 1780 元，共享状态正常更新为最新价格
    refreshPlansResolver([newPlan])
    await refreshPromise
    assert.equal(page.pricingSummary.value, '户外 ¥1780/3个月起')
    assert.equal(page.renewalSelection.value.packageFee, 178000)
  } finally {
    ;(globalThis as any).uni = originalUni
  }
})
