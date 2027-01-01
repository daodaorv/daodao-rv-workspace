import { salesPermissions } from '../utils/sales-access.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { deflateSync, inflateSync } from 'node:zlib'
import { parse } from '@vue/compiler-sfc'
import { newOperationRequestId } from '../utils/operation-request-id.mjs'

function pageScript(path, flags = {}) {
  const filename = new URL('../pages/' + path + '.vue', import.meta.url)
  const { descriptor } = parse(readFileSync(filename, 'utf8'))
  return descriptor.scriptSetup.content.replace(/^import .*$/gm, '').replaceAll('import.meta.env', '(' + JSON.stringify(flags) + ')')
}

const cooperationTestFlags = {
  VITE_COOPERATION_MANAGEMENT_ENABLED: 'true',
  VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true'
}

test('合作商新版门户按所选收车项目提交并读取本组织服务单', async () => {
  const calls=[]
  const ctx=createContext({
    ref:value=>({value}),computed:get=>({get value(){return get()}}),newOperationRequestId:()=> 'handoff-mobile-request',
    requestPartnerHandoff:async(path,token,options={})=>{
      calls.push({path,token,options})
      if(path==='/login')return {accessToken:'portal-token',partnerName:'合作商'}
      if(path==='/order-options')return {stores:[{id:'s',name:'门店'}],projects:[{code:'return',version:2,trigger:'return'}]}
      return {items:[],hasMore:false}
    }
  })
  const run=source=>runInContext(source,ctx)
  run(pageScript('cooperation/handoff',{VITE_HANDOFF_SERVICES_ENABLED:'true'}))
  run("phone.value='12900000000'; password.value='Passw0rd!'")
  await run('login()')
  assert.equal(run('error.value'), '请输入有效手机号和密码')
  assert.deepEqual(calls, [])
  run("phone.value='13900000000'")
  await run('login()');await run('start()')
  run("form.value={externalOrderNo:'LC01',vehiclePlate:'测A1'}; toggle(projects.value[0]); dates.value.plannedReturnAt='2027-01-01'; times.value.plannedReturnAt='08:00'")
  await run('submit()')
  const created=calls.find(call=>call.options.method==='POST' && call.path==='/orders')
  assert.equal(created.token,'portal-token')
  assert.deepEqual(JSON.parse(JSON.stringify(created.options.data)),{
    requestKey:'handoff-mobile-request',externalOrderNo:'LC01',vehiclePlate:'测A1',plannedReturnAt:'2027-01-01T08:00:00+08:00',lines:[{code:'return',version:2,storeId:'s'}]
  })
  assert.equal(calls.at(-1).path,'/orders')
})

test('员工代录仅还车单校验临时付款方，网络失败后以相同请求重试', async () => {
  const posts=[], events=[]
  const ctx=createContext({ref:value=>({value}),computed:get=>({get value(){return get()}}),
    defineEmits:()=>event=>events.push(event), uni:{showToast(){}}, newOperationRequestId:()=>'staff-retry',
    request:async(path, options)=>{
      if(path==='/ops/v1/handoff-services/order-options')return {partners:[],stores:[{id:'s'}],projects:[{code:'r',version:2,trigger:'return'}]}
      assert.equal(path,'/ops/v1/handoff-services/orders'); posts.push(JSON.parse(JSON.stringify(options)))
      if(posts.length===1)throw new Error('网络异常')
    }})
  const run=code=>runInContext(code,ctx)
  run(pageScript('value-fees/StaffExternalOrderForm')); await run('start()')
  run("toggle(projects.value[0]);form.value={vehiclePlate:'测A1',externalOrderNo:'X1'};name.value='临时委托方';dates.value.plannedReturnAt='2027-01-01';times.value.plannedReturnAt='08:00'")
  await run('submit()'); assert.equal(posts.length,0); assert.match(run('error.value'),/联系方式/)
  run("contact.value='测试联系方式'"); await run('submit()'); assert.equal(run('creating.value'),true)
  await run('submit()'); assert.deepEqual(posts[0],posts[1]); assert.deepEqual(posts[1],{method:'POST',data:{payer:{type:'temporary',name:'临时委托方',contact:'测试联系方式'},vehiclePlate:'测A1',externalOrderNo:'X1',plannedReturnAt:'2027-01-01T08:00:00+08:00',requestKey:'staff-retry',lines:[{code:'r',version:2,storeId:'s'}]}})
  assert.deepEqual(events,['created'])
})

test('静态停放旧链接按当前工作身份决定是否请求托管任务', async () => {
  const identity = { value: null }, urls = []
  let show
  const ctx = createContext({ ref: value => ({ value }), onShow: cb => { show = cb },
    requireSession: () => true, request: async url => { urls.push(url); return [] } })
  const identityScript = readFileSync(new URL('../utils/staff-identity.js', import.meta.url), 'utf8')
  runInContext(identityScript.replace(/^import .*$/gm, '').replaceAll('export function', 'function'), ctx)
  ctx.useStaffIdentity = () => ({ identity, loadIdentity: async () => Boolean(identity.value) })
  runInContext(pageScript('hosting/static-parking'), ctx)
  for (const [profile, expected] of [[null, 0], [{ hasStore: true, permissions: [] }, 0],
    [{ hasStore: false, permissions: ['hosting.parking.intake'] }, 0],
    [{ hasStore: true, permissions: ['hosting.parking.intake'] }, 1],
    [{ isPlatform: true, permissions: ['hosting.parking.intake'] }, 1]]) {
    identity.value = profile
    urls.length = 0
    await show()
    assert.deepEqual(urls, expected ? ['/ops/v1/hosting/static-parking/workbench'] : [])
  }
})

test('还车照片对照通过本任务的基准入口读取同机位交车照片，保留各自的预览', async () => {
  const filename = new URL('../components/AcceptanceV2Fields.vue', import.meta.url)
  const script = parse(readFileSync(filename, 'utf8')).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const path = '/ops/v1/tasks/return-1/acceptance'
  const urls = []
  let renderPhotos
  const ctx = createContext({
    defineProps: () => ({ path, content: { photos: [{ assetId: 'after', position: 'front' }] },
      payload: { baseline: { content: { photos: [{ assetId: 'before', position: 'front' }], damages: [] } } } }),
    defineEmits: () => () => {}, ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
    getCurrentInstance() {}, getSessionAccountId: () => 'staff', onBeforeUnmount() {}, watch: (_, cb) => { renderPhotos = cb },
    downloadPhoto: async url => { urls.push(url); return 'local:' + url }
  })
  runInContext(script + '\nstep.value = 3', ctx)
  await renderPhotos()
  assert.deepEqual(urls.sort(), [path + '/baseline/photos/before', path + '/photos/after'])
  assert.equal(runInContext("images.value['base:before']", ctx), 'local:' + path + '/baseline/photos/before')
  assert.equal(runInContext('images.value.after', ctx), 'local:' + path + '/photos/after')
})

test('微信验收组件的三个页面入口使用原名 taskId 传递对应任务编号', () => {
  for (const [page, expression] of Object.entries({
    'orders/handoff': 'handoff.taskId',
    'cooperation/onsite': 'task.id',
    'vehicles/acceptance': 'openedTask'
  })) {
    const source = readFileSync(new URL(`../pages/${page}.vue`, import.meta.url), 'utf8')
    const tag = parse(source).descriptor.template.content.match(/<VehicleAcceptanceDraft\b[^>]*>/)?.[0]
    assert.ok(tag?.includes(`:taskId="${expression}"`), `${page} 缺少微信端任务编号绑定`)
  }
})

test('合作现场下页和刷新失败均保留列表和页码', async () => {
  let fail = false, show
  const calls = []
  const ctx = createContext({ ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }), onLoad() {}, onShow: fn => { show = fn }, onUnload() {},
    requireSession: () => true, getSessionAccountId: () => 'staff-a', request: async (_, { data }) => {
      calls.push(data.page)
      if (fail) throw new Error('测试读取失败')
      return { items: [{ id: `service-${data.page}` }], page: data.page, pageSize: 1, total: 3 }
    } })
  const run = code => runInContext(code, ctx)
  run(pageScript('cooperation/onsite', cooperationTestFlags)); await show(); await run('list(2)'); fail = true
  await run('list(1)'); await run('list(page.value + 1)')
  assert.equal(run('page.value'), 2)
  assert.equal(run('items.value.length'), 2)
  assert.equal(run('error.value'), '测试读取失败')
  fail = false; await run('list(page.value + 1)')
  assert.equal(run('items.value.length'), 3)
  assert.deepEqual(calls, [1, 2, 1, 3, 3])
})

test('合作现场重复确认仅打开一个弹窗，失败重试沿用原员工请求编号', async () => {
  let signedIn = 'a', show
  const actions = [], prompts = [], storage = new Map()
  const item = { id: 'rental1', version: 2, serviceMode: 'handover_pair', status: 'confirmed', tasks: [] }
  const ctx = createContext({ ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }), onLoad() {}, onShow: fn => { show = fn }, onUnload() {}, item,
    newOperationRequestId,
    requireSession: () => true, getSessionAccountId: () => signedIn,
    uni: { showModal: options => prompts.push(options), getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key) },
    request: async (_, opts) => {
      if (!opts) return item
      if (opts.method !== 'POST') return { items: [item], page: 1, pageSize: 20, total: 1 }
      actions.push(opts.data)
      if (actions.length === 1) throw new Error('断网')
      return { ...item, version: 3, status: 'in_progress' }
    } })
  const run = code => runInContext(code, ctx)
  run(pageScript('cooperation/onsite', cooperationTestFlags)); await show()
  const first = run("submit(item, 'pickup')"); await run("submit(item, 'pickup')")
  assert.equal(prompts.length, 1)
  prompts[0].success({ confirm: true }); await first
  const retry = run("submit(item, 'pickup')"); prompts[1].success({ confirm: true }); await retry
  assert.equal(actions[1].requestId, actions[0].requestId)
  assert.equal(actions[1].confirmedOnSite, true)
  assert.equal(storage.size, 0)
  const switched = run("submit(item, 'pickup')"); signedIn = 'b'; await show()
  prompts[2].success({ confirm: true }); await switched
  assert.equal(actions.length, 2)
})

test('企业平台主单区分零分与缺失的保证金金额', () => {
  const ctx = createContext({ ref: value => ({ value }), computed: fn => fn, onLoad() {}, onShow() {}, onUnload() {} })
  runInContext(pageScript('enterprise-orders/platform'), ctx)
  for (const [input, label] of [['0', '¥0.00'], ['108', '¥1.08'], ['null', '待核查'], ['undefined', '待核查']]) {
    assert.equal(runInContext(`money(${input})`, ctx), label)
  }
})

test('托管钱包入账必须有可结算快照且由原员工确认，成功后重新核对', async () => {
  for (const scenario of ['blocked','cancel','switch','unload','confirm']) {
    let actor = 'a', modal, unload, reads = 0, writes = 0
    const ctx = createContext({ ref: value => ({value}), onLoad() {}, onShow() {}, onUnload(fn) { unload = fn }, requireSession: () => true,
      getSessionAccountId: () => actor, uni: { showModal(o) { modal = o }, showToast() {} },
      request: async (url, opts) => { if (opts?.method === 'POST') { writes++; return {} }; reads++; return { posted: {amount: 35} } } })
    const run = expression => runInContext(expression, ctx)
    run(pageScript('hosting/operations')); run("settlementReview.value={actor:'a',id:'o',orderNo:'EM1',ownerName:'车主甲',canSettle:true,ownerShareAmount:35,blockers:[]}")
    if (scenario === 'blocked') run("settlementReview.value.blockers=['无合同依据']")
    const action = run('postIncome()')
    if (scenario !== 'blocked') {
      assert.match(modal.content, /EM1.*车主甲.*35.00/)
      if (scenario === 'switch') actor = 'b'
      if (scenario === 'unload') unload()
      modal.success({ confirm: scenario !== 'cancel' })
    } else assert.equal(modal, undefined)
    await action; assert.equal(writes, Number(scenario === 'confirm')); assert.equal(reads, writes)
  }
})

test('平台主单组合筛选后翻页、查看详情并返回仍沿用已提交条件', async () => {
  const queries = []
  const ctx = createContext({ ref: value => ({ value }), computed: fn => fn, onLoad() {}, onShow() {}, onUnload() {},
    enterpriseMasterStatusOptions: [{value: ''}, {value: 'quoted'}], getSessionAccountId: () => 'platform', requireSession: () => true,
    request: async (_, options) => {
      if (!options) return { id: 'EM1' }
      queries.push({ ...options.data }); return { items: [{id: 'EM1'}], total: 2, page: options.data.page }
    } })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('enterprise-orders/platform')); run("keyword.value=' EM '")
  await run('filterStatus({detail:{value:1}})'); run("keyword.value='尚未提交'"); await run('load(2)')
  await run("openDetail('EM1')"); await run('showList()'); await run('resetSearch()')
  assert.deepEqual(queries, [...[1, 2, 1].map(page => ({ keyword: 'EM', status: 'quoted', page, pageSize: 20 })), { keyword: '', page: 1, pageSize: 20 }])
})

test('员工撤权或切换后丢弃迟到的订单、联系方式、报价和确认', async () => {
  let account = 'employee-a'
  let show
  let confirm
  let phoneCalls = 0
  const pending = []
  const ctx = createContext({
    ref: value => ({ value }),
    onLoad: callback => callback({ id: 'order-1' }), onShow: callback => { show = callback }, onUnload() {},
    requireSession: () => true, getSessionAccountId: () => account,
    request: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    uni: { makePhoneCall() { phoneCalls++ }, showModal(options) { confirm = options.success } },
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('orders/detail'))
  const order = { id: 'order-1', vehicle: { id: 'car-1' }, canRegisterVehiclePlate: true, canCallCustomer: true, canReviewInventory: true }
  const first = show()
  pending.shift().resolve(order)
  await first
  run("plateDraft.value = '草稿'")
  const same = show()
  pending.shift().resolve(order)
  await same
  assert.equal(run('plateDraft.value'), '草稿')
  const call = run('callCustomer()')
  const phone = pending.shift()
  run("selectedVehicle.value = { id: 'car-2' }")
  const quote = run('quoteVehicle()')
  const price = pending.shift()
  const action = run("reviewInventory('approve')")
  const older = show()
  const olderResponse = pending.shift()
  const revoked = show()
  pending.shift().reject(new Error('无权限'))
  await revoked
  assert.equal(run('order.value'), null)
  account = 'employee-b'
  const changed = show()
  assert.equal(run('plateDraft.value'), '')
  pending.shift().reject(new Error('不属于本店'))
  await changed
  phone.resolve({ phone: 'test-phone' })
  price.resolve({ quoteVersion: 'outdated' })
  olderResponse.resolve(order)
  confirm({ confirm: true })
  await Promise.all([call, quote, older, action])
  assert.equal(phoneCalls, 0)
  assert.equal(run('quote.value'), null)
  assert.equal(run('order.value'), null)
  assert.equal(run('error.value'), '不属于本店')
  assert.equal(pending.length, 0)
})

for (const [path, field] of [['orders/index', 'orders'], ['workbench/notifications', 'items']]) {
  test(`${path} 翻页网络失败保留数据，撤权后清空并从首页重试`, async () => {
    let failure
    const ctx = createContext({
      ref: value => ({ value }), onShow() {}, requireSession: () => true,
      rentalLifecycleStatuses: [], rentalLifecycleLabels: {},
      useStaffIdentity: () => ({ identity: { value: null } }),
      request: async () => {
        if (failure) throw failure
        return { [field]: [{ id: 'one' }], pagination: { total: 21, current: 1, pages: 2 } }
      },
    })
    const run = expression => runInContext(expression, ctx)
    run(pageScript(path))
    await run('load(1)')
    failure = new Error('网络失败')
    await run('load(2)')
    assert.equal(run(`${field}.value.length`), 1)
    assert.equal(run('failedPage.value'), 2)
    failure.statusCode = 403
    await run('load(2)')
    assert.equal(run(`${field}.value.length`), 0)
    assert.equal(run('failedPage.value'), 1)
  })
}

test('工作台在权限拒绝后清空待办、汇总及通知', async () => {
  let denied = false
  const ctx = createContext({
    ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }),
    onShow() {}, requireSession: () => true, useStaffIdentity: () => ({}),
    request: async path => {
      if (denied) throw Object.assign(new Error('当前账号没有操作权限'), { statusCode: 403 })
      return path.endsWith('tasks')
        ? { tasks: [{ id: 'task-1' }], pagination: { pages: 2 } }
        : { rentalSummary: { pending: 1 }, notifications: [{ id: 'notice-1' }] }
    },
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('workbench/index'))
  await run('Promise.all([load(), loadTasks(1)])')
  assert.equal(run('summary.value.pending'), 1)
  assert.equal(run('notifications.value.length'), 1)
  assert.equal(run('tasks.value.length'), 1)
  denied = true
  await run('Promise.all([load(), loadTasks(2)])')
  assert.equal(run('summary.value'), null)
  assert.equal(run('notifications.value.length'), 0)
  assert.equal(run('tasks.value.length'), 0)
  assert.equal(run('failedPage.value'), 1)
})

