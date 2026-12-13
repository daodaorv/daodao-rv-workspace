import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import ElementPlus from 'element-plus'
import { createMemoryHistory, createRouter } from 'vue-router'
import PartnerServiceApplicationsPage from '@/modules/cooperation/PartnerServiceApplicationsPage.vue'

// This suite exercises the legacy application form before the handoff cutover.
vi.mock('@/config/business-features', async importOriginal => ({
  ...await importOriginal<typeof import('@/config/business-features')>(),
  handoffServicesEnabled: false,
}))

let app: App | undefined
let denied: boolean
const base = '/v1/cooperation/partner-applications'
const item = {
  id: 'app-1', serviceNo: 'CS-001', externalOrderNo: '合作-001', storeId: 'store-1',
  licensePlate: '浙B12345', vehicleCase: 'outside_library', disposition: 'return_to_partner',
  status: 'pending_partner_handover', services: ['handover', 'parking'], expectedStartAt: '2026-12-03T00:00:00+08:00',
  expectedEndAt: '2026-12-04T00:00:00+08:00', contactName: '李明', contactPhone: '13800000000',
}

async function settle() {
  await nextTick()
  await new Promise(resolve => setTimeout(resolve, 0))
  await nextTick()
}

async function mount() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { name: 'login', path: '/login', component: { template: '<div />' } },
      { path: '/cooperation-services/apply', component: PartnerServiceApplicationsPage },
    ],
  })
  await router.push('/cooperation-services/apply')
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp(PartnerServiceApplicationsPage)
  app.use(router).use(ElementPlus).mount(host)
  return host
}

function input(el: HTMLInputElement, value: string) {
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

function button(text: string) {
  const match = [...document.querySelectorAll<HTMLButtonElement>('button')]
    .find(el => el.textContent?.trim() === text)
  expect(match).toBeTruthy()
  return match!
}

beforeEach(() => {
  denied = false
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('fetch', vi.fn(async (raw: string) => {
    const pathname = new URL(raw).pathname
    if (pathname.endsWith(base) && denied) {
      return new Response(JSON.stringify({ code: 403, message: '当前账号未绑定有效合作方' }), { status: 403 })
    }
    let data: unknown = { items: [item], total: 1 }
    if (pathname.endsWith('/partner-portal/login')) data = { accessToken: 'partner-token' }
    if (pathname.endsWith('/options')) data = { stores: [{ id: 'store-1', name: '杭州门店' }], vehicles: [] }
    if (pathname.endsWith('/app-1')) data = item
    return new Response(JSON.stringify({ code: 0, data }))
  }))
})

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.innerHTML = ''
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('无有效绑定时保持登录界面，拒绝载入自助会话', async () => {
  denied = true
  const host = await mount()
  input(host.querySelector<HTMLInputElement>('input[autocomplete="username"]')!, '13800000000')
  input(host.querySelector<HTMLInputElement>('input[autocomplete="current-password"]')!, 'example')
  button('合作商登录').click()
  await settle()
  expect(host.textContent).toContain('当前账号未绑定有效合作方')
  expect(host.textContent).not.toContain('发起申请')
  expect(sessionStorage.length).toBe(0)
})

it('按范围查询申请和详情，切换库外车后显示车牌与必选处置', async () => {
  sessionStorage.setItem('daodao-partner-service-session', 'partner-token')
  const host = await mount()
  await settle()
  expect(host.textContent).toContain('杭州门店')
  expect(host.textContent).toContain('待交接给合作商')
  button('详情').click()
  await settle()
  expect(document.body.textContent).toContain('租客电话')
  expect(document.body.textContent).toContain('返回合作商')
  document.querySelector<HTMLButtonElement>('.el-dialog__headerbtn')?.click()
  await settle()

  button('发起申请').click()
  await settle()
  const dialog = [...document.querySelectorAll('.el-dialog')].find(el => el.textContent?.includes('发起合作商服务申请'))!
  expect(dialog.textContent).toContain('库内车辆')
  expect(dialog.textContent).not.toContain('平台租赁订单号')
  dialog.querySelector<HTMLInputElement>('input[value="outside_library"]')!.click()
  await settle()
  expect(dialog.textContent).toContain('执行车辆牌照')
  expect(dialog.textContent).toContain('返回合作商')
  expect(dialog.textContent).toContain('直接入库')
  expect(dialog.textContent).not.toContain('库内车辆')
  expect(dialog.textContent).not.toContain('品牌型号')
  expect(dialog.textContent).not.toContain('证件号')
})
