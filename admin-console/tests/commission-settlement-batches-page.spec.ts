import ElementPlus, { ElMessageBox } from 'element-plus'
import { createApp, type App } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Page from '../src/modules/cooperation/CommissionSettlementBatchesPage.vue'
import { request } from '../src/api/http'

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
let state: {
  review: (row: { id: string; status: string; totalCents?: number }) => Promise<void>
  openPayment: (row: { id: string; status: string }) => Promise<void> | undefined
  paySelected: () => Promise<void>
  uploadProof: (event: Event) => Promise<void>
  selected: typeof batch & { reviewedAt?: string }
  error: string
  paymentReference: string
  proofIds: string[]
}

function mountPage(initialBatchId?: string) {
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(Page, { initialBatchId }).use(ElementPlus)
  state = (app.mount(host).$ as unknown as { setupState: typeof state }).setupState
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

async function confirmReview() {
  await vi.waitFor(() => {
    const button = document.querySelector<HTMLButtonElement>('.el-message-box__btns .el-button--primary')
    expect(button).not.toBeNull()
    button!.click()
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  api.listCommissionSettlementBatches.mockResolvedValue(listResponse)
  api.getCommissionSettlementBatch.mockResolvedValue({ ...batch, pendingRecoveries: [recovery] })
})
afterEach(() => {
  app.unmount()
  vi.restoreAllMocks()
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

const noPaymentBatch = {
  ...batch, statementNo: '原冲减结算单', status: 'no_payment_required', totalCents: 0,
  pendingRecoveryCents: 0, reviewedAt: null, reviewedById: null, paidAt: null, paymentReference: null,
  allocations: [{ ...recovery, amountCents: 20000, adjustmentCents: 20000, status: 'adjusted' }],
}

it('全额冲减的原批次在列表和明细均为无需付款，保留编号、分录和空值占位', async () => {
  api.listCommissionSettlementBatches.mockResolvedValue({ ...listResponse, items: [noPaymentBatch] })
  api.getCommissionSettlementBatch.mockResolvedValue(noPaymentBatch)
  mountPage()
  const row = await vi.waitFor(() => {
    const entry = host.querySelector('tbody tr')!
    expect(entry?.textContent).toContain(noPaymentBatch.statementNo)
    return entry
  })
  expect(row.querySelector('.el-tag--info')?.textContent).toBe('无需付款')
  expect(row.textContent).toContain('¥0.00')
  expect(row.textContent).not.toMatch(/复核|待付款|已付款|登记付款/)
  clickButton('明细')
  await vi.waitFor(() => expect(host.querySelector('.batch-metadata')?.textContent).toContain('无需付款'))
  const drawer = host.querySelector('.el-drawer')!
  expect(drawer.querySelector('.el-tag--info')?.textContent).toBe('无需付款')
  for (const text of [noPaymentBatch.statementNo, `批次编号：${noPaymentBatch.id}`, '¥0.00', '复核时间：-', '复核人：-', '付款时间：-', '已登记流水：-']) {
    expect(drawer.textContent).toContain(text)
  }
  const allocation = drawer.querySelector('tbody tr')!
  expect(allocation.textContent).toContain(recovery.orderNo)
  expect(allocation.querySelectorAll('td')[3].textContent).toBe('¥200.00')
  expect(drawer.textContent).not.toMatch(/待付款|已付款/)
  expect(drawer.querySelector('.drawer-actions, .payment-form')).toBeNull()
  expect(api.getCommissionSettlementBatch).toHaveBeenCalledExactlyOnceWith(noPaymentBatch.id)

  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
  await state.review(noPaymentBatch)
  await state.openPayment(noPaymentBatch)
  const { input, event } = proofEvent()
  await state.uploadProof(event)
  expect(input.value).toBe('')
  expect(api.uploadCommissionSettlementPaymentProof).not.toHaveBeenCalled()
  state.paymentReference = 'BANK-001'
  state.proofIds = ['proof-a']
  await state.paySelected()
  expect(confirm).not.toHaveBeenCalled()
  expect(api.getCommissionSettlementBatch).toHaveBeenCalledTimes(1)
  expect(api.listCommissionAllocations).not.toHaveBeenCalled()
  expect(api.reviewCommissionSettlementBatch).not.toHaveBeenCalled()
  expect(api.payCommissionSettlementBatch).not.toHaveBeenCalled()
})

it('筛选无需付款时精确传值，展示无结果与接口失败，清空状态后省略参数', async () => {
  mountPage()
  await vi.waitFor(() => expect(host.textContent).toContain(batch.statementNo))
  await selectOption(1, '无需付款')
  api.listCommissionSettlementBatches.mockResolvedValueOnce({ ...listResponse, items: [], total: 0, pendingRecoveryTotalCents: 0 })
  clickButton('查询')
  await vi.waitFor(() => expect(host.textContent).toContain('暂无结算单'))
  expect(api.listCommissionSettlementBatches).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'no_payment_required', page: '1' }))
  expect(host.textContent).not.toContain(batch.statementNo)

  api.listCommissionSettlementBatches.mockResolvedValueOnce({ ...listResponse, items: [noPaymentBatch] })
  clickButton('刷新')
  await vi.waitFor(() => expect(host.textContent).toContain(noPaymentBatch.statementNo))
  api.listCommissionSettlementBatches.mockRejectedValueOnce(new Error('request failed: 503'))
  clickButton('刷新')
  await vi.waitFor(() => expect(host.textContent).toContain('结算单暂不可用'))
  expect(host.textContent).toContain('无法加载结算单列表：分润结算功能暂不可用')
  expect(host.textContent).not.toContain(noPaymentBatch.statementNo)
  expect(host.querySelector('.recovery-summary strong')).toBeNull()

  const statusSelect = host.querySelectorAll<HTMLElement>('.el-select')[1]
  statusSelect.dispatchEvent(new MouseEvent('mouseenter'))
  await vi.waitFor(() => {
    const clear = statusSelect.querySelector<HTMLElement>('.el-select__clear')
    expect(clear).not.toBeNull()
    clear!.click()
  })
  clickButton('查询')
  await vi.waitFor(() => expect(host.textContent).toContain(batch.statementNo))
  expect(api.listCommissionSettlementBatches.mock.lastCall?.[0]).not.toHaveProperty('status')
})

it('正额冲减后原批回到草稿，复核成功才可登记银行付款并回到只读已付款', async () => {
  const draft = {
    ...noPaymentBatch, status: 'draft', totalCents: 12000,
    allocations: [{ ...noPaymentBatch.allocations[0], adjustmentCents: 8000 }],
  }
  const approved = { ...draft, status: 'approved', reviewedById: '复核员甲', reviewedAt: recovery.createdAt }
  const paid = { ...approved, status: 'paid', paymentReference: 'BANK-001', paidAt: recovery.createdAt }
  api.listCommissionSettlementBatches.mockResolvedValueOnce({ ...listResponse, items: [draft] })
    .mockResolvedValueOnce({ ...listResponse, items: [approved] })
    .mockResolvedValueOnce({ ...listResponse, items: [paid] })
  api.getCommissionSettlementBatch.mockResolvedValueOnce(draft).mockResolvedValueOnce(approved)
  api.listCommissionAllocations.mockResolvedValue({ items: [{ partyId: draft.partyId, settlementMethod: 'bank_transfer' }] })
  const confirm = vi.spyOn(ElMessageBox, 'confirm')
  api.reviewCommissionSettlementBatch.mockResolvedValue(approved)
  api.uploadCommissionSettlementPaymentProof.mockResolvedValue({ id: 'proof-a' })
  api.payCommissionSettlementBatch.mockResolvedValue(paid)

  mountPage(draft.id)
  await vi.waitFor(() => expect(host.querySelector('.batch-metadata')?.textContent).toContain('草稿'))
  const drawer = host.querySelector('.el-drawer')!
  for (const text of [draft.statementNo, `批次编号：${draft.id}`, '¥120.00', '复核时间：-', '复核人：-']) {
    expect(drawer.textContent).toContain(text)
  }
  expect(drawer.querySelector('.payment-form')).toBeNull()
  await state.openPayment(draft)
  await state.paySelected()
  expect(api.payCommissionSettlementBatch).not.toHaveBeenCalled()
  expect(api.getCommissionSettlementBatch).toHaveBeenCalledTimes(1)

  clickButton('复核', 1)
  await confirmReview()
  await vi.waitFor(() => expect(drawer.querySelector('.el-tag--warning')?.textContent).toBe('待付款'))
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(api.reviewCommissionSettlementBatch).toHaveBeenCalledExactlyOnceWith(draft.id, draft.totalCents)
  expect(api.getCommissionSettlementBatch.mock.calls).toEqual([[draft.id], [draft.id]])
  expect(drawer.textContent).toContain('复核员甲')
  expect(drawer.querySelector('.drawer-actions')?.textContent).toBe('登记银行付款')

  enter('[aria-label="银行流水号"]', 'BANK-001')
  const proofInput = drawer.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(proofInput, 'files', { value: [new File(['proof'], 'proof.png', { type: 'image/png' })] })
  proofInput.dispatchEvent(new Event('change'))
  await vi.waitFor(() => expect(drawer.textContent).toContain('已上传 1 张付款凭证'))
  clickButton('登记银行付款')
  await vi.waitFor(() => expect(host.querySelector('tbody .el-tag--success')?.textContent).toBe('已付款'))
  expect(api.payCommissionSettlementBatch).toHaveBeenCalledExactlyOnceWith(draft.id, 'BANK-001', ['proof-a'], approved.totalCents, approved.reviewedAt)
  expect(host.querySelector('tbody tr')?.textContent).not.toMatch(/复核|登记付款|无需付款/)
})

it.each([
  { status: 'draft', label: '草稿', action: '复核', cause: new Error('request failed: 409') },
  { status: 'approved', label: '待付款', action: '付款登记', cause: Object.assign(new Error('Conflict'), { status: 409 }) },
])('$action遇到409时提示刷新核对并保留$label', async ({ status, label, action, cause }) => {
  const current = { ...batch, status, reviewedAt: recovery.createdAt }
  api.listCommissionSettlementBatches.mockResolvedValue({ ...listResponse, items: [current] })
  api.getCommissionSettlementBatch.mockResolvedValue(current)
  api.listCommissionAllocations.mockResolvedValue({ items: [{ partyId: current.partyId, settlementMethod: 'bank_transfer' }] })
  api.reviewCommissionSettlementBatch.mockRejectedValue(cause)
  api.payCommissionSettlementBatch.mockRejectedValue(cause)
  mountPage(current.id)
  await vi.waitFor(() => expect(host.querySelector('.batch-metadata')?.textContent).toContain(label))
  if (status === 'draft') {
    clickButton('复核', 1)
    await confirmReview()
  } else {
    state.paymentReference = 'BANK-001'
    state.proofIds = ['proof-a']
    clickButton('登记银行付款')
  }
  const drawer = host.querySelector('.el-drawer')!
  await vi.waitFor(() => expect(drawer.textContent).toContain(`${action}失败：结算单状态或资料已变化，请刷新后核对`))
  expect(drawer.querySelector('.el-tag')?.textContent).toBe(label)
  expect(host.querySelector('tbody .el-tag')?.textContent).toBe(label)
  expect(api.listCommissionSettlementBatches).toHaveBeenCalledTimes(1)
  expect(api.reviewCommissionSettlementBatch).toHaveBeenCalledTimes(status === 'draft' ? 1 : 0)
  expect(api.payCommissionSettlementBatch).toHaveBeenCalledTimes(status === 'approved' ? 1 : 0)
})

const oldApproval = { ...batch, status: 'approved', totalCents: 33, reviewedAt: '2026-12-21T14:07:08.123+08:00' }
const conflictMessage = '结算单状态或金额已变化，请刷新后核对'

function rejectWithHttpConflict(message: string) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ code: 409, message }), { status: 409 }))
  return async () => {
    const pending = request(`/admin/v1/commission/settlement-batches/${batch.id}`, { method: 'POST' })
    await expect(pending).rejects.toEqual(new Error(message || 'request failed: 409'))
    await expect(pending).rejects.not.toHaveProperty('status')
    return pending
  }
}

