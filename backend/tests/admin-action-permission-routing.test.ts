import { describe, expect, it } from 'vitest'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'
import { findSystemRoleDefinition, permissionCatalog } from '../src/services/system-role-service.js'

describe('admin write-action permission routing', () => {
  it('只将媒体库连接测试改为系统设置管理权限', () => {
    const base = '/api/admin/v1/media-library'
    expect(resolveAdminActionCode('POST', `${base}/oss/test-connection?probe=1`)).toBe('system.settings.manage')
    for (const [method, path] of [['GET', 'oss/objects'], ['POST', 'assets/id/sync'], ['GET', 'assets'], ['POST', 'oss/test-connection-extra']]) {
      expect(resolveAdminActionCode(method, `${base}/${path}`)).toBe('content.page_decoration.manage')
    }
  })

  it('keeps cooperation finance reads, changes and approvals separately authorized', () => {
    const bill = '/api/admin/v1/finance/cooperation/bills/bill'
    for (const [method, suffix, action] of [
      ['GET', '', 'view'], ['POST', '/requests', 'manage'],
      ['POST', '/requests/request/review', 'review'],
      ['POST', '/adjustments/proofs', 'adjustment.manage'],
      ['POST', '/adjustments/adjustment/review', 'adjustment.review']
    ]) expect(resolveAdminActionCode(method, bill + suffix)).toBe('cooperation.finance.' + action)
  })

  it('routes membership reads and mutations to their separate permissions', () => {
    const cases = [
      ['GET', '/api/admin/v1/membership/packages', 'membership.view'],
      ['GET', '/api/admin/v1/membership/benefits', 'membership.view'],
      ['GET', '/api/admin/v1/membership/orders', 'membership.view'],
      ['GET', '/api/admin/v1/membership/refunds', 'membership.view'],
      ['GET', '/api/admin/v1/membership/growth-ledgers', 'membership.view'],
      ['GET', '/api/admin/v1/membership/user-entitlements?keyword=user', 'membership.entitlements.view'],
      ['GET', '/api/admin/v1/users/user/membership-summary', 'membership.entitlements.view'],
      ['POST', '/api/admin/v1/membership/packages', 'membership.packages.manage'],
      ['PATCH', '/api/admin/v1/membership/packages/package', 'membership.packages.manage'],
      ['POST', '/api/admin/v1/membership/benefits', 'membership.benefits.manage'],
      ['PATCH', '/api/admin/v1/membership/benefits/benefit', 'membership.benefits.manage'],
      ['POST', '/api/admin/v1/membership/entitlements/right/consume', 'membership.entitlements.consume'],
      ['POST', '/api/admin/v1/membership/entitlements/right/freeze', 'membership.entitlements.freeze'],
      ['POST', '/api/admin/v1/membership/entitlements/right/revoke', 'membership.entitlements.revoke'],
      ['POST', '/api/admin/v1/membership/refunds', 'membership.refunds.create'],
      ['PATCH', '/api/admin/v1/membership/refunds/refund/review', 'membership.refunds.review'],
      ['POST', '/api/admin/v1/membership/growth-ledgers/adjust', 'membership.growth.adjust']
    ] as const
    for (const [method, url, action] of cases) expect(resolveAdminActionCode(method, url)).toBe(action)
    expect(resolveAdminActionCode('DELETE', '/api/admin/v1/membership/packages/package')).toBeNull()
    expect(resolveAdminActionCode('POST', '/api/admin/v1/membership/unknown')).toBeNull()
  })

  it('gives default PC administrators all membership actions without granting them to operational roles', () => {
    for (const action of ['membership.view', 'membership.packages.manage', 'membership.benefits.manage', 'membership.entitlements.view',
      'membership.entitlements.consume', 'membership.entitlements.freeze', 'membership.entitlements.revoke',
      'membership.refunds.create', 'membership.refunds.review', 'membership.growth.adjust']) {
      expect(findSystemRoleDefinition('pc_admin')?.defaultPermissions).toContain(action)
      expect(findSystemRoleDefinition('store_operator')?.defaultPermissions).not.toContain(action)
      expect(findSystemRoleDefinition('finance_admin')?.defaultPermissions).not.toContain(action)
    }
  })

  it('does not route aftersale write endpoints through the read permission', () => {
    const cases = [
      ['/api/admin/v1/orders/incidents/incident-1/assets/upload', 'orders.aftersale.incidents.handle'],
      ['/api/admin/v1/orders/incidents/incident-1/assets', 'orders.aftersale.incidents.handle'],
      ['/api/admin/v1/orders/incidents/resolutions/resolution-1/assets/upload', 'orders.aftersale.resolutions.manage'],
      ['/api/admin/v1/orders/incidents/resolutions/resolution-1/corrections', 'orders.aftersale.resolutions.manage'],
      ['/api/admin/v1/orders/incidents/expenses/expense-1/assets/upload', 'orders.aftersale.expenses.create'],
    ] as const

    for (const [url, expectedAction] of cases) {
      expect(resolveAdminActionCode('POST', url)).toBe(expectedAction)
    }
  })

  it('requires resolution management permission to read correction details', () => {
    const path = '/api/admin/v1/orders/incidents/resolutions/resolution-1/corrections'
    expect(resolveAdminActionCode('GET', `${path}?page=2`)).toBe('orders.aftersale.resolutions.manage')
    expect(resolveAdminActionCode('PATCH', `${path}/correction-1/lines/line-1/review`)).toBe('finance.refunds.review')
    expect(resolveAdminActionCode('POST', `${path}/correction-1/lines/line-1/refresh`)).toBe('finance.refunds.review')
  })

  it('requires refund review permission to synchronize the channel status', () => {
    expect(resolveAdminActionCode('POST', '/api/admin/v1/finance/refunds/refund-1/query')).toBe('finance.refunds.review')
  })

  it('does not expose removed supplier settlement permissions', () => {
    expect(resolveAdminActionCode('GET', '/api/admin/v1/supplier-settlements')).toBeNull()
    expect(resolveAdminActionCode('POST', '/api/admin/v1/supplier-settlements')).toBeNull()
    expect(resolveAdminActionCode('POST', '/api/admin/v1/settlement-batches')).toBeNull()
  })

  it('removes supplier settlement permissions from the finance administrator role', () => {
    expect(permissionCatalog.some((item) => item.actionCode === 'finance.supplier_settlements.manage')).toBe(false)
    expect(findSystemRoleDefinition('finance_admin')?.defaultPermissions)
      .not.toContain('finance.supplier_settlements.manage')
  })
})

describe('销售交易动作权限', () => {
  it('分离销售履约与财务操作', () => {
    const base = '/api/admin/v1/sales-orders'
    for (const [suffix, action] of [['', 'manage'], ['/id/status', 'manage'], ['/id/reserve', 'manage'], ['/id/vehicle', 'manage'], ['/id/transfer-evidence', 'manage'], ['/id/transfer-evidence/upload', 'manage'], ['/id/delivery', 'manage'], ['/id/payment', 'payment'], ['/id/refund', 'refund'], ['/id/complete', 'complete']]) {
      expect(resolveAdminActionCode('POST', base + suffix)).toBe('sales_orders.' + action)
    }
    expect(resolveAdminActionCode('GET', base)).toBe('sales_orders.view')
    expect(resolveAdminActionCode('GET', base + '/id')).toBe('sales_orders.view')
  })
})
