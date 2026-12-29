import fs from 'node:fs'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createApp, h, nextTick } from 'vue'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  buildAuthorizedMenuGroups,
  buildAuthorizedMenuItems,
  menuGroups,
  menuItems
} from '@/layouts/app-shell-navigation'
import { routes } from '@/router/routes'
import AppShell from '@/layouts/AppShell.vue'

const workspaceApi = vi.hoisted(() => ({ fetchWorkspace: vi.fn(), switchWorkspace: vi.fn() }))
const auth = vi.hoisted(() => ({ permissionSet: new Set<string>(), displayName: '财务测试' }))
vi.mock('@/api/auth', () => workspaceApi)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/shared/components/ConsentPanel.vue', () => ({ default: {} }))

const appShellSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/layouts/AppShell.vue'),
  'utf8'
)

describe('app shell navigation', () => {
  function expectMenuPath(path: string) {
    expect(menuItems).toEqual(expect.arrayContaining([expect.objectContaining({ to: path })]))
  }

  function getMenuGroupKeyByPath(path: string) {
    return menuGroups.find((group) => group.items.some((item) => item.to === path))?.key
  }

  it('财务查看权限可进入充值奖励方案，调账权限不能替代查看权限', () => {
    const path = '/finance/recharge-campaigns'
    const router = createRouter({ history: createMemoryHistory(), routes })
    expect(router.resolve(path).meta.actionCode).toBe('finance.view')
    expect(buildAuthorizedMenuItems(new Set(['finance.view'])).some(item => item.to === path)).toBe(true)
    expect(buildAuthorizedMenuItems(new Set(['finance.wallet.adjust'])).some(item => item.to === path)).toBe(false)
  })

  it('filters sidebar entries by current account permissions', () => {
    const visibleItems = buildAuthorizedMenuItems(new Set(['dashboard.view', 'finance.view']))

    expect(visibleItems.map((item) => item.to)).toEqual(['/', '/mall', '/finance/settlements', '/finance', '/finance/recharge-campaigns'])
    expect(visibleItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actionCode: 'finance.view'
        })
      ])
    )
  })

  it('filters grouped sidebar entries by current account permissions', () => {
    const visibleGroups = buildAuthorizedMenuGroups(new Set(['dashboard.view', 'finance.view']))

    expect(visibleGroups.map((group) => group.key)).toEqual(['workspace', 'mall', 'finance'])
    expect(visibleGroups.find((group) => group.key === 'mall')?.items.map((item) => item.to)).toEqual(['/mall'])
    expect(visibleGroups.find((group) => group.key === 'finance')?.items.map((item) => item.to)).toEqual(['/finance/settlements', '/finance', '/finance/recharge-campaigns'])
    expect(buildAuthorizedMenuItems(new Set(['commission.manage'])).map((item) => item.to)).not.toContain('/finance/settlements')
  })

  it('places the receipt entry under finance for either explicit permission at headquarters', () => {
    const path = '/finance/service-refund-receipts'
    const record = 'finance.service_refunds.record'
    const verify = 'finance.service_refunds.verify'
    for (const codes of [[record], [verify], [record, verify]]) {
      const permissions = new Set(codes)
      expect(buildAuthorizedMenuGroups(permissions, true)).toEqual([
        expect.objectContaining({ key: 'finance', items: [expect.objectContaining({ to: path, platformOnly: true, anyActionCodes: [record, verify] })] })
      ])
      expect(buildAuthorizedMenuItems(permissions, false).some(item => item.to === path)).toBe(false)
    }
    for (const codes of [[], ['finance.view']]) {
      expect(buildAuthorizedMenuItems(new Set(codes), true).some(item => item.to === path)).toBe(false)
    }
  })

  it.each(['headquarters', 'store', 'partner', 'failure'])('gates direct receipt page mounting and menu for %s', async (scope) => {
    const path = '/finance/service-refund-receipts'
    auth.permissionSet = new Set(['finance.service_refunds.verify'])
    if (scope === 'partner') auth.permissionSet.add('handoff.orders.self')
    let settle!: (workspace: object) => void
    let reject!: (error: Error) => void
    workspaceApi.fetchWorkspace.mockReset().mockReturnValue(new Promise((resolve, fail) => { settle = resolve; reject = fail }))
    const child = vi.fn(() => () => h('div', { 'data-receipt-child': '' }))
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path, name: 'service-refund-receipts', component: { setup: child } }] })
    await router.push(path)
    const host = document.createElement('div')
    const app = createApp(AppShell).use(router)
    app.component('ElConfigProvider', { inheritAttrs: false, template: '<slot />' })
    app.mount(host)
    try {
      const guard = '请在总部工作范围查看工单客户银行退款回单'
      expect(host.textContent).toContain(guard)
      expect(child).not.toHaveBeenCalled()
      expect(host.querySelector(`a[href="${path}"]`)).toBeNull()
      if (scope === 'partner') expect(workspaceApi.fetchWorkspace).not.toHaveBeenCalled()
      if (scope === 'failure') reject(new Error('工作范围读取失败'))
      else settle({ scope, currentStoreId: scope === 'store' ? 'store-1' : null, stores: [] })
      await Promise.resolve()
      await nextTick()
      if (scope === 'headquarters') {
        expect(child).toHaveBeenCalledTimes(1)
        expect(host.querySelector('[data-receipt-child]')).not.toBeNull()
        expect(host.querySelector(`a[href="${path}"]`)?.textContent).toContain('工单退款回单')
        expect(host.querySelector('[data-page-title]')?.getAttribute('data-page-title')).toBe('工单退款回单')
      } else {
        expect(child).not.toHaveBeenCalled()
        expect(host.textContent).toContain(guard)
        expect(host.querySelector(`a[href="${path}"]`)).toBeNull()
      }
    } finally {
      app.unmount()
    }
  })

  it('groups related business pages under parent navigation sections', () => {
    expect(getMenuGroupKeyByPath('/orders')).toBe('leasing')
    expect(getMenuGroupKeyByPath('/orders/aftersale')).toBe('leasing')
    expect(getMenuGroupKeyByPath('/fulfillment/tasks')).toBeUndefined()
    expect(getMenuGroupKeyByPath('/vehicles')).toBe('vehicles')
    expect(getMenuGroupKeyByPath('/stores')).toBe('stores')
    expect(getMenuGroupKeyByPath('/hosting/operations')).toBe('hosting')
    expect(getMenuGroupKeyByPath('/notifications')).toBe('marketing')
    expect(getMenuGroupKeyByPath('/enterprise/bookings')).toBe('enterprise')
  })

  it('keeps field execution inside order details instead of exposing a duplicate menu', () => {
    expect(menuItems.some(item => item.to === '/fulfillment/tasks')).toBe(false)
    expect(menuItems.map(item => item.label)).not.toContain('现场执行记录')
    expect(menuItems.map(item => item.label)).not.toContain('履约记录汇总')
    expect(menuItems.some(item => item.to === '/orders')).toBe(true)
    expect(appShellSource).not.toContain("'fulfillment-tasks':")
  })

  it('keeps product and settlement ownership clear', () => {
    expect(getMenuGroupKeyByPath('/special-offers')).toBe('leasing')
    expect(getMenuGroupKeyByPath('/mall')).toBe('mall')
    expect(getMenuGroupKeyByPath('/cooperation/supplier-cost-rules')).toBeUndefined()
    expect(new Set(menuItems.map(item => item.to)).size).toBe(menuItems.length)
    expect(menuItems.some(item => item.to === '/finance/sales-orders')).toBe(false)
  })

  it('shows commission configuration only through the finance settlement center', () => {
    const commissionMenus = menuItems.filter(item => item.to === '/finance/commission' || item.to === '/finance/settlements')
    expect(commissionMenus.map(item => item.to)).toEqual(['/finance/settlements'])
    expect(getMenuGroupKeyByPath('/finance/settlements')).toBe('finance')
    expect(menuItems.map(item => item.to)).not.toContain('/finance/commission')
  })

  it('places payment review under finance funds navigation', () => {
    expect(getMenuGroupKeyByPath('/orders/review')).toBe('finance')
    expect(menuGroups.find((group) => group.key === 'leasing')?.items.map((item) => item.to)).not.toContain(
      '/orders/review'
    )
  })

  it('keeps menu entries bound to route action codes', () => {
    expect(menuItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: '/system/roles',
          actionCode: 'system.roles.manage'
        }),
        expect.objectContaining({
          to: '/users',
          actionCode: 'users.manage'
        }),
        expect.objectContaining({
          to: '/system/settings',
          actionCode: 'system.settings.manage'
        })
      ])
    )
  })

  it('keeps every sidebar permission aligned with its routed page permission', () => {
    const router = createRouter({ history: createMemoryHistory(), routes })

    for (const item of menuItems) {
      const resolved = router.resolve(item.to)
      expect(resolved.matched.length, item.to).toBeGreaterThan(0)
      expect(resolved.meta.actionCode, item.to).toBe(item.actionCode)
    }
  })

  it('exposes the campsite bookings entry in the sidebar', () => {
    expectMenuPath('/campsite/bookings')
  })

  it('removes the deprecated cooperation directory entry from the sidebar', () => {
    expect(menuItems.some(item => item.to === '/cooperation/directories')).toBe(false)
  })

  it('exposes the campsite resources entry in the sidebar', () => {
    expectMenuPath('/campsite/resources')
  })

  it('exposes the tour resources entry in the sidebar', () => {
    expectMenuPath('/tour/resources')
  })

  it('exposes the enterprise booking entry in the sidebar', () => {
    expectMenuPath('/enterprise/bookings')
  })

  it('maps the campsite bookings route to a page title', () => {
    expect(appShellSource).toContain("'campsite-bookings'")
  })

  it('maps the campsite resources route to a page title', () => {
    expect(appShellSource).toContain("'campsite-resources'")
  })

  it('maps the tour resources route to a page title', () => {
    expect(appShellSource).toContain("'tour-resources'")
  })

  it('maps the enterprise booking route to a page title', () => {
    expect(appShellSource).toContain("'enterprise-bookings'")
  })

  it('exposes the owner-car hosting review entry in the sidebar', () => {
    expectMenuPath('/hosting/owner-car-applications')
  })

  it('maps the owner-car hosting route to a page title', () => {
    expect(appShellSource).toContain("'hosting-owner-car-applications'")
  })

  it('exposes the hosting operations entry in the sidebar', () => {
    expectMenuPath('/hosting/operations')
  })

  it('maps the hosting operations route to a page title', () => {
    expect(appShellSource).toContain("'hosting-operations'")
  })

  it('exposes the newly closed admin gap entries in the sidebar', () => {
    expectMenuPath('/users')
    expectMenuPath('/vehicles')
    expectMenuPath('/orders/aftersale')
    expectMenuPath('/finance')
  })

  it('exposes the community moderation entry in the sidebar', () => {
    expectMenuPath('/community/posts')
  })

  it('exposes the community comment report entry in the sidebar', () => {
    expectMenuPath('/community/reports')
  })

  it('exposes the community operations entry in the sidebar', () => {
    expectMenuPath('/community/operations')
  })

  it('exposes the membership package management entry in the sidebar', () => {
    expectMenuPath('/membership/packages')
  })

  it('exposes the special-offer management entry in the sidebar', () => {
    expectMenuPath('/special-offers')
  })

  it('exposes the share invite management entry in the sidebar', () => {
    expectMenuPath('/marketing/share-invite')
  })

  it('exposes the notification management entry in the sidebar', () => {
    expectMenuPath('/notifications')
  })

  it('keeps vehicle, store, and hosting entries in their owning business groups', () => {
    expect(getMenuGroupKeyByPath('/vehicles')).toBe('vehicles')
    expect(getMenuGroupKeyByPath('/stores')).toBe('stores')
    expect(getMenuGroupKeyByPath('/hosting/purchase-applications')).toBe('hosting')
  })

  it('maps the newly closed admin gap routes to page titles', () => {
    expect(appShellSource).toContain("'admin-users'")
    expect(appShellSource).toContain("'admin-vehicles'")
    expect(appShellSource).toContain("'admin-aftersale'")
    expect(appShellSource).toContain("'admin-finance'")
  })

  it('maps the community moderation route to a page title', () => {
    expect(appShellSource).toContain("'community-posts'")
  })

  it('maps the community comment report route to a page title', () => {
    expect(appShellSource).toContain("'community-reports'")
  })

  it('maps the community operations route to a page title', () => {
    expect(appShellSource).toContain("'community-operations'")
  })

  it('maps the membership package management route to a page title', () => {
    expect(appShellSource).toContain("'membership-packages'")
  })

  it('maps the special-offer management route to a page title', () => {
    expect(appShellSource).toContain("'special-offers'")
  })

  it('maps the share invite management route to a page title', () => {
    expect(appShellSource).toContain("'admin-share-invite'")
  })

  it('maps the notification management route to a page title', () => {
    expect(appShellSource).toContain("'admin-notifications'")
  })

  it('exposes the help article management entry in the sidebar', () => {
    expectMenuPath('/content/help')
  })

  it('removes the duplicate help operations entry from the sidebar', () => {
    expect(menuItems.some(item => item.to === '/content/help-operations')).toBe(false)
  })

  it('exposes the unified reception entry in the existing content area', () => {
    expectMenuPath('/customer-service/reception')
    expect(getMenuGroupKeyByPath('/customer-service/reception')).toBe('content-community')
    expect(appShellSource).toContain("'unified-reception'")
  })

  it('maps the help article management route to a page title', () => {
    expect(appShellSource).toContain("'content-help'")
  })

  it('does not advertise a duplicate help operations title', () => {
    expect(appShellSource).not.toContain("'content-help-operations'")
  })

  it('exposes the system management entries in the sidebar', () => {
    expectMenuPath('/system/accounts')
    expectMenuPath('/system/settings')
    expectMenuPath('/system/roles')
    expectMenuPath('/system/audit-logs')
  })

  it('maps the system management routes to page titles', () => {
    expect(appShellSource).toContain("'system-accounts'")
    expect(appShellSource).toContain("'system-settings'")
    expect(appShellSource).toContain("'system-roles'")
    expect(appShellSource).toContain("'system-audit-logs'")
  })

  it('keeps the PC shell in a left-right layout for desktop validation widths', () => {
    const layoutStyles = fs.readFileSync(path.resolve(import.meta.dirname, '../src/styles/main.css'), 'utf8')
    expect(layoutStyles).toContain('--dd-sidebar-width: var(--dd-pc-sidebar-width)')
    expect(appShellSource).toContain('grid-template-columns: var(--dd-sidebar-width) minmax(0, 1fr)')
    expect(appShellSource).toContain('@media (max-width: 900px)')
    expect(appShellSource).not.toContain('@media (max-width: 1080px)')
  })
})
