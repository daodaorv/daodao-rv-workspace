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
const route = { type: 'special-offer', offerId: 'off1', bookingSession: 'booking-one', shareTicket: 'ticket', pickupDate: '2090-06-08', pickupTime: '11:30', returnStoreId: 'c' }
const quote = { vehicleId: 'v1', packageFee: 1880, insuranceFee: 0, serviceFee: 30, storeServiceFee: 30, totalAmount: 1910, discount: 0, templateVersion: 1, quoteVersion: 'q1' }

function confirmation(storage = {}, accountId = 'customer') {
  const state = { loggedIn: false, redirects: [], actions: [], submissions: [], lookups: [] }
  const api = {
    getCustomerValueFees: async () => ({ data: [] }),
    getRentalRules: async () => ({ productType: 'special-offer', version: 'r1', sections: [{}] }),
    getSpecialOfferDetail: async () => offer,
    checkSpecialOfferAvailability: async () => ({ available: true, remainingQuota: 3, returnOptions: [] }),
    calculateSpecialOfferQuote: async () => quote,
    findSpecialOfferAttempt: async id => {
      state.lookups.push(id)
      return id && id === state.submissions[0]?.attemptId ? 'order1' : null
    },
    createSpecialOfferOrder: async data => {
      state.submissions.push(data)
      throw Object.assign(new Error('提交超时'), { isNetworkUnavailable: true })
    }
  }
  const dependencies = {
    vue: { ...vue, onUnmounted() {} },
    '@dcloudio/uni-app': { onLoad(fn) { state.load = fn }, onShow(fn) { state.show = fn } },
    '@/utils/auth': {
      getCurrentUser: () => ({ id: accountId }),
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
    '@/api/rules': api,
    './rental-notice': noticeUtils,
    './rental-fee-display': feeUtils,
    '@/api/value-fees': api,
    '@/api/special-offer': api,
    '@/api/upload': {}, '@/api/driver-license': {},
    '@/api/order': { getUserOrders: async () => ({ orders: [
      { id: 'other-session', specialOfferId: 'off1', vehicleId: 'v1', returnStoreId: 'c', status: 'pending', pickupTime: '2090-06-08T03:30:00Z' }
    ] }) }
  }
  const ui = runScript('confirm.vue', '\nexport { orderData, pageReady, quoteError, serverPriceDetail, refreshServerPrice, onSpecialReturnStoreChange, handleSubmit, renterForm, ocrResult, noticeAgreed, feeAmountGroups, selectedInsurance, additionalServices, insurancePlans, noticePopupVisible, rentalNotice, feeCatalogError }', dependencies, {
    getStorageSync: key => storage[key], setStorageSync(key, value) { storage[key] = value }, removeStorageSync(key) { delete storage[key] },
    showModal: async () => ({ confirm: false }),
    showLoading() {}, hideLoading() {}, showToast() {}, $on() {},
    redirectTo({ url }) { state.actions.push(url) }
  })
  return { state, api, ui }
}

test('超时查空后收到须知版本冲突，刷新须知并保留编号直到恢复', async () => {
  const storage = {}
  const { state, api, ui } = confirmation(storage)
  state.loggedIn = true
  await state.load(route)
  confirmRenter(ui)
  api.findSpecialOfferAttempt = async () => null
  await ui.handleSubmit()
  const id = state.submissions[0].attemptId
  api.getRentalRules = async () => ({ productType: 'special-offer', version: 'r2', sections: [{}] })
  api.createSpecialOfferOrder = async data => {
    assert.equal(data.attemptId, id)
    throw Object.assign(new Error('租车须知版本已更新，请重新阅读并确认'), { statusCode: 409 })
  }
  await ui.handleSubmit()
  assert.equal(ui.rentalNotice.value.version, 'r2')
  assert.equal(ui.noticeAgreed.value, false)
  assert.equal(ui.noticePopupVisible.value, true)
  assert.deepEqual(Object.values(storage), [id])
  confirmRenter(ui)
  api.createSpecialOfferOrder = async data => {
    assert.equal(data.attemptId, id)
    assert.equal(data.rentalNoticeVersion, 'r2')
    return { orderId: 'original', recovered: true }
  }
  await ui.handleSubmit()
  assert.deepEqual(state.actions, ['/pages/order/detail?id=original'])
  assert.deepEqual(storage, {})
})

for (const entry of ['报价车辆刷新', '页面恢复']) {
  for (const outcome of ['成功', '失败']) {
    test(`${entry}忽略旧车辆费用目录迟到${outcome}`, async () => {
      const { state, api, ui } = confirmation()
      state.loggedIn = true
      await state.load(route)
      let vehicle = 'v2'
      api.getSpecialOfferDetail = async () => ({ ...offer, vehicle: { ...offer.vehicle, id: vehicle } })
      api.checkSpecialOfferAvailability = async () => ({ vehicleId: vehicle, available: true, remainingQuota: 3, returnOptions: [] })
      api.calculateSpecialOfferQuote = async () => ({ ...quote, vehicleId: vehicle })
      let finishOld
      let startedOld
      const started = new Promise(resolve => { startedOld = resolve })
      api.getCustomerValueFees = async (_line, _scene, scope) => {
        if (scope.resourceId === 'v2') {
          startedOld()
          return new Promise((resolve, reject) => {
            finishOld = () => outcome === '成功' ? resolve({ data: [{ feeId: 'v2-fee', feeType: '保障服务' }] }) : reject(new Error('旧车目录失败'))
          })
        }
        return { data: [{ feeId: 'v3-fee', feeType: '保障服务' }] }
      }
      const old = entry === '报价车辆刷新' ? ui.refreshServerPrice() : state.show()
      await started
      vehicle = 'v3'
      await (entry === '报价车辆刷新' ? state.show() : ui.refreshServerPrice())
      finishOld()
      await old
      assert.equal(ui.orderData.value.vehicleId, 'v3')
      assert.deepEqual(Array.from(ui.insurancePlans.value, item => item.code), ['v3-fee'])
      assert.equal(ui.feeCatalogError.value, '')
    })
  }
}

function confirmRenter(ui) {
  ui.noticeAgreed.value = true
  ui.renterForm.value = { name: '测试', phone: '13900000000', driverLicenseFront: 'a', driverLicenseBack: 'b' }
  ui.ocrResult.value = { name: '测试', ocrToken: 'ocr' }
}

test('登录返回恢复套餐、选店和日期，提交超时按尝试编号查验，忽略其他会话的同程订单', async () => {
  const { state, ui } = confirmation()
  await state.load(route)
  assert.equal(ui.pageReady.value, false)
  assert.match(state.redirects[0], /shareTicket=ticket/)
  assert.match(state.redirects[0], /bookingSession=booking-one/)
  state.loggedIn = true
  await state.show()
  assert.equal(ui.pageReady.value, true)
  assert.equal(ui.orderData.value.returnStoreId, 'c')
  assert.equal(ui.orderData.value.returnDate, '2090-06-12')
  assert.equal(ui.orderData.value.returnTime, '11:30')
  assert.equal(ui.feeAmountGroups.value.reduce((sum, item) => sum + item.amount, 0), 30)
  confirmRenter(ui)
  await Promise.all([ui.handleSubmit(), ui.handleSubmit()])
  assert.equal(state.submissions.length, 1)
  assert.equal(state.submissions[0].shareTicket, 'ticket')
  assert.equal(state.submissions[0].quoteVersion, 'q1')
  assert.equal(state.actions[0], '/pages/order/detail?id=order1')
  assert.match(state.submissions[0].attemptId, /^[a-z0-9-]{16,64}$/)
  assert.deepEqual(state.lookups, [state.submissions[0].attemptId])
})

test('首次超时查空，普通冲突后再次查空仍保留编号，同会话重开后恢复原单', async () => {
  const storage = {}
  const { state, api, ui } = confirmation(storage)
  state.loggedIn = true
  await state.load(route)
  confirmRenter(ui)
  api.findSpecialOfferAttempt = async id => { state.lookups.push(id); return null }
  await ui.handleSubmit()
  const id = state.submissions[0].attemptId
  api.createSpecialOfferOrder = async data => {
    assert.equal(data.attemptId, id)
    throw Object.assign(new Error('该时段已占用'), { statusCode: 409 })
  }
  await ui.handleSubmit()
  assert.deepEqual(state.lookups, [id, id])
  assert.deepEqual(Object.values(storage), [id])
  const resumed = confirmation(storage)
  resumed.state.loggedIn = true
  resumed.api.findSpecialOfferAttempt = async attempt => attempt === id ? 'original' : null
  await resumed.state.load(route)
  assert.deepEqual(resumed.state.actions, ['/pages/order/detail?id=original'])
  assert.deepEqual(storage, {})
})

test('报价前换绑时重读车辆和条款，重新勾选后仅提交新车报价', async () => {
  const { state, api, ui } = confirmation()
  state.loggedIn = true
  await state.load(route)
  confirmRenter(ui)
  api.getSpecialOfferDetail = async () => ({ ...offer, vehicle: { ...offer.vehicle, id: 'v2', name: '新车', seats: 5 }, announcement: '新车说明' })
  let count = 0
  api.calculateSpecialOfferQuote = async () => ({ ...quote, vehicleId: 'v2', quoteVersion: ++count === 1 ? 'stale' : 'v2-quote' })
  await ui.refreshServerPrice()
  assert.equal(ui.orderData.value.vehicleId, 'v2')
  assert.equal(ui.orderData.value.vehicleName, '新车')
  assert.equal(ui.orderData.value.seats, 5)
  assert.equal(ui.serverPriceDetail.value.quoteVersion, 'v2-quote')
  assert.equal(ui.noticeAgreed.value, false)
  await ui.handleSubmit()
  assert.equal(state.submissions.length, 0)
  confirmRenter(ui)
  await ui.handleSubmit()
  assert.equal(state.submissions[0].quoteVersion, 'v2-quote')
})

test('详情与重报价持续换绑时阻断下单，避免无限刷新', async () => {
  const { state, api, ui } = confirmation()
  state.loggedIn = true
  await state.load(route)
  confirmRenter(ui)
  let count = 0
  api.calculateSpecialOfferQuote = async () => ({ ...quote, vehicleId: 'v' + (++count + 1) })
  await ui.refreshServerPrice()
  assert.equal(ui.serverPriceDetail.value, null)
  assert.equal(ui.noticeAgreed.value, false)
  assert.ok(count <= 2)
  assert.match(ui.quoteError.value, /车辆/)
})

test('库存不可用仍同步换绑车辆并清除旧条款确认', async () => {
  const { state, api, ui } = confirmation()
  state.loggedIn = true
  await state.load(route)
  confirmRenter(ui)
  api.getSpecialOfferDetail = async () => ({ ...offer, vehicle: { ...offer.vehicle, id: 'v2', name: '新车' } })
  api.checkSpecialOfferAvailability = async () => ({ vehicleId: 'v2', available: false, remainingQuota: 3, message: '新车已占用', returnOptions: [] })
  await ui.refreshServerPrice()
  assert.equal(ui.orderData.value.vehicleId, 'v2')
  assert.equal(ui.noticeAgreed.value, false)
  assert.equal(ui.serverPriceDetail.value, null)
  assert.equal(ui.quoteError.value, '新车已占用')
})

test('查验网络失败后跨页面恢复，仅原账户可恢复已保存的尝试编号', async () => {
  const storage = {}
  const original = confirmation(storage)
  original.state.loggedIn = true
  await original.state.load(route)
  confirmRenter(original.ui)
  original.api.findSpecialOfferAttempt = async () => { throw new Error('断网') }
  await original.ui.handleSubmit()
  const id = original.state.submissions[0].attemptId
  assert.deepEqual(Object.values(storage), [id])
  const other = confirmation(storage, 'another')
  other.state.loggedIn = true
  await other.state.load(route)
  assert.deepEqual(other.state.lookups, [])
  const resumed = confirmation(storage)
  resumed.state.loggedIn = true
  resumed.api.findSpecialOfferAttempt = async attemptId => attemptId === id ? 'recovered' : null
  await resumed.state.load(route)
  assert.deepEqual(resumed.state.actions, ['/pages/order/detail?id=recovered'])
  assert.deepEqual(resumed.state.submissions, [])
  assert.deepEqual(storage, {})
})

test('提交尚未返回时从同一套餐另开确认页，两页各自恢复本次提交', async () => {
  const storage = {}
  const first = confirmation(storage)
  const second = confirmation(storage)
  first.state.loggedIn = second.state.loggedIn = true
  const secondRoute = { ...route, bookingSession: 'booking-two' }
  await first.state.load(route)
  confirmRenter(first.ui)
  const entered = Promise.withResolvers()
  const pending = Promise.withResolvers()
  first.api.createSpecialOfferOrder = async data => {
    entered.resolve(data.attemptId)
    return pending.promise
  }
  first.api.findSpecialOfferAttempt = second.api.findSpecialOfferAttempt = async () => null
  const submitting = first.ui.handleSubmit()
  const firstId = await entered.promise
  try {
    await second.state.load(secondRoute)
    assert.deepEqual(second.state.lookups, [])
    confirmRenter(second.ui)
    await second.ui.handleSubmit()
  } finally {
    pending.reject(new Error('网络超时'))
    await submitting
  }
  const secondId = second.state.submissions[0].attemptId
  assert.notEqual(firstId, secondId)
  for (const [options, id] of [[route, firstId], [secondRoute, secondId]]) {
    const resumed = confirmation(storage)
    resumed.state.loggedIn = true
    await resumed.state.load(options)
    assert.deepEqual(resumed.state.lookups, [id])
  }
})

test('同账户已打开的两次独立确认不会取用对方在途的尝试编号，查无结果重试沿用自己的编号', async () => {
  const storage = {}
  const first = confirmation(storage)
  const second = confirmation(storage)
  for (const page of [first, second]) {
    page.state.loggedIn = true
    await page.state.load(route)
    confirmRenter(page.ui)
    page.api.findSpecialOfferAttempt = async () => null
  }
  await first.ui.handleSubmit()
  await second.ui.handleSubmit()
  await first.ui.handleSubmit()
  const firstId = first.state.submissions[0].attemptId
  assert.notEqual(second.state.submissions[0].attemptId, firstId)
  assert.equal(first.state.submissions[1].attemptId, firstId)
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

test('详情和报价之间租期变化时按报价同步天数与还车日，并要求重新确认', async () => {
  const { state, ui, api } = confirmation()
  state.loggedIn = true
  await state.load(route)
  ui.noticeAgreed.value = true
  api.calculateSpecialOfferQuote = async () => ({ ...quote, rentalDays: 7, returnTime: '2090-06-15T03:30:00.000Z', quoteVersion: 'q2' })
  await state.show()
  assert.equal(ui.orderData.value.returnDate, '2090-06-15')
  assert.equal(ui.orderData.value.returnTime, '11:30')
  assert.equal(ui.serverPriceDetail.value.rentalDays, 7)
  assert.equal(ui.noticeAgreed.value, false)
})

test('恢复确认页时保留仍有效的自选保险及服务，名额变化不重置已确认条款', async () => {
  const { state, ui, api } = confirmation()
  state.loggedIn = true
  const fees = [
    { feeId: 'basic', feeType: '保障服务', defaultSelected: true },
    { feeId: 'premium', feeType: '保障服务' },
    { feeId: 'optional', feeType: '附加服务', required: false, defaultSelected: false }
  ]
  api.getCustomerValueFees = async () => ({ data: fees })
  await state.load(route)
  ui.selectedInsurance.value = 1
  ui.additionalServices.value[0].selected = true
  ui.noticeAgreed.value = true
  api.getSpecialOfferDetail = async () => ({ ...offer, remainingQuota: 2 })
  api.getCustomerValueFees = async () => ({ data: [fees[1], fees[0], fees[2]] })
  await state.show()
  assert.equal(ui.insurancePlans.value[ui.selectedInsurance.value].code, 'premium')
  assert.equal(ui.additionalServices.value[0].selected, true)
  assert.equal(ui.noticeAgreed.value, true)
  api.getSpecialOfferDetail = async () => ({ ...offer, announcement: '还车前请补满油箱' })
  await state.show()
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
