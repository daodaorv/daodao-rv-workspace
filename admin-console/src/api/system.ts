import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type {
  SystemAccountListPayload,
  SystemAccountListQuery,
  SystemAuditLogExportPayload,
  SystemAuditLogListPayload,
  SystemAuditLogListQuery,
  SystemRoleListPayload,
  UpdateSystemAccountRolesParams,
  UpdateSystemAccountRolesResult,
  UpdateSystemAccountStatusParams,
  UpdateSystemAccountStatusResult,
  UpdateSystemRolePermissionsParams,
  UpdateSystemRolePermissionsResult,
  UserRole
} from './types'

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

export function updateSystemAccountRoles(data: UpdateSystemAccountRolesParams) {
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
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function fetchSystemRoles() {
  return request<SystemRoleListPayload>('/admin/v1/system/roles')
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
