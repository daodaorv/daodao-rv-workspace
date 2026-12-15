import { describe, expect, it } from 'vitest'
import { buildAuthorizedMenuItems } from '../src/layouts/app-shell-navigation'
import { routes } from '../src/router/routes'

describe('退役车辆经营入口', () => {
  it('独立经营路由和菜单已移除', () => {
    const pages = routes.flatMap(route => route.children ?? [])
    const route = pages.find(item => item.path === 'cooperation/vehicle-operating-assignments')
    expect(route).toBeUndefined()
    expect(buildAuthorizedMenuItems(new Set(['cooperation.partners.manage'])).map(item => item.to)).not.toContain('/cooperation/vehicle-operating-assignments')
    expect(buildAuthorizedMenuItems(new Set(['cooperation.vehicles.self'])).map(item => item.to)).not.toContain('/cooperation/vehicle-operating-assignments')
  })

})
