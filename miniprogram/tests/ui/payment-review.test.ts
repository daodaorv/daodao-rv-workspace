import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { computed, ref } from 'vue'
import ts from '../../../backend/node_modules/typescript/lib/typescript.js'
import { buildTransferPayUrl } from '../../utils/paymentReview.ts'
import { remainingCashAmount } from '../../pages/order/payment-amount.ts'

const source = readFileSync(new URL('../../pages/order/pay.vue', import.meta.url), 'utf8')
const script = source.split('<script setup lang="ts">')[1].split('</script>')[0]
const { outputText } = ts.transpileModule(script + `\nexport { orderNo, orderId, orderAmount, orderType, userBalance,
  vehicleChangePayment, transferEnabled, canUseBalance, useBalance, cashAmount, toggleBalance, selectPayment,
  paymentPasswordPrompt, handlePay, loadPageData, paymentReady, transferAllowed, allowsBankTransfer }`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
})

function setupPayment(type: string, provider: string, respond = false, server: { split?: object; offline?: boolean; overrides?: object; wait?: Promise<void> } = {}) {
  let show: () => void
  const requests: { amount: number; retryPaymentNo?: string; paymentMethod: string; splitPayment?: { amount: number }[]; paymentPassword?: string }[] = []
  const transfers: string[] = []
  const nativeCalls: Record<string, unknown>[] = []
  const queries: string[] = []
  async function capture(data) {
    requests.push(data)
    await server.wait
    if (respond) return { balanceAmount: 120.03, channelPayment: {
      paymentNo: 'ON-1', orderNo: 'ORD-1', amount: 79.92, paymentMethod: provider, status: 'pending',
      paymentParams: provider === 'wechat' ? { package: 'prepay_id=' + requests.length } : { tradeNO: 'trade-' + requests.length }
    } }
    throw new Error('模拟请求失败')
  }
  const dependencies = {
    vue: { computed, ref, onUnmounted() {} },
    '@dcloudio/uni-app': { onLoad() {}, onShow(fn) { show = fn }, onBackPress() {} },
    '@/utils/native-payment': { getNativePaymentProvider: () => provider, getPaymentAuthCode: () => 'code' },
    '@/utils/logger': { logger: { error() {} } },
    '@/utils/use-navigation-bar': { useNavigationBar: () => ({ style: {}, native: false }) },
    '@/utils/auth': { isLoggedIn: () => true },
    '@/utils/paymentReview': { buildTransferPayUrl },
    './payment-amount': { remainingCashAmount },
    '@/api/order': { getOrderDetail: async () => {
      if (server.offline) throw new Error('订单详情暂不可用')
      return { id: '1', orderNo: 'ORD-1', status: { code: 'pending' }, actualAmount: 199.95,
        bankTransferAllowed: !server.split, pendingSplitPayment: server.split ?? null, ...server.overrides }
    } },
    '@/api/payment': { getWalletBalance: async () => ({ balance: 0 }), getTransferRecipient: async () => ({ enabled: true }), createPayment: capture, getPaymentStatus: (no: string) => { queries.push(no); return { status: 'pending', paymentNo: no, orderNo: 'ORD-1' } } },
    '@/api/campsite': { createCampsitePayment: (_, data) => capture(data) },
    '@/api/tour': { createTourPayment: (_, data) => capture(data) }
  }
  const page = runInNewContext(outputText + '\nexports', {
    exports: {}, require: id => dependencies[id],
    setTimeout() {},
    uni: { requestPayment(options) {
      nativeCalls.push(options)
      if (nativeCalls.length === 1) options.fail({ errMsg: 'requestPayment:fail' })
      else options.success({ errMsg: 'requestPayment:ok' })
    }, getSystemInfoSync: () => ({}), showLoading() {}, hideLoading() {}, showToast() {}, navigateTo: ({ url }) => transfers.push(url) }
  })
  page.orderType.value = type
  page.orderId.value = '1'
  page.orderNo.value = 'ORD-1'
  page.orderAmount.value = 199.95
  page.userBalance.value = 120.03
  page.transferAllowed.value = true
  page.transferEnabled.value = true
  page.paymentPasswordPrompt.value = { ask: () => '123456' }
  return { refresh: async () => { show(); await new Promise(resolve => setImmediate(resolve)) }, page, requests, transfers, nativeCalls, queries, enable: () => page.toggleBalance({ detail: { value: true } }) }
}

