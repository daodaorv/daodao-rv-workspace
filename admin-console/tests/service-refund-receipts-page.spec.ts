import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import Page from '@/modules/finance/pages/ServiceRefundReceiptsPage.vue'
import type { ServiceRefundReceipt, ServiceRefundRow } from '@/api/service-refund-receipts'

const api = vi.hoisted(() => ({
  listServiceRefundReceipts: vi.fn(),
  recordServiceRefundReceipt: vi.fn(),
  getServiceRefundReceiptBlob: vi.fn(),
  verifyServiceRefundReceipt: vi.fn()
}))
const permissions = vi.hoisted(() => new Set<string>())
vi.mock('@/api/service-refund-receipts', () => api)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: (code: string) => permissions.has(code) }) }))

const record = 'finance.service_refunds.record'
const verify = 'finance.service_refunds.verify'
const date = '2026-12-24T00:00:00Z'
const receipt: ServiceRefundReceipt = { id: 'receipt-1', bankReference: '流水一', status: 'pending', recordedAt: date, verifiedAt: null, pendingRecoveryCents: 789, recordedByMe: false }
const ownReceipt: ServiceRefundReceipt = { ...receipt, recordedByMe: true }
const ownMessage = '不能核验本人录入的回单，请由另一名有核验权限的财务人员核验'
const verified: ServiceRefundReceipt = { ...receipt, status: 'verified', verifiedAt: date }
const row: ServiceRefundRow = { workOrderId: 'work-1', workOrderNo: 'GD001', refundId: 'refund-1', refundCents: 12345, receipt: null }
const png = new File(['回单'], 'receipt.png', { type: 'image/png' })
const jpeg = new File([new Uint8Array(5 * 1024 * 1024)], 'receipt.jpg', { type: 'image/jpeg' })
const blob = new Blob(['回单'], { type: 'image/png' })
const createUrl = vi.fn(() => 'blob:receipt')
const revokeUrl = vi.fn()
let host: HTMLDivElement
let app: App | undefined
let page: { rows: ServiceRefundRow[]; openAction: (mode: 'verify', row: ServiceRefundRow) => void }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(complete => { resolve = complete })
  return { promise, resolve }
}

async function render() {
  await Promise.resolve()
  await nextTick()
}

function mount(codes: string[]) {
  for (const code of codes) permissions.add(code)
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp(Page)
  app.component('ElButton', { props: ['nativeType', 'type', 'loading', 'link'], template: '<button :type="nativeType || \'button\'"><slot /></button>' })
  app.component('ElDialog', { props: ['title', 'modelValue'], template: '<section role="dialog" :aria-label="title"><slot /><slot name="footer" /></section>' })
  page = (app.mount(host).$ as unknown as { setupState: typeof page }).setupState
}

function input(id: string, value: string) {
  const element = host.querySelector<HTMLInputElement>(`#${id}`)!
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

function chooseFile(file: File) {
  const element = host.querySelector<HTMLInputElement>('#refund-receipt-file')!
  Object.defineProperty(element, 'files', { value: [file], configurable: true })
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

function button(text: string) {
  return [...host.querySelectorAll('button')].find(element => element.textContent?.trim() === text)
}

function form(selector: string) {
  host.querySelector(selector)!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}

async function query(value = ' GD001 ') {
  input('refund-work-order-no', value)
  form('.receipt-search')
  await render()
}

async function open(text: string) {
  button(text)!.click()
  await render()
}

function fill(reference: string, value = '123.45') {
  input('refund-confirm-amount', value)
  input('refund-bank-reference', reference)
}

beforeEach(() => {
  permissions.clear()
  vi.resetAllMocks()
  createUrl.mockReturnValue('blob:receipt')
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = createUrl
    static revokeObjectURL = revokeUrl
  })
  api.listServiceRefundReceipts.mockResolvedValue([{ ...row }])
  api.recordServiceRefundReceipt.mockResolvedValue(ownReceipt)
  api.verifyServiceRefundReceipt.mockResolvedValue(verified)
  api.getServiceRefundReceiptBlob.mockResolvedValue(blob)
})

afterEach(() => {
  app?.unmount()
  app = undefined
  host?.remove()
  vi.unstubAllGlobals()
})

