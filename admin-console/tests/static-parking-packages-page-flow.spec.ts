import { createApp, nextTick, type App } from 'vue'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import StaticParkingPackages from '@/modules/hosting/pages/StaticParkingPackages.vue'

const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))

type Plan = { id: string; name: string; parkingType: string; vehicleType: string; months: number; packageFee: number; active: boolean; benefits: string[] }
const base = '/admin/v1/hosting/static-parking'
let plans: Plan[]
let app: App | undefined
let host: HTMLDivElement
let failure = ''
let failMonths = 0

const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const input = (label: string) => {
  const item = Array.from(host.querySelectorAll<HTMLElement>('.el-form-item')).find(node => node.querySelector('.el-form-item__label')?.textContent?.trim() === label)
  expect(item, `${label} 输入项`).toBeTruthy()
  return item!.querySelector<HTMLInputElement>('input')!
}
const setPrice = async (label: string, value: string) => {
  const field = input(label)
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.dispatchEvent(new Event('change', { bubbles: true }))
  await flush()
}
const button = (label: string) => Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(node => node.textContent?.trim() === label)!
const posts = () => api.request.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(String(init.body))) as Array<Record<string, unknown>>

async function mountPage() {
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(StaticParkingPackages)
  app.use(ElementPlus).mount(host)
  await vi.waitFor(() => expect(api.request).toHaveBeenCalledWith(`${base}/plans`))
  await flush()
}

beforeEach(() => {
  plans = []
  failure = ''
  failMonths = 0
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === `${base}/plans` && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Plan
      if (failure || body.months === failMonths) throw new Error(failure || '保存失败，请重试')
      return { ...body, id: body.id || `created-${body.months}` }
    }
    if (path === `${base}/plans`) return structuredClone(plans)
    if (path === `${base}/applications`) return []
    throw new Error(`未声明请求 ${path}`)
  })
})

afterEach(() => { app?.unmount(); app = undefined; host?.remove() })

it('三个周期分别填写整价并原样提交整数分，不提交月价折扣字段', async () => {
  await mountPage()
  expect(host.textContent).toContain('1个月套餐价（元）')
  expect(host.textContent).toContain('3个月套餐价（元）')
  expect(host.textContent).toContain('12个月套餐价（元）')
  expect(host.textContent).not.toContain('折扣')
  await setPrice('1个月套餐价（元）', '1000.00')
  await setPrice('3个月套餐价（元）', '2500.00')
  await setPrice('12个月套餐价（元）', '9000.01')
  // Select a valid vehicle type through the actual Element Plus control.
  host.querySelector<HTMLElement>('.el-select__wrapper')!.click()
  await flush()
  Array.from(document.body.querySelectorAll<HTMLElement>('.el-select-dropdown__item')).find(node => node.textContent?.includes('C 型车'))!.click()
  await flush()
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts()).toHaveLength(3))
  expect(posts().map(({ months, packageFee }) => ({ months, packageFee }))).toEqual([
    { months: 1, packageFee: 100000 }, { months: 3, packageFee: 250000 }, { months: 12, packageFee: 900001 }
  ])
  for (const body of posts()) {
    expect(body).not.toHaveProperty('baseMonthlyFee')
    expect(body).not.toHaveProperty('vehicleMultiplierBps')
    expect(body).not.toHaveProperty('periodDiscountBps')
    expect(body).not.toHaveProperty('monthlyFee')
  }
})

it('编辑组合时回填三个价格并用各自原 id 更新', async () => {
  plans = [1, 3, 12].map((months, index) => ({ id: `plan-${months}`, name: `套餐${months}`, parkingType: 'indoor', vehicleType: 'motorhome_c', months, packageFee: [100000, 250000, 900001][index], active: true, benefits: ['24h监控'] }))
  await mountPage()
  await vi.waitFor(() => expect(host.querySelectorAll('.el-table__body button').length).toBe(3))
  host.querySelector<HTMLButtonElement>('.el-table__body button')!.click()
  await flush()
  expect([input('1个月套餐价（元）').value, input('3个月套餐价（元）').value, input('12个月套餐价（元）').value]).toEqual(['1000.00', '2500.00', '9000.01'])
  await setPrice('3个月套餐价（元）', '2500.01')
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts()).toHaveLength(3))
  expect(posts().map(({ id, months, packageFee }) => ({ id, months, packageFee }))).toEqual([
    { id: 'plan-1', months: 1, packageFee: 100000 }, { id: 'plan-3', months: 3, packageFee: 250001 }, { id: 'plan-12', months: 12, packageFee: 900001 }
  ])
})

it('重复组合错误用中文显示且不清空已填写价格', async () => {
  plans = [1, 3, 12].map(months => ({ id: `plan-${months}`, name: `套餐${months}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months, packageFee: 100000, active: true, benefits: [] }))
  await mountPage()
  await vi.waitFor(() => expect(host.querySelector('.el-table__body button')).toBeTruthy())
  host.querySelector<HTMLButtonElement>('.el-table__body button')!.click()
  await flush()
  failure = '该场地、车型和周期套餐已存在'
  button('保存套餐').click()
  await vi.waitFor(() => expect(host.textContent).toContain(failure))
  expect(input('3个月套餐价（元）').value).toBe('1000.00')
})

it('第三周期保存失败后重试复用前面已创建套餐的 id', async () => {
  plans = [{ id: 'existing-1', name: '月套餐', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 1, packageFee: 100000, active: true, benefits: [] }]
  await mountPage()
  await vi.waitFor(() => expect(host.querySelector('.el-table__body button')).toBeTruthy())
  host.querySelector<HTMLButtonElement>('.el-table__body button')!.click()
  await flush()
  await setPrice('3个月套餐价（元）', '2500.00')
  await setPrice('12个月套餐价（元）', '9000.00')
  failMonths = 12
  button('保存套餐').click()
  await vi.waitFor(() => expect(host.textContent).toContain('保存失败，请重试'))
  expect(host.textContent).toContain('已确认保存 1、3 个月套餐')
  failMonths = 0
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts()).toHaveLength(6))
  expect(posts().slice(3).map(({ id }) => id)).toEqual(['existing-1', 'created-3', undefined])
})
