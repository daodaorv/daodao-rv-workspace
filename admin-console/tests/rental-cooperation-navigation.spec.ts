import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'

const permissions = new Set(['vehicles.manage', 'commission.manage', 'cooperation.partners.manage'])
const planPath = '/finance/rental-settlements/plans'
const reconciliationPath = '/finance/rental-settlements/reconciliation'
const partnersPath = '/cooperation-services/partners'
const ordersPath = '/cooperation-services/orders'
const applyPath = '/cooperation-services/apply'
const paths = [planPath, partnersPath, ordersPath]

async function loadRoutes(cooperation: string, commission: string, acceptance: string, handoff = 'false') {
  vi.resetModules()
  vi.stubEnv('VITE_HANDOFF_SERVICES_ENABLED', handoff)
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', cooperation)
  vi.stubEnv('VITE_COMMISSION_MANAGEMENT_ENABLED', commission)
  vi.stubEnv('VITE_UNIFIED_ACCEPTANCE_ENABLED', acceptance)
  const [{ routes }, { buildAuthorizedMenuItems }] = await Promise.all([
    import('../src/router/routes'),
    import('../src/layouts/app-shell-navigation'),
  ])
  function withoutComponents(route: RouteRecordRaw): RouteRecordRaw {
    if (route.redirect) return route
    return { path: route.path, ...(route.alias ? { alias: route.alias } : {}), name: route.name, meta: route.meta, component: {}, children: route.children?.map(withoutComponents) }
  }
  const router = createRouter({ routes: routes.map(withoutComponents), history: createMemoryHistory() })
  const menu = buildAuthorizedMenuItems(permissions, true).map(item => item.to)
  return { router, menu }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('分润和合作服务导航', () => {
  it('服务商与员工共用受保护的服务单路由，服务商只显示服务单', async () => {
    const both = await loadRoutes('true','true','true','true')
    const page = both.router.resolve(ordersPath)
    expect(page.meta.requiresAuth).toBe(true)
    expect(page.meta.anyActionCodes).toEqual(expect.arrayContaining(['handoff.orders.self','handoff.orders.view','cooperation.partners.manage']))
    expect(both.router.resolve(ordersPath+'/example').meta.actionCode).toBe('cooperation.partners.manage')
    expect(both.router.resolve(applyPath).matched[0]?.redirect).toBe(ordersPath)
    const { buildAuthorizedMenuItems } = await import('../src/layouts/app-shell-navigation')
    expect(buildAuthorizedMenuItems(new Set(['handoff.orders.self','vehicles.manage'])).map(item=>item.to)).toEqual([ordersPath])
  })

  it('仅分润开启时提供总部租赁对账，关闭其他合作菜单和路由', async () => {
    const { router, menu } = await loadRoutes('', 'true', 'true')
    expect(menu).toContain('/vehicles')
    expect(paths.every(path => !menu.includes(path))).toBe(true)
    expect(menu).toContain(reconciliationPath)
    const reconciliation = router.resolve(reconciliationPath)
    expect(reconciliation.name).toBe('rental-settlements')
    expect(reconciliation.params.panel).toBe('reconciliation')
    expect(reconciliation.meta).toMatchObject({ requiresAuth: true, actionCode: 'commission.manage', dataScopeType: 'platform' })
    expect(router.resolve(planPath).name).not.toBe('rental-settlements')
    expect(router.hasRoute('cooperation-profiles')).toBe(false)
    expect(router.hasRoute('cooperation-service-orders')).toBe(false)
    expect(router.hasRoute('partner-service-applications')).toBe(false)
    const { buildAuthorizedMenuItems } = await import('../src/layouts/app-shell-navigation')
    expect(buildAuthorizedMenuItems(permissions, false).map(item => item.to)).not.toContain(reconciliationPath)
    expect(buildAuthorizedMenuItems(new Set(['finance.view']), true).map(item => item.to)).not.toContain(reconciliationPath)
  })

  it('仅启用合作档案与规则时保留分润和服务执行隔离', async () => {
    const { router, menu } = await loadRoutes('true', 'false', 'false')
    expect(menu).toContain(partnersPath)
    expect(router.resolve(partnersPath).name).toBe('cooperation-profiles')
    expect(menu).not.toContain(planPath)
    expect(menu).not.toContain(ordersPath)
    expect(router.hasRoute('rental-settlements')).toBe(false)
    expect(router.hasRoute('cooperation-service-orders')).toBe(false)
    expect(router.hasRoute('partner-service-applications')).toBe(false)
  })

  it('显式开启三项开关后，导航与路由共用现有权限', async () => {
    const { router, menu } = await loadRoutes('true', 'true', 'true')
    expect(paths.every(path => menu.includes(path))).toBe(true)
    expect(router.resolve(planPath).meta.actionCode).toBe('commission.manage')
    expect(router.resolve(ordersPath + '/test-service').meta.actionCode).toBe('cooperation.partners.manage')
    expect(router.resolve(ordersPath + '/test-service').params.id).toBe('test-service')
    for (const path of [...menu, ...router.getRoutes().map(route => route.path)]) {
      expect(path).not.toMatch(/supplier|crowdfunding/i)
    }
    const apply = router.resolve(applyPath)
    expect(apply.name).toBe('partner-service-applications')
    expect(apply.matched).toHaveLength(1)
    expect(apply.meta).toEqual({ public: true })
    expect(menu).not.toContain(applyPath)
  })
})
