import { createApp, nextTick, type App, type Component } from 'vue'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import StaticParkingPackages from '@/modules/hosting/pages/StaticParkingPackages.vue'
import StaticParkingConsole from '@/modules/hosting/pages/StaticParkingConsole.vue'

const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => true }) }))

type Plan = { id: string; name: string; parkingType: string; vehicleType: string; months: number; packageFee: number; active: boolean; benefits: string[] }
const base = '/admin/v1/hosting/static-parking'
let plans: Plan[]
let app: App | undefined
let host: HTMLDivElement
let failure = ''
let failMonths = 0
let lostResponse = 0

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
const chooseTab = async (label: string) => {
  Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]')).find(node => node.textContent?.trim() === label)!.click()
  await flush()
}
const posts = () => api.request.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(String(init.body))) as Array<Record<string, unknown>>

async function mountPage(component: Component = StaticParkingPackages) {
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(component)
  app.use(ElementPlus).mount(host)
  await vi.waitFor(() => expect(api.request).toHaveBeenCalledWith(`${base}/plans`))
  await flush()
}

beforeEach(() => {
  plans = []
  failure = ''
  failMonths = 0
  lostResponse = 0
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === `${base}/plans` && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Plan
      if (failure || body.months === failMonths) throw new Error(failure || '保存失败，请重试')
      const existing = plans.find(plan => plan.months === body.months && plan.parkingType === body.parkingType && plan.vehicleType === body.vehicleType)
      if (existing && existing.id !== body.id) throw new Error('该场地、车型和周期套餐已存在')
      const saved = { ...body, id: body.id || `created-${body.months}` }
      plans = [...plans.filter(plan => plan.id !== saved.id), saved]
      if (body.months === lostResponse) throw new Error('保存响应丢失')
      return saved
    }
    if (path === `${base}/plans`) return structuredClone(plans)
    if (path === `${base}/applications` || path === `${base}/stores`) return []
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

it('保存期间锁定刷新与编辑，旧读取错误不能覆盖保存后的结果', async () => {
  plans = [1, 3, 12].map(months => ({ id: `plan-${months}`, name: `套餐${months}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months, packageFee: 100000, active: true, benefits: [] }))
  await mountPage()
  button('编辑').click()
  await flush()
  const oldApplications = Promise.withResolvers<Plan[]>()
  const firstWrite = Promise.withResolvers<Plan>()
  const read = api.request.getMockImplementation()!
  api.request
    .mockResolvedValueOnce(plans)
    .mockReturnValueOnce(oldApplications.promise)
    .mockImplementation((path, init) => init?.method === 'POST' && posts().length === 1 ? firstWrite.promise : read(path, init))

  button('刷新申请').click()
  await vi.waitFor(() => expect(api.request).toHaveBeenCalledTimes(4))
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts()).toHaveLength(1))
  const locked = [button('刷新申请'), button('编辑'), button('新增套餐'), input('1个月套餐价（元）'), input('3个月套餐价（元）'), input('12个月套餐价（元）')].every(field => field.disabled)
  button('刷新申请').click()
  button('新增套餐').click()
  firstWrite.resolve(plans[0])
  await vi.waitFor(() => expect(posts()).toHaveLength(3))
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  oldApplications.reject(new Error('旧申请读取失败'))
  await flush()

  expect(locked).toBe(true)
  expect(posts().map(({ id, packageFee }) => [id, packageFee])).toEqual(plans.map(plan => [plan.id, plan.packageFee]))
  expect(host.textContent).not.toContain('旧申请读取失败')
  expect(api.request.mock.calls.filter(([path, init]) => path === `${base}/plans` && !init).length).toBe(3)
})

it('切换标签时保留进行中的保存，旧的父页套餐查询失败不能清除新起步价', async () => {
  plans = [1, 3, 12].map(months => ({ id: `plan-${months}`, name: `套餐${months}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months, packageFee: 100000, active: true, benefits: [] }))
  const oldSummary = Promise.withResolvers<Plan[]>()
  const firstWrite = Promise.withResolvers<void>()
  let planReads = 0
  api.request.mockImplementation(async (path, init) => {
    if (path !== `${base}/plans`) return []
    if (init?.method !== 'POST') {
      if (++planReads === 3) return oldSummary.promise
      return structuredClone(plans)
    }
    if (posts().length === 1) await firstWrite.promise
    const saved = JSON.parse(String(init.body)) as Plan
    plans = plans.map(plan => plan.id === saved.id ? saved : plan)
    return saved
  })
  await mountPage(StaticParkingConsole)
  await chooseTab('套餐设置')
  await vi.waitFor(() => expect(button('编辑')).toBeTruthy())
  button('编辑').click()
  await flush()
  await setPrice('1个月套餐价（元）', '501.00')
  await setPrice('3个月套餐价（元）', '500.00')
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts()).toHaveLength(1))
  await chooseTab('托管车辆')
  await chooseTab('套餐设置')
  const stillSaving = button('刷新申请').disabled
  firstWrite.resolve()
  await vi.waitFor(() => expect(posts()).toHaveLength(3))
  await vi.waitFor(() => expect(host.querySelector('.parking-pricing')?.textContent).toContain('¥501/月起'))
  oldSummary.reject(new Error('旧起步价查询失败'))
  await flush()

  expect(stillSaving).toBe(true)
  expect(host.querySelector('.parking-pricing')?.textContent).toContain('¥501/月起')
})