test('异常查询组合条件在翻页时保留，续租列表和下一位员工不继承条件', async () => {
  let show
  let actor = 'employee-a'
  const calls = []
  const urls = []
  const ctx = createContext({
    ref: value => ({ value }), computed: read => ({ get value() { return read() } }),
    incidentTypes: { damage: '车损' }, incidentStatuses: { submitted: '已提交' },
    useStaffIdentity: () => ({}), onShow: callback => { show = callback },
    requireSession: () => true, getSessionAccountId: () => actor,
    uni: { navigateTo: ({ url }) => urls.push(url) },
    request: async (path, { data }) => {
      calls.push({ path, ...data })
      return { incidents: [], renewals: [], pagination: { current: data.page, pages: 2 } }
    },
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('orders/aftersale'))
  await show()
  run("sectionIndex.value = statusIndex.value = typeIndex.value = 1; orderId.value = ' order-1 '; reportNo.value = ' report-1 '")
  await run('searchIncidents()')
  const search = calls.at(-1)
  assert.deepEqual(search, { path: '/ops/v1/orders/incidents', page: 1, pageSize: 20, status: 'submitted', reportType: 'damage', orderId: 'order-1', reportNo: 'report-1' })
  run("reportNo.value = '未提交'")
  await run('load(2)')
  assert.deepEqual(calls.at(-1), { ...search, page: 2 })
  run("openOrder({ orderId: 'order-1', id: 'incident-2' })")
  run('changeSection({detail: {value: 0}})')
  run("openOrder({ orderId: 'order-1', id: 'renewal-1' })")
  assert.deepEqual(urls, ['/pages/orders/detail?id=order-1&incidentId=incident-2', '/pages/orders/detail?id=order-1'])
  assert.equal(calls.at(-1).path, '/ops/v1/orders/renewals')
  assert.equal('reportNo' in calls.at(-1), false)
  actor = 'employee-b'
  await show()
  assert.equal(run('reportNo.value'), '')
  assert.equal(run('applied.value.orderId'), undefined)
})

test('从异常列表打开订单时只定位该订单中存在的目标异常', async () => {
  let show
  let incidents = [{ id: 'other' }, { id: 'incident-2' }]
  const selectors = []
  const ctx = createContext({
    ref: value => ({ value }), nextTick: async () => {},
    onLoad: callback => callback({ id: 'order-1', incidentId: 'incident-2' }),
    onShow: callback => { show = callback }, onUnload() {},
    requireSession: () => true, getSessionAccountId: () => 'employee-a',
    request: async () => ({ vehicle: { id: 'car-1' }, incidentReports: incidents }),
    uni: { pageScrollTo: ({ selector }) => selectors.push(selector) },
  })
  runInContext(pageScript('orders/detail'), ctx)
  await show()
  incidents = [{ id: 'other' }]
  await show()
  assert.deepEqual(selectors, ['#incident-incident-2'])
})

test('企业主单撤权清除已有金额，切换账号后迟到的详情不能恢复', async () => {
  let account = 'staff-a'
  let show
  const pending = []
  const ctx = createContext({
    ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }),
    onLoad: callback => callback({}), onShow: callback => { show = callback }, onUnload() {},
    getSessionAccountId: () => account, requireSession: () => true,
    request: path => new Promise((resolve, reject) => pending.push({ path, resolve, reject })),
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('enterprise-orders/platform'))
  const list = show()
  pending.shift().resolve({ items: [{ id: 'master-a', paidAmount: 900 }], total: 21, page: 1 })
  await list
  const more = run('load(2)')
  pending.shift().reject(Object.assign(new Error('权限已撤销'), { statusCode: 403 }))
  await more
  assert.equal(run('items.value.length'), 0)
  const detail = run("openDetail('master-a')")
  const stale = pending.shift()
  account = 'staff-b'
  const switched = show()
  const current = pending.shift()
  assert.equal(current.path, '/ops/v1/enterprise-bookings/master-orders')
  current.resolve({ items: [], total: 0, page: 1 })
  await switched
  stale.resolve({ masterOrderNo: '前一员工的主单' })
  await detail
  assert.equal(run('detail.value'), null)
  assert.equal(run('detailId.value'), '')
})

