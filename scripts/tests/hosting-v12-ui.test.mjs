import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from '../../backend/node_modules/typescript/lib/typescript.js'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const mini = 'miniprogram/pages/hosting-sub/'
const admin = 'admin-console/src/modules/hosting/'
const mobile = 'mobile-admin/'
const plans = [
  { code: 'A', revenueSharePercent: 30, maintenanceBy: 'platform' },
  { code: 'B', revenueSharePercent: 40, maintenanceBy: 'owner' }
]

function runView(path, names, stubs = {}, globals = {}, env = {}) {
  const source = read(path)
  const script = path.endsWith('.vue') ? source.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1] : source
  const exports = {}
  const vmScript = script.replace('import.meta.glob', 'glob').replaceAll('import.meta.env', 'env')
  const code = ts.transpileModule(vmScript + `\nObject.assign(exports, { ${names} })`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const vue = {
    ref: value => ({ value }),
    computed: getter => ({ get value() { return getter() } }),
    onMounted() {}, reactive: value => value
  }
  runInNewContext(code, {
    exports, env, Error, require: id => id === 'vue' ? vue : stubs[id] ?? {},
    onShow() {}, defineExpose() {}, ...globals
  })
  return exports
}

function ownerForm(getHostingOwnerPlans) {
  const submitted = []
  const view = runView(mini + 'hosting-view.ts', '', { '../../api/hosting': { getHostingOwnerPlans } })
  const { default: config } = runView(mini + 'old-car/index.vue', '', {
    '../hosting-view': view,
    '@/api/hosting': { submitOldCarApplication: async data => submitted.push(data) },
    '@/utils/hosting': { buildOldCarApplicationPayload: data => data, validateOldCarApplicationForm: () => '' }
  }, { uni: { showToast() {}, showLoading() {}, hideLoading() {}, removeStorageSync() {}, showModal() {} } })
  const form = config.data()
  for (const [key, fn] of Object.entries(config.methods)) form[key] = fn.bind(form)
  Object.defineProperty(form, 'selectedPlan', { get: config.computed.selectedPlan.bind(form) })
  return { config, form, submitted, view }
}

test('小程序 A/B 方案由接口驱动，初始与重试均无选择，提交数字比例', async () => {
  const { form, submitted, view } = ownerForm(async () => plans)
  await form.loadPlans()
  assert.equal(form.selectedPlan, undefined)
  for (const value of ['', '60', '70', 60, 70]) {
    form.changeRevenueShare({ detail: { value } })
    await form.handleSubmit()
  }
  assert.equal(submitted.length, 0)
  for (const plan of plans) {
    assert.match(view.formatOwnerPlan(plan), new RegExp(`${plan.revenueSharePercent}%.*${plan.code === 'A' ? '叨叨房车' : '车主'}承担维保`))
    form.changeRevenueShare({ detail: { value: plan.code } })
    form.agreed = true
    await form.handleSubmit()
    assert.equal(submitted.at(-1).revenueSharePercent, plan.revenueSharePercent)
  }
  await form.loadPlans()
  assert.equal(form.selectedPlan, undefined)
  assert.equal(form.agreed, false)
})

test('小程序方案接口失败和空数组均清空方案、阻断提交并可重试', async () => {
  let attempt = 0
  const { form, submitted } = ownerForm(async () => {
    attempt += 1
    if (attempt === 1) throw new Error('故障')
    return attempt === 2 ? [] : plans
  })
  for (let index = 0; index < 2; index += 1) {
    await form.loadPlans()
    assert.equal(form.plansError, true)
    await form.handleSubmit()
  }
  assert.equal(submitted.length, 0)
  await form.loadPlans()
  assert.equal(form.plansError, false)
  assert.equal(form.selectedPlan, undefined)
})

test('小程序拒载异常或重复方案，并禁止提交', async () => {
  const page = read(mini + 'old-car/index.vue')
  assert.match(page, /托管方案加载失败，请重试/)
  for (const response of [
    [{ code: 'A', revenueSharePercent: 70, maintenanceBy: 'owner' }],
    [plans[0], { ...plans[1], maintenanceBy: 'platform' }],
    [plans[0], plans[0]], [null], [{ ...plans[0], code: 'C' }]
  ]) {
    const { form, submitted } = ownerForm(async () => response)
    await form.loadPlans()
    form.changeRevenueShare({ detail: { value: 'A' } })
    form.agreed = true
    await form.handleSubmit()
    assert.equal(form.plansError, true)
    assert.equal(form.plans.length, 0)
    assert.equal(submitted.length, 0)
  }
})