describe('工单客户退款回单页面', () => {
  it('无权时不展示操作，且空查询提示、空结果可区分', async () => {
    mount([])
    expect(host.textContent).toContain('没有工单退款回单查看权限')
    expect(button('查询')).toBeUndefined()
    expect(api.listServiceRefundReceipts).not.toHaveBeenCalled()
    app?.unmount()
    host.remove()
    mount([record])
    await query(' ')
    expect(host.textContent).toContain('请输入工单号')
    expect(api.listServiceRefundReceipts).not.toHaveBeenCalled()
    api.listServiceRefundReceipts.mockResolvedValueOnce([])
    await query()
    expect(api.listServiceRefundReceipts).toHaveBeenCalledWith('GD001')
    expect(host.textContent).toContain('暂无客户退款记录')
  })

  it.each([[record, true, false], [verify, false, true]] as const)('单权 %s 可查和预览，仅显示对应动作', async (code, canRecord, canVerify) => {
    api.listServiceRefundReceipts.mockResolvedValue([{ ...row }, { ...row, refundId: 'refund-2', receipt }])
    mount([code])
    await query()
    expect(Boolean(button('录入回单'))).toBe(canRecord)
    expect(Boolean(button('核验回单'))).toBe(canVerify)
    await open('预览回单')
    expect(api.getServiceRefundReceiptBlob).toHaveBeenCalledWith(receipt.id)
  })

  it('双权账户录入后立即禁止自核，防止重复录入并保持金额精度', async () => {
    const recording = deferred<ServiceRefundReceipt>()
    api.recordServiceRefundReceipt.mockReturnValue(recording.promise)
    mount([record, verify])
    await query()
    expect(host.textContent).toContain('未录入')
    expect(host.textContent).toContain('123.45 元')
    expect(host.textContent).toContain('12345 分')
    expect(host.textContent).toContain('待追偿金额')
    await open('录入回单')
    expect(host.textContent).toContain('work-1')
    expect(host.textContent).toContain('refund-1')
    fill('  流水一  ')
    chooseFile(jpeg)
    form('.receipt-fields')
    form('.receipt-fields')
    await render()
    expect(button('确认录入')?.disabled).toBe(true)
    expect(api.recordServiceRefundReceipt).toHaveBeenCalledExactlyOnceWith('work-1', { refundId: 'refund-1', refundCents: 12345, bankReference: '流水一', file: jpeg })
    recording.resolve(ownReceipt)
    await render()
    expect(api.verifyServiceRefundReceipt).not.toHaveBeenCalled()
    expect(host.textContent).toContain('待核验')
    expect(host.textContent).toContain('789 分')
    expect(button('录入回单')).toBeUndefined()
    expect(button('核验回单')?.disabled).toBe(true)
    expect(host.textContent).toContain(ownMessage)
    page.openAction('verify', page.rows[0])
    await render()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(ownMessage)
    expect(host.querySelector('.receipt-fields')).toBeNull()
    expect(api.verifyServiceRefundReceipt).not.toHaveBeenCalled()
  })

  it('同页逐笔禁用本人回单，另一人可人工核验并防止在途重复', async () => {
    const verifying = deferred<ServiceRefundReceipt>()
    api.verifyServiceRefundReceipt.mockReturnValue(verifying.promise)
    api.listServiceRefundReceipts.mockResolvedValue([
      { ...row, refundId: 'refund-own', receipt: { ...ownReceipt, id: 'receipt-own' } },
      { ...row, receipt }
    ])
    mount([record, verify])
    await query()
    const pending = host.querySelectorAll('tbody tr')
    const verifyButton = (index: number) => [...pending[index].querySelectorAll('button')].find(element => element.textContent === '核验回单')
    expect(verifyButton(0)?.disabled).toBe(true)
    expect(pending[0].textContent).toContain(ownMessage)
    expect(verifyButton(1)?.disabled).toBe(false)
    verifyButton(1)!.click()
    await render()
    fill('不同流水')
    form('.receipt-fields')
    await render()
    expect(host.textContent).toContain('银行流水号与已录入回单不匹配')
    expect(api.verifyServiceRefundReceipt).not.toHaveBeenCalled()
    fill('流水一', '7.89')
    form('.receipt-fields')
    await render()
    expect(host.textContent).toContain('退款金额或记录标识与当前退款数据不匹配')
    expect(api.verifyServiceRefundReceipt).not.toHaveBeenCalled()
    fill('流水一')
    form('.receipt-fields')
    form('.receipt-fields')
    await render()
    expect(button('确认核验')?.disabled).toBe(true)
    expect(api.verifyServiceRefundReceipt).toHaveBeenCalledExactlyOnceWith('receipt-1', { workOrderId: 'work-1', refundId: 'refund-1', refundCents: 12345, bankReference: '流水一' })
    verifying.resolve(verified)
    await render()
    expect(host.textContent).toContain('已核验')
    expect(verifyButton(1)).toBeUndefined()
    expect(verifyButton(0)?.disabled).toBe(true)
    expect(button('录入回单')).toBeUndefined()
    expect(pending[1].children[6].textContent).toBe(new Date(date).toLocaleString('zh-CN', { hour12: false }))
  })

  it.each([undefined, null, '', 'false', 0])('身份判定 %j 缺失或无效时禁止核验', async (recordedByMe) => {
    api.listServiceRefundReceipts.mockResolvedValue([{ ...row, receipt: { ...receipt, recordedByMe } }])
    mount([verify])
    await query()
    expect(button('核验回单')?.disabled).toBe(true)
    expect(host.textContent).toContain('缺少录入人身份判定，暂不可核验，请刷新核对')
    page.openAction('verify', page.rows[0])
    await render()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('缺少录入人身份判定')
    expect(host.querySelector('.receipt-fields')).toBeNull()
    expect(api.verifyServiceRefundReceipt).not.toHaveBeenCalled()
  })

  it('确认框打开后逐笔身份改变，直接触发提交同样被拦截', async () => {
    api.listServiceRefundReceipts.mockResolvedValue([{ ...row, receipt }])
    mount([verify])
    await query()
    await open('核验回单')
    fill('流水一')
    page.rows[0].receipt = ownReceipt
    form('.receipt-fields')
    await render()
    expect(button('确认核验')?.disabled).toBe(true)
    expect(host.querySelector('[role="dialog"] [role="alert"]')?.textContent).toContain(ownMessage)
    expect(api.verifyServiceRefundReceipt).not.toHaveBeenCalled()
  })

  it.each([
    [Object.assign(new Error(ownMessage), { status: 403 }), ownMessage],
    [{ status: 403 }, '权限不足'],
    [{ status: 409 }, '凭据冲突']
  ])('服务端拒绝核验时保留当前行，提示刷新且不重试', async (reason, message) => {
    api.listServiceRefundReceipts.mockResolvedValue([{ ...row, receipt }, { ...row, refundId: 'refund-2', receipt: { ...verified, id: 'receipt-2' } }])
    api.verifyServiceRefundReceipt.mockRejectedValueOnce(reason)
    mount([verify])
    await query()
    const original = [...host.querySelectorAll('tbody tr')].map(element => element.textContent)
    await open('核验回单')
    fill('流水一')
    form('.receipt-fields')
    await render()
    const alert = host.querySelector('[role="dialog"] [role="alert"]')?.textContent
    expect(alert).toContain(message)
    expect(alert?.match(/刷新/g)).toHaveLength(1)
    expect(api.verifyServiceRefundReceipt).toHaveBeenCalledTimes(1)
    expect([...host.querySelectorAll('tbody tr')].map(element => element.textContent)).toEqual(original)
    expect(host.textContent).not.toContain('回单已核验')
  })

  it.each(['', '   ', '一'.repeat(121)])('拒绝不合规的银行流水号 %j', async (reference) => {
    mount([record])
    await query()
    await open('录入回单')
    chooseFile(png)
    fill(reference)
    form('.receipt-fields')
    await render()
    expect(host.textContent).toContain('银行流水号须为 1 至 120 字符')
    expect(api.recordServiceRefundReceipt).not.toHaveBeenCalled()
  })

  it.each(['一', '一'.repeat(120)])('接受流水号边界，允许合法 PNG', async (reference) => {
    mount([record])
    await query()
    await open('录入回单')
    chooseFile(png)
    fill(` ${reference} `)
    form('.receipt-fields')
    await render()
    expect(api.recordServiceRefundReceipt).toHaveBeenCalledExactlyOnceWith('work-1', expect.objectContaining({ bankReference: reference, file: png }))
  })

  it.each([
    [new File(['内容'], 'receipt.gif', { type: 'image/gif' }), '请选择 PNG 或 JPEG 格式的图片'],
    [new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'receipt.png', { type: 'image/png' }), '超过 5 MiB']
  ])('拒绝无效文件 %j', async (invalid, message) => {
    mount([record])
    await query()
    await open('录入回单')
    fill('流水一')
    chooseFile(invalid)
    await render()
    expect(host.textContent).toContain(message)
    form('.receipt-fields')
    await render()
    expect(api.recordServiceRefundReceipt).not.toHaveBeenCalled()
  })

  it.each(['7.89', '1.2345e2', '123.450', '123.46'])('拒绝不匹配或非严格十进制的录入金额 %s', async (value) => {
    mount([record])
    await query()
    await open('录入回单')
    chooseFile(png)
    fill('流水一', value)
    form('.receipt-fields')
    await render()
    expect(host.textContent).toContain('退款金额或记录标识与当前退款数据不匹配')
    expect(api.recordServiceRefundReceipt).not.toHaveBeenCalled()
  })

  it('丢弃旧查询结果，精确显示安全整数范围内的大额退款', async () => {
    const old = deferred<ServiceRefundRow[]>()
    api.listServiceRefundReceipts.mockReturnValueOnce(old.promise).mockResolvedValueOnce([{ ...row, refundCents: Number.MAX_SAFE_INTEGER }])
    mount([record])
    await query('旧工单')
    await query('新工单')
    old.resolve([])
    await render()
    expect(host.textContent).toContain('90071992547409.91 元')
    expect(host.textContent).not.toContain('暂无客户退款记录')
  })

  it('切换、关闭、查询和卸载时回收预览，并忽略关闭后完成的请求', async () => {
    const old = deferred<Blob>()
    const second = { ...row, refundId: 'refund-2', receipt: verified }
    api.listServiceRefundReceipts.mockResolvedValue([{ ...row, receipt }, second])
    api.getServiceRefundReceiptBlob.mockReturnValueOnce(old.promise)
    mount([verify])
    await query()
    await open('预览回单')
    await open('关闭预览')
    old.resolve(blob)
    await render()
    expect(createUrl).not.toHaveBeenCalled()
    await open('预览回单')
    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toContain('客户银行退款回单（非分润付款凭证）')
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:receipt')
    const previews = [...host.querySelectorAll('button')].filter(element => element.textContent === '预览回单')
    previews[1].click()
    await render()
    expect(revokeUrl).toHaveBeenCalledTimes(1)
    await open('关闭预览')
    expect(revokeUrl).toHaveBeenCalledTimes(2)
    await open('预览回单')
    await query()
    expect(revokeUrl).toHaveBeenCalledTimes(3)
    await open('预览回单')
    app?.unmount()
    app = undefined
    expect(revokeUrl).toHaveBeenCalledTimes(4)
  })

  it.each([
    [400, '退款金额或回单文件不匹配'], [403, '权限不足'], [404, '工单、退款记录或回单不存在'], [409, '凭据冲突']
  ])('状态 %s 显示原因和刷新提示，不重试', async (status, message) => {
    api.recordServiceRefundReceipt.mockRejectedValueOnce({ status, message: 'Request failed' })
    mount([record])
    await query()
    await open('录入回单')
    fill('流水一')
    chooseFile(png)
    form('.receipt-fields')
    await render()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(message)
    expect(host.textContent).toContain('请刷新核对最新状态')
    expect(api.recordServiceRefundReceipt).toHaveBeenCalledTimes(1)
    expect(host.textContent).not.toContain('回单已录入')
    expect(button('确认录入')?.disabled).toBe(false)
  })

  it('保留真实客户端的中文错误，避免重复引导，预览错误兼容 Blob HTTP 状态', async () => {
    mount([verify])
    api.listServiceRefundReceipts.mockRejectedValueOnce(new Error('工单不存在，请刷新后核对。'))
    await query()
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('工单不存在，请刷新后核对。')
    expect(api.listServiceRefundReceipts).toHaveBeenCalledTimes(1)
    api.listServiceRefundReceipts.mockResolvedValueOnce([{ ...row, receipt }])
    await query()
    api.getServiceRefundReceiptBlob.mockRejectedValueOnce(new Error('request failed: 403'))
    await open('预览回单')
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('当前账号权限不足或未在总部工作范围。请刷新核对最新状态。')
    expect(api.getServiceRefundReceiptBlob).toHaveBeenCalledTimes(1)
    await open('关闭预览')
    await open('核验回单')
    api.verifyServiceRefundReceipt.mockRejectedValueOnce(new Error('银行流水号已用于另一条回单'))
    fill('流水一')
    form('.receipt-fields')
    await render()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('银行流水号已用于另一条回单。请刷新核对最新状态。')
    expect(api.verifyServiceRefundReceipt).toHaveBeenCalledTimes(1)
    expect(host.textContent).not.toContain('回单已核验')
  })
})