test('工单相机返回时员工已切换，不上传上一位员工的照片；撤权清空凭证', async () => {
  let account = 'staff-a', show, unload, choose, deny = false, uploads = 0
  const ctx = createContext({ ref: value => ({ value }), onLoad: cb => cb({}), onShow: cb => { show = cb }, onUnload: cb => { unload = cb },
    requireSession: () => true, getSessionAccountId: () => account,
    request: async () => {
      if (deny) throw Object.assign(new Error('未授权'), { statusCode: 403 })
      return { items: [{ id: account }], total: 1, page: 1 }
    }, uploadPhoto: async () => { uploads++; return { id: 'photo' } },
    uni: { chooseImage: options => { choose = options.success } },
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('service-work-orders/index'))
  await show()
  const pending = run('capture(items.value[0])')
  account = 'staff-b'
  await show()
  choose({ tempFilePaths: ['prior-staff.jpg'] })
  await pending
  assert.equal(uploads, 0)
  assert.equal(run('items.value[0].id'), 'staff-b')
  const leaving = run('capture(items.value[0])')
  unload()
  choose({ tempFilePaths: ['closed-page.jpg'] })
  await leaving
  assert.equal(uploads, 0)
  await show()
  run("evidence.value['staff-b'] = ['private-photo']")
  deny = true
  await show()
  assert.equal(run('items.value.length + Object.keys(evidence.value).length'), 0)
  assert.equal(run('busy.value'), false)
})

test('企业需求转单弹窗不跨账号办理，同账号撤权后清空审核草稿', async () => {
  let account = 'a', show, confirm, denied = false, conversions = 0
  const ctx = createContext({ ref: value => ({ value }), computed: fn => ({ get value() { return fn() } }),
    onShow: cb => { show = cb }, onUnload() {}, getSessionAccountId: () => account, requireSession: () => true,
    request: async path => {
      if (path.endsWith('/convert')) conversions++
      if (denied) throw Object.assign(new Error('权限已撤回'), { statusCode: 403 })
      return { requests: [{ id: account, status: 'approved', companyName: account }], pagination: { current: 1, pages: 1 } }
    }, uni: { showModal: opts => { confirm = opts.success }, navigateTo() { throw Error('不应跳转') } },
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('enterprise-orders/bookings'))
  await show()
  const action = run('convert(rows.value[0])')
  account = 'b'
  await show()
  confirm({ confirm: true })
  await action
  assert.equal(conversions, 0)
  assert.equal(run('rows.value[0].companyName'), 'b')
  run('editDraft(rows.value[0])')
  assert.equal(run('draft.value.row.id'), 'b')
  denied = true
  await show()
  assert.equal(run('draft.value'), null)
  assert.equal(run('rows.value.length'), 0)
})

test('工单调度旧验收确认和迟到的私有凭证不跨账号执行', async () => {
  let account = 'a', show, confirm, imageReady, posts = 0, previews = 0
  const ctx = createContext({ ref: value => ({ value }), onShow: cb => { show = cb }, onUnload() {},
    useStaffIdentity: () => ({ identity: { value: null } }), getSessionAccountId: () => account, requireSession: () => true,
    request: async (path, options) => {
      if (options?.method === 'POST') posts++
      return path.endsWith('/timeline') ? { workOrder: { id: account, workOrderNo: account }, events: [] } : { items: [{ id: account }], total: 1, page: 1 }
    }, downloadPhoto: async () => 'local-private-image',
    uni: { showModal: opts => { confirm = opts.success }, getImageInfo: opts => { imageReady = opts.success }, previewImage: () => previews++ },
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('service-work-orders/manage'))
  await show(); await run('open(rows.value[0])')
  const oldDecision = run("decide('approve')")
  account = 'b'; await show(); confirm({ confirm: true }); await oldDecision
  assert.equal(posts, 0)
  await run('open(rows.value[0])')
  const image = run("preview('proof-b')")
  await new Promise(resolve => setImmediate(resolve))
  account = 'c'; await show(); imageReady(); await image
  assert.equal(previews, 0)
  assert.equal(run('detail.value'), null)
  assert.equal(run('rows.value[0].id'), 'c')
})

test('退款复核换人后不继承待确认单或流水号，翻页保持已提交筛选', async () => {
  let account = 'a', show, resolvePermissions, writes = 0
  const queries = []
  const ctx = createContext({ ref: value => ({ value }), nextTick: () => {}, onShow: cb => { show = cb }, onUnload() {},
    requireSession: () => true, getSessionAccountId: () => account,
    request: async (url, options) => {
      if (url.endsWith('/capabilities')) return account === 'a' ? { canView: true, canReview: true, confirmationText: { approve: '确认审核' } } : new Promise(resolve => { resolvePermissions = resolve })
      if (options.method) { writes++; return {} }
      queries.push(options.data.orderNo)
      return { refunds: [{ id: 'r', refundNo: 'test', amount: 1, status: 'pending', paymentMethod: 'bank_transfer' }], pagination: { current: options.data.page, pages: 2 } }
    },
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('finance/refunds')); await show()
  for (const [provider, status, visible] of [['wechat', 'failed', true], ['alipay', 'processing', true], ['bank_transfer', 'processing', false], ['wechat', 'approved', false], ['alipay', 'succeeded', false]]) {
    assert.equal(run(`canQueryChannel({ id: 'r', provider: '${provider}', status: '${status}' })`), visible)
  }
  run("orderNo.value = '已提交'"); await run('loadList(1, true)')
  run("orderNo.value = '未提交'"); await run('loadList(2)'); await run('loadList(1)')
  assert.deepEqual(queries, ['', '已提交', '已提交', '已提交'])
  run("prepareReview(refunds.value[0], 'approve'); confirmText.value = '确认审核'; bankReference.value = '原员工流水号'")
  account = 'b'; await run('submit()'); assert.equal(writes, 0)
  const pending = show()
  assert.equal(run('confirmation.value'), null); assert.equal(run('refunds.value.length'), 0)
  assert.equal(run('bankReference.value'), ''); assert.equal(run('capabilities.value'), null)
  resolvePermissions({ canView: false, canCreate: false, canReview: false }); await pending
  assert.equal(run('error.value'), '当前账号没有平台退款权限')
})

test('微信平台退款先核对原支付单，分项金额须与总额相符', async () => {
  let show
  const submitted = []
  const ctx = createContext({ ref: value => ({ value }), nextTick() {}, onShow: callback => { show = callback }, onUnload() {},
    requireSession: () => true, getSessionAccountId: () => 'finance', uni: { showToast() {} },
    request: async (url, options) => {
      if (url.endsWith('/capabilities')) return { canCreate: true, confirmationText: { create: '确认创建退款单' } }
      if (url.endsWith('/preview')) return { paymentNo: options.data.paymentNo, remainingCents: 1235, feeItems: [{ id: 'store', feeType: 'service', name: '门店服务费', remainingCents: 1235, excludeFromCommission: true }] }
      submitted.push(JSON.parse(JSON.stringify(options.data)))
      return {}
    } })
  const run = code => runInContext(code, ctx)
  run(pageScript('finance/refunds')); await show()
  run("paymentNo.value = 'PM-1'; amount.value = '12.35'; reason.value = '门店服务未使用'; createRefund()")
  assert.equal(run('error.value'), '请先核对原支付单')
  await run('loadRefundPreview()'); run("preview.value.feeItems[0].refundAmount = '12.30'; createRefund()")
  assert.equal(run('error.value'), '收费项退款合计必须等于退款金额')
  run("preview.value.feeItems[0].refundAmount = '12.35'; createRefund(); confirmText.value = '确认创建退款单'")
  await run('submit()')
  assert.deepEqual(submitted, [{ paymentNo: 'PM-1', amount: 12.35, reason: '门店服务未使用', secondConfirmText: '确认创建退款单',
    feeItems: [{ id: 'store', name: '门店服务费', feeType: 'service', amountCents: 1235, excludeFromCommission: true }] }])
})

function salesContext(ctx, permissions = ['sales_orders.manage'], headquarters = true) {
  ctx.salesPermissions = salesPermissions
  ctx.useStaffIdentity = () => ({
    identity: { get value() { return { accountId: ctx.getSessionAccountId(), salesHeadquarters: headquarters, permissions } } },
    identityError: { value: '' }, loadIdentity: async () => true,
  })
}

test('商城销售业务线与订单号、状态组合，翻页保留，新建后定位新单', async () => {
  const queries = []
  let denied = false
  const ctx = createContext({ ref: value => ({ value }), onShow() {}, onUnload() {}, requireSession: () => true, getSessionAccountId: () => 'employee',
    uni: { showToast() {} }, request: async (_, { data }) => {
      if (denied) throw Object.assign(new Error('没有权限'), { statusCode: 403 })
      queries.push({ ...data }); return { items: [], total: 30, page: data.page }
    } })
  const run = expression => runInContext(expression, ctx)
  salesContext(ctx)
  run(pageScript('mall/sales'))
  run('access.value = salesPermissions(identity.value)')
  run("keyword.value=' SO '; statusFilter.value='paid'")
  await run('setBusiness({ detail: { value: 3 } })')
  await run('load(2)')
  assert.deepEqual(queries, [1, 2].map(page => ({ page, pageSize: 20, keyword: 'SO', status: 'paid', businessType: 'consignment_sale' })))
  run("setup.value=''")
  await run("setupSaved({ id: 'new', orderNo: 'SO2' })")
  assert.deepEqual(queries.at(-1), { page: 1, pageSize: 20, keyword: 'SO2' })
  assert.equal(run('access.value.read'), true)
  denied = true
  await run('load(1)')
  assert.equal(run('access.value.read'), false)
  assert.equal(run('setup.value'), null)
})
test('建单及关联实车的迟到结果不带入其他员工、订单或退出后的页面', async () => {
  for (const orderId of ['', 'preorder']) for (const change of ['employee', 'order', 'unmount', 'none']) {
    let actor = 'staff1', resolve, unmount, writes = 0
    const props = { orderId, access: { manage: true } }, events = []
    const ctx = createContext({ ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
      defineProps: () => props, defineEmits: () => (...args) => events.push(args), onBeforeUnmount: fn => { unmount = fn },
      getSessionAccountId: () => actor, request: () => { writes++; return new Promise(done => { resolve = done }) } })
    const run = expression => runInContext(expression, ctx)
    run(pageScript('../components/SalesOrderSetup'))
    run("selected.value={id:'car'}; buyer.value={id:'customer'}; amount.value='150'; reason.value='预售交付'")
    const pending = run('submit()')
    if (change === 'employee') actor = 'staff2'
    if (change === 'order') props.orderId = 'other'
    if (change === 'unmount') unmount()
    resolve({ id: 'saved' }); await pending
    assert.equal(events.length, change === 'none' ? 1 : 0)
    if (change !== 'none') { await run('submit()'); assert.equal(writes, 1) }
  }
})

test('寄售结算付款凭证绑定原员工与版本，确认后提交原凭证编号', async () => {
  for (const change of ['account', 'unmount', 'version', 'after-confirm', 'none']) {
    let actor = 'a', choose, confirm, unmount, uploads = 0
    const posted = []
    const props = { mandate: { id: 'mandate-1', settlement: { version: 1, status: 'approved', ownerCents: 85000, reviewedById: 'a' } }, permissions: ['mall.settlements.payment-record'] }
    const ctx = createContext({ ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
      defineProps: () => props, defineEmits: () => () => {}, getSessionAccountId: () => actor, onBeforeUnmount: fn => { unmount = fn },
      uploadPhoto: async () => { uploads++; return { id: 'asset-payment' } }, request: async (_, options) => posted.push(options.data),
      uni: { chooseImage: options => { choose = options }, showModal: options => { confirm = options }, showToast() {} } })
    const run = code => runInContext(code, ctx)
    run(pageScript('../components/MallSettlementActions')); run("begin('payment')")
    assert.equal(run('mode.value'), '')
    props.mandate.settlement.reviewedById = 'reviewer'
    run("begin('payment'); reference.value = 'PAY-1'; reason.value = '核对寄售付款'")
    const selected = run('upload()')
    if (change === 'account') actor = 'b'
    if (change === 'unmount') unmount()
    if (change === 'version') props.mandate.settlement.version++
    choose.success({ tempFilePaths: ['proof.png'] }); await selected
    if (change === 'after-confirm' || change === 'none') {
      const pending = run('save()')
      if (change === 'after-confirm') actor = 'b'
      confirm.success({ confirm: true }); await pending
    }
    assert.equal(uploads, Number(change === 'after-confirm' || change === 'none'))
    assert.equal(posted.length, Number(change === 'none'))
    if (posted.length) assert.equal(posted[0].paymentProofAssetId, 'asset-payment')
  }
})

test('寄售签署凭证选择结束后已切换委托时不上传文件', async () => {
  let choose, uploads = 0
  const props = { mandate: { id: 'old', status: 'pending_authorization' }, permissions: ['mall.consignments.review'] }
  const ctx = createContext({ ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
    defineProps: () => props, defineEmits: () => () => {}, getSessionAccountId: () => 'reviewer', onBeforeUnmount() {},
    uploadPhoto: async () => { uploads++; return { id: 'asset-authorization' } }, wx: { chooseMessageFile: options => { choose = options } } })
  const run = code => runInContext(code, ctx)
  run(pageScript('../components/MallMandateActions')); run("begin('paper')")
  const pending = run('upload()'); props.mandate.id = 'new'
  choose.success({ tempFiles: [{ path: 'contract.pdf' }] }); await pending
  assert.equal(uploads, 0)
})

test('销售收退款确认不跨员工、订单或已退出的详情', async () => {
  for (const change of ['account', 'unmount', 'order', 'none']) {
    let actor = 'a', confirm, unmount
    const posts = []
    const props = { access: { refund: true }, order: { id: 's1', orderNo: 'S1', status: 'pending_payment', totalAmountCents: 3000, paidAmountCents: 1000, refundedAmountCents: 0 } }
    const ctx = createContext({ ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
      defineProps: () => props, defineEmits: () => () => {}, onMounted() {}, onBeforeUnmount(fn) { unmount = fn },
      getSessionAccountId: () => actor, uni: { showToast() {}, showModal(options) { confirm = options.success } },
      request: async (url, options) => { if (options.method === 'POST') posts.push(url); return { items: [] } } })
    const run = expression => runInContext(expression, ctx)
    run(pageScript('../components/SalesOrderReceipts'))
    run("begin('refund'); reference.value='ref-001'; amount.value='2.50'")
    const pending = run('submit()')
    if (change === 'account') actor = 'b'
    if (change === 'unmount') unmount()
    if (change === 'order') props.order.id = 's2'
    confirm({ confirm: true })
    await pending
    assert.deepEqual(posts, change === 'none' ? ['/ops/v1/sales-orders/s1/refund'] : [])
  }
})
test('微信过户文件选择只上传至原员工仍打开的销售订单', async () => {
  for (const change of ['account', 'unmount', 'none']) {
    let actor = 'a', choose, unmount
    const uploads = []
    const ctx = createContext({ ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
      defineProps: () => ({ access: { manage: true }, order: { id: 'car-sale', businessType: 'used_vehicle_sale', status: 'paid' } }), defineEmits: () => () => {}, onBeforeUnmount(fn) { unmount = fn },
      getSessionAccountId: () => actor, wx: { chooseMessageFile(options) { choose = options.success } },
      uploadPhoto: async url => { uploads.push(url); return { id: 'asset-test' } } })
    const run = expression => runInContext(expression, ctx)
    run(pageScript('../components/SalesOrderFulfillment'))
    const pending = run('addFile()')
    if (change === 'account') actor = 'b'
    if (change === 'unmount') unmount()
    choose({ tempFiles: [{ name: '过户单.pdf', path: 'tmp/file', size: 100 }] })
    await pending
    assert.equal(run('assets.value.length'), change === 'none' ? 1 : 0)
    assert.deepEqual(uploads, change === 'none' ? ['/ops/v1/sales-orders/car-sale/transfer-evidence/upload'] : [])
  }
})

test('销售详情回到前台核对同单，保留有效草稿；撤权后清空', async () => {
  let show, denied = false
  const order = { id: 'sale1', updatedAt: 'v1' }
  const ctx = createContext({ ref: value => ({ value }), onShow(fn) { show = fn }, onUnload() {}, requireSession: () => true,
    getSessionAccountId: () => 'staff', request: async url => {
      if (denied) throw new Error('无权访问')
      return url.endsWith('/sale1') ? { ...order } : { items: [order], total: 1, page: 1 }
    } })
  const run = expression => runInContext(expression, ctx)
  salesContext(ctx)
  run(pageScript('mall/sales')); await show(); await run("toggle('sale1')")
  run("choose('cancelled'); reason.value='正在填写的原因'"); await show()
  assert.equal(run('detail.value.id'), 'sale1'); assert.equal(run('reason.value'), '正在填写的原因')
  denied = true; await show()
  assert.equal(run('detail.value'), null); assert.equal(run('items.value.length'), 0); assert.equal(run('reason.value'), '')
})
test('原员工的销售详情迟到不覆盖新员工查询，也不解除其加载状态', async () => {
  let actor = 'platform', show, finishDetail, denyStore
  const ctx = createContext({ ref: value => ({ value }), onShow(fn) { show = fn }, onUnload() {}, requireSession: () => true,
    getSessionAccountId: () => actor, request: async url => {
      if (actor === 'store') return new Promise((_, reject) => { denyStore = reject })
      if (url.endsWith('/sale1')) return new Promise(resolve => { finishDetail = resolve })
      return { items: [{ id: 'sale1' }], total: 1, page: 1 }
    } })
  const run = expression => runInContext(expression, ctx)
  salesContext(ctx)
  run(pageScript('mall/sales')); await show()
  const previous = run("toggle('sale1')")
  actor = 'store'; const active = show()
  finishDetail({ id: 'sale1' }); await previous
  assert.equal(run('detail.value'), null); assert.equal(run('busy.value'), true)
  denyStore(Object.assign(new Error('无权访问'), { statusCode: 403 })); await active
  assert.equal(run('busy.value'), false); assert.equal(run('access.value.read'), false); assert.equal(run('items.value.length'), 0)
})
test('交接验收相机换人不传图，冻结保存期间退出不提交第二步，双击只写一次', async () => {
  let actor = 'a', unmount, choose, finish
  const writes = [], uploads = []
  const ctx = createContext({ ref: value => ({ value }), defineProps: () => ({ taskId: 'handoff-1' }), defineEmits: () => () => {},
    onBeforeUnmount(fn) { unmount = fn }, getSessionAccountId: () => actor,
    uni: { chooseImage(opts) { choose = opts.success } }, uploadAcceptancePhoto: async url => { uploads.push(url); return { id: 'photo' } },
    request: (url, options) => { writes.push([options.method, url]); return new Promise(resolve => { finish = resolve }) } })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('../components/VehicleAcceptanceDraft'))
  run('content.value = { photos: [] }'); const picking = run('uploadPhoto()'); actor = 'b'
  choose({ tempFilePaths: ['local/photo'] }); await picking; assert.deepEqual(uploads, [])
  actor = 'a'; const freezing = run('freeze()'); await run('freeze()'); unmount(); finish({ version: 2 }); await freezing
  assert.deepEqual(writes, [['PUT', '/ops/v1/tasks/handoff-1/acceptance']])
  assert.equal(run('busy.value'), false)
})
test('交接刷新遇断网保留草稿组件所依赖的记录，恢复前禁止办理，撤权清除', async () => {
  let show, failure
  const requests = [], record = { taskId: 't1', taskStatus: 'in_progress', editable: true }
  const ctx = createContext({ ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
    getSessionAccountId: () => 'staff', requireSession: () => true, onLoad(fn) { fn({ id: 't1' }) }, onShow(fn) { show = fn }, onUnload() {},
    request: async (url, opts) => { requests.push(opts?.method ?? 'GET'); if (failure) throw failure; return record } })
  const run = expr => runInContext(expr, ctx)
  run(pageScript('orders/handoff')); await show(); assert.equal(run('verified.value'), true)
  failure = new Error('连接失败'); await show(); assert.equal(run('handoff.value'), record); assert.equal(run('verified.value'), false)
  await run('start()'); assert.deepEqual(requests, ['GET', 'GET'])
  failure = null; await run('load()'); assert.equal(run('verified.value'), true); assert.equal(run('error.value'), '')
  failure = Object.assign(new Error('无权限'), { statusCode: 403 }); await show(); assert.equal(run('handoff.value'), null)
})
test('异常上报：定位和相机迟到不沿用，上传失败重试原异常单及未完成照片', async () => {
  let actor = 'a', locate, choose, failCreate = true, failPhoto = true, navigated = 0
  const calls = [], photos = []
  const make = () => {
    const ctx = createContext({ ref: value => ({ value }), getSessionAccountId: () => actor, requireSession: () => true,
      newOperationRequestId,
      onLoad(fn) { fn({ orderId: 'order-1' }) }, onUnload() {}, onShow() {},
      uni: { getLocation(options) { locate = options.success }, chooseImage(options) { choose = options }, showToast() {}, navigateBack() { navigated++ } },
      request: async (path, options) => {
        calls.push({ path, options })
        if (failCreate) { failCreate = false; throw new Error('响应丢失') }
        return { id: 'incident-1', reportNo: 'TEST-1' }
      },
      uploadPhoto: async (_, path) => { photos.push(path); if (path === 'second' && failPhoto) throw new Error('网络断开'); return { id: 'asset-' + path } } })
    const run = expr => runInContext(expr, ctx); run(pageScript('orders/incident')); return run
  }
  let run = make(); const pending = run('locateAddress()'); run('choosePhoto()'); actor = 'b'
  locate({ latitude: 30, longitude: 120 }); choose.success({ tempFilePaths: ['private'] }); choose.complete(); await pending
  assert.equal(run('expired.value'), true); assert.equal(run('pendingPhotos.value.length'), 0); assert.equal(calls.length, 0)
  run = make(); run("description.value='现场异常'; address.value='手填地址'; pendingPhotos.value=['first','second']"); await run('submit()')
  assert.match(run('error.value'), /重试原异常上报/)
  assert.equal(run('incident.value'), null)
  await run('submit()')
  assert.equal(calls[0].options.data.requestId, calls[1].options.data.requestId)
  assert.equal(run('incident.value.id'), 'incident-1'); assert.equal(run('pendingPhotos.value.length'), 1); assert.equal(navigated, 0)
  failPhoto = false; await run('submit()')
  assert.deepEqual(photos, ['first', 'second', 'second']); assert.equal(navigated, 1)
  assert.deepEqual(calls.map(entry => entry.path), ['/ops/v1/orders/incidents', '/ops/v1/orders/incidents', '/ops/v1/orders/incidents/incident-1/assets'])
  assert.deepEqual([...calls[2].options.data.assetIds], ['asset-first','asset-second'])
})
test('交接步骤导航保留同份草稿且不提交，已冻结记录直接定位签署', async () => {
  const requests = []
  const ctx = createContext({ ref: value => ({ value }), defineProps: () => ({ taskId: 't1' }), defineEmits: () => () => {},
    onBeforeUnmount() {}, getSessionAccountId: () => 'staff', request: async (url, options) => {
      requests.push(options?.method ?? 'GET'); return { taskId: 't1', record: { status: 'awaiting_signatures', version: 2, content: {} }, readiness: [] }
    } })
  const run = expr => runInContext(expr, ctx); run(pageScript('../components/VehicleAcceptanceDraft'))
  run("content.value={mileage:1200,photos:[]}; goStep(1); content.value.photos.push({assetId:'p1'}); goStep(2); goStep(0)")
  assert.equal(run('content.value.mileage'),1200); assert.equal(run('content.value.photos[0].assetId'),'p1')
  run('goStep(-1); goStep(3); busy.value=true; goStep(1)'); assert.equal(run('step.value'),0); assert.deepEqual(requests,[])
  run('busy.value=false'); await run('refresh()'); assert.equal(run('step.value'),2); assert.deepEqual(requests,['GET'])
})

test('订单详情只向当前员工显示可发起的异常协议，确认后使用跟进任务编号发送', async () => {
  const { descriptor } = parse(readFileSync(new URL('../pages/orders/detail.vue', import.meta.url), 'utf8'))
  const calls = []
  let confirm = false
  let failure
  const ctx = createContext({
    ref: value => ({ value }), onLoad() {}, onShow() {}, onUnload() {},
    getSessionAccountId: () => 'staff-a',
    uni: { showModal: options => options.success({ confirm }) },
    request: async (path, options) => {
      calls.push([path, options.method, options.data.send, options.showPermissionAndNotFoundMessages])
      if (failure) throw new Error(failure)
    },
  })
  const run = code => runInContext(code, ctx)
  run(pageScript('orders/detail'))
  run(`accountId = 'staff-a'
    order.value = { status: 'in_use', canManageIncidentResolutions: true }
    const incident = { followUpTaskId: 'task/one', canHandleFollowUpTask: true }
    const decision = { id: 'decision-one', status: 'confirmed', agreementSignedAt: null, hasIssuedTopUp: false }
    incident.resolutions = [decision]
    let reloads = 0
    load = async () => { reloads++ }`)
  assert.match(descriptor.template.content, /v-if="canInitiateIncidentAgreement\(incident, resolution\)"[^>]+@tap="initiateIncidentAgreement\(incident, resolution\)"[^>]*>发起异常协议/)
  assert.equal(run('canInitiateIncidentAgreement(incident, decision)'), true)
  for (const [field, value] of Object.entries({ status: 'draft', agreementSignedAt: 'signed', hasIssuedTopUp: true })) {
    assert.equal(run(`canInitiateIncidentAgreement(incident, { ...decision, ${field}: ${JSON.stringify(value)} })`), false)
  }
  assert.equal(run("canInitiateIncidentAgreement(incident, { ...decision, id: 'older-decision' })"), false)
  assert.equal(run('canInitiateIncidentAgreement({ ...incident, followUpTaskId: null }, decision)'), false)
  assert.equal(run('canInitiateIncidentAgreement({ ...incident, canHandleFollowUpTask: false }, decision)'), false)
  assert.equal(run('order.value.canManageIncidentResolutions = false; canInitiateIncidentAgreement(incident, decision)'), false)
  run('order.value.canManageIncidentResolutions = true')
  await run('initiateIncidentAgreement(incident, decision)')
  assert.deepEqual(calls, [])
  confirm = true
  failure = '当前任务不可发起异常协议'
  await run('initiateIncidentAgreement(incident, decision)')
  assert.equal(run('resolutionError.value'), failure)
  assert.equal(run('reloads'), 0)
  failure = undefined
  await run('initiateIncidentAgreement(incident, decision)')
  assert.deepEqual(calls, Array(2).fill(['/ops/v1/tasks/task%2Fone/incident-agreement', 'POST', true, true]))
  assert.equal(run('reloads'), 1)
})

test('组合单留在执行中，完成交车后保留停车入场办理', async () => {
  const pickup = { id: 'combined', version: 1, status: 'in_progress', serviceMode: 'combined',
    tasks: [{ action: 'cooperation_pickup', status: 'awaiting_signatures' }] }
  const returned = { ...pickup, version: 2, tasks: [{ action: 'cooperation_pickup', status: 'completed' }] }
  let show
  const stages = []
  const ctx = createContext({
    ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }),
    onLoad() {}, onShow(fn) { show = fn }, onUnload() {},
    requireSession: () => true, getSessionAccountId: () => 'staff',
    request: async (_, options) => {
      if (!options) return returned
      stages.push(options.data.stage)
      return { items: [stages.length === 1 ? pickup : returned], page: 1, pageSize: 20, total: 1 }
    }
  })
  const run = code => runInContext(code, ctx)
  run(pageScript('cooperation/onsite', cooperationTestFlags))
  await show()
  await run("changeFilter('in_progress')")
  run("selectedId.value = 'combined'")
  await run("refreshItem('combined')")
  assert.deepEqual(stages, ['pending', 'in_progress'])
  assert.equal(run('selectedId.value'), 'combined')
  assert.equal(run('parkingAction(items.value[0])'), 'entry')
  assert.equal(run('nextAction(items.value[0])'), '')
})

test('合作商申请按库内与库外车辆提交互斥字段，缺处置时不发请求', async () => {
  const calls = []
  const ctx = createContext({
    ref: value => ({ value }), reactive: value => value, computed: getter => ({ get value() { return getter() } }),
    onUnload() {}, newOperationRequestId,
    loginCooperationPartner: async () => ({ token: 'partner-token', options: { stores: [{ id: 'store1', name: '一号店' }] } }),
    requestCooperationApplicationOptions: async (token, query) => {
      assert.equal(token, 'partner-token')
      assert.equal(query.storeId, 'store1')
      return { vehicles: [{ id: 'vehicle1', name: '试用车', licensePlate: '粤A12345' }] }
    },
    requestCooperationApplications: async (token, options) => {
      assert.equal(token, 'partner-token')
      if (options.method === 'POST') {
        calls.push(JSON.parse(JSON.stringify(options.data)))
        if (calls.length === 1) throw new Error('断网')
        return { serviceNo: 'CS1' }
      }
      return { page: 1, pageSize: 20, total: 0, items: [] }
    }
  })
  const run = code => runInContext(code, ctx)
  run(pageScript('cooperation/applications', cooperationTestFlags))
  await run("phone.value = '13800000000'; password.value = 'password'; signIn()")
  const common = "Object.assign(form, { externalOrderNo: 'CO-1', storeId: 'store1', startDate: '2026-12-03', endDate: '2026-12-05', contactName: '租客', contactPhone: '13800000001', services: ['handover', 'parking'] }); showForm.value = true"
  run(common)
  await run('loadVehicles()')
  assert.equal(run('vehicles.value[0].id'), 'vehicle1')
  await run("form.vehicleId = vehicles.value[0].id; submit()")
  await run('submit()')
  assert.equal(calls[0].requestId, calls[1].requestId)
  assert.equal(calls[1].vehicleId, 'vehicle1')
  assert.equal(Object.hasOwn(calls[1], 'licensePlate'), false)
  assert.equal(Object.hasOwn(calls[1], 'disposition'), false)
  assert.equal(run('submittedNo.value'), 'CS1')
  assert.equal(run('showForm.value'), false)

  run(common)
  await run("selectVehicleCase({ detail: { value: 'outside_store' } })")
  await run("form.licensePlate = '粤A12346'; submit()")
  assert.equal(calls.length, 2)
  assert.match(run('error.value'), /选择处置/)
  await run("form.disposition = 'return_to_partner'; submit()")
  assert.equal(calls[2].licensePlate, '粤A12346')
  assert.equal(calls[2].disposition, 'return_to_partner')
  assert.equal(Object.hasOwn(calls[2], 'vehicleId'), false)
  assert.deepEqual(calls[2].services, ['handover', 'parking'])
})

test('现场待交接由员工确认实际交车，直接入库从待办打开对应来源的验收表单', async () => {
  let show
  const calls = []
  const navigations = []
  const item = { id: 'application', version: 2, status: 'pending_partner_handover' }
  const ctx = createContext({
    ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }), onShow: fn => { show = fn }, onUnload() {},
    requireSession: () => true, getSessionAccountId: () => 'staff-a', item,
    uni: {
      showModal: options => options.success({ confirm: true }),
      navigateTo: options => navigations.push(options.url)
    },
    request: async (path, options) => {
      calls.push({ path, options })
      if (options.method === 'POST') return { ...item, status: 'completed', version: 3 }
      return { items: [item], page: 1, pageSize: 20, total: 1 }
    }
  })
  const run = code => runInContext(code, ctx)
  run(pageScript('cooperation/onsite', cooperationTestFlags))
  await show()
  assert.equal(calls[0].options.data.stage, 'pending')
  assert.equal(calls[0].options.data.partnerApplication, 'true')
  assert.equal(run("stage({ status: 'pending_intake' })"), 'in_progress')
  assert.equal(run("stage({ status: 'confirmed' })"), 'pending')
  await run('handBackVehicle(item)')
  assert.equal(calls[1].path, '/ops/v1/cooperation/parking-services/application/partner-handover')
  assert.equal(calls[1].options.data.confirmedPhysicalHandover, true)
  assert.equal(calls[1].options.data.expectedVersion, 2)
  assert.equal(run('items.value[0].status'), 'completed')
  run('openVehicleIntake(item)')
  assert.equal(navigations.length,1); const url=new URL(navigations[0],'https://localhost');assert.equal(url.pathname,'/pages/vehicles/acceptance');assert.equal(url.searchParams.get('scene'),'cooperation_service');assert.equal(url.searchParams.get('sourceId'),'application')
})