it.each([false, true])('离开后保存只更新已写套餐，保留父页刷新的室内季价（部分失败：%s）', async (partial) => {
  plans = [1, 3, 12].map(months => ({ id: `out-${months}`, name: `户外套餐${months}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months, packageFee: 100000, active: true, benefits: [] }))
  plans.push({ ...plans[1], id: 'in-3', parkingType: 'indoor', name: '室内季套餐', packageFee: 279900 })
  const firstWrite = Promise.withResolvers<void>()
  const readback = Promise.withResolvers<Plan[]>()
  const persist = api.request.getMockImplementation()!
  let readingBack = false
  api.request.mockImplementation(async (path, init) => {
    if (path === `${base}/plans` && init?.method === 'POST' && posts().length === 1) await firstWrite.promise
    if (path === `${base}/plans` && !init && posts().length === 3 && !readingBack) {
      readingBack = true
      return readback.promise
    }
    return persist(path, init)
  })
  await mountPage(StaticParkingConsole)
  await chooseTab('套餐设置')
  await vi.waitFor(() => expect(button('编辑')).toBeTruthy())
  button('编辑').click()
  await setPrice('1个月套餐价（元）', '598.00')
  await setPrice('12个月套餐价（元）', '9000.00')
  if (partial) failMonths = 12
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts()).toHaveLength(1))
  plans[3].packageFee = 150000
  await chooseTab('托管车辆')
  const summary = () => host.querySelector('.parking-pricing')?.textContent
  await vi.waitFor(() => expect(summary()).toContain('室内 ¥1500/3个月起'))
  firstWrite.resolve()
  await vi.waitFor(() => expect(readingBack).toBe(true))
  expect(summary()).toContain('户外 ¥598/月起')
  expect(summary()).toContain('室内 ¥1500/3个月起')
  readback.resolve(structuredClone(plans))
  await flush()
  expect(summary()).toContain('室内 ¥1500/3个月起')
  await chooseTab('套餐设置')
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  if (partial) {
    expect(host.textContent).toContain('保存失败，请重试；已确认保存 1、3 个月套餐')
    expect(input('12个月套餐价（元）').value).toBe('9000.00')
  }
  const indoor = Array.from(host.querySelectorAll('tr')).find(row => row.textContent?.includes('室内季套餐'))!
  indoor.querySelector<HTMLButtonElement>('button')!.click()
  await flush()
  expect(input('3个月套餐价（元）').value).toBe('1500.00')
  expect(summary()).toContain('室内 ¥1500/3个月起')
})

it('离开套餐设置后旧的子页读取不能覆盖父页刷新结果', async () => {
  const oldPlan = { id: 'plan-3', name: '季套餐', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 3, packageFee: 100000, active: true, benefits: [] }
  const oldChild = Promise.withResolvers<Plan[]>()
  let planReads = 0
  api.request.mockImplementation(async path => {
    if (path !== `${base}/plans`) return []
    planReads += 1
    if (planReads === 2) return oldChild.promise
    return [planReads === 1 ? oldPlan : { ...oldPlan, packageFee: 50000 }]
  })
  await mountPage(StaticParkingConsole)
  await chooseTab('套餐设置')
  await chooseTab('托管车辆')
  await vi.waitFor(() => expect(host.querySelector('.parking-pricing')?.textContent).toContain('500'))
  oldChild.resolve([oldPlan])
  await flush()
  expect(host.querySelector('.parking-pricing')?.textContent).toContain('500')
})

it.each([true, false])('切回套餐设置后旧目录不能覆盖父页新价或解锁保存（旧响应先返回：%s）', async (oldFirst) => {
  plans = [1, 3, 12].map(months => ({ id: `plan-${months}`, name: `套餐${months}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months, packageFee: 100000, active: true, benefits: [] }))
  const stale = structuredClone(plans)
  const firstDirectory = Promise.withResolvers<Plan[]>()
  const currentDirectory = Promise.withResolvers<Plan[]>()
  const read = api.request.getMockImplementation()!
  let reads = 0
  api.request.mockImplementation((path, init) => {
    if (path === `${base}/plans` && !init) {
      reads += 1
      if (reads === 2) return firstDirectory.promise
      if (reads === 4) return currentDirectory.promise
    }
    return read(path, init)
  })
  await mountPage(StaticParkingConsole)
  await chooseTab('套餐设置')
  expect(button('保存套餐').disabled).toBe(true)
  plans[0] = { ...plans[0], packageFee: 50100 }
  plans[1] = { ...plans[1], id: 'current-3', packageFee: 50000 }
  await chooseTab('托管车辆')
  const summary = () => host.querySelector('.parking-pricing')?.textContent
  await vi.waitFor(() => expect(summary()).toContain('¥501/月起'))
  await chooseTab('套餐设置')
  if (oldFirst) {
    firstDirectory.resolve(stale)
    await flush()
    expect(summary()).toContain('¥501/月起')
    expect(button('保存套餐').disabled).toBe(true)
    expect(posts()).toHaveLength(0)
  }
  currentDirectory.resolve(structuredClone(plans))
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  if (!oldFirst) {
    firstDirectory.resolve(stale)
    await flush()
  }
  expect(reads).toBe(4)
  expect(summary()).toContain('¥501/月起')
  button('编辑').click()
  await flush()
  expect(input('3个月套餐价（元）').value).toBe('500.00')
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts().map(({ id }) => id)).toEqual(['plan-1', 'current-3', 'plan-12']))
  expect(posts()[1].packageFee).toBe(50000)
})

