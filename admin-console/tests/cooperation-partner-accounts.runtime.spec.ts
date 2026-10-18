import { createApp, nextTick, type App } from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))
let app: App, state: any, profile: any
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const writes = () => api.request.mock.calls.filter(([, init]) => init?.method)
beforeEach(async () => {
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'true')
  profile = { id: 'p1', partnerNo: 'CP1', name: '合作方一', entityType: 'company', entityName: '公司一', contactName: '联系人', contactPhone: '13800000000', storeScopeMode: 'all_stores', storeIds: [], remark: '', status: 'active', version: 1, roles: [], settlementAccounts: [], resourceBindings: [], vehicles: [], serviceQuotes: [], serviceCapabilities: [], accountBindings: [
    { id: 'b1', accountId: 'u1', status: 'active', account: { id: 'u1', nickname: '已绑定昵称', phone: '13800000001', status: 'active' } },
    { id: 'b2', accountId: 'u2', status: 'inactive', account: { id: 'u2', nickname: '停用昵称', phone: '13800000002', status: 'inactive' } }
  ] }
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method) return []
    if (path.includes('/partners?')) return { items: [profile], total: 1 }
    if (path.includes('/account-options?')) return { items: [{ id: 'u3', nickname: '候选三', phone: '13800000003', status: 'active', boundPartnerId: null }], total: 45, page: 1, pageSize: 20 }
    if (path.endsWith('/account-bindings')) return structuredClone(profile.accountBindings)
    if (path.endsWith('/profile')) return structuredClone(profile)
    if (path.includes('/service-catalog')) return []
    if (path === '/v1/stores') return []
    if (path.includes('/vehicles?')) return { vehicles: [] }
    if (path.includes('/users?')) return { users: [] }
    throw new Error(path)
  })
  const { default: Page } = await import('@/modules/cooperation/CooperationPartnersPage.vue')
  const host = document.createElement('div'); document.body.append(host)
  app = createApp(Page); state = (app.use(ElementPlus).mount(host).$ as any).setupState
  await state.openProfile(profile); state.profileTab = 'identity'; await flush()
})
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('专用候选远程搜索与分页，不查通用用户；绑定名称独立于候选', async () => {
  expect(api.request.mock.calls.some(([path]) => path.includes('/users?'))).toBe(false)
  await state.searchAccountOptions('候选'); await state.changeAccountOptionsPage(2)
  expect(api.request.mock.calls.some(([path]) => path.endsWith('/account-options?keyword=%E5%80%99%E9%80%89&page=2&pageSize=20'))).toBe(true)
  const panel = document.body.querySelector('[data-profile-section="identity"]')!
  expect(panel.textContent).toContain('已绑定昵称'); expect(panel.textContent).toContain('13800000001')
  expect(panel.textContent).toContain('登录授权与银行结算无关')
})
it('多选一次批量新增，不删除未选绑定', async () => {
  state.selectedAccountIds = ['u3', 'u4']; await state.savePartnerAccountBinding()
  expect(writes()).toHaveLength(1)
  expect(writes()[0][0]).toBe('/admin/v1/cooperation/partners/p1/account-bindings/batch')
  expect(JSON.parse(writes()[0][1].body)).toEqual({ accountIds: ['u3', 'u4'] })
  expect(state.selectedAccountIds).toEqual([])
  expect(state.accountBindings.map((item: any) => item.id)).toEqual(['b1', 'b2'])
})
it('空选择不请求，保存失败保留选择并恢复忙态', async () => {
  await state.savePartnerAccountBinding(); expect(writes()).toHaveLength(0)
  const original = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => init?.method ? Promise.reject(new Error('账号已绑定其他合作方')) : original(path, init))
  state.selectedAccountIds = ['u3']; await state.savePartnerAccountBinding()
  expect(state.selectedAccountIds).toEqual(['u3'])
  expect(state.accountBindingBusy).toBe(false)
  expect(state.accountBindingError).toBe('账号已绑定其他合作方')
})
it('绑定启停发PATCH，取消删除不请求，确认才DELETE解绑', async () => {
  expect(typeof state.toggleAccountBinding).toBe('function')
  await state.toggleAccountBinding(profile.accountBindings[0]); await state.toggleAccountBinding(profile.accountBindings[1])
  expect(writes().map(([, init]) => [init.method, JSON.parse(init.body)])).toEqual([['PATCH', { status: 'inactive' }], ['PATCH', { status: 'active' }]])
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
  await state.removeAccountBinding(profile.accountBindings[0]); expect(writes()).toHaveLength(2)
  confirm.mockImplementation(async () => 'confirm' as never)
  await state.removeAccountBinding(profile.accountBindings[0])
  expect(writes()[2][0]).toBe('/admin/v1/cooperation/partners/p1/account-bindings/b1')
  expect(writes()[2][1].method).toBe('DELETE')
})
it('保存中防重，旧主体慢返回不改变新主体绑定与选择', async () => {
  let resolve!: (value: unknown) => void
  const original = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => init?.method === 'POST' ? new Promise(done => { resolve = done }) : original(path, init))
  state.selectedAccountIds = ['u3']
  const pending = state.savePartnerAccountBinding()
  await state.savePartnerAccountBinding(); expect(writes()).toHaveLength(1)
  state.profile = { ...profile, id: 'p2' }; state.selectedAccountIds = ['new-user']
  resolve([]); await pending
  expect(state.profile.id).toBe('p2'); expect(state.selectedAccountIds).toEqual(['new-user'])
})
it('新增结算账户只允许银行卡，历史其他类型仍展示且不可提交改写', async () => {
  state.profile.settlementAccounts = [{ id: 'legacy', accountType: 'wechat', accountName: '历史账户', accountNumber: '***', isDefault: false, status: 'active' }]
  state.profileTab = 'accounts'; await flush()
  expect(document.body.querySelector('[data-profile-section="accounts"]')?.textContent).toContain('历史账户')
  state.account = { accountType: 'wechat', accountName: '错误账户', accountNumber: '123', bankName: '', isDefault: true }
  await state.saveAccount(); expect(writes()).toHaveLength(0)
  state.editAccount(state.profile.settlementAccounts[0]); expect(state.editingAccountId).toBeNull()
  await state.removeAccount('legacy'); expect(writes()).toHaveLength(0)
})
it('旧profile慢返回与候选慢返回不能覆盖新合作方', async () => {
  let resolveProfile!: (value: unknown) => void
  let resolveOptions!: (value: unknown) => void
  const original = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => {
    if (path.endsWith('/p-old/profile')) return new Promise(done => { resolveProfile = done })
    if (path.includes('/p1/account-options?')) return new Promise(done => { resolveOptions = done })
    if (path.endsWith('/p2/profile')) return Promise.resolve({ ...profile, id: 'p2', name: '合作方二', accountBindings: [] })
    if (path.endsWith('/p2/account-bindings')) return Promise.resolve([])
    return original(path, init)
  })
  const oldOptions = state.searchAccountOptions('旧账号')
  const oldProfile = state.openProfile({ ...profile, id: 'p-old' })
  await state.openProfile({ ...profile, id: 'p2' })
  resolveProfile({ ...profile, id: 'p-old' }); resolveOptions({ items: [{ id: 'old-user', nickname: '旧候选' }], total: 1 })
  await Promise.all([oldProfile, oldOptions]); await flush()
  expect(state.profile.id).toBe('p2')
  expect(state.accountBindings).toEqual([])
  expect(state.accountOptions.some((item: any) => item.id === 'old-user')).toBe(false)
})
