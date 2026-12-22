import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const require = createRequire(new URL('../../package.json', import.meta.url))
const { parse, compileScript, compileTemplate } = require('./mobile-admin/node_modules/@vue/compiler-sfc')
const ts = require('./backend/node_modules/typescript')
const source = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
const ref = value => ({ value })
function setup(file, globals) {
  const { descriptor, errors } = parse(source(file), { filename: file })
  assert.deepEqual(errors, [])
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: file, id: 'test' }).errors, [])
  const script = descriptor.scriptSetup.content.replace(/^import\b[\s\S]*?\bfrom ['"][^'"]+['"];?$/gm, '')
  const context = createContext({ defineEmits: () => () => {}, defineExpose() {}, onUnmounted() {}, ref, computed: fn => ({ get value() { return fn() } }), ...globals })
  const run = js => runInContext(js, context)
  run(ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText)
  return run
}
const mini = 'miniprogram/pages/business/enterprise/'
assert.match(source('miniprogram/pages/profile/index.vue'), /enterprise\/booking\?view=orders/)
assert.match(source(mini + 'booking.vue'), /query\?\.view === 'orders'/)
assert.match(source(mini + 'booking.vue'), /<EnterpriseOrderList v-if="showOrders" ref="orderList" :load-page="loadOrders" \/>/)
const requests = [], navigation = []
let mount, failList = true, empty = false
const list = setup(mini + 'EnterpriseOrderList.vue', {
  onMounted: fn => { mount = fn },
  uni: { navigateTo: ({ url }) => navigation.push(url) },
  defineProps: () => ({ loadPage: async query => {
    requests.push([query.page, query.pageSize])
    if (query.page === 2 && failList) throw Error('offline')
    return { items: empty ? [] : [{ id: 'order / ' + query.page, subOrderCount: query.page === 1 ? 0 : 3 }], total: empty ? 0 : 21, page: query.page, pageSize: 20 }
  } })
})
await list('load(1)')
const listTemplate = parse(source(mini + 'EnterpriseOrderList.vue')).descriptor.template.content
const countExpression = listTemplate.match(/子订单\s*{{\s*([^}]+?)\s*}}\s*个/)?.[1]
assert.equal(countExpression, 'item.subOrderCount')
assert.equal(list(`((item) => ${countExpression})(items.value[0])`), 0)
assert.equal(typeof mount, 'function')
assert.equal(list('yuan(12345)'), '¥123.45')
assert.equal(list('yuan(0)'), '¥0.00')
await list('load(2)')
assert.match(list('error.value'), /重试/)
failList = false
await list('load(attemptedPage.value)')
assert.equal(list('page.value'), 2)
assert.equal(list(`((item) => ${countExpression})(items.value[0])`), 3)
assert.deepEqual(requests, [[1, 20], [2, 20], [2, 20]])
list('openDetail(items.value[0].id)')
assert.equal(navigation.pop(), '/pages/business/enterprise/detail?id=order%20%2F%202')
empty = true
await list('load(1)')
assert.equal(list('items.value.length'), 0)
console.log('小程序个人中心入口、列表状态、分转元、失败后重试同页、空态、分页及详情跳转符合预期')

let loadDetail, reads = 0, detailCode = 404, pays = 0
const detail = setup(mini + 'detail.vue', {
  onLoad: fn => { loadDetail = fn }, onUnload() {}, isLoggedIn: () => true, requireLogin: () => true, buildRedirectUrl: path => path, getCurrentUser: () => ({ id: 'customer' }),
  uni: { showModal: opts => opts.success({ confirm: true, content: '123456' }), showToast() {} },
  getEnterpriseMasterOrderDetail: async id => {
    reads++
    if (detailCode) throw Object.assign(Error('请求失败'), { statusCode: detailCode })
    return { data: { id, status: 'quoted', paymentStatus: 'unpaid', canPay: true, actualAmount: 12345, paidAmount: 0 } }
  },
  payEnterpriseMasterOrderByWallet: async (id, password, amount) => {
    pays++
    assert.equal(id, 'master')
    assert.equal(password, '123456')
    assert.equal(amount, 12345)
    return { data: { amount: 123.45 } }
  }
})
loadDetail({ id: 'master' })
await new Promise(resolve => setImmediate(resolve))
assert.match(detail('loadError.value'), /不存在/)
detailCode = 0
await detail('load()')
await detail('payByWallet()')
assert.equal(reads, 3)
assert.equal(pays, 1)
assert.equal(detail('paymentReceipt.value'), '余额支付成功，已支付 ¥123.45')
console.log('小程序详情 404 后重试、既有密码入参、支付回包元金额原值回显及刷新详情符合预期')

function walletFixture({ reviewPayment, fetchOrder } = {}) {
  let confirm
  let prompt
  const calls = [], toasts = [], reads = []
  const run = setup(mini + 'detail.vue', {
    onLoad() {}, onUnload() {}, isLoggedIn: () => true, getCurrentUser: () => ({ id: 'customer' }),
    uni: { showModal: options => { prompt = options.title; confirm = options.success }, showToast: ({ title }) => toasts.push(title) },
    getEnterpriseMasterOrderDetail: async id => {
      reads.push(id)
      return { data: fetchOrder ? await fetchOrder(id) : run('order.value') }
    },
    payEnterpriseMasterOrderByWallet: async (...args) => {
      calls.push(args)
      await reviewPayment?.()
      return { data: { amount: args[2] / 100 } }
    }
  })
  run("orderId.value = 'master'")
  const order = (paymentStatus, canPay) => run(`order.value = {
    id: 'master', status: 'quoted', actualAmount: 12345, paidAmount: 0,
    paymentStatus: ${JSON.stringify(paymentStatus)}, canPay: ${JSON.stringify(canPay)}
  }`)
  return { run, order, calls, reads, toasts, prompt: () => prompt, modalOpened: () => !!confirm, confirm: () => confirm({ confirm: true, content: '123456' }), payments: () => calls.length }
}

const quoteConflict = () => ({ statusCode: 409, raw: { errorCode: 'ENTERPRISE_QUOTE_CHANGED' } })