async function mountBatch(current: Omit<typeof batch, 'allocations'> & { allocations: unknown[] }) {
  api.listCommissionSettlementBatches.mockResolvedValue({ ...listResponse, items: [current] })
  api.getCommissionSettlementBatch.mockResolvedValueOnce(current)
  api.listCommissionAllocations.mockResolvedValue({ items: [{ partyId: current.partyId, settlementMethod: 'bank_transfer' }] })
  mountPage(current.id)
  await vi.waitFor(() => expect(host.querySelector('.batch-metadata')?.textContent).toContain(current.id))
}

function proofEvent() {
  const input = { value: 'proof.png', files: [new File(['proof'], 'proof.png', { type: 'image/png' })] }
  return { input, event: { target: input } as unknown as Event }
}

it.each(['draft', 'approved'])('陈旧 %s 批次携带所见快照请求一次，真实 HTTP 409 保留当前详情', async status => {
  const current = { ...oldApproval, status }
  const submit = status === 'draft' ? api.reviewCommissionSettlementBatch : api.payCommissionSettlementBatch
  submit.mockImplementation(rejectWithHttpConflict(conflictMessage))
  await mountBatch(current)
  api.getCommissionSettlementBatch.mockResolvedValue({ ...current, totalCents: 17, reviewedAt: recovery.createdAt })
  if (status === 'draft') {
    clickButton('复核', 1)
    await confirmReview()
  } else {
    state.paymentReference = 'BANK-001'
    state.proofIds = ['proof-a']
    await state.paySelected()
  }
  const drawer = host.querySelector('.el-drawer')!
  await vi.waitFor(() => expect(drawer.textContent).toContain(conflictMessage))
  expect(drawer.textContent).toContain('¥0.33')
  expect(drawer.querySelector('.el-tag')?.textContent).toBe(status === 'draft' ? '草稿' : '待付款')
  expect(api.getCommissionSettlementBatch).toHaveBeenCalledTimes(1)
  expect(api.listCommissionSettlementBatches).toHaveBeenCalledTimes(1)
  expect(submit).toHaveBeenCalledExactlyOnceWith(...(status === 'draft'
    ? [current.id, 33]
    : [current.id, 'BANK-001', ['proof-a'], 33, current.reviewedAt]))
})

