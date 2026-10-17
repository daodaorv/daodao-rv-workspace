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
  requests.length = 0; failed = false; state.permissions = ['fulfillment.dispatch']; state.enabled = true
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
    if (url.includes('procurement-orders?')) data = { items: [{ id: 'po1', procurementNo: 'PO-001', serviceName: '空调维修', quotedCents: 10000, pricingUnit: 'fixed', status: 'pending_acceptance', partnerId: 'p1', evidenceAssetIds: ['asset/1'] }], total: 41 }
    if (url.includes('/media-assets/')) return new Response('proof', { headers: { 'content-type': 'image/png' } })
    return new Response(JSON.stringify({ code: 0, data }), { status: 200 })
  }))
})
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.unstubAllGlobals() })
describe('服务履约中心运行行为', () => {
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