function compileEnterprisePage(file, imports, uni) {
  const { descriptor, errors } = parse(source(mini + file), { filename: file })
  assert.deepEqual(errors, [])
  const { content } = compileScript(descriptor, {
    id: file,
    inlineTemplate: true,
    templateOptions: { compilerOptions: { isCustomElement: tag => ['view', 'text', 'scroll-view'].includes(tag) } }
  })
  const exports = {}
  const context = createContext({ exports, uni, require(id) {
    assert.ok(Object.hasOwn(imports, id), `${file} 缺少测试依赖 ${id}`)
    return imports[id]
  } })
  runInContext(ts.transpileModule(content, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, context)
  return exports.default
}

for (const [route, action] of [['余额支付', '余额支付'], ['对公送审', '提交审核']]) {
  test(`${route}改价时隐藏旧子单价格，刷新后恢复新报价和凭证草稿`, async () => {
    const { JSDOM } = require('./admin-console/node_modules/jsdom')
    const { window } = new JSDOM('<main></main>')
    const globals = { window, document: window.document, SVGElement: window.SVGElement, Element: window.Element }
    const saved = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
    Object.assign(globalThis, globals)
    let app
    try {
      const vue = require('./mobile-admin/node_modules/vue')
      const root = window.document.querySelector('main')
      const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
      const press = label => {
        const button = [...root.querySelectorAll('button')].find(node => node.textContent.trim() === label)
        assert.ok(button, `未渲染按钮 ${label}`)
        assert.equal(button.disabled, false)
        button.dispatchEvent(new window.Event('tap'))
      }
      const makeOrder = (amount, children) => ({
        id: 'master', actualAmount: amount, totalAmount: amount, paidAmount: 0, guaranteeAmount: 0,
        status: 'quoted', paymentStatus: 'unpaid', canPay: true, canSubmitProof: true,
        settlementMethod: 'offline_bank_transfer', guaranteeLedgers: [], transferProofs: [],
        subOrders: children.map(([subOrderNo, quoteAmount, isFree]) => ({ id: subOrderNo, subOrderNo, quoteAmount, isFree }))
      })
      const oldOrder = makeOrder(12345, [['旧付费子单', 12345, false], ['旧免费子单', 0, true]])
      const newOrder = makeOrder(18000, [['新付费子单', 18000, false], ['新免费子单', 0, true]])
      const reads = [], mutations = []
      let failRefresh, open
      const uni = { showModal: options => options.success({ confirm: true, content: '123456' }), showToast() {} }
      const proof = compileEnterprisePage('EnterpriseTransferProofFlow.vue', {
        vue,
        './EnterpriseTransferProofPicker.vue': { default: { setup: (_, { emit }) => () => vue.h('button', { onTap: () => emit('asset', 'private-image') }, '选择测试凭证') } },
        '../../../../shared/ui/enterprise-proof-review': { proofReviewStatusLabel: value => value }
      }, uni)
      const page = compileEnterprisePage('detail.vue', {
        vue,
        '@dcloudio/uni-app': { onLoad: fn => { open = fn }, onUnload: vue.onUnmounted },
        '@/utils/auth': { isLoggedIn: () => true, requireLogin: () => true, getCurrentUser: () => ({ id: 'customer' }), buildRedirectUrl: path => path },
        '@/api/enterprise': {
          getEnterpriseMasterOrderDetail: async id => {
            reads.push(id)
            if (reads.length === 1) return { data: oldOrder }
            if (reads.length === 2) return new Promise((_, reject) => { failRefresh = reject })
            return { data: newOrder }
          },
          uploadEnterpriseTransferProof: async () => 'private-image',
          payEnterpriseMasterOrderByWallet: async () => { mutations.push('余额支付'); throw quoteConflict() },
          submitEnterpriseTransferProof: async () => { mutations.push('提交审核'); throw quoteConflict() }
        },
        '../../../../mobile-admin/utils/enterprise-rental-labels.mjs': { enterpriseGuaranteeTypeLabel: value => value, enterpriseRentalStatusLabel: () => '正常' },
        './EnterpriseTransferProofFlow.vue': { default: proof }
      }, uni)
      app = vue.createApp(page)
      app.component('scroll-view', { setup: (_, { slots }) => () => vue.h('scroll-view', slots.default?.()) })
      app.mount(root)
      open({ id: 'master' })
      await flush()
      const subOrders = () => [...root.querySelectorAll('.sub-order')].map(node => node.lastElementChild.textContent)
      assert.match(subOrders()[0], /¥123\.45/)
      assert.match(subOrders()[1], /免费/)
      press('选择测试凭证')
      await flush()
      const draft = root.querySelector('textarea')
      draft.value = '保留转账备注'
      draft.dispatchEvent(new window.Event('input'))
      const proofRoot = root.querySelector('.proof-flow')
      assert.match(proofRoot.textContent, /已上传 1 张/)
      const expiredQuotes = []
      const inspectExpired = stage => {
        assert.match(root.textContent, /报价已变更/)
        assert.equal(root.querySelector('.amount'), null)
        assert.equal(root.querySelector('.proof-flow'), proofRoot)
        expiredQuotes.push({ stage, labels: subOrders().join(' ').match(/¥[\d.]+|免费/g) ?? [] })
      }
      press(action)
      await flush()
      assert.deepEqual(reads, ['master', 'master'])
      assert.equal(typeof failRefresh, 'function')
      assert.doesNotMatch(root.textContent, /重试刷新报价/)
      inspectExpired('刷新在途')
      failRefresh({ statusCode: 503 })
      await flush()
      inspectExpired('刷新失败 503')
      press('重试刷新报价')
      await flush()
      assert.deepEqual(reads, ['master', 'master', 'master'])
      assert.deepEqual(mutations, [action])
      assert.equal(root.querySelector('.amount').textContent, '¥180.00')
      assert.match(subOrders()[0], /¥180\.00/)
      assert.match(subOrders()[1], /免费/)
      assert.equal(root.querySelector('.proof-flow'), proofRoot)
      assert.match(proofRoot.textContent, /已上传 1 张/)
      assert.equal(root.querySelector('textarea').value, '保留转账备注')
      assert.deepEqual(expiredQuotes, [{ stage: '刷新在途', labels: [] }, { stage: '刷新失败 503', labels: [] }])
    } finally {
      app?.unmount()
      window.close()
      for (const [key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else delete globalThis[key]
      }
    }
  })
}

test('钱包拦截非法确认金额，不打开密码框', async () => {
  const wallet = walletFixture()
  wallet.order('unpaid', true)
  for (const amount of ['0', '-1', '1.5', 'NaN', 'Infinity', 'Number.MAX_SAFE_INTEGER + 1', '"12345"']) {
    wallet.run('order.value.actualAmount = ' + amount)
    await wallet.run('payByWallet()')
    assert.match(wallet.toasts.at(-1), /金额异常/)
  }
  assert.equal(wallet.modalOpened(), false)
  assert.deepEqual(wallet.calls, [])
})

test('钱包弹窗绑定旧价，409 刷新同单且只在主动重开弹窗后提交新价', async () => {
  let rejected = false
  const wallet = walletFixture({
    fetchOrder: id => ({ id, actualAmount: rejected ? 18000 : 15000, canPay: true, paymentStatus: 'unpaid' }),
    reviewPayment: () => { if (!rejected) { rejected = true; throw quoteConflict() } }
  })
  wallet.order('unpaid', true)
  const original = wallet.run('payByWallet()')
  assert.equal(wallet.prompt(), '确认支付¥123.45')
  await wallet.run('load()')
  wallet.confirm()
  await original
  assert.deepEqual(wallet.calls, [['master', '123456', 12345]])
  assert.deepEqual(wallet.reads, ['master', 'master'])
  assert.match(wallet.toasts.at(-1), /报价已变更.*重新确认金额/)
  assert.equal(wallet.run('order.value.actualAmount'), 18000)
  assert.equal(wallet.run('paying.value'), false)
  const retry = wallet.run('payByWallet()')
  assert.equal(wallet.prompt(), '确认支付¥180.00')
  wallet.confirm()
  await retry
  assert.deepEqual(wallet.calls.at(-1), ['master', '123456', 18000])
})

test('凭证待审隐藏余额按钮，直接调用支付入口和已经打开的密码弹窗均无法付款', async () => {
  const wallet = walletFixture()
  const template = parse(source(mini + 'detail.vue')).descriptor.template.content
  assert.match(template, /<button v-if="canPay"[^>]*@tap="payByWallet">余额支付/)
  wallet.order('proof_pending', false)
  assert.equal(wallet.run('canPay.value'), false)
  await wallet.run('payByWallet()')
  assert.equal(wallet.modalOpened(), false)
  wallet.order('unpaid', true)
  const attempt = wallet.run('payByWallet()')
  wallet.order('proof_pending', false)
  wallet.confirm()
  await attempt
  assert.equal(wallet.payments(), 0)
})

test('凭证驳回后仅在后端明确恢复 canPay 时显示余额按钮并允许支付', async () => {
  const wallet = walletFixture()
  for (const eligibility of [undefined, false, 'true']) {
    wallet.order('unpaid', eligibility)
    assert.equal(wallet.run('canPay.value'), false)
    await wallet.run('payByWallet()')
  }
  assert.equal(wallet.modalOpened(), false)
  wallet.order('unpaid', true)
  assert.equal(wallet.run('canPay.value'), true)
  const attempt = wallet.run('payByWallet()')
  wallet.confirm()
  await attempt
  assert.equal(wallet.payments(), 1)
})

let choose, proofCode = 0, uploadedCalls = 0
const proof = setup(mini + 'EnterpriseTransferProofPicker.vue', {
  uni: { chooseImage: opts => { choose = opts } },
  defineProps: () => ({
    orderId: 'master',
    uploadEnterpriseTransferProof: async (id, filePath) => {
      uploadedCalls++
      assert.equal(id, 'master')
      assert.equal(filePath, 'local/check.webp')
      if (proofCode) throw Object.assign(Error('failed'), { statusCode: proofCode })
      return 'private-image'
    }
  })
})
function select(path, size) {
  proof('choose()')
  assert.equal(choose.count, 1)
  choose.success({ tempFiles: [{ path, size }] })
  choose.complete()
}
select('local/bad.gif', 5)
assert.match(proof('error.value'), /格式不支持/)
select('local/big.png', 10 * 1024 * 1024 + 1)
assert.match(proof('error.value'), /超过 10 MiB/)
select('local/ok.JPG', 100)
assert.equal(proof('selection.value.path'), 'local/ok.JPG')
select('local/ok.png', 100)
assert.equal(proof('selection.value.path'), 'local/ok.png')
select('local/check.webp', 10 * 1024 * 1024)
assert.equal(proof('sizeLabel.value'), '10.00 MiB')
for (const [code, label] of [[404, /入口不可用/], [409, /状态已变化/], [403, /无权/], [503, /稍后重试/]]) {
  proofCode = code
  await proof('upload()')
  assert.match(proof('error.value'), label)
  assert.equal(proof('uploaded.value'), false)
}
proofCode = 0
await proof('upload()')
await proof('upload()')
assert.equal(proof('uploaded.value'), true)
assert.equal(uploadedCalls, 5)
assert.match(source(mini + 'EnterpriseTransferProofPicker.vue'), /图片已上传，尚未提交审核/)
console.log('凭证预备界面：单张 JPG、PNG、WebP，10 MiB 边界，404/409/403/503、重试、成功文案和重复上传阻止均通过模拟')

let onShow, code = 0
const writes = []
const row = { id: 'needs/one', companyName: '模拟企业', vehicleCount: 1, status: 'approved', updatedAt: '2026-12-21T10:00:00Z', contractRequired: true, creditRequired: true, contractStatus: 'ready', creditStatus: 'ready', reviewRemark: '', riskNotes: '' }
const mobile = setup('mobile-admin/pages/enterprise-orders/bookings.vue', {
  onShow: fn => { onShow = fn }, onUnload() {},
  convertEnterpriseBooking: id => mobileRequest('/ops/v1/enterprise-bookings/' + encodeURIComponent(id) + '/convert', { method: 'POST' }), getSessionAccountId: () => 'staff', requireSession: () => true,
  request: (path, options) => mobileRequest(path, options),
  uni: { showModal: opts => opts.success({ confirm: true }), showToast() {}, navigateTo: ({ url }) => navigation.push(url) }
})
async function mobileRequest(path, options) {
    if (options?.method) {
      writes.push({ path, ...options })
      if (code) throw Object.assign(Error('提交数据有误'), { statusCode: code })
      return { masterOrderId: 'master/one', masterOrderNo: 'EM-1', status: 'quoted' }
    }
    return { requests: [{ ...row }], pagination: { current: 1, pages: 1 } }
}
await onShow()
await mobile('convert(rows.value[0])')
assert.equal(writes.length, 0)
mobile('editDraft(rows.value[0])')
await mobile('save()')
assert.match(mobile('error.value'), /审核备注/)
assert.equal(writes.length, 0)
mobile("draft.value.reviewRemark = '  已核对  '")
code = 400
await mobile('save()')
assert.match(mobile('error.value'), /提交数据有误/)
assert.equal(writes[0].data.reviewRemark, '已核对')
assert.equal(writes[0].data.expectedUpdatedAt, row.updatedAt)
assert.equal('contractStatus' in writes[0].data, false)
assert.equal('creditStatus' in writes[0].data, false)
code = 409
await mobile('save()')
assert.match(mobile('error.value'), /状态已变化/)
assert.equal(mobile('refreshRequired.value'), true)
await mobile('save()')
assert.equal(writes.length, 2)
code = 0
Object.assign(row, { contractStatus: 'signed', creditStatus: 'approved' })
await mobile('reloadCurrent()')
await mobile('convert(rows.value[0])')
assert.equal(writes[2].path, '/ops/v1/enterprise-bookings/needs%2Fone/convert')
assert.equal(navigation.pop(), '/pages/enterprise-orders/platform?id=master%2Fone')
for (const statusCode of [404, 403]) {
  code = statusCode
  await mobile('reloadCurrent()')
  await mobile('convert(rows.value[0])')
  assert.match(mobile('error.value'), statusCode === 404 ? /已不存在/ : /无权/)
}
assert.equal(mobile('rows.value.length'), 0)
console.log('移动企业需求：审核备注必填、版本字段、400/403/404/409、ready 不转单、signed/approved 转单跳详情符合预期')



let submitCode = 0, submits = 0, refreshes = 0, submitted = null, maySubmit = true
const flow = setup(mini + 'EnterpriseTransferProofFlow.vue', {
  defineEmits: () => (event, id, quoteChanged) => { assert.equal(event, 'refresh'); assert.equal(id, 'master'); assert.equal(quoteChanged, false); refreshes++ },
  uni: { showModal: opts => opts.success({ confirm: true }) },
  defineProps: () => ({
    get canSubmit() { return maySubmit },
    orderId: 'master',
    actualAmount: 12345,
    uploadProof: async () => { throw Error('upload is a separate action') },
    submitProof: async (id, assetIds, amount, remark) => {
      assert.equal(id, 'master')
      assert.equal(amount, 12345)
      submits++
      submitted = { assetIds, remark }
      if (submitCode) throw Object.assign(Error('冲突'), { statusCode: submitCode })
    }
  })
})
await flow('submit()')
assert.equal(submits, 0)
flow("addAsset('private-image'); remark.value = '  模拟备注  '")
assert.equal(refreshes, 0)
maySubmit = false
await flow('submit()')
assert.equal(submits, 0)
maySubmit = true
submitCode = 409
await flow('submit()')
assert.match(flow('error.value'), /状态已变化/)
assert.equal(refreshes, 1)
submitCode = 0
await flow('submit()')
assert.equal(submitted.assetIds[0], 'private-image')
assert.equal(submitted.remark, '模拟备注')
assert.equal(refreshes, 2)
assert.equal(flow('assetIds.value.length'), 0)
await flow('submit()')
assert.equal(submits, 2)
console.log('小程序选图与上传独立，只有明确送审且后端允许才传 assetIds，成功与冲突刷新详情，禁止重复提交')

test('凭证确认绑定金额，拦截非法金额和自动重试，409 经详情刷新后要求重新确认', async () => {
  const requests = [], reads = [], refreshes = []
  let prompt, refresh, serverAmount = 18000
  const parent = setup(mini + 'detail.vue', {
    onLoad() {}, onUnload() {}, isLoggedIn: () => true,
    getEnterpriseMasterOrderDetail: async id => {
      reads.push(id)
      return { data: { id, actualAmount: serverAmount, canSubmitProof: true } }
    }
  })
  parent("orderId.value = 'master'; order.value = { id: 'master', actualAmount: 12345 }")
  const child = setup(mini + 'EnterpriseTransferProofFlow.vue', {
    defineEmits: () => (event, id, quoteChanged) => {
      refreshes.push([event, id, quoteChanged])
      refresh = parent(`refreshProofOrder(${JSON.stringify(id)}, ${quoteChanged})`)
    },
    uni: { showModal: options => { prompt = options } },
    defineProps: () => ({
      orderId: 'master', get actualAmount() { return parent('order.value.actualAmount') },
      get canSubmit() { return parent('!quoteExpired.value && !loading.value') },
      uploadProof() {},
      submitProof: async (id, ids, amount, note) => {
        requests.push([id, Array.from(ids), amount, note])
        if (requests.length === 1) throw quoteConflict()
      }
    })
  })
  child("addAsset('proof'); remark.value = '  转账  '")
  for (const amount of ['0', '-1', '1.5', 'NaN', 'Infinity', 'Number.MAX_SAFE_INTEGER + 1', '"12345"']) {
    parent('order.value.actualAmount = ' + amount)
    await child('submit()')
    assert.match(child('error.value'), /金额异常/)
  }
  assert.equal(prompt, undefined)
  assert.deepEqual(requests, [])
  parent('order.value.actualAmount = 12345')
  const initial = child('submit()')
  assert.match(prompt.content, /¥123\.45/)
  parent('order.value.actualAmount = 15000')
  prompt.success({ confirm: true })
  await initial
  await refresh
  assert.deepEqual(requests, [['master', ['proof'], 12345, '转账']])
  assert.deepEqual(refreshes, [['refresh', 'master', true]])
  assert.deepEqual(reads, ['master'])
  assert.equal(parent('order.value.actualAmount'), 18000)
  assert.match(child('error.value'), /报价已变更.*重新确认金额/)
  assert.equal(child('assetIds.value.length'), 1)
  const retry = child('submit()')
  assert.match(prompt.content, /¥180\.00/)
  assert.equal(requests.length, 1)
  prompt.success({ confirm: true })
  await retry
  await refresh
  assert.deepEqual(requests.at(-1), ['master', ['proof'], 18000, '转账'])
  assert.equal(child('assetIds.value.length'), 0)
})

const shared = source('shared/ui/enterprise-proof-review.ts').replace(/^export /gm, '')
const sharedContext = createContext({})
const evaluate = js => runInContext(js, sharedContext)
evaluate(ts.transpileModule(shared, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText)
const sharedGlobals = {
  reviewOptions: evaluate('enterpriseProofReviewOptions'),
  canApprove: evaluate('canApproveEnterpriseProof'),
  proofReviewError: evaluate('proofReviewError'),
  receivedAmountCents: evaluate('receivedAmountCents')
}
assert.equal(sharedGlobals.receivedAmountCents('123.45'), 12345)
for (const value of ['0', '-1.00', '1.001', '1e2']) assert.equal(sharedGlobals.receivedAmountCents(value), null)
for (const path of [
  'admin-console/src/modules/enterprise/pages/EnterpriseProofReview.vue',
  'mobile-admin/pages/finance/EnterpriseProofReview.vue'
]) {
  const calls = []
  let mode = 'pending', statusCode = 0, reviewLists = 0, requestedImage = 0
  const simulatedRow = { id: 'proof', masterOrderNo: 'EM-SYNTH', reviewStatus: mode, amount: 12345, assetIds: ['private-image'] }
  const review = setup(path, {
    ...sharedGlobals,
    onMounted() {}, onBeforeUnmount() {}, onUnload() {},
    getSessionAccountId: () => 'staff', URL: { createObjectURL: () => 'blob:synthetic', revokeObjectURL() {} },
    ElMessageBox: { confirm: async () => {} },
    uni: { showModal: opts => opts.success({ confirm: true }), previewImage() {} },
    defineProps: () => ({ actions: {
      list: async query => {
        assert.equal(query.pageSize, 20)
        reviewLists++
        return { items: [{ ...simulatedRow, reviewStatus: mode }], total: 1, page: query.page, pageSize: 20 }
      },
      image: async (id, assetId) => { assert.equal(id, 'proof'); assert.equal(assetId, 'private-image'); requestedImage++; return 'synthetic' },
      review: async (id, data) => {
        assert.equal(id, 'proof')
        calls.push(data)
        if (statusCode) throw Object.assign(Error('审核失败'), { statusCode })
        mode = data.action === 'approve' ? 'approved' : 'rejected'
      }
    } })
  })
  await review('load(1)')
  await review(path.startsWith('admin') ? "openImage('proof', 'private-image')" : "preview('proof', 'private-image')")
  assert.equal(requestedImage, 1)
  review("received.value.proof = '123.44'; remarks.value.proof = '已核对'")
  await review("review(rows.value[0], 'approve')")
  assert.equal(calls.length, 0)
  review("received.value.proof = '123.45'; remarks.value.proof = '  已核对  '")
  for (const [status, message] of [[400, /资料有误/], [403, /无全域/], [404, /不存在/], [409, /已变化/]]) {
    statusCode = status
    await review("review(rows.value[0], 'approve')")
    assert.match(review('error.value'), message)
  }
  statusCode = 0
  await review("review(rows.value[0], 'approve')")
  assert.equal(calls.at(-1).receivedAmount, 12345)
  assert.equal(calls.at(-1).remark, '已核对')
  assert.equal(review('rows.value[0].reviewStatus'), 'approved')
  assert.equal(reviewLists, 2)
  await review("review(rows.value[0], 'approve')")
  assert.equal(calls.length, 5)
  mode = 'pending'
  await review('load(1)')
  review("remarks.value.proof = '虚拟银行记录未到账'")
  await review("review(rows.value[0], 'reject')")
  assert.equal(calls.at(-1).action, 'reject')
  assert.equal('receivedAmount' in calls.at(-1), false)
  assert.equal(review('rows.value[0].reviewStatus'), 'rejected')
  console.log(path.split('/')[0] + ' 企业凭证审核：私有预览、精确分金额、差额禁止、400/403/404/409、驳回和复验状态均符合预期')
}
assert.match(source('mobile-admin/pages/finance/operations.vue'), /isPlatformStaff && identity\.value\.permissions\.includes\('payment\.review'\)/)
assert.match(source('admin-console/src/modules/orders/pages/OrderReviewPage.vue'), /headquarters && authStore\.permissionSet\.has\('payment\.review'\)/)


evaluate(ts.transpileModule(source('shared/ui/enterprise-quote.ts').replace(/^import .*\r?\n/m, '').replace(/^export /gm, ''), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText)
const buildQuote = evaluate('enterpriseQuotePayload')
assert.equal(buildQuote('123.45', false, false), null)
assert.equal(buildQuote('0', false, true), null)
assert.equal(buildQuote('1.001', false, true), null)
assert.equal(buildQuote('123.45', false, true).amount, 123.45)
assert.equal(buildQuote('123.45', false, true).enterpriseConfirmed, true)
assert.equal(buildQuote('', true, true).amount, 0)
assert.equal(buildQuote('', true, true).isFree, true)
assert.equal(buildQuote('', true, false), null)
let locked = true, quoteWrites = 0
const mobileQuote = setup('mobile-admin/pages/enterprise-orders/EnterpriseSubOrderQuote.vue', {
  enterpriseQuotePayload: buildQuote, proofReviewError: sharedGlobals.proofReviewError,
  onBeforeUnmount() {}, getSessionAccountId: () => 'staff',
  defineProps: () => ({ subOrderId: 'sub', get locked() { return locked }, requote: async (id, amount, enterpriseConfirmed, isFree) => {
    assert.equal(id, 'sub')
    assert.equal(amount, 123.45)
    assert.equal(isFree, false)
    assert.equal(enterpriseConfirmed, true)
    quoteWrites++
  } })
})
mobileQuote("amount.value = '123.45'; confirmed.value = true")
await mobileQuote('save()')
assert.equal(quoteWrites, 0)
locked = false
mobileQuote('confirmed.value = false')
await mobileQuote('save()')
assert.equal(quoteWrites, 0)
mobileQuote('confirmed.value = true')
await mobileQuote('save()')
assert.equal(quoteWrites, 1)
console.log('子单报价模拟：未确认、锁定、零价非免费和超两位小数均不提交，明确免费与正数元报价分别编码')

test('门店履约在确认后按最新 canFulfill 决定是否提交', async () => {
  let confirm
  let writes = 0
  let reads = 0
  let eligible = false
  const run = setup('mobile-admin/pages/enterprise-orders/index.vue', {
    onShow() {}, requireSession: () => true,
    request: async (path, options) => {
      if (options?.method === 'POST') { writes++; return }
      assert.match(path, /enterprise-master-orders\/master$/)
      reads++
      return { id: 'master', subOrders: [{ id: 'sub', canFulfill: eligible }] }
    },
    uni: { showModal: options => { confirm = options.success }, showToast() {} }
  })
  await run("fulfill({ id: 'master' }, { id: 'sub', canFulfill: 'true' })")
  assert.equal(confirm, undefined)
  const locked = run("fulfill({ id: 'master' }, { id: 'sub', canFulfill: true })")
  confirm({ confirm: true })
  await locked
  assert.equal(writes, 0)
  assert.equal(run('selected.value.subOrders[0].canFulfill'), false)
  eligible = true
  const allowed = run("fulfill({ id: 'master' }, { id: 'sub', canFulfill: true })")
  confirm({ confirm: true })
  await allowed
  assert.equal(writes, 1)
  assert.equal(reads, 3)
})

test('PC 凭证翻页失败也释放旧预览', async () => {
  let revoked = 0
  const run = setup('admin-console/src/modules/enterprise/pages/EnterpriseProofReview.vue', {
    onMounted() {}, onBeforeUnmount() {}, proofReviewError: cause => cause.message,
    URL: { revokeObjectURL: () => { revoked++ } },
    defineProps: () => ({ actions: { list: async () => { throw Error('读取失败') } } })
  })
  run("imageUrl.value = 'blob:old'")
  await run('load(2)')
  assert.equal(run('imageUrl.value'), '')
  assert.equal(revoked, 1)
  assert.equal(run('error.value'), '读取失败')
})

test('PC 报价失败后重试同步当前列表与详情金额', async () => {
  let fail = true
  const run = setup('admin-console/src/modules/enterprise/pages/EnterpriseMasterOrdersPage.vue', {
    onMounted() {}, inject: () => null, routeLocationKey: {},
    enterpriseQuotePayload: () => ({ amount: 100, enterpriseConfirmed: true }),
    proofReviewError: cause => cause.message,
    requoteEnterpriseSubOrder: async () => { if (fail) throw Error('报价失败') },
    fetchEnterpriseMasterOrderDetail: async () => ({ id: 'master', actualAmount: 10000, subOrders: [{ id: 'sub' }] })
  })
  run("selected.value = { id: 'master', actualAmount: 0, subOrders: [{ id: 'sub' }] }; items.value = [{ id: 'master', actualAmount: 0 }]; quoteId.value = 'sub'")
  await run('saveQuote()')
  assert.equal(run('error.value'), '报价失败')
  fail = false
  await run('saveQuote()')
  assert.equal(run('selected.value.actualAmount'), 10000)
  assert.equal(run('items.value[0].actualAmount'), 10000)
  assert.equal(run('error.value'), '')
})

test('小程序返回和下拉刷新当前订单页', async () => {
  let show, pull, refreshed = 0, stopped = 0
  const refreshedRun = setup(mini + 'booking.vue', {
    reactive: value => value, onLoad() {}, onShow: fn => { show = fn }, onPullDownRefresh: fn => { pull = fn },
    useUserStore: () => ({ syncUserInfoFromStorage() {} }), isLoggedIn: () => true, hasMainlandMobile: () => true,
    refreshFixture: async () => { refreshed++ }, uni: { stopPullDownRefresh: () => { stopped++ } }
  })
  refreshedRun('showOrders.value = true')
  refreshedRun('orderList.value = { refresh: refreshFixture }')
  await show()
  await pull()
  assert.equal(refreshed, 2)
  assert.equal(stopped, 1)
})

function bookingRefreshFixture() {
  let show, pull, stopped = 0
  const reads = []
  const toasts = []
  const orderRead = Promise.withResolvers()
  const submission = Promise.withResolvers()
  const run = setup(mini + 'booking.vue', {
    reactive: value => value, onLoad() {}, onShow: fn => { show = fn }, onPullDownRefresh: fn => { pull = fn },
    useUserStore: () => ({ syncUserInfoFromStorage() {} }), isLoggedIn: () => true, hasMainlandMobile: () => true,
    requireLogin: () => true, buildRedirectUrl: path => path,
    buildEnterpriseBookingPayload: () => ({ contactPhone: '13800138000' }),
    createEnterpriseBooking: () => submission.promise,
    getMyEnterpriseBookings: () => {
      const read = Promise.withResolvers()
      reads.push(read)
      return read.promise
    },
    refreshOrders: () => orderRead.promise,
    logger: { error() {} },
    uni: { showToast: ({ title }) => toasts.push(title), stopPullDownRefresh: () => { stopped++ } }
  })
  return { run, show, pull, reads, orderRead, submission, toasts, stops: () => stopped }
}

for (const [label, requests] of [['旧单', [{ id: 'OLD' }]], ['空列表', []]]) {
  test(`小程序提交成功后迟到的预约${label}不覆盖新单`, async () => {
    const { run, show, reads, submission } = bookingRefreshFixture()
    const initial = show()
    const submit = run('submitRequest()')
    assert.equal(run('loadingList.value && submitting.value'), true)
    submission.resolve({ data: { id: 'NEW' } })
    await submit
    reads[0].resolve({ data: { requests } })
    await initial
    assert.equal(run('latestRequest.value?.id'), 'NEW')
  })
}

test('小程序预约先读后提交仍显示新单', async () => {
  const { run, show, reads, submission } = bookingRefreshFixture()
  const initial = show()
  const submit = run('submitRequest()')
  reads[0].resolve({ data: { requests: [{ id: 'OLD' }] } })
  await initial
  assert.equal(run('latestRequest.value.id'), 'OLD')
  submission.resolve({ data: { id: 'NEW' } })
  await submit
  assert.equal(run('latestRequest.value.id'), 'NEW')
})

test('小程序旧预约读取失败不盖过提交成功提示，后续读取失败正常提示', async () => {
  const { run, show, reads, submission, toasts } = bookingRefreshFixture()
  const initial = show()
  const submit = run('submitRequest()')
  submission.resolve({ data: { id: 'NEW' } })
  await submit
  reads[0].reject(new Error('旧读取失败'))
  await initial
  assert.deepEqual(toasts, ['需求已提交'])
  const retry = run('loadLatestRequest()')
  reads[1].reject(new Error('本次读取失败'))
  await retry
  assert.deepEqual(toasts, ['需求已提交', '进度加载失败'])
  assert.equal(run('latestRequest.value.id'), 'NEW')
})

for (const refillStarted of [false, true]) {
  test(`小程序提交成功时${refillStarted ? '在途' : '排队中'}的下拉补读不覆盖新单`, async () => {
    const { run, show, pull, reads, submission, stops } = bookingRefreshFixture()
    const initial = show()
    const refresh = pull()
    const submit = run('submitRequest()')
    if (refillStarted) {
      reads[0].resolve({ data: { requests: [{ id: 'OLD' }] } })
      await initial
      assert.equal(reads.length, 2)
    }
    submission.resolve({ data: { id: 'NEW' } })
    await submit
    assert.equal(stops(), 0)
    reads[refillStarted ? 1 : 0].resolve({ data: { requests: [] } })
    await initial
    assert.equal(reads.length, refillStarted ? 2 : 1)
    await refresh
    assert.equal(run('latestRequest.value.id'), 'NEW')
    assert.equal(stops(), 1)
  })
}

for (const firstReadBeforePull of [true, false]) {
  test(`小程序预约${firstReadBeforePull ? '手势前' : '手势后'}首次取数均补读一次`, async () => {
    const { run, show, pull, reads, stops } = bookingRefreshFixture()
    const initial = show()
    let status = 'submitted'
    const snapshot = () => ({ data: { requests: [{ status }] } })
    const firstSnapshot = firstReadBeforePull ? snapshot() : null
    const refresh = pull()
    const repeatedPull = pull()
    assert.equal(reads.length, 1)
    assert.equal(stops(), 0)
    status = 'approved'
    reads[0].resolve(firstSnapshot ?? snapshot())
    await initial
    assert.equal(reads.length, 2)
    assert.equal(stops(), 0)
    assert.equal(run('latestRequest.value.status'), firstReadBeforePull ? 'submitted' : 'approved')
    reads[1].resolve(snapshot())
    await Promise.all([refresh, repeatedPull])
    assert.equal(run('latestRequest.value.status'), 'approved')
    assert.equal(reads.length, 2)
    assert.equal(stops(), 1)
  })
}

test('小程序切订单下拉后，预约先返回不结束订单手势', async () => {
  const { run, show, pull, reads, orderRead, stops } = bookingRefreshFixture()
  const initial = show()
  run('showOrders.value = true; orderList.value = { refresh: refreshOrders }')
  const refresh = pull()
  reads[0].resolve({ data: { requests: [] } })
  await initial
  assert.equal(stops(), 0)
  orderRead.resolve()
  await refresh
  assert.equal(stops(), 1)
})

function readinessCorrectionFixture(pc, conflict = false) {
  const record = {
    id: 'approved-1', requestNo: 'EB-1', status: 'approved', updatedAt: '2026-12-21T10:00:00Z',
    contractRequired: true, creditRequired: true, contractStatus: 'signed', creditStatus: 'approved',
    readinessSummary: { items: [] }
  }
  const writes = []
  let reads = 0, show
  const list = () => {
    reads++
    return { requests: [{ ...record }], summary: {}, pagination: { current: 1, pages: 1 } }
  }
  const write = async data => {
    writes.push(data)
    if (conflict) {
      record.status = 'converted'
      throw pc ? new Error('企业需求已变化，请刷新后重试') : Object.assign(new Error('状态已变化'), { statusCode: 409 })
    }
  }
  const run = pc ? setup('admin-console/src/modules/enterprise/pages/EnterpriseBookingsPage.vue', {
    Error, reactive: value => value, useRouter: () => ({}), onMounted() {},
    createEmptyEnterpriseBookingSummary: () => ({}), createDefaultEnterpriseBookingDraft: () => ({}),
    createEnterpriseBookingReviewDraft: value => ({ ...value }),
    buildEnterpriseBookingReviewPayload: (row, draft) => ({ id: row.requestNo, status: draft.status, reviewRemark: draft.reviewRemark.trim() }),
    ENTERPRISE_BOOKING_STATUS_OPTIONS: [], ENTERPRISE_BOOKING_SCENARIO_OPTIONS: [], ENTERPRISE_READINESS_OPTIONS: [], ENTERPRISE_SETTLEMENT_OPTIONS: [],
    fetchEnterpriseBookingRequests: list, normalizeEnterpriseBookingPayload: value => value,
    updateEnterpriseBookingRequest: write, ElMessage: { success() {} }
  }) : setup('mobile-admin/pages/enterprise-orders/bookings.vue', {
    onShow: fn => { show = fn }, onUnload() {}, getSessionAccountId: () => 'staff', requireSession: () => true,
    request: async (_path, options) => options?.method === 'PATCH' ? write(options.data) : list(),
    uni: { showToast() {} }
  })
  return { run, writes, reads: () => reads, load: () => pc ? run('loadPage()') : show() }
}

for (const pc of [true, false]) {
  const end = pc ? 'PC' : '移动'
  const open = pc ? 'openReviewDrawer(requests.value[0])' : 'editDraft(rows.value[0])'
  const save = pc ? 'submitReview()' : 'save()'
  function choose(run, field) {
    const key = `${field}Status`
    if (pc) {
      assert.equal(run(`canCorrectReadiness(selectedRequest.value, '${field}')`), true)
      run(`reviewDraft.${key} = 'blocked'; reviewDraft.reviewRemark = '  已核对受阻  '; reviewDraft.status = 'cancelled'`)
    } else {
      assert.equal(run(`readinessChoices('${field}', draft.value.row).some(item => item.code === 'blocked')`), true)
      run(`draft.value.${key} = 'blocked'; draft.value.reviewRemark = '  已核对受阻  '; draft.value.status = 'cancelled'`)
    }
  }
  for (const field of ['contract', 'credit']) {
    test(`${end}企业需求更正${field === 'contract' ? '合同' : '授信'}为受阻`, async () => {
      const { run, writes, load, reads } = readinessCorrectionFixture(pc)
      await load()
      run(open)
      choose(run, field)
      await run(save)
      assert.equal(writes.length, 1)
      assert.equal(writes[0][`${field}Status`], 'blocked')
      assert.equal(writes[0][field === 'credit' ? 'contractStatus' : 'creditStatus'], undefined)
      assert.equal(writes[0].expectedUpdatedAt, '2026-12-21T10:00:00Z')
      assert.equal(writes[0].reviewRemark, '已核对受阻')
      assert.equal('status' in writes[0], false)
      assert.equal(reads(), 2)
    })
  }
  test(`${end}企业需求更正冲突后刷新，已转单不可继续更正`, async () => {
    const { run, writes, load, reads } = readinessCorrectionFixture(pc, true)
    await load()
    run(open)
    choose(run, 'contract')
    await run(save)
    assert.equal(reads(), 2)
    assert.match(run(pc ? 'errorMessage.value' : 'error.value'), /重新核对/)
    run(open)
    assert.equal(run(pc ? 'reviewVisible.value' : 'draft.value'), pc ? false : null)
    await run(save)
    assert.equal(writes.length, 1)
  })
}

test('移动遗留的审核冲突不阻止新建', async () => {
  let show, posted = false
  const run = setup('mobile-admin/pages/enterprise-orders/bookings.vue', {
    onShow: fn => { show = fn }, onUnload() {}, getSessionAccountId: () => 'staff', requireSession: () => true,
    request: async (path, options) => {
      if (options?.method === 'POST') posted = true
      return { requests: [], pagination: { current: 1, pages: 1 } }
    }, uni: { showToast() {} }
  })
  await show()
  run("refreshRequired.value = true; draft.value = { mode: 'create', companyName: '企业', contactName: '员工', contactPhone: '13800000000', startDate: '2027-01-01', startTime: '09:00', endDate: '2027-01-02', endTime: '09:00' }")
  await run('save()')
  assert.equal(posted, true)
})

test('移动报价写入期间详情刷新延后，失败后仍能刷新', async () => {
  let resolveSave, rejectSave, reads = 0
  const run = setup('mobile-admin/pages/enterprise-orders/platform.vue', {
    onLoad() {}, onShow() {}, onUnload() {}, getSessionAccountId: () => 'staff', requireSession: () => true,
    requoteEnterpriseSubOrder: () => new Promise((resolve, reject) => { resolveSave = resolve; rejectSave = reject }),
    request: async () => { reads++; return { id: 'master', actualAmount: reads * 100 } }
  })
  run("detailId.value = 'master'; detail.value = { id: 'master', actualAmount: 0 }")
  const saving = run("saveDetailQuote('sub', 1, true, false)")
  await run('load()')
  assert.equal(reads, 0)
  assert.equal(run('detail.value.actualAmount'), 0)
  resolveSave()
  await saving
  assert.equal(run('detail.value.actualAmount'), 100)
  const failing = run("saveDetailQuote('sub', 2, true, false)")
  await run('load()')
  rejectSave(Error('保存失败'))
  await assert.rejects(failing, /保存失败/)
  assert.equal(run('detail.value.actualAmount'), 200)
})

test('小程序订单摘要忽略较旧刷新结果并可在失败后重试', async () => {
  const pending = []
  const run = setup(mini + 'EnterpriseOrderList.vue', {
    onMounted() {}, defineProps: () => ({ loadPage: query => new Promise((resolve, reject) => pending.push({ query, resolve, reject })) })
  })
  run('page.value = 2')
  const old = run('load(page.value)')
  const latest = run('load(page.value)')
  for (const { query } of pending) assert.equal(query.page, 2)
  const result = (paymentStatus, paidAmount) => ({ items: [{ paymentStatus, paidAmount }], page: 2, total: 21, pageSize: 20 })
  pending[1].resolve(result('paid', 12345))
  await latest
  pending[0].resolve(result('unpaid', 0))
  await old
  assert.equal(run('items.value[0].paymentStatus'), 'paid')
  assert.equal(run('items.value[0].paidAmount'), 12345)
  const failed = run('load(page.value)')
  pending[2].reject(Error('网络失败'))
  await failed
  assert.match(run('error.value'), /重试/)
  const retry = run('load(attemptedPage.value)')
  pending[3].resolve(result('paid', 12345))
  await retry
  assert.equal(run('error.value'), '')
})

test('企业用车路由启用原生下拉刷新', () => {
  const pages = JSON.parse(source('miniprogram/pages.json'))
  const booking = pages.subPackages.flatMap(pkg => pkg.pages.map(page => ({ ...page, path: `${pkg.root}/${page.path}` })))
    .find(page => page.path === 'pages/business/enterprise/booking')
  assert.equal(booking?.style.enablePullDownRefresh, true)
})

test('PC 保存后读取失败，只读重试及重新展开都同步列表金额', async () => {
  let writes = 0, reads = 0
  const run = setup('admin-console/src/modules/enterprise/pages/EnterpriseMasterOrdersPage.vue', {
    onMounted() {}, inject: () => null, routeLocationKey: {},
    enterpriseQuotePayload: () => ({ amount: 100, enterpriseConfirmed: true }), proofReviewError: cause => cause.message,
    requoteEnterpriseSubOrder: async () => { writes++ },
    fetchEnterpriseMasterOrderDetail: async () => {
      if (++reads === 1) throw Error('读取失败')
      return { id: 'master', actualAmount: reads * 10000, subOrders: [{ id: 'sub' }] }
    }
  })
  run("selected.value = { id: 'master', actualAmount: 0, subOrders: [{ id: 'sub' }] }; items.value = [{ id: 'master', actualAmount: 0 }]; quoteId.value = 'sub'")
  await run('saveQuote()')
  assert.equal(writes, 1)
  assert.equal(run('quoteId.value'), '')
  assert.equal(run("quoteRefreshPending.value.has('master')"), true)
  await run("retryQuoteDetail('master')")
  assert.equal(run('items.value[0].actualAmount'), 20000)
  await run("toggle('master')")
  await run("toggle('master')")
  assert.equal(run('selected.value.actualAmount'), 30000)
  assert.equal(run('items.value[0].actualAmount'), 30000)
  assert.equal(writes, 1)
})

test('移动报价保存成功但详情读取失败，刷新只读且更新旧详情', async () => {
  let writes = 0, reads = 0
  const run = setup('mobile-admin/pages/enterprise-orders/platform.vue', {
    onLoad() {}, onShow() {}, onUnload() {}, getSessionAccountId: () => 'staff', requireSession: () => true,
    requoteEnterpriseSubOrder: async () => { writes++ },
    request: async () => {
      if (++reads === 1) throw Error('读取失败')
      return { id: 'master', actualAmount: 10000 }
    }
  })
  run("detailId.value = 'master'; detail.value = { id: 'master', actualAmount: 0 }")
  await run("saveDetailQuote('sub', 100, true, false)")
  assert.equal(run('detail.value.actualAmount'), 0)
  assert.equal(run('quoteRefreshPending.value'), true)
  await run("saveDetailQuote('sub', 200, true, false)")
  assert.equal(writes, 1)
  await run('load()')
  assert.equal(run('detail.value.actualAmount'), 10000)
  assert.equal(run('quoteRefreshPending.value'), false)
  assert.equal(writes, 1)
})