test('小程序缺少任一托管方案时拒载并禁止提交', async () => {
  for (const plan of plans) {
    const { form, submitted } = ownerForm(async () => [plan])
    await form.loadPlans()
    form.changeRevenueShare({ detail: { value: plan.code } })
    form.agreed = true
    await form.handleSubmit()
    assert.equal(form.plansError, true)
    assert.equal(form.plans.length, 0)
    assert.equal(submitted.length, 0)
  }
})

test('重新申请以新表单打开，重传资料，旧记录和核验不进入提交', async () => {
  const { config, form, submitted } = ownerForm(async () => plans)
  let restored = 0
  form.restoreDraftMedia = () => { restored += 1 }
  form.loadCities = () => {}
  config.onLoad.call(form, { fresh: '1' })
  await form.loadPlans()
  assert.equal(restored, 0)
  assert.equal(form.selectedPlan, undefined)
  assert.equal(form.formData.licenseAssetId, '')
  form.changeRevenueShare({ detail: { value: 'B' } })
  form.agreed = true
  await form.handleSubmit()
  assert.equal(submitted[0].revenueSharePercent, 40)
  for (const field of ['id', 'applicationId', 'fulfillmentTaskId', 'contractNo']) assert.ok(!(field in submitted[0]))
})

test('小程序本人进度处理两类状态、退回原因、核验及乱序响应', async () => {
  const requests = []
  const navigation = []
  const view = runView(mini + 'hosting-view.ts', '', {
    '../../api/hosting': { getHostingApplicationProgress: () => new Promise((resolve, reject) => requests.push({ resolve, reject })) }
  })
  const page = mini + 'application-progress/index.vue'
  const state = runView(page, 'refresh, loading, error, sections, applyAgain', {
    '../hosting-view': view, '@/utils/auth': { getCurrentUser: () => ({ id: 'customer' }) },
    '@dcloudio/uni-app': { onLoad() {}, onShow() {}, onHide() {}, onUnload() {} }
  }, { uni: { navigateTo: options => navigation.push(options.url) } })
  const first = state.refresh()
  const second = state.refresh()
  assert.equal(state.loading.value, true)
  requests[1].resolve({ purchase: [{ id: 'p', status: 'rejected', rejectionReason: '资料不完整' }], ownerCar: [
    { id: 'a', status: 'rejected', rejectionReason: '请重选方案', revenueSharePercent: 70, assetStatus: 'pending', fulfillmentTaskStatus: 'cancelled' },
    { id: 'b', status: 'verified', revenueSharePercent: 60, assetStatus: 'onboarded', fulfillmentTaskStatus: 'completed' }
  ] })
  await second
  requests[0].resolve({ purchase: [], ownerCar: [] })
  await first
  assert.equal(state.sections.value[0].items[0].rejectionReason, '资料不完整')
  assert.equal(state.sections.value[1].items[0].rejectionReason, '请重选方案')
  assert.equal(state.sections.value[1].items[0].revenueSharePercent, 70)
  assert.equal(state.sections.value[1].items[1].revenueSharePercent, 60)
  assert.equal(view.applicationStatus('verify_pending', true), '待现场核验')
  assert.equal(view.applicationStatus('rejected', false), '已驳回')
  assert.equal(view.applicationStatus('rejected', true), '已退回')
  assert.equal(view.taskStatus('cancelled'), '已取消')
  assert.equal(view.taskStatus('completed'), '已完成')
  for (const revenueSharePercent of [null, 60, 70]) {
    const old = { assetStatus: 'pending', revenueSharePercent }
    assert.equal(view.canReapplyOwnerCar({ ...old, status: 'verified' }), false)
    assert.equal(view.canReapplyOwnerCar({ ...old, status: 'rejected' }), true)
    assert.equal(view.canReapplyOwnerCar({ ...old, status: 'rejected', assetStatus: 'onboarded' }), false)
  }
  state.applyAgain({ status: 'rejected', assetStatus: 'pending', revenueSharePercent: 30 })
  state.applyAgain(state.sections.value[1].items[0])
  assert.deepEqual(navigation, ['/pages/hosting-sub/old-car/index?fresh=1'])
  const failed = state.refresh()
  requests[2].reject(new Error('故障'))
  await failed
  assert.match(state.error.value, /申请进度加载失败/)
  const retry = state.refresh()
  requests[3].resolve({ purchase: [], ownerCar: [] })
  await retry
  assert.equal(state.error.value, '')
  assert.equal(state.sections.value[0].items.length, 0)
  assert.match(read(page), /item\.status === 'rejected' && item\.rejectionReason/)
  assert.match(read(page), /暂无申请记录/)
})

