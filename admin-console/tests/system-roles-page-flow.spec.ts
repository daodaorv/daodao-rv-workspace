import { describe, expect, it } from 'vitest'
import {
  normalizePermissionCatalog,
  buildSystemRolePermissionUpdatePlan,
  normalizeSystemRoleListPayload
} from '@/modules/system/system-roles-page-logic'

describe('system roles page flow', () => {
  it('normalizes roles and permissions', () => {
    expect(
      normalizeSystemRoleListPayload({
        permissionCatalog: [
          {
            actionCode: ' system.roles.manage ',
            moduleCode: ' system ',
            label: ' 角色权限 ',
            dataScopeType: ' platform ',
            riskLevel: ' high ',
            requiresSecondConfirm: true
          }
        ],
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
    ).toMatchObject({
      permissionCatalog: [
        {
          actionCode: 'system.roles.manage',
          moduleCode: 'system',
          label: '角色权限',
          dataScopeType: 'platform',
          riskLevel: 'high',
          requiresSecondConfirm: true
        }
      ],
      roles: [
        {
          id: 2,
          code: 'pc_admin',
          name: 'PC管理员',
          type: 'admin',
          description: 'platform owner',
          permissions: ['dashboard.view', 'system.audit.view'],
          updatedAt: '2026-05-05T00:00:00.000Z'
        }
      ]
    })
  })

  it('deduplicates permission catalog action codes', () => {
    expect(
      normalizePermissionCatalog([
        { actionCode: ' orders.view ', moduleCode: ' orders ', label: ' 订单 ', dataScopeType: ' store_or_above ' },
        { actionCode: 'orders.view', moduleCode: 'duplicate', label: '重复' },
        { actionCode: '', moduleCode: 'empty', label: 'empty' }
      ])
    ).toEqual([
      {
        actionCode: 'orders.view',
        moduleCode: 'orders',
        label: '订单',
        dataScopeType: 'store_or_above',
        riskLevel: 'normal',
        requiresSecondConfirm: false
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
    }).roles[0]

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
        permissions: [' system.settings.manage ', '', 'dashboard.view', 'system.settings.manage'],
        reason: ' sync permissions '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        roleCode: 'pc_admin',
        permissions: ['system.settings.manage', 'dashboard.view'],
        reason: 'sync permissions'
      }
    })
  })
})
