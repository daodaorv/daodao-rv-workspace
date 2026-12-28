import { runInNewContext } from 'node:vm'
import { computed, ref } from 'vue'
import ts from '../../../backend/node_modules/typescript/lib/typescript.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { returnToOrderList, takeOrderListFilterReset } from '../../utils/order-list-navigation.ts'
import { getOrderRatingAction } from '../../pages/order/rating-navigation.ts'
import { measureNavigation, navigationTouchTarget } from '../../utils/nav-bar.ts'

test('已完成租赁订单使用真实评价目标，保留含特殊字符的车型名称', () => {
  const action = getOrderRatingAction({ id: 'order/1', vehicleId: 'vehicle?1', vehicleName: '房车 A&B 50%', hasRated: false })
  assert.equal(action?.text, '去评价')
  const url = new URL(action?.url ?? '', 'https://example.test')
  assert.equal(url.pathname, '/pages/business/rating/create')
  assert.equal(url.searchParams.get('orderId'), 'order/1')
  assert.equal(url.searchParams.get('type'), 'VEHICLE')
  assert.equal(url.searchParams.get('targetId'), 'vehicle?1')
  assert.equal(url.searchParams.get('targetName'), '房车 A&B 50%')
})

test('已评价订单打开对应评价，缺少评价状态或真实车辆的订单不提供入口', () => {
  assert.deepEqual(getOrderRatingAction({ id: 'order', hasRated: true, ratingId: 'rating/1' }), {
    text: '查看评价',
    url: '/pages/business/rating/list?ratingId=rating%2F1'
  })
  assert.equal(getOrderRatingAction({ id: 'order', vehicleId: 'vehicle' }), null)
  assert.equal(getOrderRatingAction({ id: 'order', hasRated: false }), null)
})

