import ElementPlus from 'element-plus'
import { createApp, type App } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Page from '../src/modules/cooperation/CommissionSettlementBatchesPage.vue'

const api = vi.hoisted(() => ({
  listCommissionSettlementBatches: vi.fn(),
  getCommissionSettlementBatch: vi.fn(),
  listCommissionAllocations: vi.fn(),
  reviewCommissionSettlementBatch: vi.fn(),
  payCommissionSettlementBatch: vi.fn(),
  uploadCommissionSettlementPaymentProof: vi.fn(),
}))
vi.mock('../src/api/commission', () => api)

const batch = {
  id: 'batch-a', statementNo: '原付款批次甲', partyId: '主体甲', partyRole: 'store', status: 'paid',
  totalCents: 20000, pendingRecoveryCents: 105, allocations: [],
}
const recovery = {
  id: 'recovery-a', allocationId: 'allocation-a', orderId: '内部订单甲', orderNo: '业务订单甲',
  partyId: '主体甲', partyRole: 'store', refundId: '内部退款甲', refundNo: '业务退款甲',
  settlementBatchId: batch.id, createdAt: '2026-12-21T06:07:08Z', amountCents: 5,
}
const rows = [batch, { ...batch, id: 'batch-b', statementNo: '原付款批次乙', pendingRecoveryCents: 5 }]
const listResponse = { items: rows, total: 41, page: 1, pageSize: 20, pendingRecoveryTotalCents: 9007199254740991 }
let app: App
let host: HTMLElement

function mountPage(initialBatchId?: string) {
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(Page, { initialBatchId }).use(ElementPlus)
  app.mount(host)
}

function clickButton(label: string, index = 0) {
  Array.from(host.querySelectorAll('button')).filter(button => button.textContent?.trim() === label)[index].click()
}

function enter(selector: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(selector)!
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

async function selectOption(index: number, label: string) {
  host.querySelectorAll<HTMLElement>('.el-select__wrapper')[index].click()
  await vi.waitFor(() => {
    const option = Array.from(document.querySelectorAll<HTMLElement>('.el-select-dropdown__item')).find(item => item.textContent?.trim() === label)
    expect(option).toBeDefined()
    option!.click()
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  api.listCommissionSettlementBatches.mockResolvedValue(listResponse)
  api.getCommissionSettlementBatch.mockResolvedValue({ ...batch, pendingRecoveries: [recovery] })
})
afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
})

it('提交五个筛选条件并翻页，独立显示服务端分页前合计和每批金额', async () => {
  mountPage()
  await vi.waitFor(() => expect(host.querySelector('.recovery-summary')?.textContent).toContain('¥90071992547409.91'))
  expect(host.textContent).toContain('¥1.05')
  expect(host.textContent).toContain('¥0.05')
  enter('[aria-label="主体编号"]', ' 主体甲 ')
  await selectOption(0, '合作门店')
  await selectOption(1, '已付款')
  enter('[placeholder="开始日期"]', '2026-12-01')
  enter('[placeholder="结束日期"]', '2026-12-22')
  api.listCommissionSettlementBatches.mockResolvedValueOnce({ ...listResponse, pendingRecoveryTotalCents: 49999 })
  clickButton('查询')
  const filters = { partyId: '主体甲', partyRole: 'store', status: 'paid', from: '2026-12-01', to: '2026-12-22', pageSize: '20' }
  await vi.waitFor(() => expect(api.listCommissionSettlementBatches).toHaveBeenLastCalledWith({ ...filters, page: '1' }))
  await vi.waitFor(() => expect(host.querySelector('.recovery-summary')?.textContent).toContain('¥499.99'))
  enter('[aria-label="主体编号"]', '尚未提交的主体')
  api.listCommissionSettlementBatches.mockResolvedValueOnce({ ...listResponse, items: [rows[1]], page: 2, pendingRecoveryTotalCents: 49999 })
  host.querySelector<HTMLButtonElement>('.btn-next')!.click()
  await vi.waitFor(() => expect(api.listCommissionSettlementBatches).toHaveBeenLastCalledWith({ ...filters, page: '2' }))
  await vi.waitFor(() => expect(host.querySelector('.recovery-summary')?.textContent).toContain('¥499.99'))
  expect(host.textContent).toContain('¥0.05')
  expect(host.textContent).not.toContain('原付款批次甲')
})

