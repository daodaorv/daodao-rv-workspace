import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MembershipPage from '@/modules/membership/pages/MembershipPackagesPage.vue'
import { useAuthStore } from '@/stores/auth'
import { filterMembershipEntitlements, normalizeAdminMembershipEntitlementPayload } from '@/modules/membership/membership-page-logic'
const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))
let app: App | undefined
let host: HTMLDivElement
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
function tab(text: string) { return Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]')).find(item => item.textContent?.trim() === text)! }
async function mount(permissions = ['membership.view', 'membership.entitlements.view']) {
  api.request.mockReset().mockImplementation(async (path: string) => {
    if (path.includes('/packages')) return { packages: [] }
    if (path.includes('/benefits')) return { benefits: [] }
    return { orders: [], refunds: [], ledgers: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }
  })
  const pinia = createPinia(); useAuthStore(pinia).profile = { permissions } as never
  host = document.createElement('div'); document.body.append(host)
  app = createApp(MembershipPage); app.use(pinia).use(ElementPlus).mount(host)
  await flush()
}
afterEach(() => { app?.unmount(); document.body.innerHTML = '' })
describe('membership workspaces', () => {
  it.each(['会员订单', '会员退款', '成长值台账'])('restarts %s at page one when the query changes', async label => {
    await mount()
    api.request.mockResolvedValue({ orders: [], refunds: [], ledgers: [], pagination: { current: 1, pageSize: 20, total: 41, pages: 3 } })
    tab(label).click(); await flush()
    Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === '下一页')!.click()
    await vi.waitFor(() => expect(api.request.mock.lastCall?.[0]).toContain('page=2'))
    const input = host.querySelector<HTMLInputElement>('input[placeholder="订单号 / 退款号 / 用户"]')!
    input.value = 'changed-filter'; input.dispatchEvent(new Event('input', { bubbles: true })); await flush()
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
    await vi.waitFor(() => expect(api.request.mock.lastCall?.[0]).toContain('page=1'))
    expect(api.request.mock.lastCall?.[0]).toContain('keyword=changed-filter')
  })

  it.each(['success', 'failure'])('ignores a late entitlement %s after leaving and reentering its workspace', async outcome => {
    await mount()
    let resolve!: (value: unknown) => void
    let reject!: (reason: unknown) => void
    let queries = 0
    const pending = new Promise((done, fail) => { resolve = done; reject = fail })
    api.request.mockImplementation(async (path: string) => {
      if (path.includes('user-entitlements')) {
        if (++queries === 1) return pending
        return { account: { id: 'current', nickname: '当前用户' }, membership: {}, entitlements: [] }
      }
      return { orders: [], pagination: { total: 0 } }
    })
    tab('用户权益').click(); await flush()
    const input = host.querySelector<HTMLInputElement>('input[placeholder="用户 ID / 手机号 / 昵称"]')!
    input.value = 'current'; input.dispatchEvent(new Event('input', { bubbles: true })); await flush()
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true })); await flush()
    tab('会员订单').click(); await flush()
    tab('用户权益').click()
    await vi.waitFor(() => expect(host.textContent).toContain('当前用户'))
    if (outcome === 'success') resolve({ account: { id: 'outdated', nickname: '过时用户' }, membership: {}, entitlements: [] })
    else reject(new Error('迟到错误'))
    await flush()
    expect(host.textContent).toContain('当前用户')
    expect(host.textContent).not.toContain('过时用户')
    expect(host.textContent).not.toContain('迟到错误')
  })

  it('filters the loaded account ledger by type/status and excludes expired or frozen entries from expiring rights', () => {
    const rows = [
      { id: 'soon', status: 'active', benefitType: 'FREE_SERVICE', expiresAt: '2026-11-10T00:00:00Z' },
      { id: 'expired', status: 'active', benefitType: 'FREE_SERVICE', expiresAt: '2026-11-08T00:00:00Z' },
      { id: 'frozen', status: 'frozen', benefitType: 'FREE_SERVICE', expiresAt: '2026-11-10T00:00:00Z' },
      { id: 'discount', status: 'active', benefitType: 'DISCOUNT', expiresAt: '2026-11-10T00:00:00Z' }
    ].map(normalizeAdminMembershipEntitlementPayload)
    expect(filterMembershipEntitlements(rows, { status: 'all', type: 'FREE_SERVICE', onlyExpiring: true }, Date.parse('2026-11-09T00:00:00Z')).map(row => row.id)).toEqual(['soon'])
    expect(filterMembershipEntitlements(rows, { status: 'frozen', type: 'all', onlyExpiring: false }).map(row => row.id)).toEqual(['frozen'])
  })

  it('loads only the active workspace and preserves empty states', async () => {
    await mount()
    await vi.waitFor(() => expect(api.request).toHaveBeenCalledTimes(1))
    expect(api.request.mock.calls[0]?.[0]).toContain('/packages')
    tab('会员订单').click()
    await vi.waitFor(() => expect(api.request).toHaveBeenCalledTimes(2))
    expect(api.request.mock.calls[1]?.[0]).toContain('/orders')
    expect(host.textContent).toContain('暂无会员订单数据')
    tab('会员退款').click()
    await vi.waitFor(() => expect(api.request).toHaveBeenCalledTimes(3))
    expect(api.request.mock.calls[2]?.[0]).toContain('/refunds')
    tab('成长值台账').click()
    await vi.waitFor(() => expect(api.request).toHaveBeenCalledTimes(4))
    expect(api.request.mock.calls[3]?.[0]).toContain('/growth-ledgers')
    tab('用户权益').click(); await flush()
    expect(api.request).toHaveBeenCalledTimes(4)
    expect(host.textContent).toContain('请输入用户信息查询权益')
  })
  it('does not query without view permission and supports a failed workspace retry', async () => {
    await mount([])
    expect(api.request).not.toHaveBeenCalled()
    expect(host.textContent).toContain('暂无会员中心查看权限')
    app?.unmount(); host.remove()
    await mount()
    api.request.mockRejectedValueOnce(new Error('台账查询失败'))
    tab('会员订单').click()
    await vi.waitFor(() => expect(host.textContent).toContain('台账查询失败'))
    Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === '重试')!.click()
    await vi.waitFor(() => expect(host.textContent).not.toContain('台账查询失败'))
  })
})
