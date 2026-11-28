import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
const api = vi.hoisted(() => ({ listServiceCatalog: vi.fn(), createServiceCatalog: vi.fn(), updateServiceCatalog: vi.fn(), deleteServiceCatalog: vi.fn() }))
const access = vi.hoisted(() => ({ dispatch: false }))
const packages = vi.hoisted(() => ({ listServicePackages: vi.fn(), createServicePackage: vi.fn() }))
vi.mock('@/api/service-catalog', () => api)
vi.mock('@/api/service-work-orders', () => packages)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: (permission: string) => permission === 'fulfillment.dispatch' && access.dispatch }) }))
import Page from '@/modules/cooperation/ServiceCatalogPage.vue'
let cleanup: (() => void) | undefined
let currentRouter: ReturnType<typeof createRouter>
afterEach(() => { cleanup?.(); vi.clearAllMocks() })
async function render(tab = '', dispatch = false) {
  access.dispatch = dispatch
  packages.listServicePackages.mockResolvedValue([])
  api.listServiceCatalog.mockResolvedValue([
    { id: 'custom', serviceCode: 'svc_custom', name: '自定义服务', category: 'fulfillment', businessLines: ['rental'], requiresExecutor: true, customerVisible: false, status: 'active', version: 1, supportedFlows: [] },
    { id: 'cleaning', serviceCode: 'cleaning', name: '整备清洁', category: 'fulfillment', businessLines: ['rental'], requiresExecutor: true, customerVisible: false, status: 'active', version: 2, supportedFlows: ['work_order', 'fixed_package'] },
  ])
  const host = document.createElement('div')
  document.body.append(host)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/catalog', component: Page }] })
  currentRouter = router
  await router.push({ path: '/catalog', query: tab ? { tab } : {} })
  await router.isReady()
  const app = createApp(Page).use(ElementPlus).use(router)
  app.mount(host)
  cleanup = () => { app.unmount(); host.remove() }
  if (tab !== 'packages' || !dispatch) await vi.waitFor(() => expect(host.textContent).toContain('自定义服务'))
  return host
}
describe('服务目录执行能力展示', () => {
  it('有调度权限时展示服务项目和整备套餐入口', async () => {
    const host = await render('', true)
    expect(Array.from(host.querySelectorAll('[role=tab]')).map(tab => tab.textContent)).toEqual(['服务项目', '整备套餐'])
    expect(packages.listServicePackages).not.toHaveBeenCalled()
  })
  it('无调度权限时 packages 深链不能装载套餐或扩大目录权限', async () => {
    const host = await render('packages')
    expect(host.textContent).toContain('自定义服务')
    expect(host.textContent).not.toContain('固定执行价')
    expect(Array.from(host.querySelectorAll('[role=tab]')).some(tab => tab.textContent === '整备套餐')).toBe(false)
    expect(packages.listServicePackages).not.toHaveBeenCalled()
  })
  it('packages 深链装载共享套餐组件，切换服务项目同步查询参数且按需请求', async () => {
    const host = await render('packages', true)
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(host.textContent).toContain('固定整备套餐'))
    expect(packages.listServicePackages).toHaveBeenCalledWith('cleaning')
    expect(api.listServiceCatalog).not.toHaveBeenCalled()
    Array.from(host.querySelectorAll<HTMLElement>('[role=tab]')).find(tab => tab.textContent === '服务项目')!.click()
    await vi.waitFor(() => expect(host.textContent).toContain('自定义服务'))
    expect(currentRouter.currentRoute.value.query.tab).toBe('services')
    expect(packages.listServicePackages).toHaveBeenCalledTimes(1)
  })
  it('展示真实支持流程、执行要求及未接入执行的标准定义', async () => {
    const host = await render()
    expect(host.textContent).toContain('仅标准定义，未接入执行')
    expect(host.textContent).toContain('固定套餐')
    expect(host.textContent).toContain('服务工单')
    expect(host.textContent).toContain('需要执行主体')
    expect(host.textContent).toContain('允许合作方向平台预约此服务')
  })
  it('编辑时编码不可输入，保存不回传只读能力和版本', async () => {
    const host = await render()
    Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('编辑'))!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('编辑服务项目'))
    expect(document.body.querySelector<HTMLInputElement>('input[disabled]')?.value).toBe('svc_custom')
    Array.from(document.body.querySelectorAll('button')).find(button => button.textContent?.trim() === '保存')!.click()
    await vi.waitFor(() => expect(api.updateServiceCatalog).toHaveBeenCalled())
    const payload = api.updateServiceCatalog.mock.calls[0][1]
    expect(payload).not.toHaveProperty('supportedFlows')
    expect(payload).not.toHaveProperty('version')
  })
  it('服务项目操作区提供删除并调用删除接口', async () => {
    const host = await render()
    api.deleteServiceCatalog.mockResolvedValue({ deleted: true })
    const deleteButton = Array.from(host.querySelectorAll('button')).find(button => button.textContent?.trim() === '删除')
    expect(deleteButton).toBeTruthy()
    deleteButton!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('删除服务项目'))
    Array.from(document.body.querySelectorAll('button')).find(button => button.textContent?.trim() === '确认删除')!.click()
    await vi.waitFor(() => expect(api.deleteServiceCatalog).toHaveBeenCalledWith('custom'))
  })
  it('编辑后再新增仍由服务端生成编码，不复用上次编辑的编码', async () => {
    const host = await render()
    Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('编辑'))!.click()
    await vi.waitFor(() => expect(document.body.querySelector('input[disabled]')).not.toBeNull())
    Array.from(document.body.querySelectorAll('button')).find(button => button.textContent?.trim() === '取消')!.click()
    Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('新增服务项目'))!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('系统将在保存时自动生成服务编码'))
    const nameInput = document.body.querySelector<HTMLInputElement>('.el-dialog .el-input__inner')!
    nameInput.value = '新服务标准'
    nameInput.dispatchEvent(new Event('input', { bubbles: true }))
    Array.from(document.body.querySelectorAll('button')).find(button => button.textContent?.trim() === '保存')!.click()
    await vi.waitFor(() => expect(api.createServiceCatalog).toHaveBeenCalled())
    expect(api.createServiceCatalog.mock.calls[0][0]).toMatchObject({ name: '新服务标准' })
    expect(api.createServiceCatalog.mock.calls[0][0]).not.toHaveProperty('serviceCode')
  })
})
