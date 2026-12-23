import type { RouteLocationRaw, RouteRecordRaw } from 'vue-router'
import { rentalCommissionEnabled } from '@/config/business-features'
import { routes } from './routes'

export function getRouteActionCode(route?: Pick<RouteRecordRaw, 'meta'> | null) {
  const actionCode = route?.meta?.actionCode
  return typeof actionCode === 'string' ? actionCode : ''
}

export function hasActionPermission(permissionSet: Set<string>, actionCode?: string | null) {
  return !actionCode || permissionSet.has(actionCode)
}

export function canAccessRoute(route: Pick<RouteRecordRaw, 'meta'> | null | undefined, permissionSet: Set<string>) {
  if (!route) return false
  if (!route?.meta?.requiresAuth) {
    return true
  }

  const alternatives = route.meta?.anyActionCodes
  if (Array.isArray(alternatives)) return alternatives.some(code => typeof code === 'string' && permissionSet.has(code))
  return hasActionPermission(permissionSet, getRouteActionCode(route))
}

export function getFirstAccessibleRouteLocation(permissionSet: Set<string>): RouteLocationRaw {
  const protectedChildren = routes.flatMap((route) => route.children ?? [])
  const accessible = protectedChildren.find((route) => route.name && !route.redirect && canAccessRoute(route, permissionSet))

  if (accessible?.name === 'rental-settlements' && !rentalCommissionEnabled) {
    return { name: accessible.name, params: { panel: 'reconciliation' } }
  }
  return accessible?.name ? { name: accessible.name } : { name: 'dashboard' }
}