test('PC 侧栏可见性沿用收款权限，页面入口限总部工作范围', () => {
  const nav = runView('admin-console/src/layouts/app-shell-navigation.ts', '', {
    '@/stores/sales-access': runView('admin-console/src/stores/sales-access.ts', '')
  })
  const hasEntry = permissions => nav.buildAuthorizedMenuGroups(new Set(permissions)).some(
    group => group.items.some(item => item.to === '/hosting/cost-charges')
  )
  assert.equal(hasEntry([]), false)
  assert.equal(hasEntry(['finance.hosting_cost.collect']), true)
  assert.match(read('admin-console/src/layouts/AppShell.vue'), /hosting\/cost-charges.*workspace\.value\?\.scope === 'headquarters'/)
  assert.match(read('admin-console/src/router/routes.ts'), /actionCode: 'finance\.hosting_cost\.collect', dataScopeType: 'platform'/)
})

function progressWithAccount(requireLogin = () => false) {
  let account = 'A'
  const requests = []
  const page = mini + 'application-progress/index.vue'
  const recovery = read(page).match(/@tap="(\w+)"[^\n]*>重新登录/)?.[1]
  const state = runView(page, ['refresh, loading, error, sections', recovery].filter(Boolean).join(', '), {
    '../hosting-view': { loadHostingProgress: () => new Promise((resolve, reject) => requests.push({ resolve, reject })) },
    '@/utils/auth': { getCurrentUser: () => account ? { id: account } : null, requireLogin },
    '@dcloudio/uni-app': { onLoad() {}, onShow() {}, onHide() {}, onUnload() {} }
  })
  return { state, requests, recovery, switchAccount: () => { account = 'B' }, clearAccount: () => { account = undefined } }
}

test('小程序当前 HTTP 或业务 401 清会话后仍提示重新登录并可恢复', async () => {
  for (const cause of [{ statusCode: 401 }, { statusCode: 200, code: 401 }]) {
    const logins = []
    const { state, requests, recovery, clearAccount, switchAccount } = progressWithAccount(url => {
      logins.push(url)
      return false
    })
    const initial = state.refresh()
    requests[0].resolve({ purchase: [{ id: 'A' }], ownerCar: [{ id: 'A-car' }] })
    await initial
    const current = state.refresh()
    clearAccount()
    requests[1].reject(cause)
    await current
    assert.equal(state.error.value, '登录状态已失效，请重新登录')
    assert.equal(state.loading.value, false)
    assert.deepEqual(Array.from(state.sections.value, section => section.items.length), [0, 0])
    await state[recovery]()
    assert.deepEqual(logins, ['/pages/hosting-sub/application-progress/index'])
    switchAccount()
    const restored = state.refresh()
    requests[2].resolve({ purchase: [{ id: 'B' }], ownerCar: [] })
    await restored
    assert.equal(state.error.value, '')
    assert.equal(state.sections.value[0].items[0].id, 'B')
  }
})

test('小程序切号刷新立即清除旧数据，旧请求不能覆盖新账号进度', async () => {
  const { state, requests, switchAccount } = progressWithAccount()
  const initial = state.refresh()
  requests[0].resolve({ purchase: [{ id: 'A' }], ownerCar: [{ id: 'A-car' }] })
  await initial
  const old = state.refresh()
  switchAccount()
  const next = state.refresh()
  assert.deepEqual(Array.from(state.sections.value, section => section.items.length), [0, 0])
  requests[2].resolve({ purchase: [{ id: 'B' }], ownerCar: [] })
  await next
  requests[1].reject({ statusCode: 401 })
  await old
  assert.equal(state.error.value, '')
  assert.equal(state.sections.value[0].items[0].id, 'B')
})

