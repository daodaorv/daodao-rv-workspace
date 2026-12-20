import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StaticParkingConsole from './pages/StaticParkingConsole.vue'
import { useAuthStore } from '@/stores/auth'
import {
  STATIC_PARKING_PRICE_FALLBACK,
  deriveStaticParkingStartingPrices,
  formatStaticParkingStartingPrice,
  formatYuanFromCents,
  isSellableStaticParkingPlan
} from './static-parking-pricing'

const httpApi = vi.hoisted(() => ({
  request: vi.fn(),
  requestBlob: vi.fn()
}))

vi.mock('@/api/http', () => ({
  request: httpApi.request,
  requestBlob: httpApi.requestBlob
}))

const base = '/admin/v1/hosting/static-parking'

describe('静态停放管理台动态起步价派生', () => {
  it('金额分转元时整元省略 .00，角分按实际位数展示', () => {
    expect(formatYuanFromCents(59800)).toBe('598')
    expect(formatYuanFromCents(100000)).toBe('1000')
    expect(formatYuanFromCents(59850)).toBe('598.5')
    expect(formatYuanFromCents(59805)).toBe('598.05')
  })

  it('必杀变异 1：单月套餐优先于总价更低的多月套餐', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'outdoor', months: 1, packageFee: 69800, active: true },
        { parkingType: 'outdoor', months: 3, packageFee: 50000, active: true }
      ])
    ).toBe('户外 ¥698/月起')
  })

  it('必杀变异 2：无单月套餐且多周期同价时必须优先选中更短周期', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'outdoor', months: 12, packageFee: 150000, active: true },
        { parkingType: 'outdoor', months: 3, packageFee: 150000, active: true }
      ])
    ).toBe('户外 ¥1500/3个月起')
  })

  it('必杀变异 3：过滤 0/负数/NaN/Infinity/异常 1 分与非法周期，绝不展示 ¥0.01/月起', () => {
    expect(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 1, active: true })).toBe(false)
    expect(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 2, packageFee: 59800, active: true })).toBe(false)

    const summary = formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 0, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: -100, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: Number.NaN, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: Number.POSITIVE_INFINITY, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 1, active: true },
      { parkingType: 'indoor', months: 3, packageFee: 279900, active: true }
    ])
    expect(summary).toBe('户外 ¥598/月起 · 室内 ¥2799/3个月起')
    expect(summary).not.toContain('0.01')
  })

  it('同时存在户外与室内在售单月套餐时取各类型最低单月价，缺失单月时按实标周期', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'outdoor', months: 1, packageFee: 69800, active: true },
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
        { parkingType: 'indoor', months: 1, packageFee: 99800, active: true },
        { parkingType: 'indoor', months: 1, packageFee: 89800, active: true }
      ])
    ).toBe('户外 ¥598/月起 · 室内 ¥898/月起')

    const items = deriveStaticParkingStartingPrices([
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false },
      { parkingType: 'outdoor', months: 3, packageFee: 168000, active: true },
      { parkingType: 'indoor', months: 12, packageFee: 1080000, active: true }
    ])
    expect(items.map((item) => item.displayText)).toEqual(['户外 ¥1680/3个月起', '室内 ¥10800/12个月起'])
  })

  it('仅单类在售按实展示，无在售套餐时返回兜底文案', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'indoor', months: 1, packageFee: 99800, active: true },
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false }
      ])
    ).toBe('室内 ¥998/月起')

    expect(formatStaticParkingStartingPrice([])).toBe(STATIC_PARKING_PRICE_FALLBACK)
  })

  it('StaticParkingConsole 页面已接入动态起步价并移除 598/998 硬编码', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/modules/hosting/pages/StaticParkingConsole.vue'), 'utf8')
    expect(source).toContain('formatStaticParkingStartingPrice(plans.value)')
    expect(source).toContain('{{ pricingSummary }}')
    expect(source).not.toMatch(/598\s*元|998\s*元/)
  })
})

