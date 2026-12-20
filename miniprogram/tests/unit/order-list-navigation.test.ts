import { runInNewContext } from 'node:vm'
import { computed, ref } from 'vue'
import ts from '../../../backend/node_modules/typescript/lib/typescript.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { returnToOrderList, takeOrderListFilterReset } from '../../utils/order-list-navigation.ts'
import { getOrderRatingAction } from '../../pages/order/rating-navigation.ts'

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
