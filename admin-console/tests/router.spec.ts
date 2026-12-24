import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router/routes'
import {
  canAccessRoute,
  getFirstAccessibleRouteLocation,
  getRouteActionCode,
  hasActionPermission
} from '@/router/permission'

describe('admin console routes', () => {
  it('registers the order list, detail, and payment review pages', () => {
    const childRoutes = routes.flatMap((route) => route.children ?? [])

    expect(childRoutes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'campsite-bookings',
          path: 'campsite/bookings'
        }),
        expect.objectContaining({
          name: 'campsite-resources',
          path: 'campsite/resources'
        }),
        expect.objectContaining({
          name: 'tour-resources',
          path: 'tour/resources'
        }),
        expect.objectContaining({
          name: 'orders',
          path: 'orders'
        }),
        expect.objectContaining({
          name: 'admin-users',
          path: 'users'
        }),
        expect.objectContaining({
          name: 'admin-vehicles',
          path: 'vehicles'
        }),
        expect.objectContaining({
          name: 'admin-aftersale',
          path: 'orders/aftersale'
        }),
        expect.objectContaining({
          name: 'admin-finance',
          path: 'finance'
        }),
        expect.objectContaining({
          name: 'admin-coupons',
          path: 'coupons'
        }),
        expect.objectContaining({
          name: 'membership-packages',
          path: 'membership/packages'
        }),
        expect.objectContaining({
          name: 'special-offers',
          path: 'special-offers'
        }),
        expect.objectContaining({
          name: 'admin-share-invite',
          path: 'marketing/share-invite'
        }),
        expect.objectContaining({
          name: 'admin-notifications',
          path: 'notifications',
          meta: expect.objectContaining({
            moduleCode: 'notifications',
            actionCode: 'notifications.manage',
            dataScopeType: 'platform'
          })
        }),
        expect.objectContaining({
          name: 'community-posts',
          path: 'community/posts'
        }),
        expect.objectContaining({
          name: 'community-reports',
          path: 'community/reports',
          meta: expect.objectContaining({
            moduleCode: 'community',
            actionCode: 'community.reports.handle',
            dataScopeType: 'platform'
          })
        }),
        expect.objectContaining({
          name: 'community-operations',
          path: 'community/operations',
          meta: expect.objectContaining({
            moduleCode: 'community',
            actionCode: 'community.operations.manage',
            dataScopeType: 'platform'
          })
        }),
        expect.objectContaining({
          name: 'order-detail',
          path: 'orders/:orderIdOrOrderNo'
        }),
        expect.objectContaining({
          name: 'orders-review',
          path: 'orders/review'
        }),
        expect.objectContaining({
          name: 'wallet-withdrawals',
          path: 'wallet/withdrawals'
        }),
        expect.objectContaining({
          name: 'hosting-purchase-applications',
          path: 'hosting/purchase-applications'
        }),
        expect.objectContaining({
          name: 'hosting-owner-car-applications',
          path: 'hosting/owner-car-applications'
        }),
        expect.objectContaining({
          name: 'hosting-operations',
          path: 'hosting/operations',
          meta: expect.objectContaining({
            moduleCode: 'hosting',
            actionCode: 'hosting.operations.manage',
            dataScopeType: 'platform'
          })
        }),
        expect.objectContaining({
          name: 'content-home',
          path: 'content/home',
          meta: expect.objectContaining({
            moduleCode: 'content',
            actionCode: 'content.page_decoration.manage',
            dataScopeType: 'platform'
          })
        }),
        expect.objectContaining({
          name: 'content-rental-rules',
          path: 'content/rental-rules'
        }),
        expect.objectContaining({
          name: 'content-help',
          path: 'content/help'
        }),
        expect.objectContaining({
          name: 'unified-reception',
          path: 'customer-service/reception',
          meta: expect.objectContaining({
            moduleCode: 'content',
            actionCode: 'content.customer_service.manage',
            dataScopeType: 'platform'
          })
        }),
        expect.objectContaining({
          name: 'system-accounts',
          path: 'system/accounts'
        }),
        expect.objectContaining({
          name: 'system-settings',
          path: 'system/settings',
          meta: expect.objectContaining({
            moduleCode: 'system',
            actionCode: 'system.settings.manage',
            dataScopeType: 'platform'
          })
        }),
        expect.objectContaining({
          name: 'system-roles',
          path: 'system/roles'
        }),
        expect.objectContaining({
          name: 'system-audit-logs',
          path: 'system/audit-logs'
        })
      ])
    )
  })

  it('protects every non-public route with auth metadata', () => {
    const protectedChildren = routes
      .flatMap((route) => route.children ?? [])
      .filter((route) => route.meta?.requiresAuth)

    expect(protectedChildren.length).toBeGreaterThan(0)

    for (const route of protectedChildren) {
      expect(route.meta?.moduleCode).toBeTruthy()
      expect(route.meta?.actionCode).toBeTruthy()
      expect(route.meta?.dataScopeType).toBeTruthy()
    }
  })

  it('resolves payment review before the dynamic order detail route', () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes
    })

    expect(router.resolve('/orders/review').name).toBe('orders-review')

    const detailRoute = router.resolve('/orders/DD202604270301')
    expect(detailRoute.name).toBe('order-detail')
    expect(detailRoute.params.orderIdOrOrderNo).toBe('DD202604270301')
  })

  it('evaluates route action permissions and fallback destinations', () => {
    const childRoutes = routes.flatMap((route) => route.children ?? [])
    const financeRoute = childRoutes.find((route) => route.name === 'admin-finance')
    const usersRoute = childRoutes.find((route) => route.name === 'admin-users')

    expect(getRouteActionCode(financeRoute)).toBe('finance.view')
    expect(hasActionPermission(new Set(['finance.view']), 'finance.view')).toBe(true)
    expect(hasActionPermission(new Set(['finance.view']), 'users.manage')).toBe(false)
    expect(canAccessRoute(financeRoute, new Set(['finance.view']))).toBe(true)
    expect(canAccessRoute(usersRoute, new Set(['finance.view']))).toBe(false)
    expect(getFirstAccessibleRouteLocation(new Set(['finance.view']))).toEqual({ name: 'settlement-center' })
    expect(getFirstAccessibleRouteLocation(new Set())).toEqual({ name: 'dashboard' })
  })

  it('registers the platform work order receipt page for either explicit action', () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    const route = router.resolve('/finance/service-refund-receipts')
    const record = 'finance.service_refunds.record'
    const verify = 'finance.service_refunds.verify'
    expect(route.name).toBe('service-refund-receipts')
    expect(route.meta).toMatchObject({ requiresAuth: true, moduleCode: 'finance', dataScopeType: 'platform', actionCode: record, anyActionCodes: [record, verify] })
    for (const codes of [[record], [verify], [record, verify]]) {
      expect(canAccessRoute(route, new Set(codes))).toBe(true)
      expect(getFirstAccessibleRouteLocation(new Set(codes))).toEqual({ name: 'service-refund-receipts' })
    }
    for (const codes of [[], ['finance.view']]) {
      expect(canAccessRoute(route, new Set(codes))).toBe(false)
    }
    expect(getFirstAccessibleRouteLocation(new Set(['finance.view', verify]))).toEqual({ name: 'settlement-center' })
  })
})
