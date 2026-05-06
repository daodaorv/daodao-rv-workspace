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
      module: ' system ',
      action: ' system.account.status.update ',
      actorId: ' actor/1 ',
      targetType: ' account ',
      page: 1,
      pageSize: '20'
    } as any)
    await exportSystemAuditLogs({
      module: ' system ',
      action: ' system.account.status.update ',
      targetType: ' all ',
      targetId: ' account/1 ',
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
      'http://127.0.0.1:3001/api/admin/v1/system/audit-logs?module=system&action=system.account.status.update&actorId=actor%2F1&targetType=account&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/system/audit-logs/export?module=system&action=system.account.status.update&targetId=account%2F1&from=2026-05-01&to=2026-05-06&page=2&pageSize=100'
    )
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
