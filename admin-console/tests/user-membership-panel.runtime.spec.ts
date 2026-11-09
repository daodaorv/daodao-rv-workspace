import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserMembershipPanel from '@/modules/users/components/UserMembershipPanel.vue'
import { useAuthStore } from '@/stores/auth'

const api = vi.hoisted(() => ({ summary: vi.fn(), consume: vi.fn(), freeze: vi.fn(), revoke: vi.fn() }))
vi.mock('@/api/users', () => ({ fetchAdminUserMembershipSummary: api.summary }))
vi.mock('@/api/membership', () => ({ consumeAdminMembershipEntitlement: api.consume, freezeAdminMembershipEntitlement: api.freeze, revokeAdminMembershipEntitlement: api.revoke }))

let app: App | undefined
let host: HTMLDivElement
let auth: ReturnType<typeof useAuthStore>
const allPermissions = ['membership.entitlements.view', 'membership.entitlements.consume', 'membership.entitlements.freeze', 'membership.entitlements.revoke']
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const button = (text: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === text)!
function payload() {
  return { account: { id: 'user-1' }, membership: { packageName: 'PLUS年卡', status: 'ACTIVE', endDate: '2027-12-31' },
    summary: { activeCount: 1, expiringCount: 0, expiredCount: 0, frozenCount: 0, abnormalCount: 0 },
    entitlements: [{ id: 'right-1', accountId: 'user-1', benefitName: '免费露营服务', benefitType: 'FREE_SERVICE', status: 'active',
      remainingQuantity: 2, totalQuantity: 2, reservedQuantity: 0, usedQuantity: 0, version: 0, validFrom: '2020-01-01', expiresAt: '2099-01-01', events: [] }],
    recentEvents: [{ id: 'event-1', action: 'issue', benefitName: '免费露营服务', quantity: 2, reason: '购买发放', createdAt: '2026-11-09' }],
    eventsPagination: { current: 1, pageSize: 20, total: 1, pages: 1 } }
}
async function mount(permissions = allPermissions) {
  const pinia = createPinia()
  auth = useAuthStore(pinia)
  auth.profile = { permissions } as never
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(UserMembershipPanel, { accountId: 'user-1' })
  app.use(pinia).use(ElementPlus).mount(host)
  await flush()
}
beforeEach(() => {
  vi.clearAllMocks()
  api.summary.mockResolvedValue(payload())
  api.consume.mockResolvedValue({})
  api.freeze.mockResolvedValue({})
  api.revoke.mockResolvedValue({})
})
afterEach(async () => { app?.unmount(); ElMessageBox.close(); ElMessage.closeAll(); document.body.innerHTML = ''; await flush() })

describe('user membership panel', () => {
  it('shows no-permission without querying and hides write actions for viewers', async () => {
    await mount([])
    expect(host.textContent).toContain('暂无会员权益查看权限')
    expect(api.summary).not.toHaveBeenCalled()
    auth.profile = { permissions: ['membership.entitlements.view'] } as never
    await vi.waitFor(() => expect(host.textContent).toContain('免费露营服务'))
    expect(button('消耗')).toBeUndefined()
    expect(button('冻结')).toBeUndefined()
    expect(button('撤销')).toBeUndefined()
  })

  it('renders loading, retry and non-member empty states', async () => {
    let resolve!: (value: unknown) => void
    api.summary.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    await mount()
    expect(host.querySelector('[aria-busy="true"]')).toBeTruthy()
    resolve({ ...payload(), membership: null, entitlements: [], recentEvents: [] })
    await vi.waitFor(() => expect(host.textContent).toContain('当前用户暂无会员套餐'))
    expect(host.textContent).toContain('暂无会员权益')
    api.summary.mockRejectedValueOnce(new Error('会员摘要加载失败'))
    button('刷新会员信息').click()
    await vi.waitFor(() => expect(host.textContent).toContain('会员摘要加载失败'))
    button('重试').click()
    await vi.waitFor(() => expect(host.textContent).toContain('PLUS年卡'))
  })

  it('submits the target account/version/key with impact and refreshes only membership after consume', async () => {
    await mount()
    await vi.waitFor(() => expect(button('消耗')).toBeTruthy())
    button('消耗').click()
    await flush()
    expect(document.body.textContent).toContain('消耗后剩余：1')
    const textarea = document.querySelector<HTMLTextAreaElement>('[aria-label="操作原因"]')!
    textarea.value = '现场服务核销'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    button('确认消耗').click()
    await vi.waitFor(() => expect(api.consume).toHaveBeenCalledWith('right-1', expect.objectContaining({ accountId: 'user-1', expectedVersion: 0,
      idempotencyKey: expect.any(String), reason: '现场服务核销', quantity: 1 })))
    await vi.waitFor(() => expect(api.summary).toHaveBeenCalledTimes(2))
  })

  it('requires a second confirmation for revoke and blocks expired rights', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel')
    await mount()
    await vi.waitFor(() => expect(button('撤销')).toBeTruthy())
    button('撤销').click(); await flush()
    const textarea = document.querySelector<HTMLTextAreaElement>('[aria-label="操作原因"]')!
    textarea.value = '人工纠错'; textarea.dispatchEvent(new Event('input', { bubbles: true }))
    button('确认撤销').click()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalled())
    expect(api.revoke).not.toHaveBeenCalled()
    confirm.mockRestore()
    api.summary.mockResolvedValue({ ...payload(), entitlements: [{ ...payload().entitlements[0], status: 'expired' }] })
    button('取消').click(); button('刷新会员信息').click()
    await vi.waitFor(() => expect(button('消耗')?.disabled).toBe(true))
    expect(host.textContent).toContain('已过期')
  })
})
