import type { ScopedStaffAssignments } from './types/system'
import { request } from './http'

export interface JunziqianReadiness {
  connectivity: 'passed' | 'failed' | 'unchecked'
  organization: 'pending' | 'approved' | 'rejected' | 'unchecked'
  signingEnabled: false
  errorCode: string | null
  environment?: 'sandbox'
  checkedAt?: string
}

export function checkJunziqianReadiness() {
  return request<JunziqianReadiness>('/admin/v1/system/settings/contract/junziqian-check', { method: 'POST' })
}
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type { InviteSystemAccountParams, InviteSystemAccountResult, ResetSystemAccountPasswordParams, ResetSystemAccountPasswordResult, SystemAccountListPayload, SystemAccountListQuery, SystemAccountPermissionExplanationPayload, SystemAuditLogExportPayload, SystemAuditLogListPayload, SystemAuditLogListQuery, SystemSettingRecord, SystemSettingsCategory, SystemSettingsPayload, SystemTestDataActionParams, SystemTestDataClearResult, SystemTestDataSeedResult, SystemRoleListPayload, UpdateSystemSettingParams, UpdateSystemAccountRolesParams, UpdateSystemAccountRolesResult, UpdateSystemAccountStatusParams, UpdateSystemAccountStatusResult, UpdateSystemRolePermissionsParams, UpdateSystemRolePermissionsResult } from './types/system'
import type { UserRole } from './types/auth'

function appendSystemQuery(query: URLSearchParams, params?: Record<string, unknown>) {
  const input = params && typeof params === 'object' ? params : null

  if (!input) {
    return
  }

  appendOptionalStringParam(query, 'keyword', input.keyword)
  appendOptionalStringParam(query, 'userType', input.userType, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'module', input.module, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'action', input.action, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'actorId', input.actorId)
  appendOptionalStringParam(query, 'targetType', input.targetType, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'targetId', input.targetId)
  appendOptionalStringParam(query, 'from', input.from)
  appendOptionalStringParam(query, 'to', input.to)
  appendOptionalStringParam(query, 'targetUserType', input.targetUserType, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'roleCode', input.roleCode, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'businessType', input.businessType, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'businessId', input.businessId)
  appendOptionalPositiveIntegerParam(query, 'page', input.page)
  appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
}

function buildAccountQuery(params?: SystemAccountListQuery) {
  const query = new URLSearchParams()
  appendSystemQuery(query, params as Record<string, unknown> | undefined)
  return buildQueryString(query)
}

function buildAuditQuery(params?: SystemAuditLogListQuery) {
  const query = new URLSearchParams()
  appendSystemQuery(query, params as Record<string, unknown> | undefined)
  return buildQueryString(query)
}

function normalizeSystemStatus(value: unknown) {
  const status = normalizeRequiredStringParam(value, 'status')

  if (status !== 'active' && status !== 'disabled' && status !== 'frozen') {
    throw new TypeError('status must be active, disabled or frozen')
  }

  return status
}

function normalizeRoleList(value: unknown): UserRole[] {
  if (!Array.isArray(value)) {
    return []
  }

  const roles: UserRole[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item as Partial<UserRole> | null | undefined
    const code = normalizeOptionalStringParam(input?.code)
    const name = normalizeOptionalStringParam(input?.name)
    const type = normalizeOptionalStringParam(input?.type)
    const id = typeof input?.id === 'number' ? input.id : Number(input?.id)

    if (!code || !name || !type || !Number.isInteger(id) || id <= 0 || seen.has(code)) {
      continue
    }

    seen.add(code)
    roles.push({
      id,
      code,
      name,
      type: type === 'customer' ? 'customer' : 'admin'
    })
  }

  return roles
}

function normalizePermissionList(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const permissions: string[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const permission = normalizeOptionalStringParam(item)
    if (!permission || seen.has(permission)) {
      continue
    }
    seen.add(permission)
    permissions.push(permission)
  }

  return permissions
}

export function fetchSystemAccounts(params?: SystemAccountListQuery) {
  return request<SystemAccountListPayload>(`/admin/v1/system/accounts${buildAccountQuery(params)}`)
}

