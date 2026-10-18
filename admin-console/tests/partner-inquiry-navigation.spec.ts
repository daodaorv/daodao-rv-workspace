import { afterAll, describe, expect, it, vi } from 'vitest'
vi.hoisted(() => { vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'true') })
afterAll(() => { vi.unstubAllEnvs() })
import { canAccessRoute } from '../src/router/permission'
import { routes } from '../src/router/routes'

describe('合作方本人询价授权入口', () => {
  it('本人车辆权限只能进入只读车辆工作台', () => {
    const pages = routes.flatMap(route => route.children ?? [])
    const own = pages.find(route => route.path === 'partner/vehicles')
    expect(own).toBeDefined()
    expect(own?.meta?.actionCode).toBe('cooperation.vehicles.self')
    expect(canAccessRoute(own, new Set(['cooperation.vehicles.self']))).toBe(true)
    expect(canAccessRoute(own, new Set(['cooperation.inquiries.self']))).toBe(false)
  })

  it('本人权限可进入询价回复页，但不能进入平台采购页或档案管理页', () => {
    const pages = routes.flatMap(route => route.children ?? [])
    const own = pages.find(route => route.path === 'partner/service-inquiries')
    expect(own).toBeDefined()
    expect(canAccessRoute(own, new Set(['cooperation.inquiries.self']))).toBe(true)
    expect(canAccessRoute(own, new Set(['commission.earnings.self']))).toBe(false)
    for (const path of ['cooperation/partners', 'cooperation/service-center']) {
      const platform = pages.find(route => route.path === path)
      expect(platform).toBeDefined()
      expect(canAccessRoute(platform, new Set(['cooperation.inquiries.self']))).toBe(false)
    }
  })

  it('旧平台询价独立入口不再注册', () => {
    const pages = routes.flatMap(route => route.children ?? [])
    expect(pages.some(route => route.path === 'cooperation/service-inquiries')).toBe(false)
  })

  it('业务开关开启时本人菜单可见，普通账号无入口；关闭时隐藏', async () => {
    vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'true')
    vi.resetModules()
    try {
      const enabled = await import('../src/layouts/app-shell-navigation')
      expect(enabled.buildAuthorizedMenuItems(new Set(['cooperation.inquiries.self'])).map(item => item.to)).toEqual(['/partner/service-inquiries'])
      expect(enabled.buildAuthorizedMenuItems(new Set()).map(item => item.to)).not.toContain('/partner/service-inquiries')
      vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'false')
      vi.resetModules()
      const disabled = await import('../src/layouts/app-shell-navigation')
      expect(disabled.buildAuthorizedMenuItems(new Set(['cooperation.inquiries.self'])).map(item => item.to)).not.toContain('/partner/service-inquiries')
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })
})
