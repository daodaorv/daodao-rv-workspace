import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..', '..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')

describe('运营控制台旧契约清理', () => {
  it('removes the deprecated guide directory and standalone supplier cost entry', () => {
    const navigation = read('admin-console/src/layouts/app-shell-navigation.ts')
    const routes = read('admin-console/src/router/routes.ts')
    const permissions = read('backend/src/routes/admin-action-permissions.ts')
    const cooperation = read('backend/src/routes/cooperation-management.ts')

    expect(navigation).not.toContain('/cooperation/directories')
    expect(navigation).not.toContain('/cooperation/supplier-cost-rules')
    expect(routes).not.toContain('cooperation/directories')
    expect(routes).not.toContain('cooperation/supplier-cost-rules')
    expect(permissions).not.toContain('supplier-cost-rules')
    expect(cooperation).not.toContain('/v1/cooperation/directories')
    expect(existsSync(resolve(root, 'admin-console/src/modules/cooperation/CooperationDirectoriesPage.vue'))).toBe(false)
    expect(existsSync(resolve(root, 'admin-console/src/modules/cooperation/SupplierCostRulesPage.vue'))).toBe(false)
    expect(read('admin-console/src/api/supplier-settlements.ts')).not.toContain('supplier-cost-rules')
  })

  it('removes the deprecated approval-flow and SLA surface', () => {
    expect(read('admin-console/src/modules/system/pages/SystemAccountsPage.vue')).not.toContain('审批流配置与展示')
    expect(read('admin-console/src/api/system.ts')).not.toContain('/system/approval-flows')
    expect(read('backend/src/routes/admin-system.ts')).not.toContain('/v1/system/approval-flows')
    expect(read('backend/src/routes/admin-action-permissions.ts')).not.toContain('system/approval-flows')
  })
})
