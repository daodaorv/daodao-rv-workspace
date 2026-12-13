import { createRouter, createWebHistory } from 'vue-router'
import { routes } from './routes'
import { useAuthStore } from '@/stores/auth'
import { canAccessRoute, getFirstAccessibleRouteLocation } from './permission'

export const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach((to) => {
  const authStore = useAuthStore()

  if (authStore.isAuthenticated && authStore.permissionSet.has('handoff.orders.self') &&
      router.hasRoute('cooperation-service-orders') && to.name !== 'cooperation-service-orders') {
    return { name: 'cooperation-service-orders' }
  }

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (to.meta.requiresAuth && !canAccessRoute(to, authStore.permissionSet)) {
    const fallback = getFirstAccessibleRouteLocation(authStore.permissionSet)
    if (to.name !== (fallback as { name?: unknown }).name) {
      return fallback
    }
  }

  if (to.name === 'login' && authStore.isAuthenticated) {
    return { name: 'dashboard' }
  }

  return true
})
