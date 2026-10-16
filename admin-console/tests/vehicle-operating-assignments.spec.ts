import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVehicleOperatingAssignment, endVehicleOperatingAssignment, listVehicleOperatingAssignments, transferVehicleOperatingAssignment } from '../src/api/vehicle-operating-assignments'
import { buildAuthorizedMenuItems } from '../src/layouts/app-shell-navigation'
import { routes } from '../src/router/routes'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

describe('平台车辆经营分配工作台契约', () => {
  it('平台菜单和路由使用合作方管理权限，合作方本人权限不获得平台入口', () => {
    const pages = routes.flatMap(route => route.children ?? [])
    const route = pages.find(item => item.path === 'cooperation/vehicle-operating-assignments')
    expect(route?.meta?.actionCode).toBe('cooperation.partners.manage')
    expect(buildAuthorizedMenuItems(new Set(['cooperation.partners.manage'])).map(item => item.to)).toContain('/cooperation/vehicle-operating-assignments')
    expect(buildAuthorizedMenuItems(new Set(['cooperation.vehicles.self'])).map(item => item.to)).not.toContain('/cooperation/vehicle-operating-assignments')
  })

  it('查询、首次分配、转配和收回使用严格的管理端接口', async () => {
    const fetch = vi.fn().mockImplementation(() => new Response(JSON.stringify({ code: 0, data: { items: [], total: 0, page: 1, pageSize: 20 } })))
    vi.stubGlobal('fetch', fetch)
    await listVehicleOperatingAssignments({ status: 'all', page: 2, pageSize: 50, vehicleId: 'v/1' })
    await createVehicleOperatingAssignment({ vehicleId: 'v1', partnerId: 'p1', basisPoints: 1800, reason: '平台分配' })
    await transferVehicleOperatingAssignment('a/1', { partnerId: 'p2', basisPoints: null, reason: '转配' })
    await endVehicleOperatingAssignment('a/1', '收回')
    expect(fetch.mock.calls.map(call => call[0])).toEqual([
      expect.stringContaining('/api/admin/v1/cooperation/vehicle-operating-assignments?status=all&page=2&pageSize=50&vehicleId=v%2F1'),
      expect.stringContaining('/api/admin/v1/cooperation/vehicle-operating-assignments'),
      expect.stringContaining('/api/admin/v1/cooperation/vehicle-operating-assignments/a%2F1/transfer'),
      expect.stringContaining('/api/admin/v1/cooperation/vehicle-operating-assignments/a%2F1/end')
    ])
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toMatchObject({ vehicleId: 'v1', partnerId: 'p1', basisPoints: 1800 })
  })
})
