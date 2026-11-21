import { createApp, nextTick } from 'vue'

const flushPromises = async () => { await Promise.resolve(); await nextTick() }
import { expect, it, vi } from 'vitest'
import EnterpriseMasterOrdersPage from '@/modules/enterprise/pages/EnterpriseMasterOrdersPage.vue'

vi.mock('@/api/enterprise', () => ({
  fetchEnterpriseMasterOrders: vi.fn(async () => ({ items: [{ id: 'master', masterOrderNo: 'EM001', status: 'partially_fulfilled', actualAmount: 10000, paidAmount: 10000, guaranteeAmount: 2000 }] })),
  fetchEnterpriseMasterOrderDetail: vi.fn(async () => ({ id: 'master', contractStatus: 'signed', paymentStatus: 'paid', invoiceStatus: 'future_invoice_code', subOrders: [{ id: 'sub', subOrderNo: 'EM001-1', status: 'ready', inventoryStatus: 'confirmed', actualAmount: 10000 }], guaranteeLedgers: [{ id: 'deposit', guaranteeType: 'vehicle', status: 'partially_deducted', amount: 2000 }, { id: 'pending', guaranteeType: 'traffic', status: 'pending', amount: 1000 }] })),
}))

it('renders enterprise rental states in Chinese with a safe unknown-state fallback', async () => {
  const host = document.createElement('div')
  const app = createApp(EnterpriseMasterOrdersPage)
  app.mount(host)
  try {
    await flushPromises()
    expect(host.textContent).toContain('部分履约')
    host.querySelector<HTMLButtonElement>('button.link')!.click()
    await flushPromises()
    const detail = host.querySelector('.detail')?.textContent
    for (const text of ['合同：已签署', '支付：已支付', '发票：状态待核查', '待履约 / 库存已确认', '部分扣减']) expect(detail).toContain(text)
    expect(detail).toContain('后台余额支付未开放')
    expect(detail).toContain('后台开票未开放')
    expect(host.querySelectorAll('.detail button')).toHaveLength(0)
    expect(host.textContent).not.toMatch(/partially_fulfilled|future_invoice_code|partially_deducted/)
  } finally { app.unmount() }
})