export function fetchSystemAccountPermissions(accountId: string) {
  return request<SystemAccountPermissionExplanationPayload>(
    `/admin/v1/system/accounts/${encodeRequiredPathParam(accountId, 'accountId')}/permissions`
  )
}

export function updateSystemAccountStatus(data: UpdateSystemAccountStatusParams) {
  const input = data as Partial<UpdateSystemAccountStatusParams> | null | undefined
  const body = {
    status: normalizeSystemStatus(input?.status),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<UpdateSystemAccountStatusResult>(
    `/admin/v1/system/accounts/${encodeRequiredPathParam(input?.accountId, 'accountId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateSystemAccountRoles(data: UpdateSystemAccountRolesParams | { accountId: string; assignments: ScopedStaffAssignments; reason: string }) {
  if (data && 'assignments' in data) return request<UpdateSystemAccountRolesResult>(`/admin/v1/system/accounts/${encodeRequiredPathParam(data.accountId, 'accountId')}/roles`, { method: 'PATCH', body: JSON.stringify({ assignments: data.assignments, reason: normalizeRequiredStringParam(data.reason, 'reason') }) })
  const input = data as Partial<UpdateSystemAccountRolesParams> | null | undefined
  const roles = normalizeRoleList(input?.roles)
  if (roles.length === 0) {
    throw new TypeError('roles are required')
  }

  return request<UpdateSystemAccountRolesResult>(
    `/admin/v1/system/accounts/${encodeRequiredPathParam(input?.accountId, 'accountId')}/roles`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        roles,
        staffScope: input?.staffScope,
        storeIds: input?.storeIds,
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function inviteSystemAccount(data: InviteSystemAccountParams | { phone: string; nickname: string; assignments: ScopedStaffAssignments; password: string; reason: string }) {
  if (data && 'assignments' in data) return request<InviteSystemAccountResult>('/admin/v1/system/account-invitations', { method: 'POST', body: JSON.stringify({ assignments: data.assignments, phone: normalizeRequiredStringParam(data.phone, 'phone'), nickname: normalizeRequiredStringParam(data.nickname, 'nickname'), password: normalizeRequiredStringParam(data.password, 'password'), reason: normalizeRequiredStringParam(data.reason, 'reason') }) })
  const input = data as Partial<InviteSystemAccountParams> | null | undefined
  const body = {
    phone: normalizeRequiredStringParam(input?.phone, 'phone'),
    nickname: normalizeRequiredStringParam(input?.nickname, 'nickname'),
    staffScope: input?.staffScope,
    storeIds: input?.storeIds,
    roleCode: normalizeRequiredStringParam(input?.roleCode, 'roleCode'),

    password: normalizeRequiredStringParam(input?.password, 'password'),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<InviteSystemAccountResult>('/admin/v1/system/account-invitations', {
    method: 'POST',
    body: JSON.stringify(body)
  })
}

export function resetSystemAccountPassword(data: ResetSystemAccountPasswordParams) {
  const input = data as Partial<ResetSystemAccountPasswordParams> | null | undefined

  return request<ResetSystemAccountPasswordResult>(
    `/admin/v1/system/accounts/${encodeRequiredPathParam(input?.accountId, 'accountId')}/password-reset`,
    {
      method: 'POST',
      body: JSON.stringify({
        password: normalizeRequiredStringParam(input?.password, 'password'),
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function fetchSystemRoles() {
  return request<SystemRoleListPayload>('/admin/v1/system/roles')
}

export function createSystemRole(data: { name: string; description: string; permissions: string[]; reason: string }) {
  return request('/admin/v1/system/roles', { method: 'POST', body: JSON.stringify(data) })
}

export function fetchSystemSettings() {
  return request<SystemSettingsPayload>('/admin/v1/system/settings')
}

export function fetchSystemSetting(category: SystemSettingsCategory) {
  return request<SystemSettingRecord>(
    `/admin/v1/system/settings/${encodeRequiredPathParam(category, 'category')}`
  )
}

export function updateSystemSetting(data: UpdateSystemSettingParams) {
  const input = data as Partial<UpdateSystemSettingParams> | null | undefined
  const category = normalizeRequiredStringParam(input?.category, 'category') as SystemSettingsCategory

  return request<SystemSettingRecord>(
    `/admin/v1/system/settings/${encodeRequiredPathParam(category, 'category')}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        config: input?.config && typeof input.config === 'object' ? input.config : {},
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function saveWechatConnection(input: {
  enabled: boolean
  appId: string
  appSecret: string
  mchId: string
  apiV3Key: string
  callbackOrigin: string
  publicKeyId: string
  merchantCert?: File | null
  merchantKey?: File | null
  wechatPublicKey?: File | null
  reason: string
}) {
  const form = new FormData()
  for (const name of ['appId', 'appSecret', 'mchId', 'apiV3Key', 'callbackOrigin', 'publicKeyId', 'reason'] as const) {
    form.append(name, input[name].trim())
  }
  form.append('enabled', String(input.enabled))
  for (const name of ['merchantCert', 'merchantKey', 'wechatPublicKey'] as const) {
    const file = input[name]
    if (file) {
      if (!file.name.toLowerCase().endsWith('.pem')) throw new TypeError('请选择 PEM 文件')
      form.append(name, file)
    }
  }
  return request('/admin/v1/system/settings/wechat/connection', { method: 'POST', body: form })
}

export function checkWechatConnection() {
  return request<{ available: boolean; checkedAt: string; message?: string }>('/admin/v1/system/settings/wechat/connection/check', { method: 'POST' })
}

export function checkAlipayConnection() {
  return request<{ available: boolean; checkedAt: string; message?: string }>('/admin/v1/system/settings/alipay/connection/check', { method: 'POST' })
}

export function fetchMapClientConfig() {
  return request<{ keys: Array<{ id: string; key: string }> }>('/admin/v1/system/settings/map/client-config')
}

export function fetchMapKeyHealth() {
  return request<import('./types/system').MapKeyHealthPayload>('/admin/v1/system/settings/map/health')
}

export function reportMapClientFailure(keyId: string, errorType: 'network' | 'invalid' | 'permission' | 'rate_limit' | 'upstream' = 'network') {
  return request('/admin/v1/system/settings/map/client-failure', {
    method: 'POST',
    body: JSON.stringify({ keyId, errorType })
  })
}

export function reportMapClientSuccess(keyId: string) {
  return request('/admin/v1/system/settings/map/client-success', {
    method: 'POST',
    body: JSON.stringify({ keyId })
  })
}

export function seedSystemTestData(data: SystemTestDataActionParams) {
  const input = data as Partial<SystemTestDataActionParams> | null | undefined

  return request<SystemTestDataSeedResult>('/admin/v1/system/test-data/seed', {
    method: 'POST',
    body: JSON.stringify({
      reason: normalizeRequiredStringParam(input?.reason, 'reason')
    })
  })
}

export function clearSystemTestData(data: SystemTestDataActionParams) {
  const input = data as Partial<SystemTestDataActionParams> | null | undefined

  return request<SystemTestDataClearResult>('/admin/v1/system/test-data/clear', {
    method: 'POST',
    body: JSON.stringify({
      reason: normalizeRequiredStringParam(input?.reason, 'reason')
    })
  })
}

export function updateSystemRolePermissions(data: UpdateSystemRolePermissionsParams) {
  const input = data as Partial<UpdateSystemRolePermissionsParams> | null | undefined
  const permissions = normalizePermissionList(input?.permissions)
  if (permissions.length === 0) {
    throw new TypeError('permissions are required')
  }

  return request<UpdateSystemRolePermissionsResult>(
    `/admin/v1/system/roles/${encodeRequiredPathParam(input?.roleCode, 'roleCode')}/permissions`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        permissions,
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function fetchSystemAuditLogs(params?: SystemAuditLogListQuery) {
  return request<SystemAuditLogListPayload>(`/admin/v1/system/audit-logs${buildAuditQuery(params)}`)
}

export function exportSystemAuditLogs(params?: SystemAuditLogListQuery) {
  return request<SystemAuditLogExportPayload>(`/admin/v1/system/audit-logs/export${buildAuditQuery(params)}`)
}
