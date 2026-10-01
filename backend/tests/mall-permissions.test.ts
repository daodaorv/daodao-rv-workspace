import { describe, expect, it } from 'vitest'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'
import { permissionCatalog, roleDefinitions } from '../src/services/system-role-service.js'

describe('商城车源职责权限', () => {
  it('看车预约使用独立权限而不是财务查看', () => {
    expect(resolveAdminActionCode('GET', '/api/admin/v1/mall/viewing-appointments')).toBe('mall.appointments.manage')
    expect(permissionCatalog.some(item => item.actionCode === 'mall.appointments.manage')).toBe(true)
  })
  it('分别授权查看、编辑、审核和发布，不使用财务查看覆盖车源变更', () => {
    for (const [method, suffix, expected] of [
      ['GET', '', 'mall.listings.view'],
      ['POST', '', 'mall.listings.edit'],
      ['PATCH', '/listing-1', 'mall.listings.edit'],
      ['POST', '/listing-1/revisions', 'mall.listings.edit'],
      ['POST', '/listing-1/quotes', 'mall.listings.edit'],
      ['POST', '/listing-1/revisions/revision-1/review', 'mall.listings.review'],
      ['POST', '/listing-1/publish', 'mall.listings.publish'],
    ]) expect(resolveAdminActionCode(method, `/api/admin/v1/mall/listings${suffix}`)).toBe(expected)
  })
  it('权限目录登记独立动作且财务角色不默认具备发布权', () => {
    for (const actionCode of ['mall.listings.view', 'mall.listings.edit', 'mall.listings.review', 'mall.listings.publish']) expect(permissionCatalog.some(item => item.actionCode === actionCode)).toBe(true)
    expect(roleDefinitions.find(item => item.code === 'finance_admin')?.defaultPermissions).not.toContain('mall.listings.publish')
  })
})