test('服务单车辆入库从授权详情锁定门店和车牌，使用车辆库接口提交申请版本', async () => {
  let load, show
  const calls = []
  const redirects = []
  const item = { id: 'application1', version: 4, storeId: 'store1', licensePlate: '粤A22345', status: 'pending_intake', disposition: 'intake_to_store' }
  const ctx = createContext({
    ref: value => ({ value }), reactive: value => value,
    onLoad: fn => { load = fn }, onShow: fn => { show = fn },
    vehicleStatuses: { offline: '离线' }, createVehicleDescriptionUploads: () => ({ used: [] }),
    requireSession: () => true, getSessionAccountId: () => 'staff1',
    uni: { redirectTo: ({ url }) => redirects.push(url) },
    request: async (path, options) => {
      calls.push({ path, options })
      if (path.endsWith('intake-stores')) return { stores: [{ id: 'other-store' }, { id: 'store1' }] }
      if (path.endsWith('application1')) return item
      if (path.endsWith('brand-models')) return { items: [{ id: 'profile1', brand: '品牌', model: '型号', status: 'active' }], pagination: { pages: 1 } }
      return { id: 'vehicle1' }
    }
  })
  const run = code => runInContext(code, ctx)
  run(pageScript('vehicles/intake', cooperationTestFlags))
  load({ application: 'application1', storeId: 'other-store', licensePlate: '粤A错误' })
  await show()
  assert.equal(calls[1].path, '/ops/v1/vehicles/cooperation-intakes/application1')
  assert.equal(run('store.value.id'), 'store1')
  assert.equal(run('plate.value'), '粤A22345')
  await run("profile.value = profiles.value[0]; name.value = '已核对车辆'; reason.value = '服务完成'; save()")
  const save = calls.at(-1)
  assert.equal(save.path, '/ops/v1/vehicles')
  assert.equal(save.options.data.cooperationServiceId, 'application1')
  assert.equal(save.options.data.cooperationServiceVersion, 4)
  assert.equal(save.options.data.storeId, 'store1')
  assert.equal(save.options.data.licensePlate, '粤A22345')
  assert.deepEqual(redirects, ['/pages/vehicles/detail?id=vehicle1'])
})

test('移动端关闭验收或合作后，车辆入场直达不请求关闭功能', async () => {
  for (const [flags, query, expected] of [
    [{}, {}, []],
    [{ VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true' }, { scene: 'cooperation_service' }, []],
    [{ VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true' }, { scene: 'consignment' }, ['/ops/v1/vehicles/intake-stores', '/ops/v1/brand-models', '/ops/v1/vehicle-intakes']],
  ]) {
    let load, show
    const paths = []
    const ctx = createContext({
      ref: value => ({ value }), reactive: value => value, computed: get => ({ get value() { return get() } }),
      onLoad: fn => { load = fn }, onShow: fn => { show = fn }, requireSession: () => true,
      request: async path => { paths.push(path); return { stores: [], items: [] } },
    })
    runInContext(pageScript('vehicles/acceptance', flags), ctx)
    load(query)
    await show()
    assert.deepEqual(paths, expected)
  }
})

test('移动端关合作时，合作入库旧直达被拦截，普通车辆入库继续加载', async () => {
  for (const application of ['合作单', '']) {
    let load, show
    const paths = []
    const ctx = createContext({
      ref: value => ({ value }), reactive: value => value,
      onLoad: fn => { load = fn }, onShow: fn => { show = fn },
      vehicleStatuses: { offline: '离线' }, createVehicleDescriptionUploads: () => ({ used: [] }),
      requireSession: () => true, getSessionAccountId: () => 'staff1',
      request: async path => { paths.push(path); return { stores: [], items: [], pagination: { pages: 1 } } },
    })
    runInContext(pageScript('vehicles/intake'), ctx)
    load({ application })
    await show()
    assert.deepEqual(paths, application ? [] : ['/ops/v1/vehicles/intake-stores', '/ops/v1/brand-models'])
  }
})

test('验收表单保存断网后按员工、任务和原版本恢复，再次同步清除暂存', async () => {
  const storage = new Map()
  let online = false
  const ctx = createContext({ref:value=>({value}), defineProps:()=>({taskId:'task1'}),defineEmits:()=>()=>{},onBeforeUnmount(){},getSessionAccountId:()=>'staff1',
    uni:{setStorageSync:(k,v)=>storage.set(k,v),getStorageSync:k=>storage.get(k),removeStorageSync:k=>storage.delete(k),showModal:opts=>opts.success({confirm:true})},
    request:async(url,options)=>{
      if (!online) throw new Error('网络中断')
      if (options?.method==='PUT') return {version:3,readiness:[]}
      return {editable:true,record:{version:2,status:'draft',content:{templateVersion:'vehicle-acceptance-v2',mileage:100}},readiness:[]}
    }})
  const run=expr=>runInContext(expr,ctx)
  run(pageScript('../components/VehicleAcceptanceDraft'))
  run("v2.value=true; version.value=2; content.value={templateVersion:'vehicle-acceptance-v2',mileage:150}")
  await run('save()')
  assert.equal(storage.get('acceptance-draft:staff1:task1').content.mileage,150)
  online=true
  await run('refresh()')
  assert.equal(run('content.value.mileage'),150)
  await run('save()')
  assert.equal(storage.size,0)
})

test('移动验收按冻结模板分组清点，核对状态差异和本次待客户确认金额', () => {
  const payload = {
    definitions: { checks: [{code:'lamp',label:'车灯'}], inventory: [{ code: 'key', group: '随车钥匙', label: '车钥匙' }, { code: 'card', group: '车辆证件', label: '行驶证' }] },
    fees: [{ amount: 1200, status: 'pending_confirmation' }, { amount: 600, status: 'pending_review' }, { amount: 300, status: 'paid' }],
    baseline: { content: { inventory: [{ code: 'key', quantity: 1, state: '完好' }], checks: [{code:'lamp',result:'abnormal'}] } }
  }
  const content = { inventory: [{ code: 'key', quantity: 1, state: '损坏' }, { code: 'card', quantity: 1 }], checks: [{code:'lamp',result:'normal',remark:'已修复'}], damages: [] }
  const ctx = createContext({ defineProps: () => ({ content, payload }), defineEmits: () => () => {},
    ref: value => ({value}), computed: get => ({ get value() { return get() } }), getCurrentInstance() {}, onBeforeUnmount() {}, watch() {}, getSessionAccountId: () => 'staff' })
  runInContext(pageScript('../components/AcceptanceV2Fields'), ctx)
  assert.equal(runInContext('inventoryGroups.value.map(g => g.name).join(",")', ctx), '随车钥匙,车辆证件')
  assert.equal(runInContext('diff.value[0]', ctx), '车钥匙：交出完好，收回损坏')
  assert.equal(runInContext('diff.value[1]', ctx), '车灯：交车异常，还车正常 已修复')
  assert.equal(runInContext('pendingFeeTotal.value', ctx), '12.00')
})

test('交车验收步骤按收费项目版本提交数量并刷新费用，取消确认不提交', async () => {
  let confirm = false
  const calls = [], events = []
  const ctx = createContext({ defineProps: () => ({ orderId: 'order-1' }), defineEmits: () => event => events.push(event),
    ref: value => ({ value }), computed: get => ({ get value() { return get() } }), getSessionAccountId: () => 'staff',
    uni: { showModal: opts => opts.success({ confirm }) },
    request: async (url, options) => { calls.push({ url, options }); return [{ feeId: 'item', version: 4, name: '桌椅', pricingUnit: 'fixed', amountCents: 2500 }] } })
  const run = expr => runInContext(expr, ctx)
  run(pageScript('../components/PickupChargePanel'))
  await run('load()')
  run("select({detail:{value:0}}); quantity.value='2'")
  await run('submit()')
  assert.equal(calls.length, 1)
  confirm = true
  await run('submit()')
  assert.equal(calls[1].url, '/ops/v1/orders/order-1/delivery-additional-charges')
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1].options.data)), { feeId: 'item', version: 4, quantity: 2 })
  assert.deepEqual(events, ['charged'])
})

