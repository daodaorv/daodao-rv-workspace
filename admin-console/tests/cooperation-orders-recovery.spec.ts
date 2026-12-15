import { afterEach, expect, it, vi } from 'vitest'
import { createApp, type App } from 'vue'
import ElementPlus from 'element-plus'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import ServiceOrdersPage from '@/modules/cooperation/ServiceOrdersPage.vue'
import CooperationServiceOrdersPage from '@/modules/cooperation/CooperationServiceOrdersPage.vue'

const permissions = new Set<string>()
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: (code: string) => permissions.has(code) }) }))
vi.mock('@/config/business-features', async importOriginal => ({
  ...await importOriginal<typeof import('@/config/business-features')>(),
  handoffServicesEnabled: true, cooperationServiceEnabled: true,
}))

const orders = '/cooperation-services/orders'
let app: App | undefined
async function mount() {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: orders, component: ServiceOrdersPage },
    { path: orders + '/:id', component: CooperationServiceOrdersPage },
    { path: '/value-fees/handoff-services', component: {} },
    { path: '/finance/rental-settlements/reconciliation', component: {} },
  ] })
  await router.push(orders)
  const host = document.body.appendChild(document.createElement('div'))
  app = createApp(RouterView)
  app.use(router).use(ElementPlus).mount(host)
  return { router, host }
}

const ok = (data: unknown) => new Response(JSON.stringify({ code: 0, data }))
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
  permissions.clear()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('嵌入的合作申请会话过期后，可以在原页面重新加载并继续查看申请', async () => {
  permissions.add('handoff.orders.self')
  let sessions = 0
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    if (path.endsWith('/partner/session')) return ok({ accessToken: 'session-' + ++sessions, partnerName: '合作商甲' })
    if (path.endsWith('/partner/orders')) return ok({ items: [], hasMore: false })
    const token = new Headers(init.headers).get('authorization')
    if (token === 'Bearer session-1') return new Response(null, { status: 401 })
    if (token !== 'Bearer session-2') throw new Error('会话错误')
    if (path.endsWith('/options')) return ok({ stores: [], vehicles: [] })
    return ok({ items: [{ id: 'example', serviceNo: 'CS-2', services: [] }], total: 1 })
  }))
  const { host } = await mount()
  const button = (label: string) => [...host.querySelectorAll('button')].find(el => el.textContent?.trim() === label)
  await vi.waitFor(() => expect(button('合作申请')?.disabled).toBe(false))
  button('合作申请')!.click()
  await vi.waitFor(() => expect(button('重新加载')).toBeTruthy())
  button('重新加载')!.click()
  await vi.waitFor(() => expect(host.textContent).toContain('CS-2'))
  expect(sessions).toBe(2)
})

it('拥有两类权限的员工关闭普通合作申请详情后回到合作申请列表', async () => {
  permissions.add('handoff.orders.create')
  permissions.add('cooperation.partners.manage')
  const row = { id: 'example', serviceNo: 'CS-1', services: [], status: 'completed' }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = new URL(url).pathname
    if (path.endsWith('/service-options')) return ok({ partners: [], stores: [] })
    if (path.endsWith('/example')) return ok(row)
    return ok({ items: [row], total: 1 })
  }))
  const { router, host } = await mount()
  host.querySelector<HTMLInputElement>('input[value="applications"]')!.click()
  const detailLink = () => [...host.querySelectorAll('a')].find(el => el.textContent === '打开详情')
  await vi.waitFor(() => expect(detailLink()).toBeTruthy())
  detailLink()!.click()
  await vi.waitFor(() => expect(document.querySelector('.el-dialog__headerbtn')).toBeTruthy())
  document.querySelector<HTMLButtonElement>('.el-dialog__headerbtn')!.click()
  await vi.waitFor(() => {
    expect(router.currentRoute.value.path).toBe(orders)
    expect(host.querySelector<HTMLInputElement>('input[value="applications"]')?.checked).toBe(true)
    expect(detailLink()).toBeTruthy()
  })
})