describe('StaticParkingConsole 实时同步与请求乱序/失败保护', () => {
  let app: App | undefined
  let host: HTMLDivElement | undefined

  const flush = async () => {
    await nextTick()
    await Promise.resolve()
    await nextTick()
  }

  beforeEach(() => {
    httpApi.request.mockReset()
    httpApi.requestBlob.mockReset()
  })

  afterEach(() => {
    app?.unmount()
    app = undefined
    host?.remove()
    host = undefined
  })

  function mountConsole() {
    host = document.createElement('div')
    document.body.append(host)
    const pinia = createPinia()
    app = createApp(StaticParkingConsole)
    app.use(pinia)
    const auth = useAuthStore(pinia)
    auth.profile = {
      id: 'admin-1',
      phone: '13900000000',
      nickname: '管理员',
      realName: '管理员',
      roles: ['admin'],
      permissions: ['hosting.operations.manage']
    } as any
    app.use(ElementPlus).mount(host)
    return host
  }

  it('在套餐设置保存成功后立即同步顶栏起步价，且晚归旧 loadPlans 响应不能覆盖或清空最新结果', async () => {
    const pendingPlansGets: Array<{ resolve: (v: unknown) => void; reject: (e: Error) => void }> = []
    let savedActive = true
    let planStore = [
      { id: 'p1', name: 'C型月', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 1, packageFee: 59800, active: true, benefits: [] },
      { id: 'p3', name: 'C型季', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 3, packageFee: 168000, active: true, benefits: [] },
      { id: 'p12', name: 'C型年', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 12, packageFee: 598000, active: true, benefits: [] }
    ]

    httpApi.request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === `${base}/applications`) return Promise.resolve([])
      if (path === `${base}/stores`) return Promise.resolve([])
      if (path === `${base}/plans` && init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        planStore = planStore.map((item) => (item.id === body.id ? { ...item, ...body } : item))
        savedActive = body.active
        return Promise.resolve(planStore.find((item) => item.id === body.id) ?? body)
      }
      if (path === `${base}/plans`) {
        if (pendingPlansGets.length === 0) {
          // 故意滞后首次父组件 loadPlans 请求，测试慢响应乱序
          return new Promise((resolve, reject) => {
            pendingPlansGets.push({ resolve, reject })
          })
        }
        return Promise.resolve(structuredClone(planStore))
      }
      throw new Error(`未预期请求: ${path}`)
    })

    const container = mountConsole()
    await vi.waitFor(() => expect(pendingPlansGets).toHaveLength(1))

    // 切到「套餐设置」Tab，子组件加载套餐后立即同步顶栏
    const plansTab = Array.from(container.querySelectorAll<HTMLElement>('.el-tabs__item')).find((el) => el.textContent?.includes('套餐设置'))!
    plansTab.click()
    await vi.waitFor(() => expect(container.querySelector('.parking-pricing')?.textContent).toContain('户外 ¥598/月起'))

    // 留在「套餐设置」编辑并下架该套餐保存 -> 顶栏即时更新为兜底提示，无需切走 Tab
    const editBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.el-table__body button')).find((b) => b.textContent?.includes('编辑'))!
    editBtn.click()
    await flush()

    const switchEl = container.querySelector<HTMLElement>('.package-editor .el-switch')!
    switchEl.click()
    await flush()

    const saveBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.package-editor button')).find((b) => b.textContent?.includes('保存套餐'))!
    saveBtn.click()
    await vi.waitFor(() => expect(savedActive).toBe(false))
    await vi.waitFor(() =>
      expect(container.querySelector('.parking-pricing')?.textContent).toContain(STATIC_PARKING_PRICE_FALLBACK)
    )

    // 此时首次较慢的父组件 loadPlans 才返回旧上架数据 -> 必须被 generation 丢弃，不能覆写回 598
    pendingPlansGets[0].resolve([
      { id: 'stale', name: '旧套餐', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 1, packageFee: 59800, active: true, benefits: [] }
    ])
    await flush()
    expect(container.querySelector('.parking-pricing')?.textContent).toContain(STATIC_PARKING_PRICE_FALLBACK)
  })

  it('慢请求拒绝不清空新结果，最新刷新失败时清空过期价格', async () => {
    const pendingPlans: Array<{ resolve: (v: unknown) => void; reject: (e: Error) => void }> = []
    httpApi.request.mockImplementation((path: string) => {
      if (path === `${base}/applications` || path === `${base}/stores`) return Promise.resolve([])
      if (path === `${base}/plans`) {
        return new Promise((resolve, reject) => {
          pendingPlans.push({ resolve, reject })
        })
      }
      throw new Error(`未预期请求: ${path}`)
    })

    const container = mountConsole()
    await vi.waitFor(() => expect(pendingPlans).toHaveLength(1))

    // 点击刷新发起第 2 个 loadPlans
    const refreshBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.parking-toolbar button')).find((b) => b.textContent?.includes('刷新'))!
    refreshBtn.click()
    await vi.waitFor(() => expect(pendingPlans).toHaveLength(2))

    // 第 2 个请求先成功
    pendingPlans[1].resolve([
      { id: 'fresh', parkingType: 'indoor', months: 1, packageFee: 99800, active: true }
    ])
    await vi.waitFor(() => expect(container.querySelector('.parking-pricing')?.textContent).toContain('室内 ¥998/月起'))

    // 第 1 个旧请求晚归拒绝 -> 不得清空已展示的 998
    pendingPlans[0].reject(new Error('旧请求超时'))
    await flush()
    expect(container.querySelector('.parking-pricing')?.textContent).toContain('室内 ¥998/月起')

    // 再次刷新且最新请求失败 -> 必须清空过期价格并回退兜底提示
    refreshBtn.click()
    await vi.waitFor(() => expect(pendingPlans).toHaveLength(3))
    pendingPlans[2].reject(new Error('网络中断'))
    await vi.waitFor(() =>
      expect(container.querySelector('.parking-pricing')?.textContent).toContain(STATIC_PARKING_PRICE_FALLBACK)
    )
  })
})