test('H5 足额余额可从转账切回余额支付', async () => {
  const { page, requests, enable } = setupPayment('vehicle', '')
  page.userBalance.value = 200
  page.selectPayment('bank_transfer')
  assert.equal(page.canUseBalance.value, true)
  enable()
  await page.handlePay()
  assert.equal(requests[0].paymentMethod, 'balance')
  assert.equal(requests[0].amount, 199.95)
})

for (const provider of ['wechat', 'alipay']) {
  test(provider + ' 创建支付挂起期间刷新失败，迟到响应不唤起原生支付，恢复后仅重试原单', async () => {
    let release!: () => void
    const server = { offline: false, split: undefined as object | undefined, wait: new Promise<void>(resolve => { release = resolve }) }
    const vm = setupPayment('vehicle', provider, true, server)
    vm.enable()
    const pending = vm.page.handlePay()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(vm.requests.length, 1)
    server.offline = true
    await vm.refresh()
    release()
    await pending
    assert.equal(vm.nativeCalls.length, 0)
    assert.equal(vm.queries.length, 0)
    server.offline = false
    server.split = { paymentNo: 'ON-1', paymentMethod: provider, balanceCents: 12003, channelCents: 7992 }
    await vm.page.loadPageData()
    await vm.page.handlePay()
    await vm.page.handlePay()
    assert.equal(vm.nativeCalls.length, 2)
    assert.deepEqual(vm.queries, ['ON-1'])
    for (const retry of vm.requests.slice(1)) {
      assert.equal(retry.retryPaymentNo, 'ON-1')
      assert.equal(retry.splitPayment?.[0].amount, 120.03)
      assert.equal(retry.splitPayment?.[1].amount, 79.92)
    }
  })
  test(provider + ' 原生失败后前台刷新与重进均从订单恢复拆分和原渠道单', async () => {
    const server: { split?: object; offline?: boolean; overrides?: object } = {}
    const first = setupPayment('vehicle', provider, true, server)
    first.enable()
    await first.page.handlePay()
    assert.equal(first.nativeCalls.length, 1)
    server.split = { paymentNo: 'ON-1', paymentMethod: provider, balanceCents: 12003, channelCents: 7992 }
    server.offline = true
    await first.refresh()
    assert.equal(first.page.paymentReady.value, false)
    assert.equal(first.page.allowsBankTransfer.value, false)
    first.page.selectPayment('bank_transfer')
    await first.page.handlePay()
    assert.equal(first.requests.length, 1)
    assert.equal(first.transfers.length, 0)
    server.offline = false
    await first.page.loadPageData()
    assert.equal(first.page.paymentReady.value, true)
    assert.equal(first.page.cashAmount.value, '79.92')
    for (const vm of [first, setupPayment('vehicle', provider, true, server)]) {
      for (let attempt = vm.requests.length; attempt < 2; attempt++) {
        if (vm !== first) await vm.refresh()
        vm.page.toggleBalance({ detail: { value: false } })
        vm.page.selectPayment('bank_transfer')
        assert.equal(vm.page.userBalance.value, 0)
        assert.equal(vm.page.cashAmount.value, '79.92')
        await vm.page.handlePay()
        const request = vm.requests[attempt]
        assert.equal(request.retryPaymentNo, 'ON-1')
        assert.equal(request.paymentMethod, provider)
        assert.equal(request.splitPayment?.[0].amount, 120.03)
        assert.equal(request.splitPayment?.[1].amount, 79.92)
      }
      assert.equal(vm.nativeCalls.length, 2)
      assert.deepEqual(vm.queries, ['ON-1'])
    }
    const other = setupPayment('vehicle', provider === 'wechat' ? 'alipay' : 'wechat', true, server)
    await other.refresh()
    await other.page.handlePay()
    assert.equal(other.requests.length, 0)
  })
  test(provider + ' 组合支付读取嵌套凭证，原生失败重试后查询原渠道单', async () => {
    const { page, requests, nativeCalls, queries, enable } = setupPayment('vehicle', provider, true)
    enable()
    await page.handlePay()
    await page.handlePay()
    assert.equal(nativeCalls.length, 2)
    assert.equal(nativeCalls[1].provider, provider === 'wechat' ? 'wxpay' : 'alipay')
    assert.equal(provider === 'wechat' ? nativeCalls[1].package : nativeCalls[1].tradeNO, provider === 'wechat' ? 'prepay_id=2' : 'trade-2')
    assert.deepEqual(queries, ['ON-1'])
    assert.deepEqual(requests[0], requests[1])
    assert.equal(requests[1].splitPayment?.[1].amount, 79.92)
  })
  test(`${provider} 切转账清除抵扣，切回后重新确认拆分金额`, async () => {
    const { page, requests, transfers, enable } = setupPayment('vehicle', provider)
    enable()
    assert.equal(page.cashAmount.value, '79.92')
    page.selectPayment('bank_transfer')
    assert.equal(page.useBalance.value, false)
    assert.equal(page.canUseBalance.value, false)
    enable()
    assert.equal(page.cashAmount.value, '199.95')
    await page.handlePay()
    assert.equal(new URL(transfers[0], 'https://example.test').searchParams.get('amount'), page.cashAmount.value)
    assert.equal(requests.length, 0)
    page.selectPayment(provider)
    assert.equal(page.canUseBalance.value, true)
    assert.equal(page.useBalance.value, false)
    assert.equal(page.cashAmount.value, '199.95')
    enable()
    await page.handlePay()
    assert.equal(requests[0].paymentMethod, provider)
    assert.equal(requests[0].amount, 199.95)
    assert.equal(requests[0].splitPayment?.[0].amount, 120.03)
    assert.equal(requests[0].splitPayment?.[1].amount.toFixed(2), page.cashAmount.value)
  })
}

