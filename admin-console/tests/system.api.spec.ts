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
  it('sends explicit scoped roles without legacy role/store fields for invite and edit', async () => {
    const { inviteSystemAccount, updateSystemAccountRoles } = await import('@/api/system')
    fetchMock.mockResolvedValue(createSuccessPayload({}))
    const assignments = { headquartersRoleCodes: ['headquarters_service'], stores: [{ storeId: 'a', roleCodes: ['field', 'store_finance'] }, { storeId: 'b', roleCodes: ['custom_content'] }] }
    const invite = { phone: '13800000000', nickname: '员工', assignments, password: 'Initial123!', reason: '入职' }
    await inviteSystemAccount(invite)
    await updateSystemAccountRoles({ accountId: 'worker', assignments, reason: '换岗' })
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([invite, { assignments, reason: '换岗' }])
  })
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-system' }))
  })

  it('saves the complete WeChat connection with PEM files in one multipart request', async () => {
    const { saveWechatConnection } = await import('@/api/system')
    fetchMock.mockResolvedValue(createSuccessPayload({ enabled: true }))
    const certificate = new File(['certificate'], 'apiclient_cert.pem')
    const privateKey = new File(['private key'], 'apiclient_key.pem')
    const publicKey = new File(['public key'], 'pub_key.pem')

    await saveWechatConnection({
      enabled: true, appId: 'wx123', appSecret: '[REDACTED]', mchId: '12345678',
      apiV3Key: '[REDACTED]', callbackOrigin: 'https://example.com',
      publicKeyId: 'PUB_KEY_ID_123', merchantCert: certificate, merchantKey: privateKey,
      wechatPublicKey: publicKey, reason: '更新微信支付资料'
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://127.0.0.1:3201/api/admin/v1/system/settings/wechat/connection')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBeInstanceOf(FormData)
    expect(new Headers(init?.headers).has('content-type')).toBe(false)
    const form = init?.body as FormData
    expect(form.get('appSecret')).toBe('[REDACTED]')
    expect(form.get('apiV3Key')).toBe('[REDACTED]')
    expect(form.get('merchantCert')).toBe(certificate)
    expect(form.get('merchantKey')).toBe(privateKey)
    expect(form.get('wechatPublicKey')).toBe(publicKey)
    expect(form.get('publicKeyId')).toBe('PUB_KEY_ID_123')
  })

  it('checks the saved WeChat connection without creating a payment', async () => {
    const { checkWechatConnection } = await import('@/api/system')
    fetchMock.mockResolvedValueOnce(createSuccessPayload({ available: true, checkedAt: '2026-11-07T00:00:00.000Z' }))
    expect(await checkWechatConnection()).toEqual({ available: true, checkedAt: '2026-11-07T00:00:00.000Z' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/settings/wechat/connection/check')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
  })

  it('checks saved Alipay settings without sending credentials and preserves the diagnostic', async () => {
    const { checkAlipayConnection } = await import('@/api/system')
    const result = { available: false, checkedAt: '2026-12-07T00:00:00Z', message: '请核对支付宝公钥' }
    fetchMock.mockResolvedValueOnce(createSuccessPayload(result))
    expect(await checkAlipayConnection()).toEqual(result)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://127.0.0.1:3201/api/admin/v1/system/settings/alipay/connection/check')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBeUndefined()
  })

  it('reads the map key pool and reports a browser map failure', async () => {
    const { fetchMapClientConfig, fetchMapKeyHealth, reportMapClientFailure } = await import('@/api/system')
    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ keys: [{ id: 'map-1', key: 'browser-key' }] }))
      .mockResolvedValueOnce(createSuccessPayload({ keys: [], availableCount: 0 }))
      .mockResolvedValueOnce(createSuccessPayload({ accepted: true }))

    expect(await fetchMapClientConfig()).toEqual({ keys: [{ id: 'map-1', key: 'browser-key' }] })
    expect(await fetchMapKeyHealth()).toEqual({ keys: [], availableCount: 0 })
    await reportMapClientFailure('map-1', 'network')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/settings/map/client-failure')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ keyId: 'map-1', errorType: 'network' }))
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
      'http://127.0.0.1:3201/api/admin/v1/system/accounts?keyword=139&userType=pc_admin&page=2&pageSize=10'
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
      'http://127.0.0.1:3201/api/admin/v1/system/accounts/account%2F1/permissions'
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
      'http://127.0.0.1:3201/api/admin/v1/system/accounts/account%2F1/status'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ status: 'disabled', reason: 'risk review' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/system/accounts/account%2F1/roles'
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

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/roles')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/system/roles/pc_admin/permissions'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        permissions: ['dashboard.view', 'system.audit.view'],
        reason: 'update permissions'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/system/audit-logs?module=fulfillment&action=fulfillment.task.status.update&actorId=actor%2F1&targetType=fulfillment_task&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/system/audit-logs/export?module=fulfillment&action=fulfillment.task.status.update&targetId=task%2F1&from=2026-05-01&to=2026-05-06&page=2&pageSize=100'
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
              config: { perKmFeeCents: 300 }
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
          config: { perKmFeeCents: 300 }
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

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/settings')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/settings/store_fee')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/settings/telematics')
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
            domainsReady: 16,
            domainsTotal: 16,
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

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/test-data/seed')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ reason: 'add test data' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/system/test-data/clear')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ reason: 'clear test data' }))
  })

  it('rejects malformed system action params before request', async () => {
    const { updateSystemAccountStatus, updateSystemRolePermissions } = await import('@/api/system')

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

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
