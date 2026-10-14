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
      ['/api/admin/v1/orders/incidents/vendor-settlements/settlement-1/assets/upload', 'orders.aftersale.vendor_settlements.manage']
    ] as const

    for (const [url, expectedAction] of cases) {
      expect(resolveAdminActionCode('POST', url)).toBe(expectedAction)
    }
  })

  it('separates supplier settlement writes from finance read permission', () => {
    expect(resolveAdminActionCode('GET', '/api/admin/v1/supplier-settlements')).toBe('finance.view')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/supplier-settlements')).toBe('finance.supplier_settlements.manage')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/supplier-settlements/settlement-1/credits')).toBe('finance.supplier_settlements.manage')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/supplier-settlements/settlement-1/recovery-proofs')).toBe('finance.supplier_settlements.manage')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/settlement-batches')).toBe('finance.supplier_settlements.manage')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/settlement-batches/batch-1/payment-proofs')).toBe('finance.supplier_settlements.manage')
  })

  it('publishes the supplier settlement permission to the finance administrator role', () => {
    expect(permissionCatalog).toContainEqual(expect.objectContaining({
      actionCode: 'finance.supplier_settlements.manage',
      moduleCode: 'finance',
      dataScopeType: 'platform'
    }))
    expect(findSystemRoleDefinition('finance_admin')?.defaultPermissions)
      .toContain('finance.supplier_settlements.manage')
  })
})
