import { describe, expect, it } from 'vitest'
import {
  buildSystemRolePermissionUpdatePlan,
  normalizeSystemRoleListPayload
} from '@/modules/system/system-roles-page-logic'

describe('system roles page flow', () => {
  it('normalizes roles and permissions', () => {
    expect(
      normalizeSystemRoleListPayload({
        roles: [
          {
            id: 2,
            code: ' pc_admin ',
            name: ' PC管理员 ',
            type: ' admin ',
            description: ' platform owner ',
            permissions: [' dashboard.view ', 'system.audit.view', '', 'dashboard.view'],
            updatedAt: '2026-05-05T00:00:00.000Z'
          }
        ]
      })
    ).toEqual([
      {
        id: 2,
        code: 'pc_admin',
        name: 'PC管理员',
        type: 'admin',
        description: 'platform owner',
        permissions: ['dashboard.view', 'system.audit.view'],
        updatedAt: '2026-05-05T00:00:00.000Z'
      }
    ])
  })

  it('builds guarded permission update plans', () => {
    const role = normalizeSystemRoleListPayload({
      roles: [
        {
          id: 2,
          code: 'pc_admin',
          name: 'PC管理员',
          type: 'admin',
          permissions: ['dashboard.view'],
          updatedAt: ''
        }
      ]
    })[0]

    expect(buildSystemRolePermissionUpdatePlan({ activeRoleCode: 'pc_admin', role, permissions: [], reason: 'x' })).toEqual({
      status: 'busy'
    })
    expect(buildSystemRolePermissionUpdatePlan({ activeRoleCode: '', role, permissions: [], reason: 'x' })).toEqual({
      status: 'invalid',
      reason: 'missing_permissions'
    })
    expect(
      buildSystemRolePermissionUpdatePlan({
        activeRoleCode: '',
        role,
        permissions: [' system.accounts.manage ', '', 'dashboard.view', 'system.accounts.manage'],
        reason: ' sync permissions '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        roleCode: 'pc_admin',
        permissions: ['system.accounts.manage', 'dashboard.view'],
        reason: 'sync permissions'
      }
    })
  })
})
