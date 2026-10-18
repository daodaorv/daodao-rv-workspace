import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import ElementPlus from 'element-plus'
import { createMemoryHistory, createRouter } from 'vue-router'
import ServiceCenterPage from '../src/modules/cooperation/ServiceCenterPage.vue'

const state = vi.hoisted(() => ({ permissions: ['fulfillment.dispatch'], enabled: true }))
vi.mock('../src/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: (code: string) => state.permissions.includes(code) }) }))
vi.mock('../src/config/business-features', () => ({ get cooperationManagementEnabled() { return state.enabled } }))
let app: App, host: HTMLDivElement
const requests: string[] = []
let failed = false
let appointmentOptions = false
async function settle() { for (let i = 0; i < 8; i++) { await new Promise(resolve => setTimeout(resolve, 0)); await nextTick() } }
async function mount(query = '') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/cooperation/services', component: ServiceCenterPage }, { path: '/cooperation/service-catalog', component: { template: '<div />' } }] })
  await router.push('/cooperation/services' + query); await router.isReady()
  host = document.createElement('div'); document.body.append(host)
  app = createApp(ServiceCenterPage); app.use(router).use(ElementPlus); app.mount(host); await settle()
}
async function click(text: string) {
  const el = [...document.querySelectorAll<HTMLElement>('button,[role=tab]')].find(el => el.textContent?.trim() === text)
  expect(el, text).toBeTruthy(); el!.click(); await settle()
}
beforeEach(() => {
  requests.length = 0; failed = false; appointmentOptions = false; state.permissions = ['fulfillment.dispatch']; state.enabled = true
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    requests.push(String(url))
    if (failed && url.includes('service-work-orders?')) return new Response(JSON.stringify({ code: 500, message: '工单暂时不可用' }), { status: 500 })
    let data: unknown = { items: [], total: 41, page: 1, pageSize: 20 }
    if (url.includes('service-catalog')) data = [
      { id: 'svc-cleaning', serviceCode: 'cleaning', name: '整备清洁', category: 'fulfillment', businessLines: ['rental'], requiresExecutor: true, customerVisible: false, status: 'active', version: 1, supportedFlows: ['work_order', 'fixed_package'] },
      { id: 'svc-repair', serviceCode: 'repair', name: '未接入维修', category: 'aftersale', businessLines: ['aftersale'], requiresExecutor: true, customerVisible: false, status: 'active', version: 1, supportedFlows: [] },
    ]
    if (url.includes('service-packages') || url.includes('service-executors')) data = []
    if (url.includes('/stores')) data = { stores: [] }
    if (url.includes('/vehicles')) data = { vehicles: [{ id: 'v2', name: '外部订单车辆', licensePlate: '浙B12345', vehicleType: 'motorhome_c', sourceType: 'partner', sourceOwnerId: 'p2', storeId: 's1', store: { id: 's1', name: '服务门店' } }, { id: 'v3', name: '平台自营车辆', licensePlate: '浙C12345', vehicleType: 'motorhome_c', sourceType: 'self_operated', sourceOwnerId: null, storeId: 's1', store: { id: 's1', name: '服务门店' } }], pagination: { total: 2, page: 1, pageSize: 50 } }
    if (appointmentOptions && url.includes('service-options')) data = { partners: [], quotes: [], stores: [{ id: 's1', name: '服务门店' }], orders: [
      { id: 'o1', orderNo: 'DD-001', orderType: 'platform', vehicleId: 'v1', vehicleName: '平台订单车辆', licensePlate: '浙A12345', vehicleType: 'motorhome_c', vehicleSourceType: 'hosting', vehicleSourceName: '张先生托管车辆', partnerId: 'p1', storeId: 's1', contactName: '联系人', contactPhone: '13800000000' },
      { id: 'o2', orderNo: 'EXT-001', orderType: 'external', vehicleId: 'v2', vehicleName: '外部订单车辆', licensePlate: '浙B12345', vehicleType: 'motorhome_c', vehicleSourceType: 'partner', vehicleSourceName: '合作方车辆', partnerId: 'p2', storeId: 's1', contactName: '外部客户', contactPhone: '13800000001' },
    ] }
    if (appointmentOptions && url.includes('service-catalog')) data = [{ id: 'parking', name: '目录停车名称', serviceCode: 'parking', status: 'active', supportedFlows: ['appointment'] }, { id: 'handover', name: '目录取还名称', serviceCode: 'handover', status: 'active', supportedFlows: ['appointment'] }, { id: 'repair', name: '不能预约的维修', serviceCode: 'repair', status: 'active', supportedFlows: ['inquiry'] }]
    if (url.includes('procurement-orders?')) data = { items: [{ id: 'po1', procurementNo: 'PO-001', serviceName: '空调维修', quotedCents: 10000, pricingUnit: 'fixed', status: 'pending_acceptance', partnerId: 'p1', evidenceAssetIds: ['asset/1'] }], total: 41 }
    if (url.includes('/media-assets/')) return new Response('proof', { headers: { 'content-type': 'image/png' } })
    return new Response(JSON.stringify({ code: 0, data }), { status: 200 })
  }))
})
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.unstubAllGlobals() })
describe('服务履约中心运行行为', () => {
  it('预约先选订单，自动回显车辆来源和资金方向，服务项目读取平台目录', async () => {
    state.permissions = ['cooperation.services.manage']; appointmentOptions = true
    await mount(); await click('录入服务预约')
    const dialog = document.querySelector('.service-dialog')!
    expect(dialog.textContent).toContain('订单来源')
    expect(dialog.textContent).not.toContain('车辆所属合作方')
    expect(dialog.textContent).not.toContain('付款责任方')
    const select = dialog.querySelector<HTMLElement>('[data-testid="appointment-order"] .el-select__wrapper')!
    select.click(); await settle(); await clickOption('DD-001')
    expect(dialog.textContent).toContain('张先生托管车辆')
    expect(dialog.textContent).toContain('合作门店应付')
    expect((dialog.querySelector('input[aria-label="车辆名称"]') as HTMLInputElement).value).toBe('平台订单车辆')
    expect(dialog.textContent).toContain('目录停车名称')
    expect(dialog.textContent).not.toContain('不能预约的维修')
    expect(dialog.textContent).not.toContain('不能预约的维修')
    expect(requests.some(url => url.includes('/vehicles'))).toBe(false)
  })
  it('外部订单选择门店和车辆后提交平台应收预约', async () => {
    state.permissions = ['cooperation.services.manage']; appointmentOptions = true
    await mount(); await click('录入服务预约')
    const dialog = document.querySelector('.service-dialog')!
    ;[...dialog.querySelectorAll<HTMLElement>('.el-radio')].find(el => el.textContent?.includes('外部订单'))!.click(); await settle()
    const externalNo = dialog.querySelector<HTMLInputElement>('input[placeholder="填写合作商侧订单号"]')!
    setInput(externalNo, 'EXT-900')
    const selects = [...dialog.querySelectorAll<HTMLElement>('.vehicle-library-select .el-select__wrapper')]
    selects[0].click(); await settle(); await clickOption('服务门店')
    selects[1].click(); await settle(); expect(document.body.textContent).not.toContain('平台自营车辆'); await clickOption('外部订单车辆')
    ;[...dialog.querySelectorAll<HTMLElement>('.el-radio')].find(el => el.textContent?.includes('目录停车名称'))!.click(); await settle()
    const start = dialog.querySelector<HTMLInputElement>('.el-date-editor input')!
    setInput(start, '2026-10-17 10:00:00')
    expect(dialog.textContent).toContain('平台应收')
    expect(dialog.textContent).toContain('合作商车辆')
    const submit = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === '提交预约')!
    expect(submit.disabled).toBe(false)
    submit.click(); await settle()
    const post = vi.mocked(fetch).mock.calls.find(([, options]) => options?.method === 'POST')
    expect(post).toBeTruthy()
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ orderType: 'external', externalOrderNo: 'EXT-900', vehicleId: 'v2', storeId: 's1', serviceCode: 'parking' })
  })
  it('采购详情可定位关联询价和履约工单，并传递过滤编号', async () => {
    state.permissions = ['cooperation.services.manage', 'fulfillment.dispatch']
    await mount('?tab=procurements'); await click('查看'); await click('查看履约工单')
    expect(requests.some(url => url.includes('service-work-orders?') && url.includes('sourceNo=PO-001'))).toBe(true)
    await click('采购询价')
    expect(requests.filter(url => url.includes('service-inquiries?')).at(-1)).not.toContain('sourceNo=PO-001')
  })
  it('订单预约未填写服务项目时不提交旧接口', async () => {
    state.permissions = ['cooperation.services.manage']; appointmentOptions = true
    await mount(); await click('录入服务预约')
    await clickOptionAfterOpeningOrder('DD-001')
    const dialog = document.querySelector('.service-dialog')!
    expect(dialog.textContent).not.toContain('订单预约接口尚未就绪')
    const submit = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === '提交预约')!
    expect(submit.disabled).toBe(true)
    expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
  })
  it('仅调度权限只请求工单，不请求采购、预约或收费规则', async () => {
    await mount()
    expect(requests.some(url => url.includes('service-work-orders?'))).toBe(true)
    expect(requests.some(url => /cooperation\/(services|service-inquiries|procurement-orders)|commission/.test(url))).toBe(false)
    expect(host.textContent).not.toContain('采购询价')
    expect(host.textContent).not.toContain('维护整备套餐')
  })
  it('按页签加载，采购翻页请求第二页', async () => {
    state.permissions = ['cooperation.services.manage', 'fulfillment.dispatch']
    await mount()
    expect(requests.some(url => url.includes('procurement-orders?'))).toBe(false)
    await click('采购履约')
    expect(requests.some(url => url.includes('procurement-orders?page=1'))).toBe(true)
    expect(requests.some(url => url.includes('service-inquiries?'))).toBe(false)
    const next = host.querySelector<HTMLButtonElement>('.btn-next'); expect(next).toBeTruthy(); next!.click(); await settle()
    expect(requests.some(url => url.includes('procurement-orders?page=2'))).toBe(true)
    await click('采购询价')
    expect(requests.some(url => url.includes('service-inquiries?page=1'))).toBe(true)
  })
  it('工单失败保留页码和筛选，重试同一个查询', async () => {
    await mount('?tab=work-orders')
    failed = true
    host.querySelector<HTMLButtonElement>('.btn-next')!.click(); await settle()
    expect(host.textContent).toContain('工单暂时不可用')
    const previous = requests.at(-1)
    failed = false; await click('重试')
    expect(requests.at(-1)).toBe(previous)
    expect(requests.at(-1)).toContain('page=2')
  })
  it('采购详情通过鉴权接口查看证据且不自动验收', async () => {
    URL.createObjectURL = vi.fn().mockReturnValue('blob:procurement-proof')
    URL.revokeObjectURL = vi.fn()
    state.permissions = ['cooperation.services.manage']; await mount('?tab=procurements')
    await click('查看'); await click('查看证据 1')
    expect(requests.some(url => url.includes('/v1/media-assets/asset%2F1/content'))).toBe(true)
    expect(document.querySelector('img[alt="采购完工证据"]')?.getAttribute('src')).toBe('blob:procurement-proof')
    expect(requests.some(url => url.endsWith('/accept'))).toBe(false)
  })
  it('开关关闭保留调度且隐藏合作采购', async () => {
    state.enabled = false; state.permissions = ['cooperation.services.manage', 'fulfillment.dispatch']; await mount('?tab=inquiries')
    expect(requests.some(url => /cooperation\//.test(url))).toBe(false)
    expect(requests.some(url => url.includes('service-work-orders?'))).toBe(true)
  })
  it('人工补录要求原因和关联，并只提供已接入工单流程的目录服务', async () => {
    state.permissions = ['cooperation.services.manage', 'fulfillment.dispatch']
    await mount('?tab=work-orders')
    await click('人工补录任务')
    await click('发布')
    expect(host.textContent).toContain('请填写人工补录原因、关联单号')
    expect(requests.filter(url => url.endsWith('/service-work-orders'))).toHaveLength(0)
    const dialog = document.querySelector('.el-dialog')!
    const serviceField = [...dialog.querySelectorAll('.el-form-item')].find(el => el.querySelector('label')?.textContent === '服务项目')
    serviceField!.querySelector<HTMLElement>('.el-select')!.click(); await settle()
    expect([...document.querySelectorAll('.el-select-dropdown__item')].map(el => el.textContent)).not.toContain('未接入维修')
  })
  it('仅调度账号打开补录不请求合作目录、执行主体管理或无权门店车辆接口', async () => {
    await mount('?tab=work-orders')
    await click('人工补录任务')
    expect(requests.some(url => /service-catalog|service-executors|\/stores|\/vehicles/.test(url))).toBe(false)
    expect(requests.some(url => url.includes('service-packages'))).toBe(true)
  })
})
async function clickOption(text: string) {
  const option = [...document.querySelectorAll<HTMLElement>('.el-select-dropdown__item')].find(el => el.textContent?.includes(text))
  expect(option, text).toBeTruthy(); option!.click(); await settle()
}
async function clickOptionAfterOpeningOrder(text: string) {
  document.querySelector<HTMLElement>('[data-testid="appointment-order"] .el-select__wrapper')!.click()
  await settle(); await clickOption(text)
}
function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }))
}
