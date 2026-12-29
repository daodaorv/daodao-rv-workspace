import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminFinancePage from '@/modules/finance/pages/AdminFinancePage.vue'

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(), warning: vi.fn(), confirm: vi.fn(), create: vi.fn(), review: vi.fn(),
  generate: vi.fn(), download: vi.fn(), adjust: vi.fn()
}))
vi.mock('vue', async importOriginal => ({ ...await importOriginal<typeof import('vue')>(), onMounted: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({
  permissionSet: mocks.permissions, hasPermission: (code: string) => mocks.permissions.has(code)
}) }))
vi.mock('element-plus', async importOriginal => ({
  ...await importOriginal<typeof import('element-plus')>(),
  ElMessage: { warning: mocks.warning, success: vi.fn(), error: vi.fn() }, ElMessageBox: { confirm: mocks.confirm }
}))
vi.mock('@/api/finance', () => ({
  createAdminFinanceChannelReconciliationDiff: mocks.create,
  reviewAdminFinanceChannelReconciliationDifference: mocks.review,
  createAdminFinanceChannelReconciliationAdjustment: mocks.adjust,
  exportAdminFinanceReconciliation: mocks.generate, downloadAdminFinanceReconciliationFile: mocks.download
}))

const batch = { id: 'batch', batchNo: 'B1', createdBy: 'staff' }
const difference = { id: 'diff', status: 'pending_review' }
function page(...actions: string[]) {
  actions.forEach(action => mocks.permissions.add(`finance.reconciliation.${action}`))
  // 直接运行页面提交函数，绕开模板的禁用态。
  return (AdminFinancePage as any).setup({}, { expose() {} })
}

describe('财务页直接调用', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.permissions.clear()
    mocks.permissions.add('finance.view')
  })

  it.each(['', 'export'])('无管理权限时阻断导入和复核 %s', async action => {
    const vm = page(action)
    await vm.submitChannelDiff()
    await vm.reviewChannelDifference(difference, 'resolve')
    await vm.reviewChannelDifference(difference, 'ignore')
    expect(mocks.warning.mock.calls).toEqual(Array(3).fill(['缺少渠道差异管理权限']))
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.review).not.toHaveBeenCalled()
  })

  it('仅查看时拦截导出和调整，且不弹出确认框', async () => {
    const vm = page()
    await vm.exportReconciliation()
    await vm.downloadReconciliationFile()
    await vm.createChannelDifferenceAdjustment(difference)
    expect(mocks.warning.mock.calls.flat()).toEqual(['缺少财务对账导出权限', '缺少财务对账导出权限', '缺少渠道对账调整权限'])
    for (const fn of [mocks.generate, mocks.download, mocks.confirm, mocks.adjust]) expect(fn).not.toHaveBeenCalled()
  })

  it('仅导出可生成对账文件，差异管理入口关闭', async () => {
    const vm = page('export')
    mocks.generate.mockResolvedValue({ rows: [], summary: {} })
    await vm.exportReconciliation()
    expect(mocks.generate).toHaveBeenCalledOnce()
    expect(vm.canManageDiff.value).toBe(false)
  })

  it('管理岗无需导出即可创建并复核刚创建的批次', async () => {
    const vm = page('channel_diff.manage')
    mocks.create.mockResolvedValue({ batch, differences: [difference], summary: {} })
    mocks.review.mockResolvedValue({ batch, difference: { ...difference, status: 'resolved' } })
    Object.assign(vm.channelDiffForm.value, { internalCsv: '平台账单', channelStatementCsv: '渠道账单' })
    await vm.submitChannelDiff()
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ internalCsv: '平台账单' }))
    await vm.reviewChannelDifference(vm.channelDiffResult.value.differences[0], 'resolve')
    expect(mocks.review).toHaveBeenCalledWith(expect.objectContaining({ id: 'diff', action: 'resolve' }))
    await vm.exportReconciliation()
    expect(mocks.generate).not.toHaveBeenCalled()
    expect(mocks.warning).toHaveBeenCalledWith('缺少财务对账导出权限')
  })
})