it.each([undefined, 0, -1, 1.5])('复核净额 %s 时提示刷新且不弹框', async totalCents => {
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
  mountPage()
  await state.review({ ...batch, status: 'draft', totalCents })
  expect(state.error).toContain('刷新后核对')
  expect(confirm).not.toHaveBeenCalled()
  expect(api.reviewCommissionSettlementBatch).not.toHaveBeenCalled()
})

it.each([
  noPaymentBatch,
  { ...oldApproval, status: 'draft' },
  { ...oldApproval, status: 'paid' },
  { ...oldApproval, totalCents: 0 },
  { ...oldApproval, totalCents: 1.5 },
  { ...oldApproval, reviewedAt: undefined },
  { ...oldApproval, reviewedAt: '   ' },
])('不可付款的批次拒绝付款和上传（%j）', async current => {
  await mountBatch(current)
  const { input, event } = proofEvent()
  state.paymentReference = 'BANK-001'
  state.proofIds = ['proof-a']
  await state.paySelected()
  expect.soft(state.error).toContain('刷新后核对')
  expect.soft(api.payCommissionSettlementBatch).not.toHaveBeenCalled()
  await state.uploadProof(event)
  expect.soft(state.error).toContain('刷新后核对')
  expect.soft(input.value).toBe('')
  expect.soft(api.uploadCommissionSettlementPaymentProof).not.toHaveBeenCalled()
  expect(state.proofIds).toEqual(['proof-a'])
})

