import { describe, expect, it } from 'vitest'
import { routes } from '../src/router/routes'
import { canAccessRoute } from '../src/router/permission'
import { menuGroups } from '../src/layouts/app-shell-navigation'

describe('商城车源独立授权入口', () => {
  it('车源查看人员可以进入商城，未授权人员不可进入', () => {
    const route = routes.flatMap(item => item.children ?? []).find(item => item.name === 'mall')
    expect(route).toBeDefined()
    expect(canAccessRoute(route, new Set(['mall.listings.view']))).toBe(true)
    expect(canAccessRoute(route, new Set(['finance.view']))).toBe(false)
    expect(canAccessRoute(route, new Set(['mall.appointments.manage']))).toBe(true)
    expect(canAccessRoute(route, new Set(['stores.view']))).toBe(false)
  })
  it('菜单与路由使用一致的查看授权', () => {
    const item = menuGroups.flatMap(group => group.items).find(item => item.to === '/mall')
    expect(item?.anyActionCodes).toEqual(['sales_orders.view', 'sales_orders.manage', 'sales_orders.payment', 'sales_orders.refund', 'sales_orders.complete', 'mall.listings.view', 'mall.leads.manage', 'mall.appointments.manage', 'mall.consignments.view'])
  })
})