test('费用变动只刷新本次费用，保留尚未同步的验收输入', async () => {
  const ctx = createContext({ ref: value => ({value}), defineProps: () => ({ taskId: 'task' }), defineEmits: () => () => {},
    onBeforeUnmount() {}, getSessionAccountId: () => 'staff', request: async () => ({ contextToken: 'after-fee', fees: [{ id: 'charge' }], record: { content: { mileage: 12 } } }) })
  const run = expr => runInContext(expr, ctx)
  run(pageScript('../components/VehicleAcceptanceDraft'))
  await run('payload.value = { fees: [] }; content.value = { mileage: 23 }; reloadFees()')
  assert.equal(run('payload.value.fees[0].id'), 'charge')
  assert.equal(run('content.value.mileage'), 23)
  assert.equal(run('payload.value.contextToken'), 'after-fee')
  await run("payload.value.context = { vehicleId: 'original-vehicle' }; payload.value.contextToken = 'original-token'; reloadFees()")
  assert.equal(run('stale.value'), true)
  assert.equal(run('payload.value.contextToken'), 'original-token')
  assert.equal(run('content.value.mileage'), 23)
})

test('工作台状态指标筛到同一批任务，点击交接卡保留订单和任务编号', async () => {
  const calls = []
  const urls = []
  const ctx = createContext({ ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }),
    onShow() {}, requireSession: () => true, useStaffIdentity: () => ({}), uni: { navigateTo: ({ url }) => urls.push(url) },
    request: async (path, options) => { calls.push(options.data); return { tasks: [], pagination: { pages: 1 } } },
  })
  const run = code => runInContext(code, ctx)
  run(pageScript('workbench/index'))
  await run("selectStatus('active')")
  await run('selectNode(2)')
  assert.equal(calls[0].workbenchStatus, 'active')
  assert.equal(calls[1].workbenchStatus, 'active')
  assert.equal(calls[1].taskType, 'return')
  run("openTask({orderId: 'order/1', id: 'task/2', taskType:'return'})")
  assert.deepEqual(urls, ['/pages/orders/detail?id=order%2F1&taskId=task%2F2'])
})

test('订单节点跟随真实交接记录并区分草稿、异议、签署和结束', () => {
  const ctx = createContext({ ref: value => ({ value }), onShow() {}, onLoad() {}, onUnload() {} })
  const run = code => runInContext(code, ctx)
  run(pageScript('orders/detail'))
  run(`const pickup = {taskType:'pickup', status:'completed', acceptance:{status:'completed'}}
    const returned = {taskType:'return', status:'in_progress', canOpen:true, acceptance:{status:'draft'}}
    const data = {status:'in_use', handoffs:[pickup, returned]}`)
  assert.equal(run('orderWorkflow(data).task === returned'), true)
  assert.equal(run('orderWorkflow(data).pickupSigned'), true)
  assert.equal(run('handoffAction(returned)'), '继续办理验收')
  assert.equal(run("returned.acceptance.status = 'awaiting_signatures'; handoffAction(returned)"), '查看并办理签署')
  assert.equal(run("returned.acceptance.status = 'disputed'; handoffAction(returned)"), '处理签署异议')
  assert.equal(run("orderWorkflow({...data,status:'completed'}).index"), 4)
  assert.equal(run("orderWorkflow({...data,status:'cancelled'}).task"), undefined)
})

test('可编辑旧稿展示服务端六步提案，冻结旧单仍按其原始版本查看', async () => {
  let editable = true
  const old = { templateVersion: 'vehicle-acceptance-v1', checks: Array(5).fill({}) }
  const proposal = { templateVersion: 'vehicle-acceptance-v2', checks: Array(32).fill({result:'unchecked'}) }
  const calls = []
  const ctx = createContext({ ref: value => ({ value }), defineProps: () => ({ taskId:'t' }), defineEmits: () => () => {}, onBeforeUnmount() {}, getSessionAccountId: () => 'staff',
    uni: {getStorageSync: () => null}, request: async (path, options) => { calls.push(options?.method || 'GET'); return { editable, contextToken:'token', draftContent:proposal, record:{ version:3, content:old, status:editable?'draft':'completed' }, readiness:[] } } })
  const run = expr => runInContext(expr, ctx)
  run(pageScript('../components/VehicleAcceptanceDraft'))
  await run('refresh()'); assert.equal(run('v2.value'),true); assert.equal(run('content.value.checks.length'),32)
  editable = false; await run('refresh()'); assert.equal(run('v2.value'),false); assert.equal(run('content.value.checks.length'),5)
  assert.deepEqual(calls,['GET','GET'])
})

test('旧损伤没有坐标时隐藏标点，现场点选后补录同一条记录', () => {
  const content = { damages:[{ id:'old',x:null,y:null,type:null,overviewAssetId:'photo' }] }
  const query = { in:() => query, select:() => query, boundingClientRect(cb){ cb({left:10,top:20,width:100,height:100});return query }, exec(){} }
  const ctx = createContext({ defineProps: () => ({content,payload:{}}), defineEmits: () => () => {}, ref:value=>({value}), computed:get=>({get value(){return get()}}), getCurrentInstance:()=>({proxy:{}}), getSessionAccountId:()=>'staff', onBeforeUnmount(){}, watch(){}, uni:{createSelectorQuery:()=>query} })
  const run = expr => runInContext(expr, ctx)
  run(pageScript('../components/AcceptanceV2Fields')); assert.equal(run('pins.value.length'),0)
  run("markTarget.value='old'; placeMark({changedTouches:[{clientX:35,clientY:70}]})")
  assert.equal(content.damages.length,1); assert.equal(content.damages[0].x,0.25); assert.equal(content.damages[0].y,0.5)
  assert.equal(content.damages[0].type,null); assert.equal(content.damages[0].overviewAssetId,'photo'); assert.equal(run('pins.value.length'),1)
})

test('运营编辑选择本地视频时保留手机来源，取消不读取素材目录', async () => {
  const filename = new URL('../components/MediaSourcePicker.vue', import.meta.url)
  const script = parse(readFileSync(filename, 'utf8')).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  let chooseSource = 0, expose
  const api = { showActionSheet(options) { assert.deepEqual([...options.itemList], ['从手机上传', '从素材库选择']); if (chooseSource === null) options.fail({ errMsg: 'cancel' }); else options.success({ tapIndex: chooseSource }) }, chooseVideo(options) { options.success({ tempFilePath: 'local.mp4' }) } }
  runInContext(script, createContext({ ref: value => ({value}), defineExpose(value) { expose = value }, onUnmounted() {}, getSessionAccountId: () => 'staff', uni: api, request: () => { throw Error('不应读取素材库') } }))
  assert.equal((await expose.choose('video')).file, 'local.mp4')
  chooseSource = null
  assert.equal(await expose.choose('image'), null)
})

test('运营选库默认打开业务目录，可跨目录选取并返回原资产', async () => {
  const filename = new URL('../components/MediaSourcePicker.vue', import.meta.url)
  const script = parse(readFileSync(filename, 'utf8')).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const image = { id: 'library-image', mimeType: 'image/png', filename: '门店封面', url: 'https://media.example/image' }
  const requests = []
  const ctx = createContext({ ref: value => ({value}), defineExpose() {}, onUnmounted() {}, getSessionAccountId: () => 'staff', uni: { showActionSheet(o) { o.success({ tapIndex: 1 }) } }, request: async (path, options) => {
    if (path.endsWith('/folders')) return [{ id: 'model', name: '家庭版' }]
    requests.push(options.data)
    return { items: [image], pagination: { pages: 1 } }
  } })
  runInContext(script, ctx)
  const picked = runInContext("choose('image','家庭版')", ctx)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests[0].folderId, 'model')
  assert.equal(requests[0].mediaType, 'image')
  runInContext('changeFolder({detail:{value:0}})', ctx)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests[1].folderId, undefined)
  runInContext('select(assets.value[0])', ctx)
  assert.equal((await picked).asset.id, image.id)
})

