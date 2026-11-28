import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ detail: vi.fn(), tasks: vi.fn(), upload: vi.fn(), update: vi.fn(), blob: vi.fn() }))
vi.mock('@/api/fulfillment', () => ({
  assignFulfillmentTask: vi.fn(), createFulfillmentTask: vi.fn(),
  fetchFulfillmentTasks: api.tasks, fetchFulfillmentAssignees: async () => [],
  updateFulfillmentTaskStatus: api.update, uploadFulfillmentTaskEvidence: api.upload
}))
vi.mock('@/api/order', () => ({
  fetchOrderDetail: api.detail, archiveOrder: vi.fn(), adjustAdminOrderAmount: vi.fn(),
  changeOrderFulfillmentVehicle: vi.fn(), cancelOrder: vi.fn(), reviewAdminOrderDecision: vi.fn(), unarchiveOrder: vi.fn()
}))
vi.mock('@/api/vehicles', () => ({ fetchAdminVehicles: async () => ({ vehicles: [] }) }))
vi.mock('@/api/http', () => ({ request: vi.fn(), requestText: vi.fn(), requestBlob: api.blob }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { orderIdOrOrderNo: 'DD-1' }, query: {} }),
  useRouter: () => ({ push: vi.fn() })
}))
vi.mock('element-plus', async () => {
  const { h } = await import('vue')
  const pass = { render(this: any) { return h('div', [this.$slots.default?.(), this.$slots.footer?.()]) } }
  const button = { render(this: any) { return h('button', this.$attrs, this.$slots.default?.()) } }
  const image = { props: ['src', 'alt'], render(this: any) { return h('img', { src: this.src, alt: this.alt }) } }
  return Object.fromEntries([
    ...['ElAlert', 'ElCard', 'ElCheckbox', 'ElCheckboxGroup', 'ElDatePicker', 'ElDescriptions', 'ElDescriptionsItem',
      'ElDialog', 'ElEmpty', 'ElForm', 'ElFormItem', 'ElIcon', 'ElInput', 'ElOption', 'ElRadio', 'ElRadioGroup',
      'ElSelect', 'ElTimeline', 'ElTimelineItem', 'ElTag', 'ElTooltip'].map(name => [name, pass]),
    ['ElButton', button], ['ElImage', image],
    ['ElMessage', { success: vi.fn(), warning: vi.fn(), error: vi.fn() }], ['ElMessageBox', {}]
  ])
})
vi.mock('@/modules/orders/components/OrderSummaryPanel.vue', () => ({ default: { render: () => null } }))
import OrderDetailPage from '@/modules/orders/pages/OrderDetailPage.vue'

const task = {
  id: 'task-1', taskNo: 'TK-1', taskType: 'pickup', status: { code: 'in_progress', name: '处理中' },
  orderId: 'order-1', orderNo: 'DD-1', createdAt: '2026-10-08T00:00:00.000Z'
}
let cleanup: (() => void) | undefined
beforeEach(() => {
  vi.clearAllMocks()
  api.detail.mockResolvedValue({ id: 'order-1', orderNo: 'DD-1', status: { code: 'ready', name: '待取车' } })
  api.tasks.mockResolvedValue({ tasks: [task] })
  api.blob.mockResolvedValue(new Blob(['private image'], { type: 'image/png' }))
  api.update.mockResolvedValue({ ...task, status: { code: 'completed', name: '已完成' } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:private-preview'), revokeObjectURL: vi.fn() }))
})
afterEach(() => { cleanup?.(); cleanup = undefined; vi.unstubAllGlobals() })

describe('PC 订单履约私有媒体交互', () => {
  it('上传无永久 URL 的照片和签名后鉴权预览并按 assetIds 完成', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const app = createApp(OrderDetailPage)
    app.use(createPinia())
    const vm = app.mount(host)
    cleanup = () => { app.unmount(); host.remove() }
    const state = (vm.$ as any).setupState
    await vi.waitFor(() => expect(state.fulfillmentTasks).toHaveLength(1))
    state.toggleFulfillmentActionEditor(state.fulfillmentTasks[0])
    state.activeFulfillmentActionDraft.summary = '车况核对完成，客户已签收'
    state.activeFulfillmentActionDraft.mileage = '12345'
    await nextTick()

    const file = new File(['private image'], 'evidence.png', { type: 'image/png' })
    const input = host.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    const uploadEvidence = async (kind: 'photos' | 'signature', id: string) => {
      api.upload.mockResolvedValueOnce({ id, mimeType: 'image/png', url: '' })
      state.openFulfillmentEvidenceUpload(state.fulfillmentTasks[0], kind)
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await vi.waitFor(() => expect(state.fulfillmentEvidenceUploadingTaskId).toBe(''))
    }
    await uploadEvidence('photos', 'asset-photo')
    await uploadEvidence('signature', 'asset-signature')
    await vi.waitFor(() => expect(host.querySelectorAll('img[src="blob:private-preview"]')).toHaveLength(2))
    expect(api.upload).toHaveBeenNthCalledWith(1, 'task-1', file)
    expect(api.upload).toHaveBeenNthCalledWith(2, 'task-1', file)
    expect(api.blob).toHaveBeenCalledWith('/v1/media-assets/asset-photo/content')
    expect(api.blob).toHaveBeenCalledWith('/v1/media-assets/asset-signature/content')

    const submit = Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('提交资料并完成'))!
    submit.click()
    await vi.waitFor(() => expect(api.update).toHaveBeenCalledOnce())
    const [taskId, payload] = api.update.mock.calls[0]!
    expect(taskId).toBe('task-1')
    expect(payload.completionResult.assetIds).toEqual(['asset-photo', 'asset-signature'])
    expect(payload.completionResult.checklist).toContainEqual({ code: 'pickup_signature', label: '签收凭证', passed: true, assetIds: ['asset-signature'] })
    expect(JSON.stringify(payload)).not.toContain('attachments')
    expect(JSON.stringify(payload)).not.toContain('signatureUrl')
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private-preview'))
  })
})
