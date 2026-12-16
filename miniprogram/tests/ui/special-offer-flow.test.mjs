import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import * as offerUtils from '../../utils/special-offer.ts'
import * as quoteUtils from '../../utils/rental-quote.ts'
import * as noticeUtils from '../../pages/order/rental-notice.ts'
import * as imageUtils from '../../utils/image-url.ts'
import * as feeUtils from '../../pages/order/rental-fee-display.ts'

const require = createRequire(import.meta.url)
const ts = require('../../../backend/node_modules/typescript')
const vue = require('vue')

// 只执行真实页面的 setup 逻辑，模拟微信生命周期及 HTTP 边界，不生成小程序产物。
function runScript(file, bindings, dependencies, uni) {
  const source = readFileSync(new URL('../../pages/order/' + file, import.meta.url), 'utf8')
  const script = file.endsWith('.vue') ? source.split('<script setup lang="ts">')[1].split('</script>')[0] : source
  const compiled = ts.transpileModule(script + bindings, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const exports = {}
  runInNewContext(compiled.outputText, {
    exports, uni,
    require(id) {
      if (id in dependencies) return dependencies[id]
      throw new Error('未声明的测试依赖 ' + id)
    }
  })
  return exports
}

const offer = offerUtils.normalizeSpecialOfferDetail({
  id: 'off1', remainingQuota: 3, rentalDays: 4, packagePrice: 1880, vehicle: { id: 'v1' },
  availableTimeRange: { start: '2090-06-01', end: '2090-06-20' },
  pickupStore: { id: 'a', name: '取车店', businessHours: '09:00-18:00' },
  returnStores: [{ id: 'b', name: '乙店' }, { id: 'c', name: '丙店' }]
})
const route = { type: 'special-offer', offerId: 'off1', shareTicket: 'ticket', pickupDate: '2090-06-08', pickupTime: '11:30', returnStoreId: 'c' }
const quote = { packageFee: 1880, insuranceFee: 0, serviceFee: 30, storeServiceFee: 30, totalAmount: 1910, discount: 0, templateVersion: 1, quoteVersion: 'q1' }

function confirmation() {
  const state = { loggedIn: false, redirects: [], actions: [], submissions: [] }
  const api = {
    getSpecialOfferDetail: async () => offer,
    checkSpecialOfferAvailability: async () => ({ available: true, remainingQuota: 3, returnOptions: [] }),
    calculateSpecialOfferQuote: async () => quote,
    findSpecialOfferAttempt: async id => id === state.submissions[0]?.attemptId ? 'order1' : null,
    createSpecialOfferOrder: async data => {
      state.submissions.push(data)
      throw Object.assign(new Error('提交超时'), { isNetworkUnavailable: true })
    }
  }
  const dependencies = {
    vue: { ...vue, onUnmounted() {} },
    '@dcloudio/uni-app': { onLoad(fn) { state.load = fn }, onShow(fn) { state.show = fn } },
    '@/utils/auth': {
      getCurrentUser: () => ({ id: 'customer' }),
      isLoggedIn: () => state.loggedIn,
      requireLogin: url => { state.redirects.push(url); return false },
      buildRedirectUrl: (path, params) => path + '?' + new URLSearchParams(params)
    },
    '@/utils/logger': { logger: { debug() {}, warn() {}, error() {} } },
    '@/types/vehicle-types': { getVehicleTypeLabel: () => '房车' },
    '@/utils/special-offer': offerUtils,
    '@/utils/rental-quote': quoteUtils,
    '@/utils/image-url': imageUtils,
    '@/utils/value-fee-contract': { buildFeeSelections: () => [] },
    '@/api/rules': { getRentalRules: async () => ({ productType: 'special-offer', version: 'r1', sections: [{}] }) },
    './rental-notice': noticeUtils,
    './rental-fee-display': feeUtils,
    '@/api/value-fees': { getCustomerValueFees: async () => ({ data: [] }) },
    '@/api/special-offer': api,
    '@/api/upload': {}, '@/api/driver-license': {},
    '@/api/order': {}
  }
  const ui = runScript('confirm.vue', '\nexport { orderData, pageReady, quoteError, serverPriceDetail, refreshServerPrice, onSpecialReturnStoreChange, handleSubmit, renterForm, ocrResult, noticeAgreed, feeAmountGroups }', dependencies, {
    getStorageSync: key => state[key], setStorageSync(key, value) { state[key] = value }, removeStorageSync(key) { delete state[key] },
    showLoading() {}, hideLoading() {}, showToast() {}, $on() {},
    redirectTo({ url }) { state.actions.push(url) }
  })
  return { state, api, ui }
}

test('登录返回恢复套餐、选店和日期，提交超时先查单，不重复创建', async () => {
  const { state, ui } = confirmation()
  await state.load(route)
  assert.equal(ui.pageReady.value, false)
  assert.match(state.redirects[0], /shareTicket=ticket/)
  state.loggedIn = true
  await state.show()
  assert.equal(ui.pageReady.value, true)
  assert.equal(ui.orderData.value.returnStoreId, 'c')
  assert.equal(ui.orderData.value.returnDate, '2090-06-12')
  assert.equal(ui.orderData.value.returnTime, '11:30')
  assert.equal(ui.feeAmountGroups.value.reduce((sum, item) => sum + item.amount, 0), 30)
  ui.noticeAgreed.value = true
  ui.renterForm.value = { name: '测试', phone: '13900000000', driverLicenseFront: 'a', driverLicenseBack: 'b' }
  ui.ocrResult.value = { name: '测试', ocrToken: 'ocr' }
  await Promise.all([ui.handleSubmit(), ui.handleSubmit()])
  assert.equal(state.submissions.length, 1)
  assert.equal(state.submissions[0].shareTicket, 'ticket')
  assert.equal(state.submissions[0].quoteVersion, 'q1')
  assert.equal(state.actions[0], '/pages/order/detail?id=order1')
})

test('恢复确认页重读套餐天数、还车时间及条款', async () => {
  const { state, ui, api } = confirmation()
  state.loggedIn = true
  await state.load(route)
  ui.noticeAgreed.value = true
  api.getSpecialOfferDetail = async () => ({ ...offer, rentalDays: 6 })
  api.calculateSpecialOfferQuote = async () => ({ ...quote, templateVersion: 2 })
  await state.show()
  assert.equal(ui.orderData.value.returnDate, '2090-06-14')
  assert.equal(ui.orderData.value.returnStoreId, 'c')
  assert.equal(ui.noticeAgreed.value, false)
})

test('切换还车店后丢弃旧报价，模板变化需重新确认，时段冲突时清空报价', async () => {
  const { state, api, ui } = confirmation()
  state.loggedIn = true
  await state.load(route)
  ui.noticeAgreed.value = true
  let finish
  api.calculateSpecialOfferQuote = data => data.returnStoreId === 'c'
    ? new Promise(resolve => { finish = resolve })
    : Promise.resolve({ ...quote, templateVersion: 2, quoteVersion: 'q2' })
  const pending = ui.refreshServerPrice()
  await new Promise(resolve => setImmediate(resolve))
  ui.onSpecialReturnStoreChange({ detail: { value: 0 } })
  await new Promise(resolve => setImmediate(resolve))
  finish(quote)
  await pending
  assert.equal(ui.serverPriceDetail.value.quoteVersion, 'q2')
  assert.equal(ui.noticeAgreed.value, false)
  api.checkSpecialOfferAvailability = async () => ({ available: false, remainingQuota: 3, message: '该时段车辆已被占用', returnOptions: [] })
  await ui.refreshServerPrice()
  assert.equal(ui.serverPriceDetail.value, null)
  assert.match(ui.quoteError.value, /已被占用/)
})

test('复购优先回原套餐，售罄需主动选择普通租赁，网络故障不降级', async () => {
  const actions = []
  let confirm = false
  const api = { getSpecialOfferDetail: async () => offer }
  const { rebookRental } = runScript('rebook-rental.ts', '', { '@/api/special-offer': api, '@/utils/special-offer': offerUtils }, {
    navigateTo({ url }) { actions.push(url) }, showModal: async () => ({ confirm }), showToast() {}
  })
  const order = { vehicleId: 'v1', specialOfferId: 'off1' }
  await rebookRental(order)
  assert.equal(actions[0], '/pages/business/special-offer/detail?id=off1')
  api.getSpecialOfferDetail = async () => ({ ...offer, remainingQuota: 0 })
  await rebookRental(order)
  assert.equal(actions.length, 1)
  confirm = true
  await rebookRental(order)
  assert.equal(actions[1], '/pages/vehicle/detail?id=v1')
  api.getSpecialOfferDetail = async () => { throw new Error('网络故障') }
  await rebookRental(order)
  assert.equal(actions.length, 2)
})
