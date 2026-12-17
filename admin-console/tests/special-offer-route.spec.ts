import { createApp, h, reactive, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import OfferSchedule from '@/modules/special-offers/pages/OfferSchedule.vue'
import Offers from '@/modules/special-offers/pages/AdminSpecialOffersPage.vue'

const api = vi.hoisted(() => ({ list: vi.fn(), schedule: vi.fn() }))
vi.mock('@/api/special-offers', () => ({ fetchAdminSpecialOffers: api.list, fetchSpecialOfferSchedule: api.schedule }))
vi.mock('@/modules/special-offers/pages/OfferTemplatePanel.vue', () => ({ default: { render: () => null } }))
vi.mock('@/modules/special-offers/pages/OfferEditor.vue', () => ({ default: { render: () => null } }))

let app: ReturnType<typeof createApp>
afterEach(() => { app.unmount(); vi.resetAllMocks() })

it('同实例前进后退时按路由恢复筛选、分页和排期，迟到响应无法覆盖当前页', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ name: 'special-offers', path: '/offers', component: Offers }] })
  const original = { tab: 'schedule', schedule: 'selected', scope: 'offer', keyword: '杭州', status: 'inactive', page: '2' }
  const other = { ...original, keyword: '上海', page: '3' }
  await router.push({ name: 'special-offers', query: original })
  let finish!: (data: unknown) => void
  const list = (current: number) => ({
    offers: [{ id: 'first', vehicle: { id: 'other' } }, { id: 'selected', vehicle: { id: 'car', name: `第${current}页车辆` } }],
    pagination: { current, pages: 3, total: 50, pageSize: 20 }
  })
  api.list.mockResolvedValueOnce(list(2)).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce(list(2)).mockResolvedValueOnce(list(3))
  api.schedule.mockResolvedValue({ items: [], storeName: '当前排期' })
  const host = document.createElement('div')
  app = createApp(Offers).use(router)
  app.directive('loading', {})
  app.mount(host)
  await vi.waitFor(() => expect(host.textContent).toContain('第2页车辆'))
  expect(api.schedule).toHaveBeenCalledWith('selected')
  await router.push({ name: 'special-offers', query: other })
  await vi.waitFor(() => expect(api.list).toHaveBeenLastCalledWith({ keyword: '上海', status: 'inactive', page: 3, pageSize: 20 }))
  expect(host.textContent).not.toContain('第2页车辆')
  router.back()
  await vi.waitFor(() => expect(api.list).toHaveBeenCalledTimes(3))
  await vi.waitFor(() => expect(api.list).toHaveBeenLastCalledWith({ keyword: '杭州', status: 'inactive', page: 2, pageSize: 20 }))
  finish(list(3))
  await nextTick()
  expect(host.textContent).toContain('第2页车辆')
  expect(router.currentRoute.value.query).toEqual(original)
  router.forward()
  await vi.waitFor(() => expect(host.textContent).toContain('第3页车辆'))
  expect(router.currentRoute.value.query).toEqual(other)
  expect(api.list).toHaveBeenCalledTimes(4)
})

it('上海搜索未返回时切换排期，保留已提交的搜索和另外输入的草稿', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ name: 'special-offers', path: '/offers', component: Offers }] })
  await router.push({ name: 'special-offers', query: { keyword: '杭州' } })
  let finish!: (data: unknown) => void
  const list = (city: string) => ({ offers: [{ id: city, vehicle: { id: city, name: city + '车辆' } }], pagination: { current: 1, pages: 1, total: 1, pageSize: 20 } })
  api.list.mockResolvedValueOnce(list('杭州')).mockImplementationOnce(() => new Promise(resolve => { finish = resolve })).mockResolvedValue(list('杭州'))
  api.schedule.mockResolvedValue({ items: [], storeName: '当前排期' })
  const host = document.createElement('div')
  app = createApp(Offers).use(router)
  app.directive('loading', {})
  app.mount(host)
  await vi.waitFor(() => expect(host.querySelector('input')?.value).toBe('杭州'))
  await new Promise(resolve => setTimeout(resolve, 0))
  const input = host.querySelector('input')!
  input.value = '上海'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
  expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '上海' }))
  input.value = '苏州'
  input.dispatchEvent(new Event('input'))
  host.querySelector<HTMLElement>('#tab-schedule')!.click()
  await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('schedule'))
  expect(api.list).toHaveBeenCalledTimes(2)
  finish(list('上海'))
  await vi.waitFor(() => expect(host.textContent).toContain('上海车辆'))
  expect(router.currentRoute.value.query.keyword).toBe('上海')
  expect(host.querySelector('input')?.value).toBe('苏州')
  expect(api.list).toHaveBeenCalledTimes(2)
})

it.each(['成功', '失败'])('套餐编号相同但车辆变化时重读排期，忽略旧车辆迟到的%s响应', async result => {
  let finish!: () => void
  api.schedule.mockImplementationOnce(() => new Promise((resolve, reject) => {
    finish = () => result === '成功' ? resolve({ items: [], storeName: '旧车门店' }) : reject(new Error('旧车辆错误'))
  }))
    .mockResolvedValue({ items: [], storeName: '新车门店' })
  const offer = reactive({ id: 'one', vehicle: { id: 'old', name: '房车' }, route: { from: '杭州', to: '宁波' } })
  const host = document.createElement('div')
  app = createApp({ render: () => h(OfferSchedule, { offer: offer as unknown as import('@/api/types/special-offers').AdminSpecialOfferRecord }) })
  app.directive('loading', {})
  app.mount(host)
  offer.vehicle.id = 'new'
  await vi.waitFor(() => expect(host.textContent).toContain('新车门店'))
  finish()
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(host.textContent).toContain('新车门店')
  expect(host.textContent).not.toContain('旧车辆错误')
  expect(api.schedule).toHaveBeenCalledTimes(2)
})
