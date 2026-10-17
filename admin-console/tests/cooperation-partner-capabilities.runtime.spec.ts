import { createApp, nextTick, type App } from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { createPinia } from 'pinia'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))
let app: App
let state: any
let profile: any
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const button = (text: string, root: ParentNode = document.body) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent?.trim() === text)!
const writes = () => api.request.mock.calls.filter(([, init]) => init?.method)

beforeEach(async () => {
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'true')
  profile = { id: 'p1', partnerNo: 'CP1', name: '合作方一', entityType: 'company', entityName: '公司一', contactName: '联系人', contactPhone: '13800000000', storeScopeMode: 'selected_stores', storeIds: ['s1'], remark: '合作备注', status: 'active', version: 1, roles: [], settlementAccounts: [], resourceBindings: [], vehicles: [], ownedStores: [], serviceQuotes: [], serviceCapabilities: [
    { id: 'c1', serviceCatalogItemId: 'repair', status: 'active', storeScopeMode: 'selected_stores', serviceCatalogItem: { serviceCode: 'repair', name: '维修' } },
    { id: 'c2', serviceCatalogItemId: 'cleaning', status: 'inactive', storeScopeMode: 'all_stores', serviceCatalogItem: { serviceCode: 'cleaning', name: '整备' } }
  ] }
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method) return { deleted: true }
    if (path.includes('/partners?')) return { items: [profile], total: 1 }
    if (path.endsWith('/profile')) return structuredClone(profile)
    if (path.includes('/service-catalog')) return ['repair', 'cleaning'].map(serviceCode => ({ serviceCode, name: serviceCode, status: 'active' }))
    if (path.includes('/users?')) return { users: [] }
    if (path.includes('/vehicles?')) return { vehicles: [] }
    if (path === '/v1/stores') return [{ id: 's1', name: '门店一' }]
    throw new Error(path)
  })
  const { default: Page } = await import('@/modules/cooperation/CooperationPartnersPage.vue')
  const host = document.createElement('div'); document.body.append(host)
  app = createApp(Page)
  state = (app.use(createPinia()).use(ElementPlus).mount(host).$ as any).setupState
  await vi.waitFor(() => expect(button('查看详情')).toBeTruthy())
  button('查看详情').click()
  await vi.waitFor(() => expect(state.profile?.id).toBe('p1'))
  state.profileTab = 'services'; await flush()
})
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('多选能力一次提交batch并在成功后清空选择', async () => {
  state.capabilityCodes = ['repair', 'cleaning']; await flush()
  button('保存能力').click()
  await vi.waitFor(() => expect(writes()).toHaveLength(1))
  expect(writes()[0][0]).toBe('/admin/v1/cooperation/partners/p1/service-capabilities/batch')
  expect(JSON.parse(writes()[0][1].body)).toEqual({ items: [{ serviceCode: 'repair', storeScopeMode: 'selected_stores' }, { serviceCode: 'cleaning', storeScopeMode: 'selected_stores' }] })
  await vi.waitFor(() => expect(state.capabilityCodes).toEqual([]))
})
it('空选择不发请求，批量失败保留选择并展示原因', async () => {
  await state.saveCapability(); expect(writes()).toHaveLength(0)
  const read = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => init?.method ? Promise.reject(new Error('批量保存失败')) : read(path, init))
  state.capabilityCodes = ['repair', 'cleaning']; await state.saveCapability(); await flush()
  expect(state.capabilityCodes).toEqual(['repair', 'cleaning'])
  expect(document.body.textContent).toContain('批量保存失败')
})
it('全状态能力分别提供PATCH启停和确认后的真正DELETE', async () => {
  const rows = [...document.body.querySelectorAll('tr')]
  const active = rows.find(node => node.textContent?.includes('维修'))!
  const inactive = rows.find(node => node.textContent?.includes('整备'))!
  expect(active.textContent).toContain('已启用'); expect(inactive.textContent).toContain('已停用')
  button('停用', active).click(); await vi.waitFor(() => expect(writes()).toHaveLength(1))
  expect(writes()[0][1].method).toBe('PATCH'); expect(JSON.parse(writes()[0][1].body)).toEqual({ status: 'inactive' })
  await vi.waitFor(() => expect(state.capabilityBusy).toBe(false)); await flush()
  button('启用', [...document.body.querySelectorAll('tr')].find(node => node.textContent?.includes('整备'))!).click(); await vi.waitFor(() => expect(writes()).toHaveLength(2))
  expect(writes()[1][0]).toBe('/admin/v1/cooperation/partners/p1/service-capabilities/c2')
  expect(JSON.parse(writes()[1][1].body)).toEqual({ status: 'active' })
  await vi.waitFor(() => expect(state.capabilityBusy).toBe(false)); await flush()
  vi.spyOn(ElMessageBox, 'confirm').mockImplementation(async () => 'confirm' as never)
  button('删除', [...document.body.querySelectorAll('tr')].find(node => node.textContent?.includes('维修'))!).click(); await vi.waitFor(() => expect(writes()).toHaveLength(3))
  expect(writes()[2][1].method).toBe('DELETE')
})
it('取消删除不发请求', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
  await state.removeCapability('c1'); expect(writes()).toHaveLength(0)
})
it('批量请求进行中阻止重复保存与同时启停', async () => {
  let resolve!: (value: unknown) => void
  const original = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => init?.method === 'POST' ? new Promise(done => { resolve = done }) : original(path, init))
  state.capabilityCodes = ['repair']
  const pending = state.saveCapability()
  await state.saveCapability()
  await state.toggleCapability(profile.serviceCapabilities[0])
  expect(writes()).toHaveLength(1)
  resolve([]); await pending
  expect(state.capabilityBusy).toBe(false)
})
it('启停与删除失败保留记录、显示原因并允许重试', async () => {
  const original = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => init?.method ? Promise.reject(new Error('能力仍被使用')) : original(path, init))
  await state.toggleCapability(profile.serviceCapabilities[0]); await flush()
  expect(state.profile.serviceCapabilities).toHaveLength(2)
  expect(state.profileError).toBe('能力仍被使用')
  expect(state.capabilityBusy).toBe(false)
  vi.spyOn(ElMessageBox, 'confirm').mockImplementation(async () => 'confirm' as never)
  await state.removeCapability('c1'); await flush()
  expect(state.profile.serviceCapabilities).toHaveLength(2)
  expect(state.profileError).toBe('能力仍被使用')
  expect(state.capabilityBusy).toBe(false)
})
it('六个标签各有独立内容，切换仅展示对应分区', async () => {
  for (const tab of ['basic', 'identity', 'vehicles', 'services', 'accounts', 'earnings']) {
    state.profileTab = tab; await flush()
    const panels = [...document.body.querySelectorAll<HTMLElement>('[data-profile-section]')]
    expect(panels).toHaveLength(6)
    expect(panels.filter(node => node.style.display !== 'none').map(node => node.dataset.profileSection)).toEqual([tab])
  }
  state.profileTab = 'basic'; await flush()
  expect(document.body.querySelector('[data-profile-section="basic"]')?.textContent).toContain('合作备注')
})
