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
    expect(formatYuanFromCents(50)).toBe('0.5')
  })

  it('必杀变异 1：单月套餐优先于总价更低的多月套餐', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
        { parkingType: 'outdoor', months: 3, packageFee: 50000, active: true }
      ])
    ).toBe('户外 ¥598/月起')
  })

  it('必杀变异 2：无单月套餐且多周期同价时必须优先选中更短周期', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'outdoor', months: 12, packageFee: 150000, active: true },
        { parkingType: 'outdoor', months: 3, packageFee: 150000, active: true }
      ])
    ).toBe('户外 ¥1500/3个月起')
  })

  it('必杀变异 3 + 严格镜像后端口径：严格 active===true、允许 50 分季套餐、排除 50000 分/1 分异常单月与非法金额', () => {
    for (const invalidActive of [false, undefined, null, '', 'false', 'true', 1] as unknown[]) {
      expect(
        isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 59800, active: invalidActive as boolean })
      ).toBe(false)
    }

    expect(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 3, packageFee: 50, active: true })).toBe(true)
    expect(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 50000, active: true })).toBe(false)
    expect(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 1, packageFee: 1, active: true })).toBe(false)
    expect(isSellableStaticParkingPlan({ parkingType: 'outdoor', months: 2, packageFee: 59800, active: true })).toBe(false)

    const summary = formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 0, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: -100, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: Number.NaN, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: Number.POSITIVE_INFINITY, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 1, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 50000, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 50, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 1, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 99800, active: undefined },
      { parkingType: 'indoor', months: 3, packageFee: 279900, active: true }
    ])
    expect(summary).toBe('户外 ¥0.5/3个月起 · 室内 ¥2799/3个月起')
    expect(summary).not.toContain('0.01')
  })

  it('同时存在户外与室内公开可售单月套餐时按月起展示，缺失单月时按实标周期', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
        { parkingType: 'indoor', months: 1, packageFee: 99800, active: true }
      ])
    ).toBe('户外 ¥598/月起 · 室内 ¥998/月起')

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