test('帮助文章从素材库复用两次时保留两个段落，只保存一个资产，取消编辑后忽略迟到的选择', async () => {
  const source = readFileSync(new URL('../utils/media-source.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')
  let resolveChoice
  const library = { id: 'photo', url: 'https://media.example/photo' }
  const ctx = createContext({ ref: value => ({value}), computed: get => ({ get value() { return get() } }), onShow() {}, getSessionAccountId: () => 'staff', choose: () => new Promise(resolve => { resolveChoice = resolve }), uploadPhoto() { throw Error('素材库选择不应重新上传') } })
  const run = expression => runInContext(expression, ctx)
  run(source + '\n' + pageScript('content/help'))
  run("owner = 'staff'; mediaPicker.value = { choose }; categories.value = [{id:'category',name:'使用指南'}]; edit()")
  for (let i = 0; i < 2; i++) {
    const operation = run("upload('image')")
    resolveChoice({ asset: library }); await operation
  }
  assert.equal(run('draft.value.richContent.assets.length'), 1)
  assert.equal(run('draft.value.richContent.nodes.length'), 2)
  assert.equal(run('draft.value.richContent.assets[0].url'), library.url)
  run("draft.value.richContent.nodes.push({type:'text',text:'尾段'})")
  const inserted = run("upload('image', 1)")
  resolveChoice({ asset: {...library, id:'second'} }); await inserted
  assert.equal(run('draft.value.richContent.nodes[1].assetId'), 'second')
  assert.equal(run('draft.value.richContent.nodes[3].text'), '尾段')
  const operation = run("upload('image')")
  run('cancel()'); resolveChoice({ asset: library }); await operation
  assert.equal(run('draft.value'), null)
})

test('业务页选库提交原资产编号，本地文件仍走原业务上传，二者都使用相同用途', async () => {
  const script = readFileSync(new URL('../utils/media-source.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const calls = []
  const ctx = createContext({ request: async (url, opts) => { calls.push({url, id: opts.data.assetId, method: opts.method}); return {url:'existing'} }, uploadPhoto: async (url, file) => { calls.push({url, file}); return {url:'uploaded'} } })
  runInContext(script, ctx)
  const path = '/ops/v1/brand-models/model/assets/upload?purpose=gallery'
  ctx.path = path
  assert.equal((await runInContext("saveMediaSource(path, {asset:{id:'saved'}})", ctx)).url, 'existing')
  assert.equal((await runInContext("saveMediaSource(path, {file:'phone.jpg'})", ctx)).url, 'uploaded')
  assert.deepEqual(calls, [{url:path,id:'saved',method:'POST'},{url:path,file:'phone.jpg'}])
})

test('移动员工直达取还车服务单：停用不发请求，只有代录权限不查列表', async () => {
  for(const [enabled,permissions,expected] of [['false',['handoff.orders.view'],[]],['true',['handoff.orders.create'],['身份']],['true',['handoff.orders.view'],['身份','/ops/v1/handoff-services/orders']]]){
    const calls=[];let show
    const ctx=createContext({ref:value=>({value}),onLoad(){},onShow:cb=>{show=cb},requireSession:()=>true,
      useStaffIdentity:()=>({identity:{value:{permissions}},loadIdentity:async()=>{calls.push('身份')}}),
      request:async path=>{calls.push(path);return {items:[],hasMore:false}}})
    runInContext(pageScript('value-fees/handoff-orders',{VITE_HANDOFF_SERVICES_ENABLED:enabled}),ctx)
    await show();assert.deepEqual(calls,expected)
  }
})

test('移动门店默认免费入场，响应丢失时沿用请求编号，按实际原因出场', async()=>{
  let records=[],tries=0;const writes=[]
  const ctx=createContext({ref:value=>({value}),computed:get=>({get value(){return get()}}),defineProps:()=>({orderId:'o'}),newOperationRequestId:()=>`key-${writes.length}`,
    request:async(path,options)=>{
      if(!options)return path.endsWith('parking-projects')?{projects:[]}:records
      writes.push([path,JSON.parse(JSON.stringify(options.data))]);if(path.endsWith('parking-entry')){if(!tries++)throw new Error('网络中断');records=[{id:'p',billable:false,exitedAt:null}]}else records=[{id:'p',exitedAt:'2026-12-11T12:00:00Z'}]
    }})
  const run=code=>runInContext(code,ctx);run(pageScript('value-fees/StaffParkingPanel'));await run('refresh()');await run('enter()');await run('enter()')
  assert.deepEqual(writes[0],writes[1]);assert.deepEqual(writes[0][1],{billable:false,requestKey:'key-0'});assert.equal(run('hasOpen.value'),true)
  await run('exit(rows.value[0])');assert.deepEqual(writes[2],['/ops/v1/handoff-services/parking/p/exit',{reason:'departure',requestKey:'key-2'}]);assert.equal(run('hasOpen.value'),false)
})

test('收费停车保留项目版本，停车中无需读取入场目录也能登记实际发车', async()=>{
  const writes=[];let records=[],reads=0
  const ctx=createContext({ref:value=>({value}),computed:get=>({get value(){return get()}}),defineProps:()=>({orderId:'paid'}),newOperationRequestId:()=>`op-${writes.length}`,
    request:async(path,options)=>{
      if(!options){if(path.endsWith('parking-projects')){if(++reads>1)throw new Error('项目不可用');return {projects:[{code:'P',version:3,name:'停车'}]}}return records}
      writes.push(JSON.parse(JSON.stringify(options.data)));records=path.endsWith('parking-entry')?[{id:'p',exitedAt:null}]:[{id:'p',exitedAt:'2026-12-11T12:00:00Z',storeCents:500}]
    }})
  const run=code=>runInContext(code,ctx);run(pageScript('value-fees/StaffParkingPanel'));await run('refresh()');run('billable.value=true;selected.value=0');await run('enter()')
  assert.equal(run("beijingTime('2026-12-11T16:00:01Z')"),'2026-12-12 00:00:01');assert.equal(run('beijingTime(undefined)'),'未记录')
  assert.deepEqual(writes[0].project,{code:'P',version:3});assert.equal(reads,1);run('reason.value=1');await run('exit(rows.value[0])');assert.equal(writes[1].reason,'pickup')
  assert.equal(run('rows.value[0].storeCents'),500);assert.equal(run('opened.value'),true);assert.equal(run('canEnter.value'),false)
})

test('门店申请全免不等于审批，失败重试沿用请求编号，并可撤回待审申请', async()=>{
  const writes=[];let rows=[],tries=0
  const ctx=createContext({ref:value=>({value}),computed:get=>({get value(){return get()}}),defineProps:()=>({lineId:'l',lineStatus:'pending',accountId:'a'}),newOperationRequestId:()=>'discount-request-001',request:async(path,options)=>{
    if(!options)return rows;writes.push([path,JSON.parse(JSON.stringify(options.data))]);if(path.endsWith('/decision')){rows=[];return}if(!tries++)throw new Error('连接中断');rows=[{id:'d',applicantId:'a',status:'pending'}]
  }})
  const run=code=>runInContext(code,ctx);run(pageScript('value-fees/StaffDiscountPanel'));await run('refresh()');run("discount.value='0';reason.value='设备故障'");await run('apply()');await run('apply()');assert.deepEqual(writes[0],writes[1]);assert.equal(writes[0][1].discountBps,0);assert.equal(run('pending.value'),true)
  run("withdrawReason.value='原因更正'");await run('withdraw(rows.value[0])');assert.deepEqual(writes[2],['/ops/v1/handoff-services/discount-requests/d/decision',{action:'withdraw',reason:'原因更正'}])
})

for (const [page,staff] of [['value-fees/StaffExternalOrderForm',true],['cooperation/handoff',false]]) {
  test(page+'：独立查验按服务行提交约定时间，不生成交车时间',async()=>{
    let payload
    const reply=(path,opts)=>{
      if(path.endsWith('/order-options'))return {partners:[],stores:[{id:'s'}],projects:[{code:'inspect',name:'专项',version:1,trigger:'before_pickup_48h'}]}
      if(opts?.method==='POST')payload=JSON.parse(JSON.stringify(opts.data))
      return {items:[],hasMore:false}
    }
    const ctx=createContext({ref:value=>({value}),computed:get=>({get value(){return get()}}),defineEmits:()=>()=>{},uni:{showToast(){}},newOperationRequestId:()=>'independent-inspection',request:reply,requestPartnerHandoff:(path,token,opts)=>reply(path,opts)})
    const run=code=>runInContext(code,ctx)
    run(pageScript(page,{VITE_HANDOFF_SERVICES_ENABLED:'true'}));await run('start()')
    run("toggle(projects.value[0]);form.value={vehiclePlate:'临查',externalOrderNo:'I'}")
    if(staff)run("name.value='临时';contact.value='测试'")
    await run('submit()');assert.equal(payload,undefined)
    run("dates.value['inspection:inspect']='2028-06-01';times.value['inspection:inspect']='09:25'");await run('submit()')
    assert.equal(payload.plannedPickupAt,undefined);assert.deepEqual(payload.lines,[{code:'inspect',version:1,storeId:'s',agreedAt:'2028-06-01T09:25:00+08:00'}])
  })
}

test('门店完工响应丢失可原样重试；满20张不再打开选择器',async()=>{
  const writes=[],toasts=[];let picks=0
  const ctx=createContext({ref:value=>({value}),onLoad(){},onShow(){},useStaffIdentity:()=>({identity:{value:null}}),uni:{showToast:r=>toasts.push(r.title),chooseImage(){picks++}},request:async(path,opts)=>{writes.push(JSON.parse(JSON.stringify(opts.data)));if(writes.length===1)throw new Error('响应丢失');return {}}})
  const run=code=>runInContext(code,ctx)
  run(pageScript('value-fees/handoff-orders',{VITE_HANDOFF_SERVICES_ENABLED:'true'}))
  run("const testLine={id:'line',version:3,revision:{trigger:'return'}};notes.value.line='已签收';photos.value.line=Array.from({length:20},(_,i)=>'asset-'+i)")
  await run('addPhoto(testLine)');assert.equal(picks,0);assert.match(toasts[0],/20/)
  await run('finish(testLine)');assert.equal(run('photos.value.line.length'),20)
  await run('finish(testLine)');assert.equal(writes[0].signedReceiptId,'asset-0');assert.deepEqual(writes[0],writes[1]);assert.equal(run('photos.value.line'),undefined)
})
test('移动端改期按查验行提交时间，保留原时间精度并支持切换为约定交车', async () => {
  const calls = []
  const order = {id:'o1',version:3,vehiclePlate:'测A1',plannedPickupAt:null,lines:[
    {id:'a',revision:{trigger:'before_pickup_48h',name:'车辆查验'},dueAt:'2027-02-01T18:12:15.321Z'},
    {id:'b',revision:{trigger:'before_pickup_48h',name:'设备查验'},dueAt:'2027-02-04T09:00:00.000Z'},
    {id:'c',revision:{trigger:'return',name:'还车'},dueAt:'2027-02-10T01:00:00Z'}
  ],plannedReturnAt:'2027-02-10T01:00:00Z'}
  const ctx = createContext({ref:value=>({value}),defineProps:()=>({order}),defineEmits:()=>()=>{},
    uni:{showToast(){}},request:async(path,options)=>calls.push({path,options:JSON.parse(JSON.stringify(options))})})
  const run = code=>runInContext(code,ctx)
  run(pageScript('value-fees/StaffScheduleForm'))
  run("open(); draft.value.reason='调整查验'; draft.value.inspections[1].when.time=''")
  await run('save()')
  assert.equal(calls.length,0)
  assert.match(run('error.value'),/设备查验/)
  assert.equal(run('draft.value.inspections[0].when.date'),'2027-02-02')
  run("draft.value.inspections[1].when.time='15:40'")
  await run('save()')
  assert.equal(calls[0].path,'/ops/v1/handoff-services/orders/o1/schedule')
  assert.equal(calls[0].options.data.plannedPickupAt,null)
  assert.deepEqual(calls[0].options.data.inspectionTimes,{a:order.lines[0].dueAt,b:'2027-02-04T15:40:00+08:00'})
  run("open(); draft.value.reason='改为约定交车'; draft.value.plannedPickupAt.date='2027-02-05'; draft.value.plannedPickupAt.time='10:00'")
  await run('save()')
  assert.equal(calls[1].options.data.plannedPickupAt,'2027-02-05T10:00:00+08:00')
  assert.equal('inspectionTimes' in calls[1].options.data,false)
})

test('移动特惠套餐先选取车店再按门店查车，异店车辆不覆盖取车店，只提交业务字段', async () => {
  const writes = []
  const context = createContext({
    ref:value=>({value}), computed:get=>({get value(){return get()}}), watch:()=>{}, onShow:()=>{}, requireSession:()=>true,
    uni:{showToast:()=>{}},
    request:async (path,options={})=>{
      if (path.endsWith('/options')) {
        if (options.data.kind === 'stores') return {items:[{id:'x',name:'新店'}],pagination:{pages:1}}
        assert.equal(options.data.pickupStoreId,'x')
        return {items:[{id:'v2',storeId:'c',name:'丙车'}],pagination:{pages:1}}
      }
      if (options.method === 'PATCH') { writes.push(options.data); return {id:'o',updatedAt:'v2'} }
      if (path.endsWith('/template')) return {version:1,announcement:'欢迎',bookingNotices:[],packageIncludes:[]}
      if (path.endsWith('/assets')) return []
      if (path.endsWith('/o')) return {id:'o',vehicle:{id:'v',name:'甲车'},pickupStore:{id:'a',name:'甲店'},
        availableTimeRange:{start:'2028-01-01',end:'2028-02-01'},returnStores:[{id:'b',name:'乙店'}],updatedAt:'v1',
        totalQuota:3,bookedCount:0,rentalDays:2,packagePrice:900,active:false,announcement:'旧',routeKey:'legacy'}
      return {offers:[],pagination:{pages:1}}
    }
  })
  runInContext(pageScript('special-offers/index'),context)
  await runInContext("edit({id:'o'})",context)
  await runInContext("openSelector('pickup')",context)
  await runInContext("selectOption(options.value[0])",context)
  assert.equal(runInContext('draft.value.vehicleId',context),'')
  assert.equal(runInContext('selector.value',context),'vehicles')
  runInContext("choose(options.value[0])",context)
  assert.equal(runInContext('returns.value.length',context),0)
  assert.equal(runInContext('draft.value.pickupStoreId',context),'x')
  runInContext("selector.value='returns';choose({id:'d',name:'丁店'})",context)
  await runInContext("save()",context)
  assert.equal(writes[0].expectedUpdatedAt,'v1')
  assert.equal(writes[0].vehicleId,'v2')
  assert.equal(writes[0].pickupStoreId,'x')
  assert.equal(writes[0].returnStoreIds[0],'d')
  for(const key of ['routeKey','routeFrom','routeTo','originalPrice','announcement','packageIncludes','bookingNotices']) assert.equal(key in writes[0],false)
})

function offerPage(dependencies) {
  const ctx = createContext({
    ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
    watch() {}, onShow() {}, requireSession: () => true, uni: { showToast() {} }, ...dependencies
  })
  const run = expression => runInContext(expression, ctx)
  run(pageScript('special-offers/index'))
  return run
}

const offerTemplate = {
  version: 2, announcement: '{取车门店}到{还车门店}',
  packageIncludes: [{ name: '{租期天数}天', description: '{套餐价}元' }], bookingNotices: ['到店取车']
}
const fillOffer = `
  selector.value='pickup'; choose({id:'a',name:'甲店',cityId:'city'})
  selector.value='vehicles'; choose({id:'v',name:'车',storeId:'a',store:{name:'甲店',cityId:'city'}})
  selector.value='returns'; choose({id:'b',name:'乙店',cityId:'city'})
  changeDate('availableStartDate','2030-01-01'); changeDate('availableEndDate','2030-01-02')
  draft.value.packagePrice=899; draft.value.rentalDays=2
`
test('移动特惠套餐自动计算区间原价，忽略迟到的旧报价，撤权后保留表单', async () => {
  const calls = []
  let recalculate, timer, cleanup, finishOldEstimate
  const run = offerPage({ watch: (source, callback) => { recalculate = () => { cleanup?.(); callback(source.value, undefined, next => { cleanup = next }) } },
    setTimeout: fn => { timer = fn }, clearTimeout() {}, request: async (path, options = {}) => {
    calls.push([path, options])
    if (path.endsWith('/template')) return offerTemplate
    if (path.endsWith('/estimate')) {
      if (options.data.rentalDays === 2) return new Promise(resolve => { finishOldEstimate = resolve })
      return { originalPrice: 900 * options.data.rentalDays, averageDailyPrice: 900 }
    }
    throw Object.assign(new Error('权限已撤回'), { statusCode: 403 })
  } })
  await run('edit()')
  run(fillOffer)
  assert.equal(run('rendered.value.announcement'), '甲店到乙店')
  assert.equal(run('rendered.value.includes[0]'), '2天 · 899元')
  assert.equal(run("eligible({id:'z',cityId:'other',supportsCrossStoreReturn:false})"), false)
  recalculate()
  const oldEstimate = timer()
  assert.equal(calls[1][1].data.availableEndDate, '2030-01-02')
  assert.equal('returnStoreId' in calls[1][1].data,false)
  run('draft.value.rentalDays=10')
  recalculate()
  assert.equal(run('quote.value'), null)
  await timer()
  assert.equal(run('quote.value.originalPrice'), 9000)
  finishOldEstimate({ originalPrice: 1800, averageDailyPrice: 900 })
  await oldEstimate
  assert.equal(run('quote.value.originalPrice'), 9000)
  run('draft.value.active=true;draft.value.totalQuota=0')
  await run('save()')
  assert.equal(calls.length, 3)
  run('draft.value.totalQuota=2')
  await run('save()')
  assert.equal(run('error.value'), '权限已撤回')
  assert.equal(run('draft.value.vehicleId'), 'v')
  assert.equal(calls[3][1].method, 'POST')
  assert.equal('expectedUpdatedAt' in calls[3][1].data, false)
})

test('移动特惠套餐保存停用草稿，放弃仅解绑本次选择的素材', async () => {
  const deletions = []
  const run = offerPage({
    saveMediaSource: async () => ({ assetId: 'new', referenceId: 'new-ref' }),
    request: async (path, options = {}) => {
      if (path.endsWith('/template')) return offerTemplate
      if (path.endsWith('/assets')) return [{ assetId: 'other', purpose: 'gallery' }, { assetId: 'new', purpose: 'gallery' }]
      if (path.endsWith('/discard')) return deletions.push(JSON.parse(JSON.stringify([path, options])))
      if (options.method === 'POST') assert.equal(options.data.active, false)
      if (path.endsWith('/draft') || options.method === 'POST') return { id: 'draft', updatedAt: 'v1', active: false }
      return { offers: [], pagination: { pages: 0 } }
    }
  })
  await run('edit()')
  run(fillOffer + ';draft.value.active=true')
  await run('save(true)')
  assert.equal(run('draft.value.active'), false)
  await run("mediaPicker.value={choose:async()=>({asset:{id:'new'}})};upload('gallery')")
  await run('discard()')
  assert.deepEqual(deletions, [['/ops/v1/special-offers/draft/discard', { method: 'POST', data: { expectedUpdatedAt: 'v1', referenceIds: ['new-ref'] } }]])
})

test('移动特惠套餐排期跳转原订单，异常入口按当前账号筛选且只消费一次', async () => {
  let onShow, target, filter
  const storage = new Map()
  const dependencies = {
    ref: value => ({ value }), requireSession: () => true, onShow: fn => { onShow = fn }, getSessionAccountId: () => 'staff',
    rentalLifecycleStatuses: [], rentalLifecycleLabels: {}, useStaffIdentity: () => ({ identity: { value: null } }),
    uni: {
      setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key), getStorageSync: key => storage.get(key),
      navigateTo: ({ url }) => { target = url }, switchTab: ({ url }) => { target = url }
    },
    request: async (path, options) => {
      if (path.endsWith('/schedule')) return { items: [{ start:'2030-01-01T03:00:00Z', end:null, dueAt:'2030-01-01T06:00:00Z', orderId:'order/1' }] }
      filter = options.data.rentalSource
      return { orders: [], pagination: { total: 0 } }
    }
  }
  const run = offerPage(dependencies)
  await run("openSchedule('o')")
  assert.equal(run('schedule.value.items[0].range'), '2030-01-01 11:00 至 待确认')
  assert.equal(run('schedule.value.items[0].deadline'), '2030-01-01 14:00')
  run('openOrder(schedule.value.items[0].orderId)')
  assert.equal(target, '/pages/orders/detail?id=order%2F1')
  run('openExceptions()')
  assert.equal(target, '/pages/orders/index')
  runInContext(pageScript('orders/index'), createContext(dependencies))
  await onShow()
  assert.equal(filter, 'special-offer-return-exception')
  assert.equal(storage.size, 0)
})

for (const [source, type] of [['platform', 'handoff_return_rescheduled'], ['external', 'handoff_schedule_changed']]) {
  test(source + ' 服务通知点击后按服务单编号读取，不请求租赁详情', async () => {
    const flags = { VITE_HANDOFF_SERVICES_ENABLED: 'true' }
    const identity = { value: { permissions: ['handoff.orders.view'] } }
    const useStaffIdentity = () => ({ identity, loadIdentity: async () => {} })
    const urls = []
    const ctx = createContext({ ref: value => ({ value }), useStaffIdentity, onShow() {}, uni: { navigateTo: ({ url }) => urls.push(url) } })
    runInContext(pageScript('workbench/notifications', flags), ctx)
    for (const kind of [type, 'handoff_service_due', 'handoff_return_store_changed', 'handoff_order_cancelled']) {
      runInContext("openOrder({ type: '" + kind + "', metadata: { orderId: 'service-1' } })", ctx)
      assert.equal(urls.at(-1), '/pages/value-fees/handoff-orders?id=service-1')
    }
    let load, show
    const requests = []
    const detail = createContext({ ref: value => ({ value }), useStaffIdentity, requireSession: () => true,
      onLoad: cb => { load = cb }, onShow: cb => { show = cb },
      request: async path => { requests.push(path); return { id: 'service-1', source } } })
    runInContext(pageScript('value-fees/handoff-orders', flags), detail)
    load({ id: urls[0].split('=')[1] })
    await show()
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(requests, ['/ops/v1/handoff-services/orders/service-1'])
    assert.equal(runInContext('items.value[0].source', detail), source)
    runInContext("openOrder({ type: 'rental_task_created', metadata: { orderId: 'r1' } })", ctx)
    assert.equal(urls.at(-1), '/pages/orders/detail?id=r1')
    identity.value.permissions = []
    runInContext("openOrder({ type: 'handoff_service_due', metadata: { orderId: 'service-1' } })", ctx)
    assert.equal(urls.length, 5)
  })
}

test('移动复核仅允许作废失权申请，响应丢失后可原样重试', async () => {
  const row = { taskId: 'task-1', id: 'request-1' }
  const posts = [], messages = []
  const ctx = createContext({ ref: value => ({ value }), onShow() {}, uni: { showToast: ({ title }) => messages.push(title) },
    request: async (path, options) => {
      if (!options) return path.endsWith('/pending') ? { ...row, canReview: true, revokeOnly: true } : posts.length ? [] : [row]
      posts.push(JSON.parse(JSON.stringify({ path, ...options })))
      if (posts.length === 1) throw new Error('响应丢失')
      return { status: 'expired' }
    } })
  const run = code => runInContext(code, ctx)
  run(pageScript('workbench/delegations'))
  await run('load()')
  await run('select(rows.value[0])')
  const review = decision => run("review(rows.value[0], '" + decision + "')")
  await review('revoke')
  run("note.value = '  已核实离岗  '")
  await review('approved')
  await review('rejected')
  assert.equal(posts.length, 0)
  run('selected.value.canReview = false')
  await review('revoke')
  run('selected.value.canReview = true; selected.value.revokeOnly = false')
  await review('revoke')
  run('selected.value.revokeOnly = true')
  assert.equal(posts.length, 0)
  await review('revoke')
  assert.equal(run('error.value'), '响应丢失')
  assert.equal(run('busy.value'), false)
  assert.equal(run('selected.value.id'), row.id)
  assert.equal(run('note.value.trim()'), '已核实离岗')
  await review('revoke')
  const expected = { path: '/ops/v1/handoff-delegations/task-1/request-1/review', method: 'POST', data: { decision: 'revoke', note: '已核实离岗' } }
  assert.deepEqual(posts, [expected, expected])
  assert.deepEqual(messages, ['申请已作废'])
  assert.equal(run('selected.value'), null)
  assert.equal(run('rows.value.length'), 0)
})

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function paethPredictor(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

function parseRgbaPng(buf) {
  assert.ok(buf.length >= 8, 'PNG 数据过短')
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG 文件头无效')
  let pos = 8
  let chunkIndex = 0
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let compressionMethod = -1
  let filterMethod = -1
  let interlaceMethod = -1
  let hasIhdr = false
  let hasIend = false
  let idatState = 'before'
  const idats = []
  while (pos < buf.length) {
    assert.ok(pos + 12 <= buf.length, 'PNG chunk 头部截断')
    const len = buf.readUInt32BE(pos)
    assert.ok(len <= 0x7fffffff && pos + 12 + len <= buf.length, 'PNG chunk 长度越界')
    const typeAndData = buf.subarray(pos + 4, pos + 8 + len)
    const typeBytes = buf.subarray(pos + 4, pos + 8)
    for (let i = 0; i < 4; i++) {
      const b = typeBytes[i]
      assert.ok(
        (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a),
        `PNG chunk 类型字节非法（index=${i}, byte=0x${b.toString(16).padStart(2, '0')}）`
      )
    }
    const type = typeBytes.toString('latin1')
    const data = buf.subarray(pos + 8, pos + 8 + len)
    const storedCrc = buf.readUInt32BE(pos + 8 + len)
    const computedCrc = crc32(typeAndData)
    assert.equal(computedCrc, storedCrc, `PNG chunk ${type} CRC-32 校验失败（计算=${computedCrc}, 存储=${storedCrc}）`)

    if (chunkIndex === 0) {
      assert.equal(type, 'IHDR', `PNG 第 1 个 chunk 必须为 IHDR，实际为 ${type}`)
    }

    if (type === 'IHDR') {
      assert.equal(hasIhdr, false, 'PNG 不允许包含重复的 IHDR chunk')
      assert.equal(len, 13, 'IHDR 长度必须为 13 字节')
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
      compressionMethod = data[10]
      filterMethod = data[11]
      interlaceMethod = data[12]
      hasIhdr = true
    } else if (type === 'IDAT') {
      assert.ok(hasIhdr, 'IDAT 必须出现在 IHDR 之后')
      assert.notEqual(idatState, 'ended', 'IDAT chunk 必须连续，不得被其他 chunk 隔断')
      idatState = 'reading'
      idats.push(data)
    } else {
      if (idatState === 'reading') idatState = 'ended'
      if (type === 'IEND') {
        assert.equal(hasIend, false, 'PNG 不允许包含重复的 IEND chunk')
        assert.equal(len, 0, `IEND 长度必须为 0 字节，实际为 ${len}`)
        hasIend = true
        pos += 12 + len
        assert.equal(pos, buf.length, 'IEND 必须为最后一个 chunk 且尾部不得有多余字节')
        break
      }
    }
    pos += 12 + len
    chunkIndex++
  }
  assert.ok(hasIhdr && hasIend && idats.length > 0, 'PNG 缺少必要 chunk（IHDR/IDAT/IEND）')
  assert.equal(pos, buf.length, 'PNG 尾部存在多余字节')
  assert.ok(width > 0 && height > 0, 'PNG 尺寸必须为正整数')
  assert.equal(bitDepth, 8, 'PNG 位深必须为 8')
  assert.equal(colorType, 6, 'PNG 必须为 RGBA（colorType=6）')
  assert.equal(compressionMethod, 0, `PNG compressionMethod 必须为 0，实际为 ${compressionMethod}`)
  assert.equal(filterMethod, 0, `PNG filterMethod 必须为 0，实际为 ${filterMethod}`)
  assert.equal(interlaceMethod, 0, `PNG interlaceMethod 必须为 0（非交错），实际为 ${interlaceMethod}`)

  const raw = inflateSync(Buffer.concat(idats))
  const bpp = 4
  const stride = width * bpp
  const expectedRawLength = height * (1 + stride)
  assert.equal(raw.length, expectedRawLength, `PNG 解压扫描行长度异常（实际=${raw.length}, 期望=${expectedRawLength}）`)

  const pixels = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1)
    const filterType = raw[rowStart]
    assert.ok(filterType >= 0 && filterType <= 4, `PNG 第 ${y} 行包含非法 filterType=${filterType}`)
    for (let x = 0; x < stride; x++) {
      const byte = raw[rowStart + 1 + x]
      const a = x >= bpp ? pixels[y * stride + x - bpp] : 0
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0
      const c = x >= bpp && y > 0 ? pixels[(y - 1) * stride + x - bpp] : 0
      let value = byte
      if (filterType === 1) value = (byte + a) & 0xff
      else if (filterType === 2) value = (byte + b) & 0xff
      else if (filterType === 3) value = (byte + ((a + b) >> 1)) & 0xff
      else if (filterType === 4) value = (byte + paethPredictor(a, b, c)) & 0xff
      pixels[y * stride + x] = value
    }
  }

  let transparentCount = 0
  let opaqueCount = 0
  let grayCount = 0
  let orangeCount = 0
  let tealCount = 0
  let whiteCount = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i]
    const g = pixels[i + 1]
    const b = pixels[i + 2]
    const a = pixels[i + 3]
    if (a === 0) {
      transparentCount++
      continue
    }
    if (a < 128) continue
    opaqueCount++
    if (Math.abs(r - 0x6e) <= 24 && Math.abs(g - 0x6a) <= 24 && Math.abs(b - 0x66) <= 24) grayCount++
    if (Math.abs(r - 0xff) <= 24 && Math.abs(g - 0x8a) <= 24 && Math.abs(b - 0x1f) <= 24) orangeCount++
    if (Math.abs(r - 0x05) <= 24 && Math.abs(g - 0x5e) <= 24 && Math.abs(b - 0x6b) <= 24) tealCount++
    if (r >= 235 && g >= 235 && b >= 235) whiteCount++
  }
  return { width, height, bitDepth, colorType, interlaceMethod, transparentCount, opaqueCount, grayCount, orangeCount, tealCount, whiteCount }
}

