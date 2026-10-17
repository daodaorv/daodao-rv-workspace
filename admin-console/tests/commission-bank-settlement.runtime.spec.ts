import { createApp, nextTick, type App } from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ request: vi.fn(), requestText: vi.fn() }))
vi.mock('@/api/http', () => api)
let app: App, state: any
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const writes = () => api.request.mock.calls.filter(([, init]) => init?.method)
const allocation = (id: string, settlementMethod: string, partyRole = 'user') => ({ id, partyId: id, partyRole, settlementMethod, partyName: id, orderId: 'o1', orderNo: 'ORDER1', basisCents: 10000, basisPoints: 1000, amountCents: 1000, adjustmentCents: 0, payableCents: 1000, excludedCents: 0, excludedItems: [], status: 'approved', createdAt: '2026-10-17' })
const batch = (id = 'b1', status = 'approved') => ({ id, statementNo: id, partyId: 'p1', partyRole: 'partner', totalCents: 1000, status, allocations: [], createdById: 'admin', createdAt: '2026-10-17', updatedAt: '2026-10-17' })
async function mountPage(kind: 'allocations' | 'batches') {
  const Page = kind === 'batches'
    ? (await import('@/modules/cooperation/CommissionSettlementBatchesPage.vue')).default
    : (await import('@/modules/cooperation/CommissionSettlementPage.vue')).default
  const host = document.createElement('div'); document.body.append(host)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }] })
  app = createApp(Page, kind === 'allocations' ? { initialTab: 'allocations' } : {})
  state = (app.use(createPinia()).use(router).use(ElementPlus).mount(host).$ as any).setupState
  await flush()
}
beforeEach(() => {
  vi.stubEnv('VITE_COMMISSION_MANAGEMENT_ENABLED', 'true')
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'true')
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method) return { id: 'proof1' }
    if (path.includes('/allocations?partyId=')) return { items: [allocation('p1', 'bank_transfer')], total: 1 }
    if (path.includes('/allocations')) return { items: [allocation('partner', 'bank_transfer', 'user'), allocation('user', 'wallet'), allocation('platform', 'internal', 'platform')], total: 3 }
    if (path.endsWith('/settlement-batches/b1') || path.endsWith('/settlement-batches/b2')) return batch(path.endsWith('b2') ? 'b2' : 'b1')
    return { items: [], total: 0 }
  })
})
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('仅钱包分录显示入钱包入口，合作方即使身份为user仍提示银行结算', async () => {
  await mountPage('allocations')
  await vi.waitFor(() => expect(document.body.querySelectorAll('.el-table__body tr')).toHaveLength(3))
  const rows = [...document.body.querySelectorAll('.el-table__body tr')]
  expect(rows[0].textContent).not.toContain('结算入钱包')
  expect(rows[0].textContent).toContain('生成银行结算单')
  expect(rows[1].textContent).toContain('结算入钱包')
  expect(rows[2].textContent).not.toContain('结算入钱包')
})
it('直接调用也阻止合作方和未知方式入钱包，普通用户保留钱包结算', async () => {
  await mountPage('allocations')
  state.allocations.push(allocation('unknown', ''))
  await state.settleAllocation('partner'); await state.settleAllocation('unknown')
  expect(writes()).toHaveLength(0)
  await state.settleAllocation('user')
  expect(writes()).toHaveLength(1)
  expect(writes()[0][0]).toBe('/admin/v1/commission/allocations/user/settle')
})
it('银行付款要求有效流水和凭证，验证失败保留表单并展示原因', async () => {
  await mountPage('batches'); await state.openDetail(batch())
  await state.paySelected(); expect(writes()).toHaveLength(0)
  expect(state.error).toContain('银行流水')
  state.paymentReference = 'ab'; await state.paySelected(); expect(writes()).toHaveLength(0)
  state.paymentReference = ' BANK-001 '; await state.paySelected(); expect(writes()).toHaveLength(0)
  expect(state.error).toContain('凭证')
  expect(state.paymentReference).toBe(' BANK-001 ')
})
it('付款提交仅一次，正确发送银行流水与凭证且失败后可以重试', async () => {
  await mountPage('batches'); await state.openDetail(batch())
  state.paymentReference = ' BANK-001 '; state.proofIds = ['proof1']
  let reject!: (error: Error) => void
  api.request.mockImplementation((_path: string, init?: RequestInit) => init?.method ? new Promise((_resolve, fail) => { reject = fail }) : Promise.resolve({ items: [], total: 0 }))
  const pending = state.paySelected(); void state.paySelected()
  expect(writes()).toHaveLength(1)
  expect(JSON.parse(writes()[0][1].body)).toEqual({ paymentReference: 'BANK-001', paymentProofAssetIds: ['proof1'] })
  reject(new Error('银行流水已登记')); await pending
  expect(state.paymentBusy).toBe(false); expect(state.error).toBe('银行流水已登记')
  expect(state.proofIds).toEqual(['proof1']); expect(state.visible).toBe(true)
  api.request.mockResolvedValue({ items: [], total: 0 }); await state.paySelected()
  expect(writes()).toHaveLength(2); expect(state.visible).toBe(false)
})
it('凭证上传中不能付款、重复上传或切换结算单，完成后凭证属于原单', async () => {
  await mountPage('batches'); await state.openDetail(batch())
  state.paymentReference = 'BANK-001'; state.proofIds = ['old-proof']
  let resolve!: (value: unknown) => void
  const read = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => init?.method ? new Promise(done => { resolve = done }) : read(path, init))
  const event = { target: { files: [new File(['image'], 'proof.png', { type: 'image/png' })], value: 'file' } } as unknown as Event
  const pending = state.uploadProof(event)
  void state.paySelected(); void state.uploadProof(event); await state.openDetail(batch('b2'))
  expect(writes()).toHaveLength(1); expect(state.selected.id).toBe('b1')
  expect(state.uploadingProof).toBe(true)
  resolve({ id: 'new-proof' }); await pending
  expect(state.proofIds).toEqual(['old-proof', 'new-proof']); expect(state.uploadingProof).toBe(false)
})
it('未审核结算单不能登记付款', async () => {
  await mountPage('batches'); state.selected = batch('b1', 'draft')
  state.paymentReference = 'BANK-001'; state.proofIds = ['proof1']
  await state.paySelected(); expect(writes()).toHaveLength(0)
})
it('复核确认等待中和请求中均禁止重复复核', async () => {
  await mountPage('batches')
  let confirm!: () => void
  vi.spyOn(ElMessageBox, 'confirm').mockImplementation(() => new Promise(done => { confirm = () => done('confirm' as never) }))
  const pending = state.review(batch('b1', 'draft')); void state.review(batch('b1', 'draft'))
  expect(ElMessageBox.confirm).toHaveBeenCalledTimes(1)
  confirm(); await pending; expect(writes()).toHaveLength(1); expect(state.reviewBusy).toBe(false)
})
it('用户钱包批次保留原结算能力，不要求银行凭证或标成银行付款', async () => {
  const read = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => path.includes('/allocations?partyId=') ? Promise.resolve({ items: [allocation('p1', 'wallet')], total: 1 }) : read(path, init))
  await mountPage('batches'); await state.openDetail(batch())
  state.paymentReference = 'WALLET-001'
  await flush()
  const drawer = document.body.querySelector('.el-drawer')!
  expect(drawer.textContent).toContain('结算入钱包')
  expect(drawer.textContent).not.toContain('至少1张')
  await state.paySelected()
  expect(writes()).toHaveLength(1)
  expect(JSON.parse(writes()[0][1].body)).toEqual({ paymentReference: 'WALLET-001', paymentProofAssetIds: [] })
})
it('无法确认结算方式时不允许登记付款', async () => {
  const read = api.request.getMockImplementation()!
  api.request.mockImplementation((path: string, init?: RequestInit) => path.includes('/allocations?partyId=') ? Promise.resolve({ items: [], total: 0 }) : read(path, init))
  await mountPage('batches'); await state.openDetail(batch())
  state.paymentReference = 'BANK-001'; state.proofIds = ['proof1']
  await state.paySelected(); expect(writes()).toHaveLength(0)
})
