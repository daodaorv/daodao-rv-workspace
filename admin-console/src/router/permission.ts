import type { RouteLocationRaw, RouteRecordRaw } from 'vue-router'
import { routes } from './routes'
import { cooperationManagementEnabled } from '../config/business-features'

export function getRouteActionCode(route?: Pick<RouteRecordRaw, 'meta'> | null) {
  const actionCode = route?.meta?.actionCode
  return typeof actionCode === 'string' ? actionCode : ''
}

export function hasActionPermission(permissionSet: Set<string>, actionCode?: string | null) {
  return !actionCode || permissionSet.has(actionCode)
}

export function canAccessRoute(route: Pick<RouteRecordRaw, 'meta'> | null | undefined, permissionSet: Set<string>) {
  if (!route) return false
  if (route.meta?.businessFeature === 'cooperation' && !cooperationManagementEnabled) return false
  if (!route?.meta?.requiresAuth) {
    return true
  }

  const alternatives = route.meta?.anyActionCodes
  if (Array.isArray(alternatives)) return alternatives.some(code => typeof code === 'string' && permissionSet.has(code))
  return hasActionPermission(permissionSet, getRouteActionCode(route))
}

export function getFirstAccessibleRouteLocation(permissionSet: Set<string>): RouteLocationRaw {
  const protectedChildren = routes.flatMap((route) => route.children ?? [])
  const accessible = protectedChildren.find((route) => canAccessRoute(route, permissionSet))

  return accessible?.name ? { name: accessible.name } : { name: 'dashboard' }
}