function assertTabBarIconPalette(png, mode, label = 'tabbar-icon') {
  assert.equal(png.bitDepth, 8, `${label} 位深必须为 8`)
  assert.equal(png.colorType, 6, `${label} 必须为 RGBA`)
  assert.equal(png.interlaceMethod, 0, `${label} 必须为非交错 PNG`)
  assert.ok(png.transparentCount > 0, `${label} 必须包含透明背景`)
  assert.ok(png.opaqueCount > 0, `${label} 必须包含有效前景像素`)

  if (mode === 'inactive') {
    assert.ok(
      png.grayCount / png.opaqueCount > 0.5,
      `${label} 未选图标必须以 #6E6A66 暖灰为主体（gray=${png.grayCount}, opaque=${png.opaqueCount}）`
    )
    assert.equal(png.orangeCount, 0, `${label} 未选图标不应包含活力橙 #FF8A1F 像素`)
    assert.equal(png.tealCount, 0, `${label} 未选图标不应包含旅途蓝 #055E6B 像素`)
    return
  }

  if (mode === 'active') {
    assert.ok(
      png.orangeCount / png.opaqueCount > 0.5,
      `${label} 激活图标必须以 #FF8A1F 活力橙占全部不透明像素严格多数（orange=${png.orangeCount}, opaque=${png.opaqueCount}）`
    )
    assert.ok(
      png.tealCount > 0 && png.tealCount / png.opaqueCount >= 0.05,
      `${label} 激活图标必须包含 #055E6B 旅途蓝点缀（teal=${png.tealCount}, opaque=${png.opaqueCount}）`
    )
    assert.ok(
      (png.orangeCount + png.tealCount + png.whiteCount) / png.opaqueCount > 0.8,
      `${label} 激活图标主体配色必须由活力橙、旅途蓝与白色线条构成（orange=${png.orangeCount}, teal=${png.tealCount}, white=${png.whiteCount}, opaque=${png.opaqueCount}）`
    )
    return
  }

  assert.fail(`未知图标校验模式：${mode}`)
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.isBuffer(type) ? type : Buffer.from(type, 'latin1')
  assert.equal(typeBuf.length, 4, 'PNG chunk 类型必须为 4 字节')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function makeIhdrData({ width, height, bitDepth = 8, colorType = 6, compressionMethod = 0, filterMethod = 0, interlaceMethod = 0 }) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = bitDepth
  ihdr[9] = colorType
  ihdr[10] = compressionMethod
  ihdr[11] = filterMethod
  ihdr[12] = interlaceMethod
  return ihdr
}

function buildSyntheticRawScanlines({ width, height, filterType = 0, pixelAt }) {
  const stride = width * 4
  const raw = Buffer.alloc(height * (1 + stride))
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + stride)
    raw[rowStart] = filterType
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelAt(x, y)
      const offset = rowStart + 1 + x * 4
      raw[offset] = r
      raw[offset + 1] = g
      raw[offset + 2] = b
      raw[offset + 3] = a
    }
  }
  return raw
}

function buildSyntheticRgbaPng({ width, height, filterType = 0, interlaceMethod = 0, rawBytes, pixelAt, idatSplits = 1 }) {
  const ihdr = makeIhdrData({ width, height, interlaceMethod })
  const raw = rawBytes ?? buildSyntheticRawScanlines({ width, height, filterType, pixelAt })
  const compressed = deflateSync(raw)
  const idatChunks = []
  const chunkSize = Math.max(1, Math.ceil(compressed.length / idatSplits))
  for (let offset = 0; offset < compressed.length; offset += chunkSize) {
    idatChunks.push(makePngChunk('IDAT', compressed.subarray(offset, offset + chunkSize)))
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    makePngChunk('IHDR', ihdr),
    ...idatChunks,
    makePngChunk('IEND', Buffer.alloc(0)),
  ])
}

test('移动管理端品牌 1C 标志、顶栏与底部导航图标资产回归校验', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(indexHtml.includes('href="/static/brand/ddrv-1c-favicon.svg"'))
  assert.ok(indexHtml.includes('href="/static/brand/ddrv-1c-favicon-32.png"'))
  assert.equal(existsSync(new URL('../static/brand/ddrv-1c-favicon.svg', import.meta.url)), true)
  assert.equal(existsSync(new URL('../static/brand/ddrv-1c-favicon-32.png', import.meta.url)), true)

  const pagesConfig = JSON.parse(readFileSync(new URL('../pages.json', import.meta.url), 'utf8'))
  for (const [routePath, expectedTitle] of [
    ['pages/vehicles/acceptance', '车辆入场验收'],
    ['pages/value-fees/handoff-orders', '取还车服务单'],
    ['pages/workbench/delegations', '总部代办复核'],
  ]) {
    const page = pagesConfig.pages.find(item => item.path === routePath)
    assert.ok(page, `缺少页面配置：${routePath}`)
    assert.equal(page.style.navigationBarTitleText, expectedTitle)
    assert.equal(page.style.navigationBarBackgroundColor, '#055E6B')
    assert.equal(page.style.navigationBarTextStyle, 'white')
  }

  assert.equal(pagesConfig.tabBar.color, '#6E6A66')
  assert.equal(pagesConfig.tabBar.selectedColor, '#FF8A1F')
  const expectedTabs = [
    { pagePath: 'pages/workbench/index', text: '工作台', iconPath: 'static/tabbar/workbench.png', selectedIconPath: 'static/tabbar/workbench-active.png' },
    { pagePath: 'pages/orders/index', text: '订单', iconPath: 'static/tabbar/orders.png', selectedIconPath: 'static/tabbar/orders-active.png' },
    { pagePath: 'pages/mine/index', text: '我的', iconPath: 'static/tabbar/mine.png', selectedIconPath: 'static/tabbar/mine-active.png' },
  ]
  assert.deepEqual(pagesConfig.tabBar.list, expectedTabs)

  for (const tab of expectedTabs) {
    const inactiveUrl = new URL('../' + tab.iconPath, import.meta.url)
    const activeUrl = new URL('../' + tab.selectedIconPath, import.meta.url)
    assert.equal(existsSync(inactiveUrl), true, `缺少未选图标：${tab.iconPath}`)
    assert.equal(existsSync(activeUrl), true, `缺少选中图标：${tab.selectedIconPath}`)

    const inactive = parseRgbaPng(readFileSync(inactiveUrl))
    assert.equal(inactive.width, 81)
    assert.equal(inactive.height, 81)
    assertTabBarIconPalette(inactive, 'inactive', tab.iconPath)

    const active = parseRgbaPng(readFileSync(activeUrl))
    assert.equal(active.width, 81)
    assert.equal(active.height, 81)
    assertTabBarIconPalette(active, 'active', tab.selectedIconPath)
  }

  assert.equal(existsSync(new URL('../static/brand/ddrv-1c-horizontal-darkbg.png', import.meta.url)), true)
  assert.equal(existsSync(new URL('../static/brand/wordmark-official-transparent.png', import.meta.url)), true)
  assert.equal(existsSync(new URL('../static/brand/ddrv-1c-horizontal-color.png', import.meta.url)), false)

  for (const pageFile of ['../pages/login/index.vue', '../pages/workbench/index.vue']) {
    const source = readFileSync(new URL(pageFile, import.meta.url), 'utf8')
    assert.ok(source.includes('var(--dd-teal-800, #044A54)'), `${pageFile} 缺少深旅途蓝头部品牌容器`)
    assert.ok(source.includes('/static/brand/ddrv-1c-horizontal-darkbg.png'), `${pageFile} 未引用横版深底 PNG 品牌标`)
    assert.ok(source.includes('/static/brand/wordmark-official-transparent.png'), `${pageFile} 未引用官方注册字标`)
    assert.ok(source.includes('filter: brightness(0) invert(1)'), `${pageFile} 官方字标缺少反白滤镜`)
    assert.equal(source.includes('ddrv-1c-horizontal-color.png'), false, `${pageFile} 不应引用已清理的浅底横标`)
    assert.equal(source.includes('.svg'), false, `${pageFile} 页面不应直接引用本地 SVG`)
  }
})