it.each([false, true])('审核持锁期间切回立即废弃旧目录，审核失败后补读成功才可用新价保存（补读失败重试：%s）', async (retry) => {
  plans = [1, 3, 12].map(months => ({ id: `plan-${months}`, name: `套餐${months}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months, packageFee: 100000, active: true, benefits: [] }))
  const stale = structuredClone(plans)
  const oldDirectory = Promise.withResolvers<Plan[]>()
  const review = Promise.withResolvers<void>()
  const latestDirectory = Promise.withResolvers<Plan[]>()
  const read = api.request.getMockImplementation()!
  let reads = 0
  api.request.mockImplementation((path, init) => {
    if (path === `${base}/applications`) return [{ id: 'pending', applicationNo: '待审核申请', plan: stale[0], totalFee: 100000, status: 'PENDING_REVIEW', paymentStatus: 'UNPAID' }]
    if (path === `${base}/pending/review` && init?.method === 'POST') return review.promise
    if (path === `${base}/plans` && !init) {
      reads += 1
      if (reads === 2) return oldDirectory.promise
      if (reads === 4) return latestDirectory.promise
    }
    return read(path, init)
  })
  await mountPage(StaticParkingConsole)
  await chooseTab('套餐设置')
  await vi.waitFor(() => expect(button('通过')).toBeTruthy())
  button('通过').click()
  await flush()
  expect(posts()).toEqual([{ decision: 'APPROVED' }])
  plans[0] = { ...plans[0], packageFee: 50100 }
  plans[1] = { ...plans[1], id: 'current-3', packageFee: 50000 }
  await chooseTab('托管车辆')
  const summary = () => host.querySelector('.parking-pricing')?.textContent
  await vi.waitFor(() => expect(summary()).toContain('¥501/月起'))
  await chooseTab('套餐设置')
  oldDirectory.resolve(stale)
  await flush()
  expect(summary()).toContain('¥501/月起')
  expect(reads).toBe(3)
  review.reject(new Error('审核未完成'))
  await vi.waitFor(() => expect(reads).toBe(4))
  expect(host.textContent).toContain('审核未完成')
  expect(button('保存套餐').disabled).toBe(true)
  button('保存套餐').click()
  expect(posts()).toHaveLength(1)
  if (retry) {
    latestDirectory.reject(new Error('补读目录失败'))
    await vi.waitFor(() => expect(host.textContent).toContain('补读目录失败'))
    expect(host.textContent).toContain('审核未完成')
    expect(button('保存套餐').disabled).toBe(true)
    button('刷新申请').click()
  } else {
    latestDirectory.resolve(structuredClone(plans))
  }
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  if (!retry) expect(host.textContent).toContain('审核未完成')
  expect(summary()).toContain('¥501/月起')
  button('编辑').click()
  await flush()
  expect(input('3个月套餐价（元）').value).toBe('500.00')
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts()).toHaveLength(4))
  expect(posts()[2]).toMatchObject({ months: 3, id: 'current-3', packageFee: 50000 })
})

it.each([true, false])('目录读取失败后必须重试成功才可保存并复用 ID（首次读取失败：%s）', async (failsInitially) => {
  plans = [1, 3, 12].map(months => ({ id: `plan-${months}`, name: `套餐${months}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months, packageFee: 100000, active: true, benefits: [] }))
  if (failsInitially) api.request.mockRejectedValueOnce(new Error('套餐目录读取失败'))
  await mountPage()
  if (!failsInitially) {
    api.request.mockRejectedValueOnce(new Error('套餐目录读取失败'))
    button('刷新申请').click()
  }
  await vi.waitFor(() => expect(host.textContent).toContain('套餐目录读取失败'))
  expect(button('保存套餐').disabled).toBe(true)
  expect(button('刷新申请').disabled).toBe(false)
  button('刷新申请').click()
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  button('编辑').click()
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts().map(({ id }) => id)).toEqual(['plan-1', 'plan-3', 'plan-12']))
})

