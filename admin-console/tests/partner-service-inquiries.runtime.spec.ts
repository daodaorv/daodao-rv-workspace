import { createApp, nextTick, type App } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PartnerServiceInquiriesPage from '../src/modules/cooperation/PartnerServiceInquiriesPage.vue'

vi.hoisted(() => { vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'true') })

const apps: App[] = []
const inquiry = (overrides: Record<string, unknown> = {}) => ({
  id: 'i1', inquiryNo: 'INQ-001', businessType: 'service', serviceType: 'repair', serviceName: '空调维修',
  storeIds: ['s1'], requirement: { description: '空调不制冷，含材料工时' }, status: 'published',
  responseDueAt: null, createdAt: '2026-01-01T00:00:00Z',
  responses: [{ id: 'r1', partnerId: 'p1', priceCents: null, pricingUnit: 'fixed', note: '', status: 'invited', submittedAt: null }],
  ...overrides,
})
const json = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { code: 0, data } : { code: status, message: data }), { status })
const flush = async () => { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick() } }
function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(PartnerServiceInquiriesPage)
  apps.push(app)
  app.mount(host)
  return host
}
function button(host: HTMLElement, text: string) {
  const found = [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === text)
  expect(found, `按钮 ${text}`).toBeTruthy()
  return found!
}
async function fill(host: HTMLElement, selector: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(selector)!
  input.value = value
  input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  await nextTick()
}
async function open(host: HTMLElement) { await flush(); button(host, '查看并回复').click(); await nextTick() }
function submit(host: HTMLElement) { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }
afterEach(() => {
  apps.splice(0).forEach(app => app.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); localStorage.clear()
})

