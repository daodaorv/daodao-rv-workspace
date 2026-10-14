import { createApp } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ detail: vi.fn(), tasks: vi.fn() }))

vi.mock('@/api/order', () => ({
  fetchOrderDetail: api.detail,
  archiveOrder: vi.fn(),
  adjustAdminOrderAmount: vi.fn(),
  assignOrderFulfillment: vi.fn(),
  cancelOrder: vi.fn(),
  reviewAdminOrderDecision: vi.fn(),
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
  useRoute: () => ({ params: { orderIdOrOrderNo: 'DD-1' }, query: {} }),
  useRouter: () => ({ push: vi.fn() })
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
    ['ElMessageBox', {}]
  ])
})
vi.mock('@/modules/orders/components/OrderSummaryPanel.vue', () => ({ default: { render: () => null } }))

import OrderDetailPage from '@/modules/orders/pages/OrderDetailPage.vue'

let cleanup: (() => void) | undefined
afterEach(() => {
  cleanup?.()
  cleanup = undefined
  vi.clearAllMocks()
})

async function renderOrder(status: 'pending' | 'paid') {
  api.detail.mockResolvedValue({
    id: 'order-1',
    orderNo: 'DD-1',
    status: { code: status, name: status === 'paid' ? '已付款' : '待付款' },
    inventoryDecisionStatus: 'pending',
    paymentSummary: status === 'paid' ? { paymentStatus: 'success' } : null
  })
  api.tasks.mockResolvedValue({ tasks: [] })

  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(OrderDetailPage)
  app.directive('loading', {})
  app.mount(host)
  cleanup = () => { app.unmount(); host.remove() }
  await vi.waitFor(() => expect(host.querySelector('.section-copy--warning')).not.toBeNull())
  return host.querySelector('.section-copy--warning')?.textContent ?? ''
}

describe('PC 订单详情库存与付款交接提示', () => {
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
