import { createApp, h, reactive, nextTick } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import OfferSchedule from '@/modules/special-offers/pages/OfferSchedule.vue'
import Offers from '@/modules/special-offers/pages/AdminSpecialOffersPage.vue'

const api = vi.hoisted(() => ({ list: vi.fn(), schedule: vi.fn(), replace: vi.fn() }))
const route = reactive({ name: 'special-offers', query: {} as Record<string, string> })
vi.mock('vue-router', () => ({
  useRoute: () => route, useRouter: () => ({ currentRoute: { value: route }, replace: api.replace })
}))
vi.mock('@/api/special-offers', () => ({ fetchAdminSpecialOffers: api.list, fetchSpecialOfferSchedule: api.schedule }))
vi.mock('@/modules/special-offers/pages/OfferTemplatePanel.vue', () => ({ default: { render: () => null } }))
vi.mock('@/modules/special-offers/pages/OfferEditor.vue', () => ({ default: { render: () => null } }))

let app: ReturnType<typeof createApp>
afterEach(() => { app.unmount(); vi.clearAllMocks() })

it('同实例后退时重新按路由筛选分页，迟到列表不会覆盖已恢复页', async () => {
  let finish!: (data: unknown) => void
  api.list.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockResolvedValue({ offers: [{ id: 'selected', vehicle: { id: 'car' } }], pagination: { current: 2, pages: 3, total: 50, pageSize: 20 } })
  api.schedule.mockResolvedValue({ items: [] })
  app = createApp(Offers)
  app.directive('loading', {})
  app.mount(document.createElement('div'))
  route.query = { tab: 'schedule', schedule: 'selected', scope: 'offer', keyword: '杭州', status: 'inactive', page: '2' }
  await vi.waitFor(() => expect(api.list).toHaveBeenLastCalledWith({ keyword: '杭州', status: 'inactive', page: 2, pageSize: 20 }))
  await vi.waitFor(() => expect(api.replace).toHaveBeenCalledWith({ name: 'special-offers', query: route.query }))
  finish({ offers: [] })
  await nextTick()
  expect(api.replace).toHaveBeenCalledOnce()
})

it('套餐编号相同但车辆变化时重读排期，丢弃旧车辆响应', async () => {
  let finish!: (data: unknown) => void
  api.schedule.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockResolvedValue({ items: [], storeName: '新车门店' })
  const offer = reactive({ id: 'one', vehicle: { id: 'old', name: '房车' }, route: { from: '杭州', to: '宁波' } })
  const host = document.createElement('div')
  app = createApp({ render: () => h(OfferSchedule, { offer: offer as unknown as import('@/api/types/special-offers').AdminSpecialOfferRecord }) })
  app.directive('loading', {})
  app.mount(host)
  offer.vehicle.id = 'new'
  await vi.waitFor(() => expect(host.textContent).toContain('新车门店'))
  finish({ items: [], storeName: '旧车门店' })
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(host.textContent).toContain('新车门店')
  expect(api.schedule).toHaveBeenCalledTimes(2)
})