it.each([conflictMessage, '结算单状态已变化', ''])('上传失效保留提示并引导刷新（%s）', async message => {
  api.uploadCommissionSettlementPaymentProof.mockImplementation(rejectWithHttpConflict(message))
  await mountBatch(oldApproval)
  const { input, event } = proofEvent()
  state.proofIds = ['proof-a']
  await state.uploadProof(event)
  expect(input.value).toBe('')
  expect(state.proofIds).toEqual(['proof-a'])
  expect(api.uploadCommissionSettlementPaymentProof).toHaveBeenCalledExactlyOnceWith(batch.id, input.files[0])
  expect(api.getCommissionSettlementBatch).toHaveBeenCalledTimes(1)
  if (message) expect(state.error).toContain(message)
  expect(state.error).toContain('刷新后核对')
})

it('付款保留真实 HTTP 409 的中文正文并补充刷新指引', async () => {
  const message = '结算单已重新复核'
  api.payCommissionSettlementBatch.mockImplementation(rejectWithHttpConflict(message))
  await mountBatch(oldApproval)
  state.paymentReference = 'BANK-001'
  state.proofIds = ['proof-a']
  await state.paySelected()
  await vi.waitFor(() => expect(host.querySelector('.el-drawer')?.textContent).toContain(`${message}，请刷新后核对`))
})

it('凭证上传期间批次版本变化时丢弃返回的凭证', async () => {
  let resolveUpload!: (proof: { id: string }) => void
  api.uploadCommissionSettlementPaymentProof.mockImplementation(() => new Promise(resolve => { resolveUpload = resolve }))
  await mountBatch(oldApproval)
  const { input, event } = proofEvent()
  const pending = state.uploadProof(event)
  state.selected = { ...oldApproval, totalCents: 17, reviewedAt: recovery.createdAt }
  resolveUpload({ id: 'stale-proof' })
  await pending
  expect(state.proofIds).toEqual([])
  expect(input.value).toBe('')
  expect(state.error).toContain('刷新后核对')
  expect(api.uploadCommissionSettlementPaymentProof).toHaveBeenCalledTimes(1)
})