for (const type of ['campsite', 'tour', 'vehicle']) {
  test(`${type} 不支持拆分时只允许在线全额或余额全额支付`, async () => {
    const { page, requests, enable } = setupPayment(type, 'wechat')
    page.vehicleChangePayment.value = type === 'vehicle'
    enable()
    assert.equal(page.canUseBalance.value, false)
    assert.equal(page.useBalance.value, false)
    assert.equal(page.cashAmount.value, '199.95')
    await page.handlePay()
    assert.equal(requests[0].amount.toFixed(2), page.cashAmount.value)
    assert.equal(requests[0].paymentMethod, 'wechat')
    assert.equal(requests[0].paymentPassword, undefined)
    assert.equal(requests[0].splitPayment, undefined)
    page.userBalance.value = 200
    enable()
    assert.equal(page.cashAmount.value, '0.00')
    await page.handlePay()
    assert.equal(requests[1].paymentMethod, 'balance')
    assert.equal(requests[1].amount, 199.95)
    assert.equal(requests[1].splitPayment, undefined)
  })
}

import { normalizeTransferRecipient } from '../../utils/transfer-recipient.ts'

test('cash payable deducts only the applied balance in cents', () => {
  assert.equal(remainingCashAmount(199.95, 0).toFixed(2), '199.95')
  assert.equal(remainingCashAmount(199.95, 120.03).toFixed(2), '79.92')
  assert.equal(remainingCashAmount(199.95, 199.95).toFixed(2), '0.00')
  assert.equal(remainingCashAmount(0.3, 0.2).toFixed(2), '0.10')
})

test('the payment confirmation and split request share the calculated cash amount', () => {
  const page = readFileSync(new URL('../../pages/order/pay.vue', import.meta.url), 'utf8')
  assert.match(page, /remainingCashAmount\(orderAmount\.value, deductionAmount\.value\)/)
  assert.match(page, /cashAmount = computed\(\(\) => externalAmount\.value\.toFixed\(2\)\)/)
  assert.match(page, /method: selectedPayment\.value as ExternalPaymentMethod, amount: externalAmount\.value/)
})

import {
  buildTransferProofRetryUrl,
  getTransferProofReviewSummary
} from '../../pages/order/payment-review.ts'