test('小程序忽略账号已变化但新请求尚未启动时返回的旧错误', async () => {
  const { state, requests, switchAccount } = progressWithAccount()
  const initial = state.refresh()
  requests[0].resolve({ purchase: [{ id: 'A' }], ownerCar: [] })
  await initial
  const old = state.refresh()
  switchAccount()
  requests[1].reject({ statusCode: 401 })
  await old
  assert.equal(state.error.value, '')
  assert.equal(state.loading.value, false)
  assert.equal(state.sections.value[0].items.length, 0)
})

test('移动审核仅对符合服务端字段的旧申请展示退回入口，保留历史比例', () => {
  const path = mobile + 'pages/hosting/owner-car.vue'
  const source = read(path)
  const intakeCondition = source.match(/<button\s+v-if="([^"]+)"[^>]*@tap="openIntake\(row\)"/)?.[1]
  assert.ok(intakeCondition, '实车入场按钮必须使用条件渲染')
  for (const enabled of ['true', 'false']) {
    const identity = { value: { permissions: ['hosting.owner_car.review'] } }
    const ui = runView(path, `canReturnLegacy, hasNewPlan, statusNames, canOpenIntake: row => (${intakeCondition})`, {
      '@dcloudio/uni-app': { onShow() {}, onHide() {} },
      '../../utils/staff-identity.js': { useStaffIdentity: () => ({ identity }) }
    }, {}, { VITE_UNIFIED_ACCEPTANCE_ENABLED: enabled })
    const eligible = { status: 'verify_pending', assetStatus: 'pending', revenueSharePercent: 30 }
    assert.equal(ui.canOpenIntake(eligible), enabled === 'true')
    assert.equal(ui.canOpenIntake({ ...eligible, status: 'verified' }), false)
    assert.equal(ui.canOpenIntake({ ...eligible, revenueSharePercent: 60 }), false)
    for (const revenueSharePercent of [null, 60, 70]) {
      const row = { revenueSharePercent, status: 'verified', assetStatus: 'pending' }
      assert.equal(ui.canReturnLegacy(row), true)
      assert.equal(ui.hasNewPlan(row), false)
      assert.equal(ui.statusNames[row.status], '已核验')
      assert.equal(ui.canReturnLegacy({ ...row, status: 'rejected' }), false)
      assert.equal(ui.canReturnLegacy({ ...row, assetStatus: 'onboarded' }), false)
      assert.equal(ui.canReturnLegacy({ ...row, contractNo: '已签合同' }), false)
    }
    identity.value.permissions = []
    assert.equal(ui.canReturnLegacy({ status: 'pending', assetStatus: 'pending' }), false)
  }
  assert.match(source, /合同分成.*申请分成.*row.revenueSharePercent/)
  assert.match(read(admin + 'pages/HostingOwnerCarReviewPage.vue'), /canReturnLegacyHostingOwnerCarApplication\?\./)
  assert.match(read(mobile + 'pages/hosting/verify.vue'), /revenueSharePercent: task.revenueSharePercent/)
})

const pendingItem = { chargeNo: 'C1', amount: 12.34, amountCents: 1234, status: 'pending', ownerConfirmationRequired: true, authorized: false }
const authorizedItem = { id: 'authorized', chargeNo: 'C2', authorized: true, amount: 2, status: 'pending' }

