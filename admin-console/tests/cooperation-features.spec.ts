import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

const retiredPaths = [
  'cooperation/channel-codes', 'cooperation/rules', 'cooperation/partners',
  'cooperation/service-catalog', 'cooperation/service-center', 'cooperation/service-executors',
  'cooperation/service-inquiries'
]

describe('PC 合作与服务导航', () => {
  it.each([undefined, 'false', 'true'])('旧入口不随合作开关恢复（%s）', async value => {
    vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', value)
    const { routes } = await import('../src/router/routes')
    const { buildAuthorizedMenuItems } = await import('../src/layouts/app-shell-navigation')
    const paths = routes.flatMap(route => route.children ?? []).map(route => route.path)
    const permissions = new Set(['cooperation.partners.manage', 'cooperation.rules.manage', 'cooperation.services.manage', 'fulfillment.dispatch'])
    const menu = buildAuthorizedMenuItems(permissions).map(item => item.to)
    for (const path of retiredPaths) {
      expect(paths).not.toContain(path)
      expect(menu).not.toContain('/' + path)
    }
  })
})
