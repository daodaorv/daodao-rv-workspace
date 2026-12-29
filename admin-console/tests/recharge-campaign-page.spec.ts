import { createApp, nextTick } from 'vue'
import ElementPlus, { ElMessage } from 'element-plus'
import { expect, it, vi } from 'vitest'
import Page from '@/modules/finance/pages/RechargeCampaignPage.vue'

const permissions = vi.hoisted(() => new Set<string>())
const request = vi.hoisted(() => vi.fn())
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: (code: string) => permissions.has(code) }) }))
vi.mock('@/api/http', () => ({ request }))
vi.mock('@/api/finance', () => ({ fetchAdminFinanceRefunds: vi.fn(), fetchAdminWalletTransactions: vi.fn() }))

it.each(['', 'finance.wallet.adjust', 'finance.wallet_campaigns.manage'])('充值奖励方案的查看与写入权限 %s', async extra => {
  permissions.clear()
  permissions.add('finance.view')
  if (extra) permissions.add(extra)
  const manage = extra === 'finance.wallet_campaigns.manage'
  const rows = ['draft', 'published', 'paused'].map(status => ({ id: status, name: '测试方案', status }))
  request.mockReset().mockResolvedValue(rows)
  const warning = vi.spyOn(ElMessage, 'warning').mockImplementation(vi.fn())
  const success = vi.spyOn(ElMessage, 'success').mockImplementation(vi.fn())
  const host = document.createElement('div')
  const app = createApp(Page).use(ElementPlus)
  try {
    const state = (app.mount(host).$ as any).setupState
    await vi.waitFor(() => expect(host.textContent).toContain('测试方案'), { timeout: 5000 })
    expect(host.textContent?.includes('只读')).toBe(!manage)
    const buttons = Array.from(host.querySelectorAll('button'), button => button.textContent?.trim())
    for (const label of ['新增方案', '发布', '暂停', '结束']) expect(buttons.includes(label)).toBe(manage)
    state.openCreate()
    expect(state.visible).toBe(manage)
    state.visible = true
    await nextTick()
    expect(host.textContent?.includes('保存草稿')).toBe(manage)
    state.form.name = '新方案'
    await state.create()
    for (const [i, status] of ['published', 'paused', 'ended'].entries()) await state.setStatus(rows[i], status)
    expect(request.mock.calls.flatMap(([, options]) => options ? [options.method] : [])).toEqual(manage ? ['POST', 'PATCH', 'PATCH', 'PATCH'] : [])
    if (!manage) {
      expect(warning).toHaveBeenCalledTimes(5)
      expect(warning).toHaveBeenCalledWith('无权管理充值奖励方案')
    }
  } finally {
    app.unmount()
    warning.mockRestore()
    success.mockRestore()
  }
})
