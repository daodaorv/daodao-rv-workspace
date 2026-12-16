import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ detail: vi.fn(), tasks: vi.fn(), review: vi.fn(), push: vi.fn(), query: {} as Record<string, string> }))

vi.mock('@/api/order', () => ({
  fetchOrderDetail: api.detail,
  archiveOrder: vi.fn(),
  adjustAdminOrderAmount: vi.fn(),
  changeOrderFulfillmentVehicle: vi.fn(),
  cancelOrder: vi.fn(),
  reviewAdminOrderDecision: api.review,
  unarchiveOrder: vi.fn()
}))
vi.mock('@/api/fulfillment', () => ({
  assignFulfillmentTask: vi.fn(),
  createFulfillmentTask: vi.fn(),
  fetchFulfillmentTasks: api.tasks,
  fetchFulfillmentAssignees: async () => [],
  updateFulfillmentTaskStatus: vi.fn(),
  uploadFulfillmentTaskEvidence: vi.fn()
}))
vi.mock('@/api/vehicles', () => ({ fetchAdminVehicles: async () => ({ vehicles: [] }) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { orderIdOrOrderNo: 'DD-1' }, query: api.query }),
  useRouter: () => ({ push: api.push })
}))
vi.mock('element-plus', async () => {
  const { h } = await import('vue')
  const pass = { render(this: any) { return h('div', [this.$slots.default?.(), this.$slots.footer?.()]) } }
  const button = { render(this: any) { return h('button', this.$attrs, this.$slots.default?.()) } }
  return Object.fromEntries([
    ...['ElAlert', 'ElCard', 'ElCheckbox', 'ElCheckboxGroup', 'ElDatePicker', 'ElDescriptions', 'ElDescriptionsItem',
      'ElDialog', 'ElEmpty', 'ElForm', 'ElFormItem', 'ElIcon', 'ElInput', 'ElOption', 'ElRadio', 'ElRadioGroup',
      'ElSelect', 'ElTimeline', 'ElTimelineItem', 'ElTag', 'ElTooltip'].map(name => [name, pass]),
    ['ElButton', button],
    ['ElMessage', { success: vi.fn(), warning: vi.fn(), error: vi.fn() }],
    ['ElMessageBox', { confirm: async () => true }]
  ])
})
vi.mock('@/modules/orders/components/OrderSummaryPanel.vue', () => ({ default: { render: () => null } }))

import OrderDetailPage from '@/modules/orders/pages/OrderDetailPage.vue'

let cleanup: (() => void) | undefined
afterEach(() => {
  cleanup?.()
  cleanup = undefined
  api.query = {}
  vi.clearAllMocks()
})

function mountOrder(status: 'pending' | 'paid' | 'confirmed' | 'ready', canReviewInventory?: boolean) {
  api.detail.mockResolvedValue({
    id: 'order-1',
    orderNo: 'DD-1',
    status: { code: status, name: { paid: '已付款', pending: '待付款', confirmed: '已确认', ready: '待取车' }[status] },
    canReviewInventory,
    inventoryDecisionStatus: status === 'confirmed' || status === 'ready' ? 'approved' : 'pending',
    paymentSummary: status === 'paid' ? { paymentStatus: 'success' } : null
  })
  api.tasks.mockResolvedValue({ tasks: [] })

  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(OrderDetailPage)
  app.use(createPinia())
  app.directive('loading', {})
  app.mount(host)
  cleanup = () => { app.unmount(); host.remove() }
  return host
}

async function renderOrder(status: 'pending' | 'paid') {
  const host = mountOrder(status)
  await vi.waitFor(() => expect(host.querySelector('.section-copy--warning')).not.toBeNull())
  return host.querySelector('.section-copy--warning')?.textContent ?? ''
}

describe('PC 订单详情库存与付款交接提示', () => {
  it('排期订单审批后进入履约并返回原套餐筛选页', async () => {
    const filters = { keyword: '杭州', status: 'active', page: '3', schedule: 'offer', scope: 'offer' }
    api.query = { ...filters, fromSpecialOffers: '1', specialOffersTab: 'schedule' }
    api.review.mockResolvedValue({ action: 'approve', fulfillmentTaskId: 'pickup', orderNo: 'DD-1' })
    const host = mountOrder('paid', true)
    const button = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === label)
    await vi.waitFor(() => expect(button('确认订单')).toBeDefined())
    button('确认订单')!.click()
    await vi.waitFor(() => expect(api.push).toHaveBeenCalledWith(expect.objectContaining({
      query: expect.objectContaining({ ...api.query, tab: 'fulfillment', taskId: 'pickup' })
    })))
    Object.assign(api.query, api.push.mock.calls[0]![0].query)
    button('返回列表')!.click()
    expect(api.push).toHaveBeenLastCalledWith({ name: 'special-offers', query: { ...filters, tab: 'schedule' } })
  })
  it.each(['confirmed', 'ready'] as const)('状态 %s 不显示人员指派入口', async (status) => {
    const host = mountOrder(status)
    await vi.waitFor(() => expect(api.tasks).toHaveBeenCalled())
    expect(host.querySelector('.fulfillment-form-card')).toBeNull()
  })
  it('仅还车门店查看待确认订单时不显示库存决定', async () => {
    const host = mountOrder('paid', false)
    await vi.waitFor(() => expect(api.tasks).toHaveBeenCalled())
    expect(host.querySelector('.section-copy--warning')).toBeNull()
    expect([...host.querySelectorAll('button')].map((button) => button.textContent?.trim())).not.toContain('确认订单')
  })

  it('已付款且库存待确认时引导确认订单或拒单退款', async () => {
    const warning = await renderOrder('paid')
    expect(warning).toContain('当前订单已付款')
    expect(warning).toContain('确认订单')
    expect(warning).toContain('退款待处理')
    expect(warning).not.toContain('允许用户支付')
  })

  it('待付款且库存待确认时说明库存确认与支付可先后进行', async () => {
    const warning = await renderOrder('pending')
    expect(warning).toContain('库存确认与用户支付可先后进行')
    expect(warning).not.toContain('当前订单已付款')
    expect(warning).not.toContain('确认有库存后允许用户支付')
  })
})