test('rejected transfer proof exposes retry action and audit remark', () => {
  const summary = getTransferProofReviewSummary({
    orderNo: 'ORD-REJECTED-001',
    totalAmount: 1880,
    actualAmount: 1880,
    transferProofSubmitted: true,
    paymentSummary: {
      paymentNo: 'PAY-001',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'failed',
      amount: 1880,
      reviewStatus: 'rejected',
      reviewRemark: '到账金额不匹配'
    },
    latestTransferProofReviewStatus: 'rejected',
    latestTransferProofReviewRemark: '到账金额不匹配'
  })

  assert.ok(summary)
  assert.equal(summary.kind, 'rejected')
  assert.equal(summary.title, '转账凭证审核未通过')
  assert.equal(summary.description, '订单已退回待支付，请根据审核意见重新上传转账凭证。')
  assert.equal(summary.remark, '到账金额不匹配')
  assert.equal(summary.actionText, '重新上传凭证')
  assert.equal(
    buildTransferProofRetryUrl({
      orderNo: 'ORD-REJECTED-001',
      totalAmount: 1880,
      actualAmount: 1880
    }),
    '/pages/order/transfer-pay?orderNo=ORD-REJECTED-001&amount=1880.00'
  )
})

test('pending transfer proof exposes waiting copy without retry action', () => {
  const summary = getTransferProofReviewSummary({
    orderNo: 'ORD-PENDING-001',
    totalAmount: 2560,
    actualAmount: 2560,
    transferProofSubmitted: true,
    paymentSummary: {
      paymentNo: 'PAY-002',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending',
      amount: 2560,
      reviewStatus: 'pending',
      reviewRemark: null
    },
    latestTransferProofReviewStatus: 'pending',
    latestTransferProofReviewRemark: null
  })

  assert.ok(summary)
  assert.equal(summary.kind, 'pending')
  assert.equal(summary.title, '转账凭证待审核')
  assert.equal(summary.actionText, null)
  assert.equal(summary.description, '已收到你的转账凭证，审核通过后订单会进入已支付待确认。')
})

test('approved transfer proof keeps canonical approval summary', () => {
  const summary = getTransferProofReviewSummary({
    orderNo: 'ORD-APPROVED-001',
    totalAmount: 1320,
    actualAmount: 1320,
    transferProofSubmitted: true,
    paymentSummary: {
      paymentNo: 'PAY-003',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'success',
      amount: 1320,
      reviewStatus: 'approved',
      reviewRemark: '到账确认'
    },
    latestTransferProofReviewStatus: 'approved',
    latestTransferProofReviewRemark: '到账确认'
  })

  assert.ok(summary)
  assert.equal(summary.kind, 'approved')
  assert.equal(summary.title, '转账凭证审核已通过')
  assert.equal(summary.description, '订单已完成支付审核，等待平台确认订单后再衔接取车。')
  assert.equal(summary.remark, '到账确认')
  assert.equal(summary.actionText, null)
})
test('only explicit, complete transfer configuration enables bank transfer', () => {
  const recipient = { enabled: true, bankAccountName: ' 测试收款人 ', bankAccountNo: '00123', bankName: '测试银行' }
  assert.deepEqual(normalizeTransferRecipient(recipient), { ...recipient, bankAccountName: '测试收款人' })
  for (const unavailable of [null, { ...recipient, enabled: false }, { ...recipient, enabled: 'true' }, { ...recipient, bankName: ' ' }]) {
    assert.deepEqual(normalizeTransferRecipient(unavailable), { enabled: false, bankAccountName: '', bankAccountNo: '', bankName: '' })
  }
})

test('转账已选中后详情失败、标识不符或订单已支付均禁止跳转，原地核实后恢复', async () => {
  const server: { overrides?: object; offline?: boolean } = {}
  const vm = setupPayment('vehicle', 'wechat', false, server)
  await vm.refresh()
  vm.page.selectPayment('bank_transfer')
  for (const overrides of [null, { id: '' }, { id: '2' }, { orderNo: 'other' }, { status: 'paid' }, { pendingSplitPayment: undefined }]) {
    server.offline = !overrides
    server.overrides = overrides ?? {}
    await vm.refresh()
    assert.equal(vm.page.paymentReady.value, false)
    await vm.page.handlePay()
    assert.equal(vm.transfers.length + vm.requests.length, 0)
  }
  server.overrides = {}
  await vm.page.loadPageData()
  vm.page.selectPayment('bank_transfer')
  await vm.page.handlePay()
  assert.equal(vm.transfers.length, 1)
})

