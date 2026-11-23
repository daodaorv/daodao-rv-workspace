import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { returnToOrderList, takeOrderListFilterReset } from '../../utils/order-list-navigation.ts'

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
