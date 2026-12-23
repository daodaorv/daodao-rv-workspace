import ElementPlus from 'element-plus'
import { createApp, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listRentalReconciliation: vi.fn(),
  exportRentalReconciliation: vi.fn(),
  getRentalReconciliationBatch: vi.fn(),
  commonRequest: vi.fn(),
  hasPermission: vi.fn(),
}))
vi.mock('@/api/rental-settlements', () => ({
  listRentalReconciliation: api.listRentalReconciliation,
  exportRentalReconciliation: api.exportRentalReconciliation,
  getRentalReconciliationBatch: api.getRentalReconciliationBatch,
}))
vi.mock('@/api/http', () => ({ request: api.commonRequest }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: api.hasPermission }) }))

const baseRow = {
  referenceNo: '租赁一号', partyName: '分享人', orderNo: '租赁订单', subject: 'promotion',
  subjectLabel: '订单推广分润', amountCents: 230, direction: '应付', inPool: true, status: 'settled', statusLabel: '已结算',
}
let app: App
let host: HTMLElement

async function mountPage(cooperation = false, acceptance = false) {
  vi.stubEnv('VITE_COMMISSION_MANAGEMENT_ENABLED', 'true')
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', String(cooperation))
  vi.stubEnv('VITE_UNIFIED_ACCEPTANCE_ENABLED', String(acceptance))
  const { default: Page } = await import('@/modules/cooperation/RentalReconciliation.vue')
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: Page }] })
  await router.push('/?keyword=租赁'); await router.isReady()
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(Page)
  app.use(router).use(ElementPlus).mount(host)
}

function button(label: string, index = 0) {
  return Array.from(host.querySelectorAll('button')).filter(item => item.textContent?.trim() === label)[index]
}

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  api.hasPermission.mockReturnValue(true)
  api.listRentalReconciliation.mockResolvedValue({ items: [], total: 0 })
})
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('纯租赁请求显式分页 20，保留历史科目并按关键词导出全部可见科目', async () => {
  api.listRentalReconciliation.mockResolvedValue({ items: [
    { ...baseRow, id: 'history', subject: 'excluded_other', subjectLabel: '历史费用对照' },
  ], total: 1 })
  api.exportRentalReconciliation.mockRejectedValue(new Error('测试中止下载'))
  await mountPage()
  await vi.waitFor(() => expect(host.textContent).toContain('历史费用对照'))
  expect(api.listRentalReconciliation).toHaveBeenCalledWith({ keyword: '租赁', subject: '', page: 1, pageSize: 20 })
  expect(host.textContent).toContain('导出包含当前关键词下全部可见科目，不受科目筛选限制')
  expect(host.textContent).not.toMatch(/服务单号|登记打款|收款凭证|生成打款单/)
  expect(button('查看结算批次')).toBeUndefined()
  host.querySelector<HTMLElement>('.el-select__wrapper')?.click()
  const options = Array.from(document.querySelectorAll<HTMLElement>('.el-select-dropdown__item'))
  expect(options.map(option => option.textContent?.trim())).toEqual([
    '托管应付', '订单推广分润', '履约门店分润', '平台最终所得', '基础服务费（对照）',
    '门店服务费（对照）', '异地还车费（对照）', '保险费（对照）',
  ])
  options[1].click()
  expect(api.listRentalReconciliation).toHaveBeenLastCalledWith({ keyword: '租赁', subject: 'promotion', page: 1, pageSize: 20 })
  button('导出结算总表').click()
  expect(api.exportRentalReconciliation).toHaveBeenCalledExactlyOnceWith('租赁')
  expect(api.getRentalReconciliationBatch).not.toHaveBeenCalled()
  expect(api.commonRequest).not.toHaveBeenCalled()
})

it('展示专用只读批次和分录，第二次查询遇到混批时清空详情且无通用查询回退', async () => {
  api.listRentalReconciliation.mockResolvedValue({ items: [
    { ...baseRow, id: 'one', settlementBatchId: 'visible-batch' },
    { ...baseRow, id: 'two', settlementBatchId: 'mixed-batch' },
  ], total: 2 })
  api.getRentalReconciliationBatch.mockResolvedValueOnce({
    id: 'visible-batch', statementNo: '租赁批次甲', partyId: '收款主体甲', partyRole: 'user', status: 'paid',
    totalCents: 12345, settlementDueAt: '2026-12-21T00:00:00Z', createdAt: '2026-12-20T00:00:00Z', paidAt: null,
    allocations: [{ id: 'allocation', orderId: 'order', orderNo: '租赁分录甲', partyId: '收款主体甲', partyRole: 'user', amountCents: 12400, adjustmentCents: 55, status: 'settled' }],
  }).mockRejectedValueOnce(Object.assign(new Error('404'), { status: 404 }))
  await mountPage()
  await vi.waitFor(() => expect(button('查看结算批次', 1)).toBeDefined())
  button('查看结算批次').click()
  await vi.waitFor(() => expect(host.textContent).toContain('租赁分录甲'))
  expect(host.textContent).toContain('租赁批次甲')
  expect(host.textContent).toContain('收款主体甲')
  expect(host.textContent).toContain('123.45 元')
  expect(host.textContent).toContain('124.00 元')
  expect(host.textContent).toContain('0.55 元')
  expect(host.textContent).not.toMatch(/登记付款|上传付款|生成打款单/)
  button('查看结算批次', 1).click()
  await vi.waitFor(() => expect(host.textContent).toContain('该批次暂不可用'))
  expect(host.textContent).not.toContain('租赁批次甲')
  expect(api.getRentalReconciliationBatch.mock.calls).toEqual([['visible-batch'], ['mixed-batch']])
  expect(api.commonRequest).not.toHaveBeenCalled()
})

it.each([[false, true], [true, false], [true, true]])('合作开启时，验收 %s 与财务权限 %s 共同决定收款凭证入口', async (acceptance, finance) => {
  api.hasPermission.mockImplementation(code => finance && code === 'cooperation.finance.view')
  await mountPage(true, acceptance)
  expect(button('登记打款与上传凭证')).toBeDefined()
  expect(Boolean(button('服务费对账与收款凭证'))).toBe(acceptance && finance)
  expect(api.commonRequest).not.toHaveBeenCalled()
})