test('直达转账页核实订单前隐藏收款和凭证，仅允许按服务端金额转账', async () => {
  const file = readFileSync(new URL('../../pages/order/transfer-pay.vue', import.meta.url), 'utf8')
  assert.match(file, /v-if="!transferReady"[\s\S]*<template v-else>[\s\S]*orderAmount.toFixed[\s\S]*bankAccountNo[\s\S]*handleSubmit/)
  const code = file.split('<script setup lang="ts">')[1].split('</script>')[0]
  const compiled = ts.transpileModule(code + '\nexport { transferReady, recipient, orderAmount, uploadList, handleSubmit, chooseImage, loadOrderSummary }', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  let load, show, detail: object | null = null
  let recipients = 0, proofs = 0, picks = 0
  let now = Date.now(), expire: () => void
  const deps = {
    vue: { computed, ref, onUnmounted() {} }, '@dcloudio/uni-app': { onLoad(fn) { load = fn }, onShow(fn) { show = fn } },
    '@/utils/logger': { logger: { error() {} } }, './payment-review': { getTransferProofReviewSummary },
    '@/api/order': { getOrderDetail: async () => { if (!detail) throw new Error('网络异常'); return detail } },
    '@/api/payment': { getTransferRecipient: async () => { recipients++; return { enabled: true } }, uploadTransferProof: async () => { proofs++ } }
  }
  const page = runInNewContext(compiled.outputText + '\nexports', { exports: {}, require: id => deps[id],
    Date: { now: () => now, parse: Date.parse }, clearTimeout() {}, setTimeout(fn, ms) { if (ms === 1000) expire = fn },
    uni: { chooseImage() { picks++ }, showLoading() {}, hideLoading() {}, showToast() {} } })
  load({ orderNo: 'ORD-1', amount: '9999' })
  const valid = { id: '1', orderNo: 'ORD-1', actualAmount: 199.95, status: 'pending', bankTransferAllowed: true, pendingSplitPayment: null }
  page.uploadList.value = [{ assetId: '1', uploading: false }]
  for (const invalid of [null, { paymentDeadline: new Date(now).toISOString() }, { cancellationRequestStatus: 'pending' }, { status: 'paid' }, { id: '' }, { orderNo: 'other' }, { bankTransferAllowed: false },
    ...['wechat', 'alipay'].map(paymentMethod => ({ pendingSplitPayment: { paymentNo: 'ON-1', paymentMethod, balanceCents: 12003, channelCents: 7992 } }))]) {
    detail = invalid && { ...valid, ...invalid }
    show()
    assert.equal(page.transferReady.value, false)
    await new Promise(resolve => setImmediate(resolve))
    await page.handleSubmit()
    assert.equal(page.recipient.value, null)
    assert.equal(page.orderAmount.value, 0)
    assert.equal(recipients + proofs, 0)
  }
  detail = { ...valid, paymentDeadline: new Date(now + 1000).toISOString() }
  await page.loadOrderSummary()
  assert.equal(page.transferReady.value, true)
  now += 1000
  expire!()
  assert.equal(page.transferReady.value, false)
  assert.equal(page.recipient.value, null)
  assert.equal(page.orderAmount.value, 0)
  page.chooseImage(0)
  await page.handleSubmit()
  assert.equal(picks + proofs, 0)
  detail = valid
  await page.loadOrderSummary()
  assert.equal(page.orderAmount.value, 199.95)
  assert.equal(page.transferReady.value, true)
  await page.handleSubmit()
  assert.equal(proofs, 1)
  detail = null
  await page.loadOrderSummary()
  assert.equal(page.transferReady.value, false)
  assert.equal(page.recipient.value, null)
})