describe('StaticParkingConsole 与 StaticParkingPackages 实时同步、代际保护与失败解耦', () => {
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

  it('子组件挂起旧 /plans 期间保存下架成功后，旧 /plans 迟到被丢弃且不恢复父级顶栏旧价', async () => {
    const activePlans = [
      { id: 'p1', name: 'C型月', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 1, packageFee: 59800, active: true, benefits: [] },
      { id: 'p3', name: 'C型季', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 3, packageFee: 168000, active: true, benefits: [] },
      { id: 'p12', name: 'C型年', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 12, packageFee: 598000, active: true, benefits: [] }
    ]
    let planStore = structuredClone(activePlans)
    let plansGetCount = 0
    let pendingStaleChildPlans: ((v: unknown) => void) | null = null

    httpApi.request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === `${base}/applications`) return Promise.resolve([])
      if (path === `${base}/stores`) return Promise.resolve([])
      if (path === `${base}/plans` && init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        planStore = planStore.map((item) => (item.id === body.id ? { ...item, ...body } : item))
        return Promise.resolve(planStore.find((item) => item.id === body.id) ?? body)
      }
      if (path === `${base}/plans`) {
        plansGetCount += 1
        // 第 1 次：父组件初始 loadPlans
        // 第 2 次：子组件挂载 load()
        // 第 3 次：点击「刷新申请」触发的旧子组件 load()（故意挂起，稍后迟到返回旧上架数据）
        // 第 4 次：save() 完成后的回读 load()（返回已下架数据）
        if (plansGetCount === 3) {
          return new Promise((resolve) => {
            pendingStaleChildPlans = resolve
          })
        }
        return Promise.resolve(structuredClone(planStore))
      }
      throw new Error(`未预期请求: ${path}`)
    })

    const container = mountConsole()
    await vi.waitFor(() => expect(container.querySelector('.parking-pricing')?.textContent).toContain('户外 ¥598/月起'))

    const plansTab = Array.from(container.querySelectorAll<HTMLElement>('.el-tabs__item')).find((el) => el.textContent?.includes('套餐设置'))!
    plansTab.click()
    await vi.waitFor(() => expect(container.querySelectorAll('.el-table__body button').length).toBeGreaterThanOrEqual(3))

    // 点击编辑选中该套餐，同时点击「刷新申请」挂起一个旧子组件 /plans 请求（第 3 次）
    const editBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.el-table__body button')).find((b) => b.textContent?.includes('编辑'))!
    editBtn.click()
    await flush()

    const refreshAppsBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.parking-packages button')).find((b) => b.textContent?.includes('刷新申请'))!
    refreshAppsBtn.click()
    await vi.waitFor(() => expect(pendingStaleChildPlans).not.toBeNull())

    // 切换下架并保存套餐 -> 顶栏即时更新为兜底提示
    container.querySelector<HTMLElement>('.package-editor .el-switch')!.click()
    await flush()
    const saveBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.package-editor button')).find((b) => b.textContent?.includes('保存套餐'))!
    saveBtn.click()
    await vi.waitFor(() => expect(plansGetCount).toBe(4))
    await vi.waitFor(() =>
      expect(container.querySelector('.parking-pricing')?.textContent).toContain(STATIC_PARKING_PRICE_FALLBACK)
    )

    // 此时被挂起的旧子组件 /plans（第 3 次）迟到返回旧上架 598 数据 -> 必须被 plansLoadGeneration 丢弃，父级顶栏绝不恢复 598
    pendingStaleChildPlans!(structuredClone(activePlans))
    await flush()
    expect(container.querySelector('.parking-pricing')?.textContent).toContain(STATIC_PARKING_PRICE_FALLBACK)
  })

  it('子组件 /plans 成功但 /applications 失败时仍立即 emit plans-updated 更新父级顶栏', async () => {
    let parentLoaded = false
    httpApi.request.mockImplementation((path: string) => {
      if (path === `${base}/stores`) return Promise.resolve([])
      if (path === `${base}/applications`) {
        if (!parentLoaded) {
          parentLoaded = true
          return Promise.resolve([])
        }
        return Promise.reject(new Error('申请记录服务暂时不可用'))
      }
      if (path === `${base}/plans`) {
        // 父组件初始返回空，进入套餐设置后子组件拉到室内 998，同时 /applications 失败
        return Promise.resolve(
          parentLoaded
            ? [{ id: 'in-1', name: '室内月', parkingType: 'indoor', vehicleType: 'motorhome_c', months: 1, packageFee: 99800, active: true, benefits: [] }]
            : []
        )
      }
      throw new Error(`未预期请求: ${path}`)
    })

    const container = mountConsole()
    await vi.waitFor(() =>
      expect(container.querySelector('.parking-pricing')?.textContent).toContain(STATIC_PARKING_PRICE_FALLBACK)
    )

    const plansTab = Array.from(container.querySelectorAll<HTMLElement>('.el-tabs__item')).find((el) => el.textContent?.includes('套餐设置'))!
    plansTab.click()

    await vi.waitFor(() => expect(container.querySelector('.parking-pricing')?.textContent).toContain('室内 ¥998/月起'))
    await vi.waitFor(() => expect(container.textContent).toContain('申请记录服务暂时不可用'))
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

    const refreshBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.parking-toolbar button')).find((b) => b.textContent?.includes('刷新'))!
    refreshBtn.click()
    await vi.waitFor(() => expect(pendingPlans).toHaveLength(2))

    pendingPlans[1].resolve([
      { id: 'fresh', parkingType: 'indoor', months: 1, packageFee: 99800, active: true }
    ])
    await vi.waitFor(() => expect(container.querySelector('.parking-pricing')?.textContent).toContain('室内 ¥998/月起'))

    pendingPlans[0].reject(new Error('旧请求超时'))
    await flush()
    expect(container.querySelector('.parking-pricing')?.textContent).toContain('室内 ¥998/月起')

    refreshBtn.click()
    await vi.waitFor(() => expect(pendingPlans).toHaveLength(3))
    pendingPlans[2].reject(new Error('网络中断'))
    await vi.waitFor(() =>
      expect(container.querySelector('.parking-pricing')?.textContent).toContain(STATIC_PARKING_PRICE_FALLBACK)
    )
  })
})