test('移动收款迟到成功不会在隐藏、重载或切号后再次加载旧页', async () => {
  for (const transition of ['hide', 'reload', 'switch']) {
    let hide, settle, started
    let account = 'staff'
    let loads = 0
    const posting = new Promise(resolve => { started = resolve })
    const page = runView(mobile + 'pages/finance/hosting-costs.vue', 'load, rows, collect, busy', {
      '@dcloudio/uni-app': { onShow() {}, onHide: handler => { hide = handler } },
      '../../utils/api.js': {
        requireSession: () => true,
        getSessionAccountId: () => account,
        request: async (_path, options) => {
          if (options?.method === 'POST') return new Promise(resolve => { settle = resolve; started() })
          loads += 1
          return { items: [authorizedItem] }
        }
      }
    }, { uni: { showModal: options => options.success({ confirm: true }) } })
    await page.load()
    const collection = page.collect(page.rows.value[0])
    await posting
    if (transition === 'hide') hide()
    if (transition === 'reload') await page.load()
    if (transition === 'switch') account = 'other'
    const loadsBeforeResponse = loads
    settle()
    await collection
    assert.equal(loads, loadsBeforeResponse)
    if (transition === 'hide') assert.equal(page.rows.value.length, 0)
    assert.equal(page.busy.value, false)
  }
})

test('移动收款遇到 403 或 401 时清表、解除忙态并要求重新加载', async () => {
  for (const statusCode of [403, 401]) {
    const page = runView(mobile + 'pages/finance/hosting-costs.vue', 'load, rows, collect, busy, error', {
      '@dcloudio/uni-app': { onShow() {}, onHide() {} },
      '../../utils/api.js': {
        requireSession: () => true,
        getSessionAccountId: () => 'staff',
        request: async (_path, options) => {
          if (options?.method === 'POST') throw Object.assign(new Error('failure'), { statusCode })
          return { items: [authorizedItem] }
        }
      }
    }, { uni: { showModal: options => options.success({ confirm: true }) } })
    await page.load()
    assert.equal(page.rows.value.length, 1)
    await page.collect(page.rows.value[0])
    assert.equal(page.rows.value.length, 0)
    assert.equal(page.busy.value, false)
    assert.match(page.error.value, statusCode === 403 ? /权限.*重新加载/ : /登录.*重新加载/)
  }
})

test('PC 页头刷新同步更新双表，并在撤权后清表和展示权限提示', async () => {
  let paid = false
  let denied = false
  const calls = []
  const api = {
    fetchHostingCostCharges: async () => {
      calls.push('authorized')
      if (denied) throw new Error('admin action permission required')
      return { items: [{ ...authorizedItem, status: paid ? 'paid' : 'pending' }] }
    },
    fetchOwnerPendingHostingCosts: async () => {
      calls.push('pending')
      if (denied) throw new Error('admin action permission required')
      return { items: paid ? [] : [pendingItem] }
    }
  }
  const exposed = {}
  const pending = runView(admin + 'components/OwnerPendingCostList.vue', 'load, items, error', {
    '@/api/hosting': api,
    '@/stores/auth': { useAuthStore: () => ({ permissionSet: new Set(['finance.hosting_cost.collect']) }) }
  }, { defineExpose: value => Object.assign(exposed, value) })
  const path = admin + 'pages/HostingCostChargesPage.vue'
  const handler = read(path).match(/@click="(\w+)"[^>]*>刷新/)[1]
  const childRef = read(path).match(/<OwnerPendingCostList ref="(\w+)"/)?.[1]
  const page = runView(path, ['items', 'error', handler, childRef].filter(Boolean).join(', '), { '@/api/hosting': api })
  if (childRef) page[childRef].value = exposed
  await pending.load()
  await page[handler]()
  assert.equal(pending.items.value.length, 1)
  calls.length = 0
  paid = true
  await page[handler]()
  assert.equal(page.items.value[0].status, 'paid')
  assert.equal(pending.items.value.length, 0)
  assert.deepEqual(calls.sort(), ['authorized', 'pending'])
  paid = false
  await page[handler]()
  assert.equal(pending.items.value.length, 1)
  denied = true
  await page[handler]()
  for (const list of [page, pending]) {
    assert.equal(list.items.value.length, 0)
    assert.equal(list.error.value, '需要平台财务收款权限')
  }
})

test('默认 runtime 与 PR quality gate 执行托管 UI 专项', () => {
  const scripts = JSON.parse(read('package.json')).scripts
  assert.match(scripts['test:runtime'], /(?:^|\s)scripts\/tests\/hosting-v12-ui\.test\.mjs(?:\s|$)/)
  assert.match(read('.github/workflows/quality-gate.yml'), /run: npm run test:runtime/)
})

