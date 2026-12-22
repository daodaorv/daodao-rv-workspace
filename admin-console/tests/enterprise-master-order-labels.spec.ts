import { createApp, nextTick } from 'vue'

const flushPromises = async () => { await Promise.resolve(); await nextTick() }
import { expect, it, vi } from 'vitest'
import EnterpriseMasterOrdersPage from '@/modules/enterprise/pages/EnterpriseMasterOrdersPage.vue'
import { fetchEnterpriseMasterOrders } from '@/api/enterprise'

vi.mock('@/api/enterprise', () => ({
  fetchEnterpriseMasterOrders: vi.fn(async ({ page }: { page: number }) => ({ total: 51, items: [{ id: 'master', masterOrderNo: page === 2 ? 'EM051' : 'EM001', status: 'partially_fulfilled', actualAmount: 10000, paidAmount: 10000, guaranteeAmount: 2000 }] })),
  fetchEnterpriseMasterOrderDetail: vi.fn(async () => ({
    id: 'master', contractStatus: 'signed', creditStatus: 'ready', paymentStatus: 'paid', invoiceStatus: 'future_invoice_code',
    invoices: [{ id: 'invoice', invoiceNo: 'FP001', status: 'issued', amount: 12345 }],
    subOrders: [
      { id: 'sub', subOrderNo: 'EM001-1', status: 'ready', inventoryStatus: 'confirmed', actualAmount: 0, quoteAmount: 10000 },
      { id: 'free', subOrderNo: 'EM001-2', status: 'ready', inventoryStatus: 'confirmed', actualAmount: 0, quoteAmount: 0, isFree: true },
      { id: 'unquoted', subOrderNo: 'EM001-3', status: 'pending', inventoryStatus: 'pending', actualAmount: 0, quoteAmount: 0, isFree: false }
    ],
    guaranteeLedgers: [{ id: 'deposit', guaranteeNo: 'EG012', frozenAmount: 1700, deductedAmount: 300, releasedAmount: 0, guaranteeType: 'vehicle', status: 'partially_deducted', amount: 2000 }, { id: 'pending', guaranteeType: 'traffic', status: 'pending', amount: 1000 }]
  })),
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
    for (const text of ['授信：资料已就绪', '合同：已签署', '支付：已支付', '发票：状态待核查', '待履约 / 库存已确认', '部分扣减']) expect(detail).toContain(text)
    expect(detail?.match(/EM001-1/g)).toHaveLength(1)
    expect(detail).toContain('EM001-1待履约 / 库存已确认报价 ¥100.00 · 应收 ¥0.00')
    expect(detail).toContain('报价 免费 · 应收 ¥0.00')
    expect(detail).toContain('报价 待报价 · 应收 ¥0.00')
    expect(detail).toContain('EG012')
    expect(detail).toContain('冻结 ¥17.00 · 扣减 ¥3.00 · 释放 ¥0.00')
    expect(detail).toContain('后台余额支付未开放')
    expect(detail).toContain('后台开票未开放')
    expect(detail).toContain('FP001已开票¥123.45')
    expect(host.querySelectorAll('.detail button')).toHaveLength(0)
    expect(host.textContent).not.toMatch(/partially_fulfilled|future_invoice_code|partially_deducted/)
  } finally { app.unmount() }
})

it('可翻至第 51 单，末页禁止继续翻页，返回首页不保留旧详情', async () => {
  const host = document.createElement('div'), app = createApp(EnterpriseMasterOrdersPage)
  app.mount(host)
  try {
    await flushPromises()
    const buttons = host.querySelectorAll<HTMLButtonElement>('nav button')
    expect(buttons[0].disabled).toBe(true)
    host.querySelector<HTMLButtonElement>('button.link')!.click(); await flushPromises()
    buttons[1].click(); await flushPromises()
    expect(host.querySelector('.detail')).toBeNull(); expect(host.textContent).toContain('EM051'); expect(buttons[1].disabled).toBe(true)
    buttons[0].click(); await flushPromises(); expect(host.textContent).toContain('EM001'); expect(buttons[0].disabled).toBe(true)
  } finally { app.unmount() }
})

it('按主单号前缀查询，翻页使用已提交条件，清除后恢复首页', async () => {
  const host = document.createElement('div'), app = createApp(EnterpriseMasterOrdersPage)
  app.mount(host)
  try {
    await flushPromises()
    const input = host.querySelector('input')!
    const status = host.querySelector('select')!
    status.value = 'quoted'; status.dispatchEvent(new Event('change'))
    input.value = ' EM '; input.dispatchEvent(new Event('input')); host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(fetchEnterpriseMasterOrders).toHaveBeenLastCalledWith({ page: 1, pageSize: 50, keyword: 'EM', status: 'quoted' })
    input.value = '未提交'; input.dispatchEvent(new Event('input')); host.querySelectorAll<HTMLButtonElement>('nav button')[1].click(); await flushPromises()
    expect(fetchEnterpriseMasterOrders).toHaveBeenLastCalledWith({ page: 2, pageSize: 50, keyword: 'EM', status: 'quoted' })
    host.querySelector<HTMLButtonElement>('form button[type="button"]')!.click(); await flushPromises()
    expect(fetchEnterpriseMasterOrders).toHaveBeenLastCalledWith({ page: 1, pageSize: 50 }); expect(input.value).toBe('')
  } finally { app.unmount() }
})
