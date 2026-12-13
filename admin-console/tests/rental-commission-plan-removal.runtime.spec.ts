import { createApp, nextTick, type App } from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import RentalCommissionPlans from '@/modules/cooperation/RentalCommissionPlans.vue'

const api = vi.hoisted(() => ({ request: vi.fn(), requestText: vi.fn() }))
vi.mock('@/api/http', () => api)
const confirmed = Object.assign('confirm' as const, { action: 'confirm' as const, value: '' })
let app: App
let instance: ReturnType<App['mount']>
const row = () => document.querySelector('.el-table__body tr')
const button = (name: string) => [...row()!.querySelectorAll('button')].find(el => el.textContent?.trim() === name)!
async function mount(isReferenced: boolean, conflict = false) {
  let items = [{ id: 'p1', planNo: '托管运营', version: 2, status: 'approved', isReferenced }]
  api.request.mockReset().mockImplementation(async (_path: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') {
      if (conflict) {
        items[0].isReferenced = true
        throw new Error('版本已被订单引用，请刷新后停用')
      }
      items = []
      return { action: isReferenced ? 'disabled' : 'deleted' }
    }
    return { items: structuredClone(items), total: items.length }
  })
  const host = document.createElement('div')
  document.body.append(host)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] })
  app = createApp(RentalCommissionPlans)
  instance = app.use(router).use(ElementPlus).mount(host)
  await vi.waitFor(() => expect(row()?.textContent).toContain('托管运营'))
}
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.restoreAllMocks() })
it.each([[false, '删除', 'deleted'], [true, '停用', 'disabled']] as const)('按引用状态确认%s并刷新列表', async (used, label, expectedAction) => {
  await mount(used)
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValueOnce(confirmed)
  button(label).click()
  await nextTick()
  await vi.waitFor(() => expect(button(label).disabled).toBe(false))
  expect(api.request.mock.calls.filter(([, init]) => init?.method)).toHaveLength(0)
  button(label).click()
  await vi.waitFor(() => expect(row()).toBeNull())
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('“托管运营”（版本 2）'), `${label}方案版本`, expect.objectContaining({ confirmButtonText: `确认${label}` }))
  expect(api.request).toHaveBeenCalledWith(`/admin/v1/commission/plans/p1?expectedAction=${expectedAction}`, { method: 'DELETE' })
})
it('确认删除期间新增引用，展示冲突原因并刷新为停用操作', async () => {
  await mount(false, true)
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValueOnce(confirmed)
  button('删除').click()
  await vi.waitFor(() => expect(button('停用')).toBeDefined())
  expect(document.body.textContent).toContain('版本已被订单引用')
  expect(api.request.mock.calls.filter(([, init]) => init?.method)).toHaveLength(1)
})
it.each(['partner', 'self_operated'] as const)('新建%s版本按订单基数保存，异地还车服务费拆分合计100%', async sourceType => {
  await mount(false)
  const state = (instance.$ as unknown as { setupState: {
    open: () => void; save: () => Promise<void>;
    form: { planNo: string; sourceType: string; directStorePercent: number; departureStorePercent: number }
  } }).setupState
  state.open()
  Object.assign(state.form, { planNo: '租赁新版', sourceType, directStorePercent: 10, departureStorePercent: 65 })
  await nextTick()
  const form = document.body.querySelector('.el-dialog')!
  expect(form.textContent).toContain(sourceType === 'partner' ? '合作方比例' : '平台直营')
  expect(form.textContent).toContain('35%')
  expect(form.textContent).not.toContain('经营方')
  expect(form.textContent).not.toContain('套到车辆')
  await state.save()
  const write = api.request.mock.calls.find(([, init]) => init?.method === 'POST')
  expect(write).toBeDefined()
  const body = JSON.parse(write![1].body)
  expect(body.rentalTerms).toEqual({ sourceType, distributionBasis: 'order_distributable' })
  expect(body.serviceRules).toMatchObject({ directBps: 1000, departureBps: 6500, returnBps: 3500 })
  expect(body.participants).toEqual([{ partyId: 'platform', role: 'platform', basisPoints: 10000 }])
})
