import { describe, expect, it } from 'vitest'
import { buildAuthorizedMenuItems } from '../src/layouts/app-shell-navigation'
import { routes } from '../src/router/routes'

describe('PC 合作询价入口', () => {
  it('不注册已下线的合作方车辆、本人询价及平台独立询价页面', () => {
    const paths = routes.flatMap(route => route.children ?? []).map(route => route.path)
    for (const path of ['partner/vehicles', 'partner/service-inquiries', 'cooperation/service-inquiries']) {
      expect(paths).not.toContain(path)
    }
  })

  it('本人权限不会显示已下线的 PC 询价菜单', () => {
    const permissions = new Set(['cooperation.vehicles.self', 'cooperation.inquiries.self'])
    const paths = buildAuthorizedMenuItems(permissions).map(item => item.to)
    expect(paths).not.toContain('/partner/service-inquiries')
  })
})
