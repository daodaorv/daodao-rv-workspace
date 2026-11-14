import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { compile, createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { canCancelOrder, canPayOrder, getStatusName, isOrderInProgress, normalizeStatus } from '../../utils/orderStatus.ts'

test('unknown and suspended states never permit rental payment or cancellation', () => {
  for (const status of ['unrecognized', '', 'suspended', 'settled_pending_payment', 'refunded', 'toString', '__proto__']) {
    assert.equal(canPayOrder(status), false, status)
    assert.equal(canCancelOrder(status), false, status)
  }
  assert.equal(normalizeStatus('unrecognized'), 'unknown')
  assert.equal(getStatusName('unrecognized'), '未知状态')
})

test('real rental states keep Chinese labels and explicit operation permissions', () => {
  assert.equal(getStatusName('suspended'), '还车异常处理中')
  assert.equal(getStatusName('settled_pending_payment'), '异常费用待补款')
  assert.equal(getStatusName('paid'), '已支付，待确认')
  assert.equal(getStatusName('ready'), '已确认，待取车')
  assert.equal(getStatusName('refunded'), '已退款')
  assert.equal(canPayOrder('pending'), true)
  assert.equal(canPayOrder('confirmed'), false)
  assert.equal(canCancelOrder('ready'), true)
  assert.equal(isOrderInProgress('in_use'), true)
  assert.equal(isOrderInProgress('suspended'), false)
})

test('detail displays renewal and incident buttons only while the rental is in use', async () => {
  const source = await readFile(new URL('../../pages/order/detail.vue', import.meta.url), 'utf8')
  const buttons = [...source.matchAll(/<button\b[^>]*@tap="(?:goToRenewal|goToReport)"[^>]*>[\s\S]*?<\/button>/g)].map((match) => match[0])
  assert.equal(buttons.length, 2)
  const render = compile(`<div>${buttons.join('')}</div>`)
  for (const status of ['in_use', 'suspended', 'settled_pending_payment', 'future', 'pending']) {
    const html = await renderToString(createSSRApp({
      render,
      setup: () => ({ order: { status }, isOrderInProgress, goToRenewal() {}, goToReport() {} })
    }))
    assert.equal(html.includes('续租'), status === 'in_use', status)
    assert.equal(html.includes('车辆异常'), status === 'in_use', status)
  }
})