it('从批次明细显示业务退款号、原付款批次、主体、创建时间及订单号回退，保持只读', async () => {
  api.getCommissionSettlementBatch.mockResolvedValueOnce({
    ...batch, pendingRecoveries: [
      recovery,
      { ...recovery, id: 'b', orderId: '空值回退订单', orderNo: null, refundNo: '业务退款乙', amountCents: 105 },
      { ...recovery, id: 'c', orderId: '空串回退订单', orderNo: '', refundNo: '业务退款丙', amountCents: 100000000001 },
    ],
  })
  mountPage(batch.id)
  await vi.waitFor(() => expect(host.querySelector('.recovery-detail')?.textContent).toContain('业务退款甲'))
  const detail = host.querySelector('.recovery-detail')!
  for (const text of ['¥0.05', '¥1.05', '¥1000000000.01', '原付款批次甲', '业务订单甲', '空值回退订单', '空串回退订单', '合作门店 · 主体甲', '业务退款乙', '业务退款丙', new Date(recovery.createdAt).toLocaleString('zh-CN', { hour12: false })]) {
    expect(detail.textContent).toContain(text)
  }
  expect(detail.textContent).not.toContain('内部退款甲')
  const refundCell = Array.from(detail.querySelectorAll('tbody tr:first-child td')).find(cell => cell.textContent?.trim() === recovery.refundNo)
  expect(refundCell).toBeDefined()
  expect(detail.querySelector('button, input, a, [role="button"]')).toBeNull()
  expect(host.textContent).not.toMatch(/扣款|核销|已追回|历史回填/)
  expect(api.getCommissionSettlementBatch).toHaveBeenCalledExactlyOnceWith(batch.id)
  expect(api.listCommissionAllocations).not.toHaveBeenCalled()
  expect(api.reviewCommissionSettlementBatch).not.toHaveBeenCalled()
  expect(api.payCommissionSettlementBatch).not.toHaveBeenCalled()
  expect(api.uploadCommissionSettlementPaymentProof).not.toHaveBeenCalled()
})

it('成功返回零余额时展示 ¥0.00，列表与明细分别展示空态', async () => {
  api.listCommissionSettlementBatches.mockResolvedValueOnce({ ...listResponse, items: [], total: 0, pendingRecoveryTotalCents: 0 })
  api.getCommissionSettlementBatch.mockResolvedValueOnce({ ...batch, pendingRecoveryCents: 0, pendingRecoveries: [] })
  mountPage(batch.id)
  await vi.waitFor(() => expect(host.querySelector('.recovery-detail')?.textContent).toContain('暂无待追偿明细'))
  expect(host.querySelector('.recovery-detail strong')?.textContent).toBe('¥0.00')
  expect(host.querySelector('.recovery-summary strong')?.textContent).toBe('¥0.00')
  expect(host.textContent).toContain('暂无结算单')
})

