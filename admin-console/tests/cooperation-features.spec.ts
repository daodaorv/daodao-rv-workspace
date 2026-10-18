import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import { RouterView } from 'vue-router'
import ElementPlus from 'element-plus'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules() })

async function setup(value: string | undefined) {
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', value)
  vi.resetModules()
  const navigation = await import('../src/layouts/app-shell-navigation')
  const { routes } = await import('../src/router/routes')
  const permission = await import('../src/router/permission')
  return { ...navigation, ...permission, children: routes.flatMap(route => route.children ?? []) }
}

describe('合作与服务入口和开关', () => {
  it.each([undefined, 'false', 'true'])('渠道码和规则随合作开关授权，共享执行方保持独立（%s）', async value => {
    const app = await setup(value)
    const permissions = new Set(['cooperation.partners.manage', 'cooperation.rules.manage'])
    for (const path of ['cooperation/channel-codes', 'cooperation/rules']) {
      const route = app.children.find(route => route.path === path)
      expect(route).toBeDefined()
      expect(app.canAccessRoute(route, permissions)).toBe(value === 'true')
      expect(app.canAccessRoute(route, new Set())).toBe(false)
    }
    const executors = app.children.find(route => route.path === 'cooperation/service-executors')
    expect(executors).toBeDefined()
    expect(app.canAccessRoute(executors, permissions)).toBe(true)
    expect(app.canAccessRoute(executors, new Set())).toBe(false)
  })

  it.each(['cooperation/channel-codes', 'cooperation/rules'])('关闭时直达 %s 被守卫拒绝且不发请求', async path => {
    await setup('false')
    vi.doMock('../src/stores/auth', () => ({ useAuthStore: () => ({
      isAuthenticated: true,
      permissionSet: new Set(['dashboard.view', 'cooperation.partners.manage', 'cooperation.rules.manage'])
    }) }))
    // 仅替换外壳与回退页，目标页面和生产路由守卫保持真实实现。
    vi.doMock('../src/layouts/AppShell.vue', () => ({ default: { render: () => h(RouterView) } }))
    vi.doMock('../src/modules/cooperation/ServiceExecutorsPage.vue', () => ({ default: { render: () => null } }))
    const fetch = vi.fn().mockRejectedValue(new Error('拒绝导航不应发送请求'))
    vi.stubGlobal('fetch', fetch)
    const { router } = await import('../src/router')
    const host = document.createElement('div')
    const app = createApp({ render: () => h(RouterView) })
    try {
      await router.push('/' + path)
      await router.isReady()
      app.use(router).use(ElementPlus).mount(host)
      await nextTick()
      expect(router.currentRoute.value.name).not.toBe(path.replace('cooperation/', 'cooperation-'))
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      app.unmount()
      router.options.history.destroy()
      vi.doUnmock('../src/stores/auth')
      vi.doUnmock('../src/layouts/AppShell.vue')
      vi.doUnmock('../src/modules/cooperation/ServiceExecutorsPage.vue')
    }
  })

  it.each([undefined, 'false'])('未显式开启时不展示或放行合作档案（%s）', async value => {
    const app = await setup(value)
    const permissions = new Set(['cooperation.partners.manage', 'cooperation.services.manage', 'fulfillment.dispatch'])
    expect(app.buildAuthorizedMenuItems(permissions).some(item => item.to === '/cooperation/partners')).toBe(false)
    expect(app.canAccessRoute(app.children.find(route => route.name === 'cooperation-partners'), permissions)).toBe(false)
    expect(app.buildAuthorizedMenuItems(permissions).some(item => item.to === '/cooperation/service-catalog')).toBe(true)
    expect(app.canAccessRoute(app.children.find(route => route.name === 'cooperation-service-center'), new Set(['fulfillment.dispatch']))).toBe(true)
  })

  it('开启时只有三个合作与服务菜单，旧独立入口不再注册', async () => {
    const app = await setup('true')
    const permissions = new Set(['cooperation.partners.manage', 'cooperation.services.manage', 'fulfillment.dispatch'])
    expect(app.buildAuthorizedMenuGroups(permissions).find(group => group.key === 'cooperation-services')?.items.map(item => item.to)).toEqual([
      '/cooperation/partners', '/cooperation/service-catalog', '/cooperation/service-center'
    ])
    expect(app.children.some(route => route.name === 'vehicle-operating-assignments')).toBe(false)
    expect(app.children.some(route => route.name === 'cooperation-service-inquiries')).toBe(false)
  })

  it('只有工单调度权限仍能进入中心，但不能进入合作方档案或目录管理', async () => {
    const app = await setup('true')
    const permissions = new Set(['fulfillment.dispatch'])
    expect(app.buildAuthorizedMenuItems(permissions).map(item => item.to)).toEqual(['/cooperation/service-center'])
    expect(app.canAccessRoute(app.children.find(route => route.name === 'cooperation-service-center'), permissions)).toBe(true)
    expect(app.canAccessRoute(app.children.find(route => route.name === 'cooperation-service-catalog'), permissions)).toBe(false)
    expect(app.canAccessRoute(app.children.find(route => route.name === 'cooperation-partners'), permissions)).toBe(false)
  })
})