test('TabBar PNG 解析与配色校验接受合法合成正例，并严格拒绝结构畸形与配色异常反例', () => {
  // 合成合法正例：有效 CRC-32 + 非交错 + 合规 inactive/active 配色 + 多连续 IDAT
  const validInactivePng = buildSyntheticRgbaPng({
    width: 10,
    height: 10,
    pixelAt: (_x, y) => (y < 2 ? [0, 0, 0, 0] : [0x6e, 0x6a, 0x66, 255]),
  })
  assertTabBarIconPalette(parseRgbaPng(validInactivePng), 'inactive', 'valid-inactive.png')

  const validActivePng = buildSyntheticRgbaPng({
    width: 10,
    height: 10,
    pixelAt: (_x, y) => {
      if (y < 2) return [0, 0, 0, 0]
      if (y < 8) return [0xff, 0x8a, 0x1f, 255]
      return [0x05, 0x5e, 0x6b, 255]
    },
  })
  assertTabBarIconPalette(parseRgbaPng(validActivePng), 'active', 'valid-active.png')

  const validMultiIdatPng = buildSyntheticRgbaPng({
    width: 10,
    height: 10,
    idatSplits: 2,
    pixelAt: (_x, y) => {
      if (y < 2) return [0, 0, 0, 0]
      if (y < 8) return [0xff, 0x8a, 0x1f, 255]
      return [0x05, 0x5e, 0x6b, 255]
    },
  })
  assertTabBarIconPalette(parseRgbaPng(validMultiIdatPng), 'active', 'valid-multi-idat.png')

  // 既有 5 类语义反例（均基于真实 CRC-32 合法容器构造）
  const invalidFilterPng = buildSyntheticRgbaPng({
    width: 4,
    height: 4,
    filterType: 5,
    pixelAt: () => [0x6e, 0x6a, 0x66, 255],
  })
  assert.throws(() => parseRgbaPng(invalidFilterPng), /非法 filterType=5/)

  const truncatedRawPng = buildSyntheticRgbaPng({
    width: 4,
    height: 4,
    rawBytes: Buffer.alloc(4 * (1 + 4 * 4) - 3),
  })
  assert.throws(() => parseRgbaPng(truncatedRawPng), /扫描行长度异常/)

  const blueInactivePng = buildSyntheticRgbaPng({
    width: 10,
    height: 10,
    pixelAt: (_x, y) => (y < 2 ? [0, 0, 0, 0] : [0x05, 0x5e, 0x6b, 255]),
  })
  assert.throws(
    () => assertTabBarIconPalette(parseRgbaPng(blueInactivePng), 'inactive', 'blue-inactive.png'),
    /#6E6A66 暖灰/
  )

  const blueWithSevenOrangeDotsPng = buildSyntheticRgbaPng({
    width: 10,
    height: 10,
    pixelAt: (x, y) => {
      if (y < 2) return [0, 0, 0, 0]
      if (y === 2 && x < 7) return [0xff, 0x8a, 0x1f, 255]
      return [0x05, 0x5e, 0x6b, 255]
    },
  })
  assert.throws(
    () => assertTabBarIconPalette(parseRgbaPng(blueWithSevenOrangeDotsPng), 'active', 'blue-7-orange.png'),
    /#FF8A1F 活力橙占全部不透明像素严格多数/
  )

  const pureOrangeActivePng = buildSyntheticRgbaPng({
    width: 10,
    height: 10,
    pixelAt: (_x, y) => (y < 2 ? [0, 0, 0, 0] : [0xff, 0x8a, 0x1f, 255]),
  })
  assert.throws(
    () => assertTabBarIconPalette(parseRgbaPng(pureOrangeActivePng), 'active', 'pure-orange-active.png'),
    /#055E6B 旅途蓝点缀/
  )

  // 6 类 RFC 2083 结构反例
  const pngSig = Buffer.from('89504e470d0a1a0a', 'hex')
  const baseIhdr = makePngChunk('IHDR', makeIhdrData({ width: 4, height: 4 }))
  const baseCompressed = deflateSync(buildSyntheticRawScanlines({ width: 4, height: 4, pixelAt: () => [0x6e, 0x6a, 0x66, 255] }))
  const baseIdat = makePngChunk('IDAT', baseCompressed)
  const baseIend = makePngChunk('IEND', Buffer.alloc(0))

  // 1. interlaceMethod === 1（CRC 合法仍拒绝）
  const interlacedPng = buildSyntheticRgbaPng({
    width: 4,
    height: 4,
    interlaceMethod: 1,
    pixelAt: () => [0x6e, 0x6a, 0x66, 255],
  })
  assert.throws(() => parseRgbaPng(interlacedPng), /interlaceMethod 必须为 0/)

  // 2. 错误 chunk CRC（篡改 IHDR CRC 任意 1 bit）
  const badCrcPng = Buffer.from(validInactivePng)
  badCrcPng[8 + 8 + 13] ^= 0x01
  assert.throws(() => parseRgbaPng(badCrcPng), /CRC-32 校验失败/)

  // 3. IDAT 出现在 IHDR 之前（每个 chunk CRC 合法）
  const idatBeforeIhdrPng = Buffer.concat([pngSig, baseIdat, baseIhdr, baseIend])
  assert.throws(() => parseRgbaPng(idatBeforeIhdrPng), /第 1 个 chunk 必须为 IHDR/)

  // 4. 重复 IHDR chunk（每个 chunk CRC 合法）
  const duplicateIhdrPng = Buffer.concat([pngSig, baseIhdr, baseIhdr, baseIdat, baseIend])
  assert.throws(() => parseRgbaPng(duplicateIhdrPng), /重复的 IHDR/)

  // 5. 非零长度 IEND 以及 IEND 后存在多余字节/追加 chunk
  const nonZeroIendPng = Buffer.concat([pngSig, baseIhdr, baseIdat, makePngChunk('IEND', Buffer.from([0x00]))])
  assert.throws(() => parseRgbaPng(nonZeroIendPng), /IEND 长度必须为 0/)

  const trailingBytesAfterIendPng = Buffer.concat([validInactivePng, Buffer.from([0x00])])
  assert.throws(() => parseRgbaPng(trailingBytesAfterIendPng), /尾部不得有多余字节/)

  const extraChunkAfterIendPng = Buffer.concat([validInactivePng, makePngChunk('tEXt', Buffer.from('note\0extra'))])
  assert.throws(() => parseRgbaPng(extraChunkAfterIendPng), /尾部不得有多余字节/)

  // 6. 非连续 IDAT（IDAT -> tEXt -> IDAT，所有 chunk CRC 均合法）
  const mid = Math.max(1, Math.floor(baseCompressed.length / 2))
  const nonContiguousIdatPng = Buffer.concat([
    pngSig,
    baseIhdr,
    makePngChunk('IDAT', baseCompressed.subarray(0, mid)),
    makePngChunk('tEXt', Buffer.from('sep\0gap')),
    makePngChunk('IDAT', baseCompressed.subarray(mid)),
    baseIend,
  ])
  assert.throws(() => parseRgbaPng(nonContiguousIdatPng), /IDAT chunk 必须连续/)

  // 7. 3 项高位类型字节伪装反例（0xC9 伪装 IHDR / IDAT / IEND，均按篡改后的 type+data 重算合法 CRC-32）
  const highBitIhdrPng = Buffer.concat([
    pngSig,
    makePngChunk(Buffer.from([0xc9, 0x48, 0x44, 0x52]), makeIhdrData({ width: 4, height: 4 })),
    baseIdat,
    baseIend,
  ])
  assert.throws(() => parseRgbaPng(highBitIhdrPng), /chunk 类型字节非法/)

  const highBitIdatPng = Buffer.concat([
    pngSig,
    baseIhdr,
    makePngChunk(Buffer.from([0xc9, 0x44, 0x41, 0x54]), baseCompressed),
    baseIend,
  ])
  assert.throws(() => parseRgbaPng(highBitIdatPng), /chunk 类型字节非法/)

  const highBitIendPng = Buffer.concat([
    pngSig,
    baseIhdr,
    baseIdat,
    makePngChunk(Buffer.from([0xc9, 0x45, 0x4e, 0x44]), Buffer.alloc(0)),
  ])
  assert.throws(() => parseRgbaPng(highBitIendPng), /chunk 类型字节非法/)
})

test('移动新建托管绑定须选新方案，编辑保留历史合同原比例', async () => {
  const filename = new URL('../components/HostingBindingEditor.vue', import.meta.url)
  const { descriptor } = parse(readFileSync(filename, 'utf8'))
  const script = descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const requests = []
  const createEditor = (binding) => {
    const context = createContext({
      defineProps: () => ({ binding }), defineEmits: () => () => {},
      ref: value => ({ value }), reactive: value => value, computed: getter => ({ get value() { return getter() } }),
      request: async (url, options) => requests.push({ url, ...options })
    })
    return runInContext(`${script}\n;({ form, owner, vehicle, error, save })`, context)
  }
  const editor = createEditor(null)
  assert.ok(!editor.form.revenueSharePercent)
  editor.owner.value = { id: 'owner' }
  editor.vehicle.value = { id: 'vehicle' }
  Object.assign(editor.form, { plateNumber: '沪A12345', reason: '测试新增' })
  for (const revenueSharePercent of [undefined, 60, 70]) {
    editor.form.revenueSharePercent = revenueSharePercent
    await editor.save()
    assert.match(editor.error.value, /30% 或 40%/)
  }
  assert.equal(requests.length, 0)
  for (const revenueSharePercent of [30, 40]) {
    editor.form.revenueSharePercent = revenueSharePercent
    await editor.save()
    assert.equal(requests.at(-1).data.revenueSharePercent, revenueSharePercent)
  }
  for (const revenueSharePercent of [60, 70]) {
    const historical = createEditor({ id: 'legacy', revenueSharePercent, plateNumber: '沪A12345', account: { id: 'owner' }, vehicle: { id: 'vehicle' } })
    historical.form.reason = '测试编辑'
    await historical.save()
    assert.equal(requests.at(-1).method, 'PATCH')
    assert.equal('revenueSharePercent' in requests.at(-1).data, false)
  }
})

const salesActions = ['view', 'manage', 'payment', 'refund', 'complete']
for (const permissions of [...salesActions.map(key => ['sales_orders.' + key]), ['sales_orders.payment', 'finance.view'], ['finance.view'], ['*'], ['sales_orders.*']]) {
  for (const headquarters of [true, false]) test(`销售订单 ${headquarters ? '总部' : '门店'} ${permissions.join('、')} 的页面和组件请求`, async () => {
    let show, mounted
    const calls = []
    const order = { id: '1', status: 'paid', businessType: 'used_vehicle_sale', totalAmountCents: 500, paidAmountCents: 200, refundedAmountCents: 0, vehicleId: 'car', updatedAt: '版本一' }
    const request = async (url, options = {}) => {
      calls.push([url, options.data])
      if (url.endsWith('/buyer')) return { id: 'buyer-id', nickname: '买方', maskedPhone: '138****0000' }
      return { ...order, items: [order], total: 1, page: 1, hasMore: true }
    }
    const common = { ref: value => ({ value }), computed: get => ({ get value() { return get() } }), request,
      onShow(fn) { show = fn }, onUnload() {}, onMounted(fn) { mounted = fn }, onBeforeUnmount() {},
      getSessionAccountId: () => '员工', requireSession: () => true, defineEmits: () => () => {},
      uni: { showModal({ success }) { success({ confirm: true }) }, showToast() {} } }
    const ctx = createContext({ ...common })
    salesContext(ctx, permissions, headquarters)
    const run = expr => runInContext(expr, ctx)
    run(pageScript('mall/sales')); await show(); await run("toggle('1')")
    const access = run('access.value')
    const read = headquarters && salesActions.some(key => permissions.includes('sales_orders.' + key))
    assert.equal(access.read, read)
    assert.equal(calls.length, read ? 2 : 0)
    const manage = read && permissions.includes('sales_orders.manage')
    await run("choose('cancelled'); reason.value='核对'; saveStatus()")
    await run('reserve()')
    assert.equal(calls.find(([url]) => url.endsWith('/status'))?.[1].expectedUpdatedAt, manage ? '版本一' : undefined)
    assert.equal(calls.some(([url]) => url.endsWith('/reserve')), manage)
    function component(name) {
      const scope = createContext({ ...common, defineProps: () => ({ order, access, orderId: '' }) })
      runInContext(pageScript('../components/SalesOrder' + name), scope)
      return expr => runInContext(expr, scope)
    }
    const setup = component('Setup')
    await setup("phone.value='13800000000'; findBuyer()")
    await setup('loadOptions(1)')
    await setup("selected.value={id:'car'}; amount.value='1'; submit()")
    assert.equal(calls.some(([url]) => url.endsWith('/buyer')), manage)
    assert.equal(calls.some(([url]) => url.endsWith('/options')), manage)
    assert.equal(calls.some(([, data]) => data?.buyerAccountId === 'buyer-id'), manage)
    const receipts = component('Receipts')
    await mounted(); await receipts('load(1)'); await receipts('load(2)')
    assert.equal(calls.filter(([url]) => url.endsWith('/financial-events')).length, read && permissions.includes('finance.view') ? 3 : 0)
    for (const kind of ['payment', 'refund']) {
      await receipts(`begin('${kind}'); reference.value='编号一'; amount.value='1'; submit()`)
      assert.equal(calls.some(([url]) => url.endsWith('/' + kind)), read && permissions.includes('sales_orders.' + kind))
    }
    const fulfillment = component('Fulfillment')
    assert.equal(fulfillment('canTransfer.value'), manage)
    for (const kind of ['delivery', 'transfer-evidence', 'complete']) {
      if (kind === 'complete') order.status = 'delivered'
      await fulfillment(`begin('${kind}'); reference.value='编号一'; remark.value='核对'; date.value='2026-01-01'; time.value='12:00'; assets.value=[{id:'asset'}]; save()`)
      assert.equal(calls.some(([url]) => url.endsWith('/' + kind)), kind === 'complete' ? read && permissions.includes('sales_orders.complete') : manage)
    }
    if (!read) assert.equal(calls.length, 0)
  })
}

for (const [errorCode, message] of [
  ['SALES_ORDER_PERMISSION_DENIED', '当前账号没有平台操作权限'],
  ['SALES_ORDER_OPERATOR_CONFLICT', '建单人或销售履约经办人不能办理本单收款、退款或完结'],
  ['SALES_ORDER_SELF_REFUND', '收款人不能办理本单退款'],
]) test(`销售请求和凭证上传保留 ${errorCode} 中文原文`, async () => {
  const ctx = createContext({ uni: { getStorageSync: () => ({ token: 'token' }),
    request: ({ success }) => success({ statusCode: 403, data: { errorCode, message } }),
    uploadFile: ({ success }) => success({ statusCode: 403, data: JSON.stringify({ errorCode, message }) }) } })
  const api = readFileSync(new URL('../utils/api.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '').replaceAll('import.meta.env.VITE_API_BASE_URL', "'https://example.invalid'")
  runInContext(api, ctx)
  for (const expr of ["request('/ops/v1/sales-orders/1/refund')", "uploadPhoto('/ops/v1/sales-orders/1/transfer-evidence/upload', 'tmp')"]) {
    await assert.rejects(runInContext(expr, ctx), error => error.message === message)
  }
})