it.each([
  [400, '查询参数有误'], [401, '请重新登录'], [403, '没有访问权限'],
  [404, '结算单不存在'], [503, '分润结算功能暂不可用'],
])('请求失败 %i 清空相应旧数据且不显示零金额', async (status, description) => {
  mountPage()
  await vi.waitFor(() => expect(host.textContent).toContain('原付款批次乙'))
  clickButton('明细')
  await vi.waitFor(() => expect(host.textContent).toContain('业务退款甲'))
  api.getCommissionSettlementBatch.mockRejectedValueOnce(new Error(`request failed: ${status}`))
  clickButton('明细', 1)
  await vi.waitFor(() => expect(host.querySelector('.el-drawer')?.textContent).toContain(`无法加载结算单明细：${description}`))
  expect(host.querySelector('.el-drawer')?.textContent).not.toMatch(/原付款批次甲|业务退款甲|¥0\.00/)
  expect(host.querySelector('.recovery-detail')).toBeNull()
  expect(host.querySelector('.recovery-summary strong')?.textContent).toBe('¥90071992547409.91')
  api.listCommissionSettlementBatches.mockRejectedValueOnce(new Error(`request failed: ${status}`))
  clickButton('刷新')
  await vi.waitFor(() => expect(host.textContent).toContain(`无法加载结算单列表：${description}`))
  expect(host.textContent).not.toMatch(/原付款批次[甲乙]|¥90071992547409\.91|¥0\.00/)
  expect(host.querySelector('.el-pagination')).toBeNull()
})


it('按供车合作商底价筛选和翻页，并在批次、分录及待追偿明细显示统一身份', async () => {
  const partyRole = 'vehicle_source_floor'
  const roleLabel = '供车合作商底价'
  const first = { ...batch, partyRole, statementNo: '底价批次甲' }
  const second = { ...first, id: 'floor-batch-b', statementNo: '底价批次乙', pendingRecoveryCents: 5 }
  const filtered = { ...listResponse, items: [first], pendingRecoveryTotalCents: 72500 }
  api.listCommissionSettlementBatches.mockResolvedValueOnce(listResponse)
    .mockResolvedValueOnce(filtered)
    .mockResolvedValueOnce({ ...filtered, page: 2, items: [second] })
  api.getCommissionSettlementBatch.mockResolvedValueOnce({
    ...second,
    allocations: [{ ...recovery, partyRole, amountCents: 105, adjustmentCents: 0, status: 'settled' }],
    pendingRecoveries: [{ ...recovery, partyRole, settlementBatchId: second.id }],
  })

  mountPage()
  await vi.waitFor(() => expect(host.textContent).toContain(batch.statementNo))
  await selectOption(0, roleLabel)
  clickButton('查询')
  await vi.waitFor(() => expect(host.textContent).toContain(first.statementNo))
  expect(api.listCommissionSettlementBatches).toHaveBeenLastCalledWith(expect.objectContaining({ partyRole, page: '1', pageSize: '20' }))
  expect(host.querySelector('.el-table tbody tr')?.textContent).toContain(roleLabel)
  expect(host.querySelector('.el-table tbody tr')?.textContent).toContain('¥1.05')
  expect(host.querySelector('.recovery-summary strong')?.textContent).toBe('¥725.00')

  host.querySelector<HTMLButtonElement>('.btn-next')!.click()
  await vi.waitFor(() => expect(host.textContent).toContain(second.statementNo))
  expect(api.listCommissionSettlementBatches).toHaveBeenLastCalledWith(expect.objectContaining({ partyRole, page: '2', pageSize: '20' }))
  expect(host.querySelector('.el-table tbody tr')?.textContent).toContain('¥0.05')
  expect(host.querySelector('.recovery-summary strong')?.textContent).toBe('¥725.00')
  clickButton('明细')
  await vi.waitFor(() => expect(host.querySelector('.recovery-detail')?.textContent).toContain(recovery.refundNo))
  const drawer = host.querySelector('.el-drawer')!
  expect(drawer.querySelector('.el-drawer__body > p')?.textContent).toContain(`${second.statementNo} ${roleLabel}`)
  expect(drawer.querySelector('.el-drawer__body > .el-table tbody tr')?.textContent).toContain(roleLabel)
  expect(drawer.querySelector('.recovery-detail tbody tr')?.textContent).toContain(`${roleLabel} · ${recovery.partyId}`)
  expect(host.textContent).not.toContain('其他收益主体')
})
