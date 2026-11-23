import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Page from '@/modules/customer-service/pages/UnifiedReceptionPage.vue'
import * as api from '@/api/conversations'
import type { AdminConversationRecord } from '@/api/types/reception'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => false }) }))
vi.mock('@/api/conversations', () => ({
  fetchAdminConversations: vi.fn(), fetchAdminConversationDetail: vi.fn(),
  replyAdminConversation: vi.fn(), updateAdminConversationInquiry: vi.fn(), closeAdminConversation: vi.fn()
}))
vi.mock('element-plus', () => ({ ElMessage: { error: vi.fn(), success: vi.fn() }, ElMessageBox: { confirm: vi.fn().mockResolvedValue(true) } }))

let app: App, root: HTMLDivElement, router: Router
let records: Record<string, AdminConversationRecord>
let order: string[]
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
const flush = async () => { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick() } }
const record = (id: string): AdminConversationRecord => ({
  id, source: 'wechat', replyMode: 'native', subject: '会话' + id, status: 'open', createdAt: '2026-09-27T00:00:00Z', updatedAt: '2026-09-27T00:00:00Z',
  customerIdentity: { id: 'identity-' + id, channel: 'wechat', externalId: 'openid-' + id },
  messages: [{ id: id + '-m1', conversationId: id, direction: 'inbound', authorType: 'customer', content: '初始消息' + id, metadata: {}, createdAt: '2026-09-27T00:00:00Z' }]
})
const Container = defineComponent({ setup(_, { slots }) { return () => h('div', slots.default?.()) } })
const Input = defineComponent({ props: ['modelValue', 'type', 'placeholder'], emits: ['update:modelValue'], setup(props, { emit }) {
  return () => h(props.type === 'textarea' ? 'textarea' : 'input', { value: props.modelValue, placeholder: props.placeholder, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) })
} })
async function mount(query = '') {
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/customer-service/reception', component: Page }] })
  await router.push('/customer-service/reception' + query); await router.isReady()
  root = document.createElement('div'); document.body.appendChild(root)
  app = createApp(Page); app.use(router); app.directive('loading', {})
  for (const name of ['ElTag', 'ElForm', 'ElFormItem', 'ElSelect', 'ElOption']) app.component(name, Container)
  app.component('ElInput', Input); app.component('ElDatePicker', Input)
  app.component('ElButton', defineComponent({ setup(_, { slots }) { return () => h('button', slots.default?.()) } }))
  app.component('ElAlert', defineComponent({ props: ['title'], setup(props) { return () => h('div', props.title) } }))
  app.component('ElEmpty', defineComponent({ props: ['description'], setup(props) { return () => h('div', props.description) } }))
  app.mount(root); await flush()
}
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); order = ['a', 'b']; records = { a: record('a'), b: record('b') }
  vi.mocked(api.fetchAdminConversations).mockImplementation(async () => ({ conversations: order.map(id => copy(records[id]!)), pagination: { current: 1, pageSize: 50, total: order.length, pages: 1 } }))
  vi.mocked(api.fetchAdminConversationDetail).mockImplementation(async id => copy(records[id]!))
})
afterEach(() => { app?.unmount(); root?.remove(); vi.useRealTimers() })

describe('mounted Ambient Reception page', () => {
  it('opens a query-targeted conversation even outside the open list', async () => {
    records.target = { ...record('target'), status: 'closed' }
    await mount('?conversation=target')
    expect(root.querySelector('.message-stream')?.textContent).toContain('初始消息target')
    expect(api.fetchAdminConversationDetail).toHaveBeenCalledWith('target')
    await router.push('/customer-service/reception?conversation=b'); await flush()
    expect(root.querySelector('.message-stream')?.textContent).toContain('初始消息b')
  })

  it('automatically updates messages and list order without wiping either draft or scroll position', async () => {
    await mount()
    const reply = root.querySelector('textarea')!
    reply.value = '未发送的回复'; reply.dispatchEvent(new Event('input', { bubbles: true }))
    const inquiry = root.querySelectorAll('textarea')[1]!
    inquiry.value = '未保存的需求'; inquiry.dispatchEvent(new Event('input', { bubbles: true }))
    const stream = root.querySelector('.message-stream') as HTMLElement
    Object.defineProperty(stream, 'scrollHeight', { value: 1000 }); Object.defineProperty(stream, 'clientHeight', { value: 200 }); stream.scrollTop = 100
    records.a!.messages!.push({ ...records.a!.messages![0]!, id: 'a-m2', content: '新消息无需刷新' })
    order = ['b', 'a']
    await vi.advanceTimersByTimeAsync(3000); await flush()
    expect(stream.textContent).toContain('新消息无需刷新')
    expect(root.querySelector('.conversation-item')?.textContent).toContain('会话b')
    expect(reply.value).toBe('未发送的回复'); expect(inquiry.value).toBe('未保存的需求')
    expect(stream.scrollTop).toBe(100)
    await vi.advanceTimersByTimeAsync(3000); await flush()
    expect(root.querySelectorAll('.message')).toHaveLength(2)
  })

  it('ignores old detail requests after switching conversations', async () => {
    await mount()
    let resolve!: (value: AdminConversationRecord) => void
    vi.mocked(api.fetchAdminConversationDetail).mockImplementationOnce(() => new Promise(r => { resolve = r }))
    await vi.advanceTimersByTimeAsync(3000)
    ;(root.querySelectorAll('.conversation-item')[1] as HTMLButtonElement).click(); await flush()
    expect(root.querySelector('.message-stream')?.textContent).toContain('初始消息b')
    resolve(record('a')); await flush()
    expect(root.querySelector('.message-stream')?.textContent).not.toContain('初始消息a')
  })

  it('shows a recoverable network warning and automatically catches up', async () => {
    await mount()
    vi.mocked(api.fetchAdminConversations).mockRejectedValueOnce(new Error('offline'))
    await vi.advanceTimersByTimeAsync(3000); await flush()
    expect(root.textContent).toContain('自动更新暂时中断')
    records.a!.messages!.push({ ...records.a!.messages![0]!, id: 'a-m2', content: '恢复后的消息' })
    await vi.advanceTimersByTimeAsync(6000); await flush()
    expect(root.textContent).not.toContain('自动更新暂时中断')
    expect(root.querySelector('.message-stream')?.textContent).toContain('恢复后的消息')
  })

  it('preserves inquiry draft when replying and uses the existing real reply API', async () => {
    await mount()
    const inquiry = root.querySelectorAll('textarea')[1]!
    inquiry.value = '草稿不丢失'; inquiry.dispatchEvent(new Event('input', { bubbles: true }))
    const reply = root.querySelector('textarea')!
    reply.value = '回复客户'; reply.dispatchEvent(new Event('input', { bubbles: true })); await flush()
    const send = Array.from(root.querySelectorAll('button')).find(button => button.textContent === '发送微信回复')!
    send.click(); await flush()
    expect(api.replyAdminConversation).toHaveBeenCalledWith('a', '回复客户', expect.any(String))
    expect(inquiry.value).toBe('草稿不丢失')
    expect(reply.value).toBe('')
  })
})
