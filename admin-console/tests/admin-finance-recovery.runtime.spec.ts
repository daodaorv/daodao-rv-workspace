import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { expect, it, vi } from 'vitest'
import FinancePage from '@/modules/finance/pages/AdminFinancePage.vue'
import { useAuthStore } from '@/stores/auth'

const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))

it('迟到退款恢复遇全页刷新时等待新列表并显示替代单', async () => {
  const original = { id: 'old', refundNo: 'RF-OLD', status: 'failed', canRecoverLateReceipt: true }
  const replacement = { id: 'replacement', refundNo: 'RF-REPLACEMENT', status: 'pending' }
  let listCalls = 0
  let releaseStale!: () => void
  const stale = new Promise(resolve => { releaseStale = () => resolve({ refunds: [original] }) })
  api.request.mockImplementation(async (path: string) => {
    if (path.includes('/refunds/old/review')) return replacement
    if (path.startsWith('/admin/v1/finance/refunds?')) {
      listCalls++
      if (listCalls === 2) return stale
      return { refunds: [listCalls === 1 ? original : replacement] }
    }
    return {}
  })
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
  const pinia = createPinia()
  useAuthStore(pinia).profile = { permissions: ['finance.refunds.review'] } as never
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(FinancePage).use(pinia).use(ElementPlus)
  const click = (selector: string, text: string) => {
    const node = Array.from(host.querySelectorAll<HTMLElement>(selector)).find(element => element.textContent?.trim() === text)
    expect(node, text).toBeDefined()
    node!.click()
  }
  try {
    app.mount(host)
    await vi.waitFor(() => expect(host.textContent).toContain('RF-OLD'))
    click('[role="tab"]', '退款单')
    await nextTick()
    click('button', '刷新')
    await vi.waitFor(() => expect(listCalls).toBe(2))
    click('button', '核查并恢复迟到退款')
    await vi.waitFor(() => expect(api.request.mock.calls.some(([path]) => path.includes('/refunds/old/review'))).toBe(true))
    await nextTick()
    releaseStale()
    await vi.waitFor(() => expect(host.textContent).toContain('RF-REPLACEMENT'))
    expect(listCalls).toBe(3)
  } finally {
    releaseStale()
    app.unmount()
    host.remove()
    confirm.mockRestore()
    api.request.mockReset()
  }
})