for (const platform of ['PC', '移动']) {
  test(`${platform} 待付单权限、失败重试、空态、金额换算和只读操作区`, async () => {
    const pc = platform === 'PC'
    const path = pc ? admin + 'components/OwnerPendingCostList.vue' : mobile + 'components/OwnerPendingCostList.vue'
    let allowed = false
    let attempts = 0
    const fetchOwnerPendingHostingCosts = async () => {
      attempts += 1
      if (attempts === 1) throw new Error('服务暂不可用')
      if (attempts === 4 && pc) throw new Error('admin action permission required')
      return { items: attempts === 2 ? [] : [pendingItem] }
    }
    const ui = runView(path, 'load, error, items, formatAmount', {
      '@/api/hosting': { fetchOwnerPendingHostingCosts },
      '@/stores/auth': { useAuthStore: () => ({ permissionSet: { has: () => allowed } }) },
      '../utils/staff-identity.js': { useStaffIdentity: () => ({ identity: { value: {
        isPlatform: true, permissions: { includes: () => allowed }
      } }, loadIdentity: async () => true }) },
      '../utils/api.js': { getSessionAccountId: () => 'staff' }
    }, { glob: () => ({ '../api/hosting-costs.ts': { fetchOwnerPendingHostingCosts } }) })
    await ui.load()
    assert.match(ui.error.value, /财务收款权限/)
    assert.equal(attempts, 0)
    allowed = true
    await ui.load()
    assert.match(ui.error.value, /加载失败，请重试/)
    await ui.load()
    assert.equal(ui.error.value, '')
    assert.equal(ui.items.value.length, 0)
    await ui.load()
    assert.equal(ui.items.value[0].chargeNo, 'C1')
    assert.equal(ui.formatAmount(ui.items.value[0]), pendingItem.amount.toFixed(2))
    if (pc) {
      await ui.load()
      assert.equal(ui.error.value, '需要平台财务收款权限')
    }
    assert.match(read(path), /暂无车主待付单/)
    assert.doesNotMatch(read(path), /@(?:click|tap)="(?:pay|collect)|pay-wallet|代扣/)
    const authorizedPage = pc ? admin + 'pages/HostingCostChargesPage.vue' : mobile + 'pages/finance/hosting-costs.vue'
    assert.match(read(authorizedPage), /原授权收款单/)
    assert.match(read(authorizedPage), /<OwnerPendingCostList/)
    assert.match(read(authorizedPage), /\.filter\(item => !(?:item\.ownerConfirmationRequired|isOwnerPending\(item\))/)
  })
}

test('PC 审核依据服务端状态与事项 105 辅助函数，不把旧比例当成已退回', () => {
  const permissions = new Set(['hosting.owner_car.review'])
  const path = admin + 'pages/HostingOwnerCarReviewPage.vue'
  const legacyRow = { status: 'verified', assetStatus: 'pending', revenueSharePercent: 60 }
  const ui = runView(path, 'canReturnLegacy, canReject, getStatusLabel', {
    '@/stores/auth': { useAuthStore: () => ({ permissionSet: permissions }) },
    '../hosting-owner-car-review-page-logic': {
      buildDefaultHostingOwnerCarVerificationDraft: () => ({}),
      canReturnLegacyHostingOwnerCarApplication: row => row === legacyRow
    }
  })
  assert.equal(ui.canReturnLegacy(legacyRow), true)
  assert.equal(ui.getStatusLabel(legacyRow.status), '已核验')
  assert.equal(ui.canReject({ ...legacyRow, status: 'rejected' }), false)
  assert.equal(ui.canReject({ ...legacyRow, assetStatus: 'onboarded' }), false)
  permissions.clear()
  assert.equal(ui.canReject(legacyRow), false)
  assert.match(read(path), /合同分成.*申请分成.*row.revenueSharePercent/)
  assert.match(read(path), /:model-value="verificationDraft\.revenueSharePercent" readonly/)
})

test('PC 和移动授权页过滤待付单，直接调用也无法提交代扣', async () => {
  const marked = { ...pendingItem, id: 'protected', authorized: true }
  const authorized = { id: 'authorized', chargeNo: 'C2', authorized: true, amount: 2, status: 'pending' }
  const calls = []
  let denied = false
  const pc = runView(admin + 'pages/HostingCostChargesPage.vue', 'load, items, pay, error', {
    '@/api/hosting': {
      fetchHostingCostCharges: async () => {
        if (denied) throw new Error('admin action permission required')
        return { items: [marked, authorized] }
      },
      payHostingCostChargeByWallet: async id => calls.push(id)
    }
  }, { window: { confirm: () => true } })
  await pc.load()
  assert.equal(pc.items.value.length, 1)
  await pc.pay(marked)
  assert.equal(calls.length, 0)
  await pc.pay(authorized)
  assert.deepEqual(calls, ['authorized'])
  denied = true
  await pc.load()
  assert.equal(pc.error.value, '需要平台财务收款权限')
  assert.equal(pc.items.value.length, 0)
  const ops = runView(mobile + 'pages/finance/hosting-costs.vue', 'load, rows, collect', {
    '@dcloudio/uni-app': { onShow() {}, onHide() {} },
    '../../utils/api.js': {
      requireSession: () => true,
      getSessionAccountId: () => 'staff',
      request: async (path, options) => {
        if (options?.method === 'POST') calls.push(path)
        return { items: [marked, authorized] }
      }
    }
  }, { uni: { showModal: options => options.success({ confirm: true }) } })
  await ops.load()
  assert.equal(ops.rows.value.length, 1)
  await ops.collect(marked)
  assert.equal(calls.length, 1)
  await ops.collect(authorized)
  assert.match(calls.at(-1), /\/authorized\/pay-wallet$/)
})

test('PC 和移动仅允许新绑定选 30% 或 40%，历史比例只读且不回传', async () => {
  const opsPage = admin + 'pages/HostingOperationsPage.vue'
  const logic = runView(admin + 'hosting-operations-page-logic.ts', '')
  const form = { accountId: 'owner', vehicleId: 'vehicle', sourceType: 'owner_car', plateNumber: '沪A12345' }
  for (const revenueSharePercent of [undefined, 60, 70, 30, 40]) {
    const plan = logic.buildHostingBindingSubmitPlan({ activeBindingId: '', form: { ...form, revenueSharePercent } })
    assert.equal(plan.status, [30, 40].includes(revenueSharePercent) ? 'ready' : 'invalid')
    if (plan.status === 'ready') assert.equal(plan.payload.revenueSharePercent, revenueSharePercent)
  }
  for (const revenueSharePercent of [60, 70]) {
    const edit = logic.buildHostingBindingSubmitPlan({ activeBindingId: '', form: { ...form, id: 'legacy', revenueSharePercent } })
    assert.equal(edit.status, 'ready')
    assert.ok(!('revenueSharePercent' in edit.payload))
  }
  const bindingEditor = read(mobile + 'components/HostingBindingEditor.vue')
  assert.match(read(opsPage), /<span v-if="form.id">.*原合同分成/)
  assert.match(read(opsPage), /placeholder="请选择托管方案"/)
  assert.match(bindingEditor, /<view v-if="binding">.*原合同分成/)
  assert.match(bindingEditor, /!binding && !plans.some\(plan => plan.key === revenueSharePercent\)/)
  assert.match(bindingEditor, /\.\.\.\(!binding \? \{ revenueSharePercent \} : \{\}\)/)
})

test('移动核验显示四种已知维保责任，历史比例与未知比例不进入新签', () => {
  const path = mobile + 'pages/hosting/verify.vue'
  const ui = runView(path, 'maintenanceLabel, hasNewPlan', {
    '@dcloudio/uni-app': { onLoad() {} }
  })
  for (const percent of [30, 60]) assert.equal(ui.maintenanceLabel(percent), '叨叨房车承担维保')
  for (const percent of [40, 70]) assert.equal(ui.maintenanceLabel(percent), '车主承担维保')
  assert.equal(ui.maintenanceLabel(50), '维保责任待核查')
  for (const revenueSharePercent of [60, 70, null]) assert.equal(ui.hasNewPlan({ revenueSharePercent }), false)
  assert.match(read(path), /maintenanceLabel\(task\.revenueSharePercent\)/)
})