describe('本人询价真实 Vue 页面', () => {
  it('分页及切换筛选回第一页，显示本人状态与需求，无供应商输入', async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(json({ items: [inquiry()], total: 41 })))
    vi.stubGlobal('fetch', fetch)
    const host = mount(); await open(host)
    expect(host.textContent).toContain('空调不制冷，含材料工时')
    expect(host.textContent).toContain('待报价')
    expect(host.textContent).toContain('不限制回复时间')
    expect(host.querySelector('input[name="partnerId"]')).toBeNull()
    button(host, '关闭详情').click(); await nextTick()
    button(host, '下一页').click(); await flush()
    expect(fetch.mock.calls.at(-1)![0]).toContain('page=2&pageSize=20')
    await fill(host, 'select[aria-label="询价状态"]', 'awarded'); await flush()
    expect(fetch.mock.calls.at(-1)![0]).toContain('page=1&pageSize=20&status=awarded')
  })

  it('元精确换算为整数分，提交时只发一次，成功刷新本人结果', async () => {
    let resolveReply!: (value: Response) => void
    let posts = 0
    const fetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      if (_url.includes('/my-procurement-orders')) return Promise.resolve(json({ items: [], total: 0 }))
      if (init.method === 'POST') { posts++; return new Promise<Response>(resolve => { resolveReply = resolve }) }
      return Promise.resolve(json({ items: [inquiry()], total: 1 }))
    })
    vi.stubGlobal('fetch', fetch)
    const host = mount(); await open(host)
    await fill(host, 'input[name="amountYuan"]', '123.45')
    await fill(host, 'select[name="pricingUnit"]', 'per_person')
    await fill(host, 'textarea[name="note"]', '包工包料')
    submit(host); submit(host); await nextTick()
    expect(posts).toBe(1)
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    expect(JSON.parse(fetch.mock.calls.find(call => call[1].method === 'POST')![1].body)).toEqual({ priceCents: 12345, pricingUnit: 'per_person', note: '包工包料' })
    resolveReply(json({ id: 'r1' })); await flush()
    expect(host.textContent).toContain('报价已提交')
    expect(fetch.mock.calls.filter(call => call[1].method !== 'POST')).toHaveLength(3)
  })

  it.each(['1.001', '-1', '1e3', '21474836.48', ''])('拒绝无效金额 %s，不发写请求', async amount => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(json({ items: [inquiry()], total: 1 })))
    vi.stubGlobal('fetch', fetch)
    const host = mount(); await open(host)
    await fill(host, 'input[name="amountYuan"]', amount)
    submit(host); await flush()
    expect(fetch.mock.calls.some(call => call[1].method === 'POST')).toBe(false)
    expect(host.querySelector('[data-testid="reply-error"]')?.textContent).toContain('金额')
  })

  it.each([
    { status: 'awarded' }, { status: 'cancelled' }, { responseDueAt: '2000-01-01T00:00:00Z' },
  ])('终态或截止禁止回复：%j', async override => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(json({ items: [inquiry(override)], total: 1 })))
    vi.stubGlobal('fetch', fetch)
    const host = mount(); await open(host)
    for (const field of host.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('form input, form select, form textarea')) {
      expect(field.disabled, `${field.name} 在截止或终态时禁用`).toBe(true)
    }
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    submit(host); await flush()
    expect(fetch.mock.calls.some(call => call[1].method === 'POST')).toBe(false)
    expect(host.textContent).toContain('不能回复')
  })

  it('冲突后保留金额和说明，刷新为已选定并禁止再提交', async () => {
    let reads = 0
    const fetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      if (_url.includes('/my-procurement-orders')) return Promise.resolve(json({ items: [], total: 0 }))
      if (init.method === 'POST') return Promise.resolve(json('询价已选定报价', 409))
      reads++
      return Promise.resolve(json({ items: [inquiry(reads > 1 ? { status: 'awarded' } : {})], total: 1 }))
    })
    vi.stubGlobal('fetch', fetch)
    const host = mount(); await open(host)
    await fill(host, 'input[name="amountYuan"]', '0.29')
    await fill(host, 'textarea[name="note"]', '保留我的草稿')
    submit(host); await flush()
    expect(host.textContent).toContain('询价已选定报价')
    expect(host.querySelector<HTMLInputElement>('input[name="amountYuan"]')!.value).toBe('0.29')
    expect(host.querySelector<HTMLTextAreaElement>('textarea[name="note"]')!.value).toBe('保留我的草稿')
    expect(host.querySelector<HTMLInputElement>('input[name="amountYuan"]')!.disabled).toBe(true)
    expect(host.querySelector<HTMLSelectElement>('select[name="pricingUnit"]')!.disabled).toBe(true)
    expect(host.querySelector<HTMLTextAreaElement>('textarea[name="note"]')!.disabled).toBe(true)
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    expect(reads).toBe(2)
  })

  it('刷新失败展示错误并保留草稿，成功重试后可恢复回复', async () => {
    let reads = 0
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      if (_url.includes('/my-procurement-orders')) return Promise.resolve(json({ items: [], total: 0 }))
      if (init.method === 'POST') return Promise.resolve(json('网络繁忙', 503))
      reads++
      return Promise.resolve(reads === 2 ? json('刷新失败', 503) : json({ items: [inquiry()], total: 1 }))
    }))
    const host = mount(); await open(host)
    await fill(host, 'input[name="amountYuan"]', '0')
    submit(host); await flush()
    expect(host.textContent).toContain('网络繁忙')
    expect(host.textContent).toContain('刷新失败')
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    button(host, '刷新').click(); await flush()
    expect(host.querySelector<HTMLInputElement>('input[name="amountYuan"]')!.value).toBe('0')
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false)
  })

  it('已报价再次打开回填自己的金额、单位和说明', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ items: [inquiry({ responses: [{ id: 'r1', partnerId: 'p1', priceCents: 29, pricingUnit: 'per_day', note: '本人说明', status: 'submitted', submittedAt: '2026-01-01T00:00:00Z' }] })], total: 1 })))
    const host = mount(); await open(host)
    expect(host.textContent).toContain('已报价')
    expect(host.querySelector<HTMLInputElement>('input[name="amountYuan"]')!.value).toBe('0.29')
    expect(host.querySelector<HTMLSelectElement>('select[name="pricingUnit"]')!.value).toBe('per_day')
    expect(host.querySelector<HTMLTextAreaElement>('textarea[name="note"]')!.value).toBe('本人说明')
  })

  it.each([
    ['0', 0], ['0.29', 29], ['21474836.47', 2147483647],
  ])('合法金额 %s 元精确提交为 %s 分', async (amount, cents) => {
    let sent: unknown
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      if (init.method === 'POST') { sent = JSON.parse(init.body as string); return Promise.resolve(json({ id: 'r1' })) }
      return Promise.resolve(json({ items: [inquiry()], total: 1 }))
    }))
    const host = mount(); await open(host)
    await fill(host, 'input[name="amountYuan"]', amount)
    submit(host); await flush()
    expect(sent).toEqual({ priceCents: cents, pricingUnit: 'fixed', note: '' })
    expect(host.textContent).toContain('报价已提交')
  })

  it('停留页面跨过截止时刻自动禁用，提交瞬间再次检查时间', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(json({ items: [inquiry({ responseDueAt: '2030-01-01T00:00:02Z' })], total: 1 })))
    vi.stubGlobal('fetch', fetch)
    const host = mount(); await open(host)
    await fill(host, 'input[name="amountYuan"]', '100')
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false)
    // 尚未触发计时器时，提交函数也必须检查最新时间。
    vi.setSystemTime(new Date('2030-01-01T00:00:02Z'))
    submit(host); await flush()
    expect(fetch.mock.calls.some(call => call[1].method === 'POST')).toBe(false)
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    await vi.advanceTimersByTimeAsync(1000); await flush()
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false)
    await vi.advanceTimersByTimeAsync(1000); await flush()
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
  })

  it('业务关闭不请求接口、不提供回复表单', async () => {
    vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'false')
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
    vi.resetModules()
    const { default: DisabledPartnerServiceInquiriesPage } = await import('../src/modules/cooperation/PartnerServiceInquiriesPage.vue')
    const host = document.createElement('div')
    document.body.append(host)
    const app = createApp(DisabledPartnerServiceInquiriesPage)
    apps.push(app)
    app.mount(host)
    await flush()
    expect(host.textContent).toContain('合作业务尚未启用')
    expect(host.querySelector('form')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
})
