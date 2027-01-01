import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { ElInputNumber, ElMessageBox, ElTable, ElTableColumn } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import AdminAftersalePage from '@/modules/aftersale/pages/AdminAftersalePage.vue'
import OrderDetailPage from '@/modules/orders/pages/OrderDetailPage.vue'

const api = vi.hoisted(() => ({ workspace: vi.fn(), review: vi.fn(), request: vi.fn() }))
vi.mock('@/api/auth', () => ({ fetchWorkspace: api.workspace }))
vi.mock('@/api/http', () => ({ request: api.request }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { orderIdOrOrderNo: 'DD-1' }, query: {} }), useRouter: () => ({}) }))
vi.mock('@/api/aftersale', () => ({
  fetchAdminRenewalRequests: async () => ({}),
  fetchAdminIncidentReports: async () => ({}),
  fetchAdminIncidentResolutionLedgers: async () => ({}),
  fetchAdminIncidentVendorSettlements: async () => ({}),
  fetchAdminIncidentExpenseReviews: async () => ({ expenses: [{ id: 'expense', status: 'pending' }] }),
  reviewAdminIncidentExpense: api.review
}))
vi.mock('@/api/order', () => ({ fetchOrderDetail: async () => ({
  id: 'order', orderNo: 'DD-1', status: { code: 'ready', name: '待取车' },
  additionalCharges: [{ id: 'charge', status: 'pending_review', amount: 100 }]
}) }))
vi.mock('@/api/fulfillment', () => ({ fetchFulfillmentTasks: async () => ({ tasks: [] }), fetchFulfillmentAssignees: async () => [] }))
vi.mock('@/modules/orders/components/OrderSummaryPanel.vue', () => ({ default: { render: () => null } }))

let cleanup: () => void
afterEach(() => {
  cleanup?.()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function mount(page: typeof AdminAftersalePage | typeof OrderDetailPage, scope: 'headquarters' | 'store') {
  api.workspace.mockResolvedValue({ scope, currentStoreId: scope === 'store' ? 'store-1' : null })
  const app = createApp(page)
  app.use(createPinia())
  const auth = useAuthStore()
  auth.profile = { id: 'staff', nickname: '', avatar: '', phone: '', gender: 0, roles: [], permissions: ['orders.aftersale.view', 'orders.aftersale.expenses.review'] }
  app.component('ElInputNumber', ElInputNumber).component('ElTable', ElTable).component('ElTableColumn', ElTableColumn)
  app.directive('loading', {})
  const host = document.createElement('div')
  document.body.append(host)
  cleanup = () => { app.unmount(); host.remove() }
  const vm = app.mount(host)
  Array.from(host.querySelectorAll<HTMLElement>('[role=tab]')).find(tab => tab.textContent === '费用凭证审核')?.click()
  const button = (label: string) => Array.from(host.querySelectorAll<HTMLButtonElement>('tr button')).find(item => item.textContent?.trim() === label)
  return { vm, button }
}

it('总部持权可通过待审费用凭证', async () => {
  const { button } = mount(AdminAftersalePage, 'headquarters')
  await vi.waitFor(() => expect(button('通过')).toBeDefined())
  await vi.waitFor(() => expect(button('通过')?.disabled).toBe(false))
  button('通过')!.click()
  await vi.waitFor(() => expect(api.review).toHaveBeenCalledWith(expect.objectContaining({ expenseId: 'expense', action: 'approve' })))
})

it('门店持共享权限仍可查看凭证，但不显示总部操作且直接调用也被拦截', async () => {
  const { vm, button } = mount(AdminAftersalePage, 'store')
  await vi.waitFor(() => expect(button('详情')).toBeDefined())
  for (const label of ['通过', '驳回', '税票有效', '生成结算']) expect(button(label)).toBeUndefined()
  const state = (vm.$ as unknown as { setupState: { handleExpenseReview: (row: object, action: string) => Promise<void> } }).setupState
  await state.handleExpenseReview({ id: 'expense', status: 'pending' }, 'approve')
  expect(api.review).not.toHaveBeenCalled()
})

it('门店持共享权限仍能在订单详情审核还车附加费', async () => {
  vi.spyOn(ElMessageBox, 'prompt').mockResolvedValue({ value: '核对通过', action: 'confirm' } as Awaited<ReturnType<typeof ElMessageBox.prompt>>)
  const { button } = mount(OrderDetailPage, 'store')
  await vi.waitFor(() => expect(button('通过')).toBeDefined())
  button('通过')!.click()
  await vi.waitFor(() => expect(api.request).toHaveBeenCalledWith('/admin/v1/orders/order/return-charges/charge/review', {
    method: 'POST', body: JSON.stringify({ approve: true, reason: '核对通过' })
  }))
})