it.each([3, 12])('第 %i 个月套餐保存失败后切回，目录刷新保留部分成功提示和草稿', async (months) => {
  plans = [1, 3, 12].map(period => ({ id: `plan-${period}`, name: `套餐${period}`, parkingType: 'outdoor', vehicleType: 'motorhome_c', months: period, packageFee: 100000, active: true, benefits: [] }))
  await mountPage(StaticParkingConsole)
  await chooseTab('套餐设置')
  await vi.waitFor(() => expect(button('编辑')).toBeTruthy())
  button('编辑').click()
  await setPrice('12个月套餐价（元）', '9000.01')
  await setPrice('1个月套餐价（元）', '598.00')
  await setPrice('3个月套餐价（元）', '731.00')
  failMonths = months
  button('保存套餐').click()
  const message = `已确认保存 ${months === 3 ? '1' : '1、3'} 个月套餐`
  await vi.waitFor(() => expect(host.textContent).toContain(message))
  await chooseTab('托管车辆')
  await chooseTab('套餐设置')
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  expect(host.textContent).toContain(message)
  expect(host.textContent).toContain('保存失败，请重试')
  expect(host.querySelector('.parking-pricing')?.textContent).toContain('598')
  expect(host.querySelector('.parking-pricing')?.textContent).not.toContain('1000')
  expect(plans.find(plan => plan.months === months)?.packageFee).toBe(100000)
  expect(input('3个月套餐价（元）').value).toBe('731.00')
  expect(input('12个月套餐价（元）').value).toBe('9000.01')
})

it('首次创建落库但响应丢失后回读目录，保留草稿并按已有周期编号重试', async () => {
  const response = Promise.withResolvers<void>()
  const persist = api.request.getMockImplementation()!
  api.request.mockImplementation(async (path, init) => {
    try {
      return await persist(path, init)
    } catch (cause) {
      await response.promise
      throw cause
    }
  })
  await mountPage(StaticParkingConsole)
  await chooseTab('套餐设置')
  host.querySelector('.el-select__wrapper')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await flush()
  Array.from(document.body.querySelectorAll<HTMLElement>('.el-select-dropdown__item')).find(node => node.textContent?.includes('C 型车'))!.click()
  await flush()
  await setPrice('1个月套餐价（元）', '598.00')
  await setPrice('3个月套餐价（元）', '1800.00')
  await setPrice('12个月套餐价（元）', '9000.00')
  lostResponse = 1
  button('保存套餐').click()
  await vi.waitFor(() => expect(plans).toHaveLength(1))
  await chooseTab('托管车辆')
  await chooseTab('套餐设置')
  expect(button('保存套餐').disabled).toBe(true)
  response.resolve()
  await vi.waitFor(() => expect(host.textContent).toContain('保存响应丢失'))
  await vi.waitFor(() => expect(button('保存套餐').disabled).toBe(false))
  expect(plans).toHaveLength(1)
  expect(input('1个月套餐价（元）').value).toBe('598.00')
  lostResponse = 0
  button('保存套餐').click()
  await vi.waitFor(() => expect(posts().map(body => body.id)).toEqual([undefined, 'created-1', undefined, undefined]))
  expect(plans).toHaveLength(3)
})