test('订单详情保留车辆客服关联并将旅游复订导向项目详情', () => {
  const detail = readFileSync(new URL('../../pages/order/detail.vue', import.meta.url), 'utf8')
  assert.match(detail, /:order-id="\['rental', 'vehicle'\]\.includes\(order\.orderType\) \? order\.id : undefined"/)
  assert.match(detail, /const rebook = \(\) => \{\s*if \(order\.value\.orderType === 'tour'\) \{[\s\S]*?\/pages\/business\/tour\/detail\?id=\$\{encodeURIComponent\(order\.value\.vehicleId\)\}[\s\S]*?return;/)
})

test('车辆详情归一化门店编号并随车辆写入确认订单缓存', () => {
  const detail = readFileSync(new URL('../../pages/vehicle/detail.vue', import.meta.url), 'utf8')
  assert.match(detail, /const applyVehiclePayload[\s\S]*?storeId: trimString\(payload\.storeId\) \|\| trimString\(store\.id\)/)
  assert.match(detail, /setStorageSync\('order_booking_data', \{\s*vehicle: \{ \.\.\.vehicle\.value/)
})

test('个人中心订单入口使用列表可识别的筛选值', () => {
  const profile = readFileSync(new URL('../../pages/profile/index.vue', import.meta.url), 'utf8')
  const list = readFileSync(new URL('../../pages/order/list.vue', import.meta.url), 'utf8')
  const validStatuses = Array.from(list.matchAll(/\{ label: '[^']+', value: '([^']+)' \}/g), ([, status]) => status)
  const entryStatuses = Array.from(profile.matchAll(/@tap="navigateToOrders\(([^)]+)\)"/g), ([, argument]) => argument)

  assert.deepEqual(entryStatuses, ["'all'", "'pending'", "'paid'", "'ready'", "'in_use'"])
  for (const argument of entryStatuses) {
    assert.ok(validStatuses.includes(argument.slice(1, -1)), `列表缺少筛选值 ${argument}`)
  }
})

test('从详情续付退出时回到已有订单列表，并重置列表筛选', () => {
  let delta = 0
  Object.assign(globalThis, { getCurrentPages: () => [
    { route: 'pages/order/list' },
    { route: 'pages/order/detail' },
    { route: 'pages/order/pay' }
  ], uni: { navigateBack: (options: { delta: number }) => { delta = options.delta } } })

  returnToOrderList(true)

  assert.equal(delta, 2)
  assert.equal(takeOrderListFilterReset(), true)
  assert.equal(takeOrderListFilterReset(), false)
})

test('新订单支付退出时打开订单列表，重定向失败时重新打开', () => {
  let redirected = ''
  let relaunched = ''
  Object.assign(globalThis, {
    getCurrentPages: () => [{ route: 'pages/order/confirm' }, { route: 'pages/order/pay' }],
    uni: {
      redirectTo: (options: { url: string; fail: () => void }) => {
        redirected = options.url
        options.fail()
      },
      reLaunch: (options: { url: string }) => { relaunched = options.url }
    }
  })

  returnToOrderList(true)

  assert.equal(redirected, '/pages/order/list')
  assert.equal(relaunched, redirected)
  assert.equal(takeOrderListFilterReset(), false)
})

for (const staleFirst of [true, false]) {
  test('评价第 2 页挂起时重新进入，旧响应不得覆盖首页或解锁刷新 ' + staleFirst, async () => {
    const source = readFileSync(new URL('../../pages/business/rating/list.vue', import.meta.url), 'utf8')
    const script = source.split('<script setup lang="ts">')[1].split('</script>')[0]
    const pending: Array<(value: unknown) => void> = []
    const pages: number[] = []
    let show!: () => void
    const dependencies = {
      vue: { ref }, '@dcloudio/uni-app': { onLoad() {}, onShow(fn) { show = fn } },
      '@/api/rating': { getMyRatings({ page }) { pages.push(page); return new Promise(resolve => pending.push(resolve)) } }
    }
    const { outputText } = ts.transpileModule(script + '\nexport { ratingList, loading, loadMore }', {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    })
    const page = runInNewContext(outputText + '\nexports', { exports: {}, require: id => dependencies[id] })
    const finish = async (index: number) => {
      pending[index]({ list: [{ id: index }], hasMore: true })
      await new Promise(resolve => setImmediate(resolve))
    }
    show()
    await finish(0)
    page.loadMore()
    show()
    assert.deepEqual(pages, [1, 2, 1])
    await finish(staleFirst ? 1 : 2)
    assert.equal(page.loading.value, staleFirst)
    await finish(staleFirst ? 2 : 1)
    assert.deepEqual(page.ratingList.value, [{ id: 2 }])
    page.loadMore()
    assert.equal(pages[3], 2)
    await finish(3)
  })
}

test('评价文字编辑带原版本且不回写旧图，换图同时发送地址和资产编号', async () => {
  const script = readFileSync(new URL('../../pages/business/rating/create.vue', import.meta.url), 'utf8').split('<script setup lang="ts">')[1].split('</script>')[0]
  const { outputText } = ts.transpileModule(script + '\nexport { content, images, imageAssetIds, handleSubmit }', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const updatedAt = '2026-12-21T01:02:03.000Z'
  for (const change of [false, true]) {
    let load, payload
    const deps = {
      vue: { ref, computed }, '@dcloudio/uni-app': { onLoad(fn) { load = fn } },
      '@/api/rating': {
        getMyRating: async () => ({ updatedAt, rating: 5, tags: [], images: ['old'], imageAssetIds: ['1'] }),
        updateRating: async (_, data) => { payload = data }
      }
    }
    const page = runInNewContext(outputText + '\nexports', { exports: {}, require: id => deps[id], uni: { showLoading() {}, hideLoading() {}, showModal() {} } })
    await load({ id: '1' })
    page.content.value = '修改评价文字并保留服务端最新图片'
    if (change) {
      page.images.value = ['new']
      page.imageAssetIds.value = ['2']
    }
    await page.handleSubmit()
    assert.equal(payload.expectedUpdatedAt, updatedAt)
    assert.equal('images' in payload, change)
    assert.equal('imageAssetIds' in payload, change)
    if (change) {
      assert.equal(payload.images[0], 'new')
      assert.equal(payload.imageAssetIds[0], '2')
    }
  }
})

const viewport = { statusBarHeight: 24, windowWidth: 375, windowHeight: 740, safeArea: { top: 24, left: 0, right: 375 } }
const capsule = { top: 29, bottom: 61, left: 278, right: 365, width: 87, height: 32 }

test('微信依据有效胶囊计算导航行高和右侧间距', () => {
  const result = measureNavigation('wechat', {
    getWindowInfo: () => viewport,
    getSystemInfoSync: () => { throw new Error('不应读取旧接口') },
    getMenuButtonBoundingClientRect: () => capsule
  })
  assert.deepEqual(result, { native: false, top: 24, row: 42, left: 0, right: 105, retry: false })
  assert.equal(result.top + result.row / 2, (capsule.top + capsule.bottom) / 2)
})

test('微信旧窗口接口可降级，无效胶囊留出控件行并允许就绪后重试', () => {
  for (const malformed of [{ ...capsule, width: 0 }, { ...capsule, top: 16 }, { ...capsule, right: 380 }]) {
    const result = measureNavigation('wechat', {
      getWindowInfo: () => { throw new Error('窗口信息暂不可用') },
      getSystemInfoSync: () => viewport,
      getMenuButtonBoundingClientRect: () => malformed
    })
    assert.equal(result.top, 24 + navigationTouchTarget)
    assert.equal(result.retry, true)
  }
  assert.equal(measureNavigation('wechat', { getWindowInfo: () => viewport, getMenuButtonBoundingClientRect: () => capsule }).retry, false)
})

test('支付宝原生模式不测量也不预留自定义标题栏', () => {
  assert.deepEqual(measureNavigation('alipay', { canIUse: () => { throw new Error('不应探测 API') } }),
    { native: true, top: 0, row: 0, left: 0, right: 0, retry: false })
})

test('支付宝透明模式避开左返回热区和右胶囊，低版本回退到原生栏下方', () => {
  const left = { top: 29, bottom: 61, left: 8, right: 78, width: 70, height: 32 }
  const api = {
    canIUse: () => true,
    getWindowInfo: () => viewport,
    getSystemInfoSync: () => ({ titleBarHeight: 41 }),
    getLeftButtonsBoundingClientRect: () => ({ backButtonInteractive: left, homeButtonIcon: null }),
    getMenuButtonBoundingClientRect: () => capsule
  }
  assert.deepEqual(measureNavigation('alipay', api, true),
    { native: false, top: 24, row: 42, left: 86, right: 105, retry: false })
  const unavailable = measureNavigation('alipay', { ...api, canIUse: name => name !== 'getLeftButtonsBoundingClientRect' }, true)
  assert.deepEqual(unavailable, { native: false, top: 65, row: navigationTouchTarget, left: 0, right: 0, retry: true })
})

test('微信窗口宽度有效但顶部零值或缺失时从旧接口恢复 68px 安全边界', () => {
  for (const statusBarHeight of [0, undefined]) {
    for (const legacy of [viewport, { ...viewport, statusBarHeight: 0 }]) {
      const result = measureNavigation('wechat', {
        getWindowInfo: () => ({ statusBarHeight, windowWidth: 375, windowHeight: 740, safeArea: { top: 0 } }),
        getSystemInfoSync: () => legacy
      })
      assert.equal(result.top, 68)
      assert.equal(result.top - result.row, 24)
      assert.equal(result.retry, true)
    }
  }
  const safeArea = measureNavigation('wechat', {
    getWindowInfo: () => ({ ...viewport, statusBarHeight: 0 }),
    getSystemInfoSync: () => assert.fail('可信现代安全区无需旧接口'),
    getMenuButtonBoundingClientRect: () => capsule
  })
  assert.equal(safeArea.top, 24)
  assert.equal(safeArea.retry, false)
})

test('支付宝左按钮未知或混有非法矩形时下移整行并重试', () => {
  const left = { top: 29, bottom: 61, left: 8, right: 78, width: 70, height: 32 }
  for (const leftButtons of [{}, { unrelated: null }, null, 'unknown', { backButtonIcon: undefined },
    { backButtonInteractive: left, homeButtonIcon: { ...left, height: 320 } }]) {
    const result = measureNavigation('alipay', {
      getWindowInfo: () => viewport,
      getSystemInfoSync: () => ({ titleBarHeight: 41 }),
      getMenuButtonBoundingClientRect: () => capsule,
      getLeftButtonsBoundingClientRect: () => leftButtons as { backButtonIcon?: typeof left | null }
    }, true)
    assert.deepEqual(result, { native: false, top: 65, row: 44, left: 0, right: 0, retry: true })
  }
  const withoutTitle = measureNavigation('alipay', {
    getWindowInfo: () => viewport,
    getMenuButtonBoundingClientRect: () => capsule,
    getLeftButtonsBoundingClientRect: () => { throw new Error('测量未就绪') }
  }, true)
  assert.equal(withoutTitle.top, 68)
  assert.equal(withoutTitle.retry, true)
})

test('支付宝仅明确返回空按钮键时正常使用零左侧按钮占位', () => {
  for (const leftButtons of [{ homeButtonIcon: null }, { homeButtonIcon: null, backButtonIcon: null, backButtonInteractive: null }]) {
    const result = measureNavigation('alipay', {
      getWindowInfo: () => viewport,
      getMenuButtonBoundingClientRect: () => capsule,
      getLeftButtonsBoundingClientRect: () => leftButtons
    }, true)
    assert.deepEqual(result, { native: false, top: 24, row: 42, left: 0, right: 105, retry: false })
  }
})

test('双平台拒绝畸形、越界和超高的胶囊', () => {
  for (const platform of ['wechat', 'alipay'] as const) {
    for (const malformed of [{ ...capsule, height: 320 }, { ...capsule, width: 55 }, { ...capsule, left: NaN },
      { ...capsule, right: 377, width: 99 }, { ...capsule, top: 720, bottom: 752 }, { ...capsule, bottom: 129, height: 100 }]) {
      const result = measureNavigation(platform, {
        getWindowInfo: () => viewport,
        getMenuButtonBoundingClientRect: () => malformed,
        getLeftButtonsBoundingClientRect: () => ({ backButtonInteractive: null })
      }, true)
      assert.equal(result.top, 68)
      assert.equal(result.row, 44)
      assert.equal(result.retry, true)
    }
  }
})

test('支付宝 240px 放不下控件时，回退行避开左右较低的按钮边界', () => {
  const left = { top: 31, bottom: 75, left: 8, right: 100, width: 92, height: 44 }
  const right = { ...capsule, left: 143, right: 230 }
  const api = {
    getWindowInfo: () => ({ statusBarHeight: 24, windowWidth: 240, windowHeight: 540 }),
    getLeftButtonsBoundingClientRect: () => ({ backButtonInteractive: left }),
    getMenuButtonBoundingClientRect: () => right
  }
  assert.deepEqual(measureNavigation('alipay', api, true),
    { native: false, top: 75, row: 44, left: 0, right: 0, retry: false })
  assert.equal(measureNavigation('alipay', { ...api, getMenuButtonBoundingClientRect: () => ({ ...right, top: 50, bottom: 82 }) }, true).top, 82)
  const retry = measureNavigation('alipay', { ...api, getMenuButtonBoundingClientRect: () => ({ ...right, width: 0 }) }, true)
  assert.equal(retry.retry, true)
  assert.equal(retry.top, 75)
})

test('支付宝 320px 左热区底 67、胶囊底 59，空间足够时仍在同一行避让', () => {
  const result = measureNavigation('alipay', {
    getWindowInfo: () => ({ statusBarHeight: 24, windowWidth: 320, windowHeight: 568 }),
    getLeftButtonsBoundingClientRect: () => ({ backButtonInteractive: { left: 13.5, right: 36, top: 23, bottom: 67, width: 22.5, height: 44 } }),
    getMenuButtonBoundingClientRect: () => ({ left: 235, right: 312, top: 31, bottom: 59, width: 77, height: 28 })
  }, true)
  assert.deepEqual(result, { native: false, top: 24, row: 42, left: 44, right: 93, retry: false })
})

test('支付宝首页只展示自绘品牌，其他平台保留页面标题', () => {
  const { pages } = JSON.parse(readFileSync(new URL('../../pages.json', import.meta.url), 'utf8'))
  const { style } = pages.find((page: { path: string }) => page.path === 'pages/index/index')
  assert.equal(style.navigationBarTitleText, '叨叨房车')
  assert.equal(style['mp-alipay'].defaultTitle, '')
  assert.equal(style['mp-alipay'].transparentTitle, 'always')
})
