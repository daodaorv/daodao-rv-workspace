import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 0,
      message: 'success',
      data
    })
  } as Response
}

describe('admin system api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-system' }))
  })

  it('requests system accounts with sanitized query params', async () => {
    const { fetchSystemAccounts } = await import('@/api/system')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        accounts: [],
        pagination: { current: 2, pageSize: 10, total: 0, pages: 0 }
      })
    )

    await fetchSystemAccounts({
      keyword: ' 139 ',
      userType: ' pc_admin ',
      status: ' all ',
      page: '2',
      pageSize: 10,
      ignored: 'drop'
    } as any)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/accounts?keyword=139&userType=pc_admin&page=2&pageSize=10'
    )
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer token-system')
  })

  it('requests account permission explanation with encoded account id', async () => {
    const { fetchSystemAccountPermissions } = await import('@/api/system')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        account: { id: 'account/1', roles: [] },
        roles: [],
        permissions: [],
        permissionCatalog: [],
        menuVisibility: [],
        dataScope: { type: 'platform' },
        highRiskMissingPermissions: []
      })
    )

    await fetchSystemAccountPermissions(' account/1 ')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/accounts/account%2F1/permissions'
    )
  })

  it('updates account status and roles with sanitized request bodies', async () => {
    const { updateSystemAccountRoles, updateSystemAccountStatus } = await import('@/api/system')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'account/1', status: 'disabled' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'account/1', roles: [] }))

    await updateSystemAccountStatus({
      accountId: ' account/1 ',
      status: ' disabled ',
      reason: ' risk review '
    } as any)
    await updateSystemAccountRoles({
      accountId: ' account/1 ',
      roles: [
        { id: '2', code: ' pc_admin ', name: ' PC管理员 ', type: ' admin ' },
        { id: 0, code: ' ', name: ' empty ', type: 'admin' }
      ],
      reason: ' role binding '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/accounts/account%2F1/status'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ status: 'disabled', reason: 'risk review' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/accounts/account%2F1/roles'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        roles: [{ id: 2, code: 'pc_admin', name: 'PC管理员', type: 'admin' }],
        reason: 'role binding'
      })
    )
  })

  it('requests roles, role permissions, audit logs, and audit exports', async () => {
    const {
      exportSystemAuditLogs,
      fetchSystemAuditLogs,
      fetchSystemRoles,
      updateSystemRolePermissions
    } = await import('@/api/system')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ roles: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ code: 'pc_admin', permissions: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ logs: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ rows: [], csvText: '', summary: { total: 0 } }))

    await fetchSystemRoles()
    await updateSystemRolePermissions({
      roleCode: ' pc_admin ',
      permissions: [' dashboard.view ', '', 'system.audit.view', 'dashboard.view'],
      reason: ' update permissions '
    })
    await fetchSystemAuditLogs({
      module: ' fulfillment ',
      action: ' fulfillment.task.status.update ',
      actorId: ' actor/1 ',
      targetType: ' fulfillment_task ',
      page: 1,
      pageSize: '20'
    } as any)
    await exportSystemAuditLogs({
      module: ' fulfillment ',
      action: ' fulfillment.task.status.update ',
      targetType: ' all ',
      targetId: ' task/1 ',
      from: ' 2026-05-01 ',
      to: ' 2026-05-06 ',
      page: 2,
      pageSize: 100
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/roles')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/roles/pc_admin/permissions'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        permissions: ['dashboard.view', 'system.audit.view'],
        reason: 'update permissions'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/audit-logs?module=fulfillment&action=fulfillment.task.status.update&actorId=actor%2F1&targetType=fulfillment_task&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/audit-logs/export?module=fulfillment&action=fulfillment.task.status.update&targetId=task%2F1&from=2026-05-01&to=2026-05-06&page=2&pageSize=100'
    )
  })

  it('requests and reviews staff account applications with sanitized params', async () => {
    const {
      fetchSystemAccountApplications,
      reviewSystemAccountApplication
    } = await import('@/api/system')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ applications: [], pagination: { current: 2, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'application/1', status: 'approved' }))

    await fetchSystemAccountApplications({
      status: ' pending ',
      targetUserType: ' mobile_admin ',
      roleCode: ' mobile_admin ',
      keyword: ' 138 ',
      page: '2',
      pageSize: 10
    } as any)
    await reviewSystemAccountApplication({
      applicationId: ' application/1 ',
      action: ' approve ',
      remark: ' allow ops access '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/account-applications?keyword=138&status=pending&targetUserType=mobile_admin&roleCode=mobile_admin&page=2&pageSize=10'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/account-applications/application%2F1/review'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: 'allow ops access'
      })
    )
  })

  it('requests and updates system settings with explicit category routes', async () => {
    const { fetchSystemSetting, fetchSystemSettings, updateSystemSetting } = await import('@/api/system')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          settings: [
            {
              category: 'store_fee',
              label: '门店费用',
              description: '全国统一门店费用配置',
              sensitiveFields: [],
              config: {
                enabled: true,
                serviceFeeRules: [
                  {
                    code: 'basic_service',
                    name: '基础服务费',
                    amount: 99,
                    unit: 'per_order',
                    enabled: true,
                    description: '覆盖取还车交付'
                  }
                ],
                crossStoreReturnRules: {
                  enabled: true,
                  pricingMode: 'fixed',
                  baseFee: 180,
                  perKmFee: 0,
                  freeDistanceKm: 20,
                  description: '全国统一异地还车费用'
                },
                description: '全国统一门店增值费用'
              }
            }
          ]
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          category: 'store_fee',
          label: '门店费用',
          description: '全国统一门店费用配置',
          sensitiveFields: [],
          config: {
            enabled: true,
            serviceFeeRules: [],
            crossStoreReturnRules: {
              enabled: false,
              pricingMode: 'fixed',
              baseFee: 0,
              perKmFee: 0,
              freeDistanceKm: 0,
              description: ''
            },
            description: ''
          }
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          category: 'notification',
          config: {
            enabled: true
          }
        })
      )

    await fetchSystemSettings()
    await fetchSystemSetting('store_fee')
    await updateSystemSetting({
      category: 'telematics',
      config: {
        enabled: true,
        provider: 'iot_vendor',
        apiBaseUrl: 'https://iot.daodao.example/api',
        apiAccessKey: 'iot-ak',
        apiAccessSecret: 'iot-sk',
        eventCallbackUrl: 'https://api.daodao.example/api/admin/v1/telematics/events',
        eventCallbackSecret: 'callback-secret',
        gpsTrackingEnabled: true,
        geoFenceEnabled: true,
        mileageSyncEnabled: true,
        batteryAlertEnabled: true,
        collisionAlertEnabled: true,
        towAlertEnabled: true,
        abnormalMovementAlertEnabled: true
      } as any,
      reason: ' sync telematics settings '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/settings')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/settings/store_fee')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/settings/telematics')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PUT')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        config: {
          enabled: true,
          provider: 'iot_vendor',
          apiBaseUrl: 'https://iot.daodao.example/api',
          apiAccessKey: 'iot-ak',
          apiAccessSecret: 'iot-sk',
          eventCallbackUrl: 'https://api.daodao.example/api/admin/v1/telematics/events',
          eventCallbackSecret: 'callback-secret',
          gpsTrackingEnabled: true,
          geoFenceEnabled: true,
          mileageSyncEnabled: true,
          batteryAlertEnabled: true,
          collisionAlertEnabled: true,
          towAlertEnabled: true,
          abnormalMovementAlertEnabled: true
        },
        reason: 'sync telematics settings'
      })
    )
  })

  it('runs system test data seed and clear actions with sanitized reasons', async () => {
    const { clearSystemTestData, seedSystemTestData } = await import('@/api/system')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          status: 'seeded',
          summary: {
            orders: 12,
            payments: 4,
            fulfillmentTasks: 3,
            accounts: 10,
            domainsReady: 15,
            domainsTotal: 15,
            totalRecords: 160,
            domains: [
              {
                key: 'rentalOrders',
                label: '租赁订单',
                total: 12,
                ready: true,
                checks: {
                  orders: 12
                }
              },
              {
                key: 'enterpriseBookings',
                label: '企业团建',
                total: 5,
                ready: true,
                checks: {
                  enterpriseBookings: 3,
                  enterpriseApprovedBookings: 1,
                  enterpriseBlockedReadiness: 1
                }
              },
              {
                key: 'telematics',
                label: '车联网准备度',
                total: 4,
                ready: true,
                checks: {
                  telematicsSettings: 1,
                  telematicsConfiguredVehicles: 1,
                  telematicsBoundVehicles: 1,
                  telematicsEventSamples: 1
                }
              }
            ]
          }
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          status: 'cleared',
          summary: { totalDeleted: 88, modelCounts: { Order: 12 } }
        })
      )

    await seedSystemTestData({ reason: ' add test data ' })
    await clearSystemTestData({ reason: ' clear test data ' })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/test-data/seed')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ reason: 'add test data' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/test-data/clear')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ reason: 'clear test data' }))
  })

  it('rejects malformed system action params before request', async () => {
    const { reviewSystemAccountApplication, updateSystemAccountStatus, updateSystemRolePermissions } = await import('@/api/system')

    await expect(
      Promise.resolve().then(() =>
        updateSystemAccountStatus({
          accountId: ' ',
          status: 'active',
          reason: 'x'
        } as any)
      )
    ).rejects.toThrow('accountId is required')

    await expect(
      Promise.resolve().then(() =>
        updateSystemRolePermissions({
          roleCode: '',
          permissions: ['dashboard.view']
        } as any)
      )
    ).rejects.toThrow('roleCode is required')

    await expect(
      Promise.resolve().then(() =>
        reviewSystemAccountApplication({
          applicationId: 'application-1',
          action: 'hold',
          remark: 'x'
        } as any)
      )
    ).rejects.toThrow('action must be approve or reject')

    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('requests approval flows, invitations, password reset, and bulk review with sanitized bodies', async () => {
    const {
      bulkReviewSystemAccountApplications,
      createSystemApprovalFlowInstance,
      fetchSystemApprovalFlows,
      fetchSystemApprovalFlowInstances,
      inviteSystemAccount,
      resetSystemAccountPassword,
      reviewSystemApprovalFlowInstanceNode,
      updateSystemApprovalFlow
    } = await import('@/api/system')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ flows: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ roleCode: 'store_operator', steps: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ instances: [], pagination: { current: 1, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'instance-1', status: 'pending', nodes: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'instance-1', status: 'approved', nodes: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ account: { id: 'account-1' }, issuedPassword: 'IssuePass9!' }))
      .mockResolvedValueOnce(createSuccessPayload({ accountId: 'account-1', issuedPassword: 'ResetPass9!' }))
      .mockResolvedValueOnce(createSuccessPayload({ reviewed: [], failed: [] }))

    await fetchSystemApprovalFlows()
    await updateSystemApprovalFlow({
      roleCode: ' store_operator ',
      enabled: true,
      consensusType: ' quorum ',
      slaHours: '48',
      escalationRoleCode: ' pc_admin ',
      steps: [
        {
          stepCode: ' store_binding_review ',
          stepName: ' 门店绑定复核 ',
          approverRoleCodes: [' pc_admin ', ' finance_admin '],
          requiredApprovals: '2',
          consensusType: ' quorum ',
          slaHours: '12',
          required: true
        },
        { stepCode: ' ', stepName: '空', approverRoleCode: 'pc_admin', required: true }
      ],
      reason: ' 双节点复核 '
    } as any)
    await fetchSystemApprovalFlowInstances(' store_operator ', { status: ' pending ', businessType: ' staff_account ', page: 1, pageSize: 10 } as any)
    await createSystemApprovalFlowInstance({
      roleCode: ' store_operator ',
      businessType: ' staff_account ',
      businessId: ' app-1 ',
      reason: ' 创建实例 ',
      metadata: { source: 'system_accounts_page' }
    } as any)
    await reviewSystemApprovalFlowInstanceNode({
      instanceId: ' instance-1 ',
      nodeId: ' node-1 ',
      action: ' approve ',
      remark: ' 同意 '
    } as any)
    await inviteSystemAccount({
      phone: ' 13855550103 ',
      nickname: ' 门店运营 ',
      targetUserType: ' pc_admin ',
      roleCode: ' store_operator ',
      storeId: ' store_hz_001 ',
      password: ' IssuePass9! ',
      reason: ' 邀请门店运营 '
    } as any)
    await resetSystemAccountPassword({
      accountId: ' account/1 ',
      password: ' ResetPass9! ',
      reason: ' 重置密码 '
    } as any)
    await bulkReviewSystemAccountApplications({
      applicationIds: [' app/1 ', ' ', ' app/2 ', 'app/1'],
      action: ' approve ',
      remark: ' 批量通过 '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/approval-flows')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/approval-flows/store_operator'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PUT')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        enabled: true,
        consensusType: 'quorum',
        slaHours: 48,
        escalationRoleCode: 'pc_admin',
        steps: [
          {
            stepCode: 'store_binding_review',
            stepName: '门店绑定复核',
            approverRoleCode: 'pc_admin',
            approverRoleCodes: ['pc_admin', 'finance_admin'],
            required: true,
            requiredApprovals: 2,
            consensusType: 'quorum',
            slaHours: 12,
            sequence: 1
          }
        ],
        reason: '双节点复核'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/approval-flows/store_operator/instances?status=pending&businessType=staff_account&page=1&pageSize=10'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/approval-flows/store_operator/instances'
    )
    expect(fetchMock.mock.calls[3]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(
      JSON.stringify({ businessType: 'staff_account', businessId: 'app-1', reason: '创建实例', metadata: { source: 'system_accounts_page' } })
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/approval-flows/instances/instance-1/nodes/node-1/approvals'
    )
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(JSON.stringify({ action: 'approve', remark: '同意' }))
    expect(fetchMock.mock.calls[5]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/system/account-invitations')
    expect(fetchMock.mock.calls[5]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[5]?.[1]?.body).toBe(
      JSON.stringify({
        phone: '13855550103',
        nickname: '门店运营',
        targetUserType: 'pc_admin',
        roleCode: 'store_operator',
        storeId: 'store_hz_001',
        password: 'IssuePass9!',
        reason: '邀请门店运营'
      })
    )
    expect(fetchMock.mock.calls[6]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/accounts/account%2F1/password-reset'
    )
    expect(fetchMock.mock.calls[6]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[6]?.[1]?.body).toBe(JSON.stringify({ password: 'ResetPass9!', reason: '重置密码' }))
    expect(fetchMock.mock.calls[7]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/account-applications/bulk-review'
    )
    expect(fetchMock.mock.calls[7]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[7]?.[1]?.body).toBe(
      JSON.stringify({ applicationIds: ['app/1', 'app/2'], action: 'approve', remark: '批量通过' })
    )
  })
})
