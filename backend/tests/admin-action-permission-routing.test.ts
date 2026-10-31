import { describe, expect, it } from 'vitest'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'
import { findSystemRoleDefinition, permissionCatalog } from '../src/services/system-role-service.js'

describe('admin write-action permission routing', () => {
  it('does not route aftersale write endpoints through the read permission', () => {
    const cases = [
      ['/api/admin/v1/orders/incidents/incident-1/assets/upload', 'orders.aftersale.incidents.handle'],
      ['/api/admin/v1/orders/incidents/incident-1/assets', 'orders.aftersale.incidents.handle'],
      ['/api/admin/v1/orders/incidents/resolutions/resolution-1/assets/upload', 'orders.aftersale.resolutions.manage'],
      ['/api/admin/v1/orders/incidents/expenses/expense-1/assets/upload', 'orders.aftersale.expenses.create'],
    ] as const

    for (const [url, expectedAction] of cases) {
      expect(resolveAdminActionCode('POST', url)).toBe(expectedAction)
    }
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
