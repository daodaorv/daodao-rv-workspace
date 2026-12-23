import { afterEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each([
  ['false', 'false', false, false], ['true', 'false', false, false],
  ['false', 'true', true, false], ['true', 'true', true, true]
] as const)('合作 %s、分润 %s 时仅注册授权范围内的对账路由', async (cooperation, commission, reconciliation, full) => {
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', cooperation)
  vi.stubEnv('VITE_COMMISSION_MANAGEMENT_ENABLED', commission)
  vi.stubEnv('VITE_UNIFIED_ACCEPTANCE_ENABLED', 'false')
  vi.stubEnv('VITE_HANDOFF_SERVICES_ENABLED', 'true')
  const { routes } = await import('../src/router/routes')
  const router = createRouter({ routes, history: createMemoryHistory() })
  expect(router.hasRoute('cooperation-service-orders')).toBe(true)
  expect(router.hasRoute('rental-settlements')).toBe(reconciliation)
  if (!reconciliation) return
  const base = '/finance/rental-settlements'
  const route = router.resolve(base + '/reconciliation')
  expect(route.params.panel).toBe('reconciliation')
  expect(route.meta).toMatchObject({ requiresAuth: true, actionCode: 'commission.manage', dataScopeType: 'platform' })
  for (const path of [base, base + '/plans', base + '/orders']) {
    expect(router.resolve(path).name === 'rental-settlements').toBe(full)
  }
})
