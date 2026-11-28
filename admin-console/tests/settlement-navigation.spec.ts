import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'
import { routes } from '../src/router/routes'
import { canAccessRoute } from '../src/router/permission'
import { authorizedSettlementTabs } from '../src/modules/finance/settlement-navigation'

describe('统一结算入口与兼容链接', () => {
  it('按原权限隔离应收、佣金和成本', () => {
    expect(authorizedSettlementTabs(new Set(['commission.manage']), true, true).map(t => t.key)).toEqual(['commission'])
    expect(authorizedSettlementTabs(new Set(['finance.view']), true, true).map(t => t.key)).toEqual([])
    expect(authorizedSettlementTabs(new Set(['cooperation.finance.view']), true, true).map(t => t.key)).toEqual(['receivables'])
    expect(authorizedSettlementTabs(new Set(['commission.earnings.self']), true, true)).toEqual([])
    expect(authorizedSettlementTabs(new Set(['commission.manage']), true, false)).toEqual([])
    expect(authorizedSettlementTabs(new Set(['finance.view', 'commission.manage', 'cooperation.finance.view']), true, true).map(tab => tab.key)).toEqual(['receivables', 'commission'])
    const hub = routes.flatMap(r => r.children ?? []).find(r => r.name === 'settlement-center')
    expect(canAccessRoute(hub, new Set(['finance.view']))).toBe(true)
    expect(canAccessRoute(hub, new Set(['commission.manage']))).toBe(false)
    expect(canAccessRoute(hub, new Set(['commission.earnings.self']))).toBe(false)
  })
  it('使用统一结算路由，销售订单入口跳转到商城', async () => {
    // 本测试验证真实路由记录和重定向，不在路由单测中加载整套页面组件。
    function withoutPageLoad(route: RouteRecordRaw): RouteRecordRaw {
      if (route.redirect) return { path: route.path, name: route.name, redirect: route.redirect, meta: route.meta }
      return { path: route.path, name: route.name, component: {}, meta: route.meta, children: route.children?.map(withoutPageLoad) }
    }
    const routingOnly = routes.map(withoutPageLoad)
    const router = createRouter({ history: createMemoryHistory(), routes: routingOnly })
    expect(router.getRoutes().map(route => route.path)).not.toContain('/finance/commission-statements')
    expect(router.getRoutes().map(route => route.path)).not.toContain('/finance/cooperation')
    await router.push('/finance/settlements')
    expect(router.currentRoute.value.path).toBe('/finance/settlements')
    await router.push('/finance/sales-orders')
    expect(router.currentRoute.value.path).toBe('/mall')
  })
})
