import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, type App } from 'vue'
import PartnerVehiclesPanel from '../src/modules/cooperation/components/PartnerVehiclesPanel.vue'
import CooperationPartnersPage from '../src/modules/cooperation/CooperationPartnersPage.vue'
import ElementPlus from 'element-plus'

const access = vi.hoisted(() => ({ enabled: true, manage: true }))
vi.mock('../src/config/business-features', () => ({ get cooperationManagementEnabled() { return access.enabled } }))
vi.mock('../src/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => access.manage, profile: { roles: [], permissions: [] } }) }))
let app: App, host: HTMLDivElement
let props: { partnerId: string }
let calls: Array<{ url: string; body?: Record<string, unknown> }>
let failWrite = false
let delayed: ((value: Response) => void) | undefined
const response = (data: unknown) => new Response(JSON.stringify({ code: 0, data }), { status: 200 })
const partner = (id: string, page = 1) => ({ id, name: `主体${id}`, partnerNo: id, entityName: '测试企业', entityType: 'company', contactName: '联系人', contactPhone: '13800000000', storeScopeMode: 'selected_stores', storeIds: [], remark: '', settlementAccounts: [], resourceBindings: [], serviceCapabilities: [], serviceQuotes: [], status: 'active', roles: [{ role: 'agency', status: 'active' }, { role: 'operator', status: 'active' }], vehicles: [{ id: `v${page}`, name: `${id}来源第${page}页`, licensePlate: '粤A1', storeName: '门店', status: 'available', intakeAt: null }], vehiclesTotal: 42, vehiclesPage: page, vehiclesPageSize: 20 })
const assignment = (id: string, status: string, page: number) => ({ id: `a${page}`, partnerId: id, vehicleId: 'v1', partner: { id, name: `主体${id}`, status: 'active' }, vehicle: { id: 'v1', name: `${id}${status}第${page}页`, licensePlate: '粤A1', sourceType: 'self_operated', sourceOwnerId: null }, status, basisPoints: 1800, reason: '平台分配', endReason: status === 'ended' ? '到期收回' : null, startedAt: '2026-10-16T00:00:00Z', endedAt: null })
async function settle() { for (let i = 0; i < 5; i++) { await new Promise(r => setTimeout(r, 0)); await nextTick() } }
async function mount() { host = document.createElement('div'); document.body.append(host); props = reactive({ partnerId: 'p1' }); app = createApp({ render: () => h(PartnerVehiclesPanel, props) }); app.mount(host); await settle() }
async function click(text: string) { const button = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === text); expect(button, text).toBeTruthy(); button!.click(); await settle() }
async function input(label: string, value: string) { const element = host.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${label}"]`)!; expect(element, label).toBeTruthy(); element.value = value; element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); await nextTick() }
beforeEach(() => {
  access.enabled = true; access.manage = true; calls = []; failWrite = false; delayed = undefined
  vi.stubGlobal('fetch', vi.fn(async (raw: string, init?: RequestInit) => {
    const url = new URL(raw, 'http://localhost'); const body = init?.body ? JSON.parse(String(init.body)) : undefined; calls.push({ url: url.pathname + url.search, body })
    if (init?.method === 'POST') return failWrite ? new Response(JSON.stringify({ code: 409, message: '资格已变化，输入已保留' }), { status: 409 }) : response(assignment('p1', 'active', 1))
    if (url.pathname.endsWith('/profile')) { const id = url.pathname.split('/').at(-2)!; if (id === 'slow') return new Promise<Response>(resolve => { delayed = resolve }); return response(partner(id, Number(url.searchParams.get('vehiclesPage') || 1))) }
    if (url.pathname.endsWith('/vehicle-operating-assignments')) return response({ items: [assignment(url.searchParams.get('partnerId')!, url.searchParams.get('status')!, Number(url.searchParams.get('page')))], total: 42, page: Number(url.searchParams.get('page')), pageSize: 20 })
    if (url.pathname.endsWith('/parties')) return response({ items: [{ id: 'p2', name: '目标代理商', roles: ['agency', 'operator'] }], total: 1, page: 1, pageSize: 20 })
    if (url.pathname.endsWith('/partners')) return response({ items: [partner('p1')], total: 1 })
    if (url.pathname.endsWith('/users')) return response({ users: [], pagination: { total: 0 } })
    if (url.pathname.endsWith('/stores') || url.pathname.endsWith('/service-catalog') || url.pathname.endsWith('/supplier-products')) return response([])
    if (url.pathname.endsWith('/vehicles')) return response({ vehicles: [{ id: 'v1', name: '可分配车辆', licensePlate: '粤A1' }], pagination: { total: 1, page: 1, pageSize: 20 } })
    throw new Error(`未约定请求 ${raw}`)
  }))
})
afterEach(() => { app?.unmount(); host?.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals() })
describe('合作方档案车辆与经营', () => {
  it('来源、经营、历史各自分页且经营始终限定当前主体', async () => {
    await mount(); expect(host.textContent).toContain('p1来源第1页'); await click('下一页'); expect(host.textContent).toContain('p1来源第2页')
    await click('经营车辆'); expect(host.textContent).toContain('p1active第1页'); await click('下一页'); expect(host.textContent).toContain('p1active第2页')
    await click('分配历史'); expect(host.textContent).toContain('到期收回'); await click('下一页'); expect(host.textContent).toContain('p1ended第2页')
    expect(calls.filter(c => c.url.includes('vehicle-operating-assignments')).every(c => c.url.includes('partnerId=p1') && c.url.includes('pageSize=20'))).toBe(true)
    await click('来源车辆'); expect(host.textContent).toContain('p1来源第2页')
  })
  it('快速切换主体后忽略过期来源响应', async () => {
    await mount(); props.partnerId = 'slow'; await settle(); props.partnerId = 'p2'; await settle(); delayed!(response(partner('slow'))); await settle()
    expect(host.textContent).toContain('p2来源第1页'); expect(host.textContent).not.toContain('slow来源')
  })
  it('首次分配默认当前主体，失败保留车辆、比例与原因；成功刷新当前主体', async () => {
    await mount(); await click('首次分配'); await input('分配车辆', 'v1'); await input('经营分成基点', '1800'); await input('操作原因', '首次平台分配'); failWrite = true; await click('保存')
    expect(host.textContent).toContain('资格已变化'); expect(host.querySelector<HTMLTextAreaElement>('[aria-label="操作原因"]')?.value).toBe('首次平台分配')
    expect(calls.find(c => c.body)?.body).toEqual({ vehicleId: 'v1', partnerId: 'p1', basisPoints: 1800, reason: '首次平台分配' })
    failWrite = false; const count = calls.length; await click('保存'); expect(host.querySelector('[role="dialog"]')).toBeNull(); expect(calls.slice(count).some(c => c.url.includes('/p1/profile'))).toBe(true)
  })
  it('转配明确原主体和目标并拒绝原地转配；收回失败保留原因', async () => {
    await mount(); await click('经营车辆'); await click('转配'); expect(host.textContent).toContain('原经营方：主体p1'); await input('目标经营方', 'p2'); await input('操作原因', '转配其他代理商'); await click('保存')
    expect(calls.find(c => c.url.endsWith('/transfer'))?.body).toEqual({ partnerId: 'p2', basisPoints: 1800, reason: '转配其他代理商' })
    await click('收回'); await input('操作原因', '到期收回车辆'); failWrite = true; await click('保存'); expect(host.querySelector<HTMLTextAreaElement>('[aria-label="操作原因"]')?.value).toBe('到期收回车辆')
    expect(calls.find(c => c.url.endsWith('/end'))?.body).toEqual({ reason: '到期收回车辆' })
  })
  it('旧主体提交中的操作不会关闭或改写新主体表单', async () => {
    await mount(); await click('首次分配'); await input('分配车辆', 'v1'); await input('操作原因', '平台首次分配')
    let finish!: (value: Response) => void
    const original = globalThis.fetch; vi.stubGlobal('fetch', vi.fn((url, init) => init?.method === 'POST' ? new Promise<Response>(resolve => { finish = resolve }) : original(url, init)))
    await click('保存'); props.partnerId = 'p2'; await settle(); await click('首次分配'); await input('操作原因', '新主体草稿'); finish(response({})); await settle()
    expect(host.querySelector<HTMLTextAreaElement>('[aria-label="操作原因"]')?.value).toBe('新主体草稿')
  })
  it('无管理权限或开关关闭不请求合作域，也不出现分配操作', async () => {
    access.manage = false; await mount(); expect(calls).toHaveLength(0); expect(host.textContent).not.toContain('首次分配'); app.unmount(); host.remove()
    access.manage = true; access.enabled = false; await mount(); expect(calls).toHaveLength(0); expect(host.textContent).not.toContain('首次分配')
  })
})

describe('合作方详情工作区', () => {
  async function mountPage() {
    host = document.createElement('div'); document.body.append(host); app = createApp(CooperationPartnersPage); const vm = app.use(ElementPlus).mount(host); await settle()
    return (vm.$ as unknown as { setupState: { openProfile: (p: { id: string }) => Promise<void>; resource: Record<string, unknown>; resourceRoleOptions: Array<{ value: string }>; addResource: () => Promise<void> } }).setupState
  }
  it('按资料、身份、车辆、服务、账户及收益分区，车辆面板只在选中时加载', async () => {
    const state = await mountPage(); await state.openProfile({ id: 'p1' }); await settle()
    const tabs = [...document.body.querySelectorAll('[role="tab"]')]
    expect(tabs.map(t => t.textContent?.trim())).toEqual(['基本资料与合作范围', '身份与账号', '车辆与经营', '服务能力与供应产品', '结算账户', '分润与渠道'])
    const vehicleTab = tabs.find(t => t.textContent?.trim() === '车辆与经营')!; (vehicleTab as HTMLElement).click(); await settle()
    expect(document.body.textContent).toContain('p1来源第1页')
  })
  it('旧档案慢响应不能覆盖新档案，残留operator表单不能写通用资源', async () => {
    const state = await mountPage(); const slow = state.openProfile({ id: 'slow' }); await settle(); await state.openProfile({ id: 'p2' }); delayed!(response(partner('slow'))); await slow; await settle()
    expect(document.body.textContent).toContain('主体p2'); expect(document.body.textContent).not.toContain('主体slow')
    state.resource = { resourceType: 'vehicle', resourceId: 'v1', relationRole: 'operator', basisPoints: null, effectiveFrom: null, effectiveTo: null }; await nextTick()
    expect(state.resourceRoleOptions.map(r => r.value)).not.toContain('operator'); await state.addResource()
    expect(calls.some(c => c.url.endsWith('/resources') && c.body)).toBe(false)
  })
})
