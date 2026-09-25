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
  normalizeOptionalPositiveIntegerParam,
  normalizeOptionalStringParam,
  normalizeReviewActionParam,
  normalizeRequiredStringParam
} from './params'
import type {
  BulkReviewSystemAccountApplicationsParams,
  BulkReviewSystemAccountApplicationsResult,
  CreateSystemApprovalFlowInstanceParams,
  InviteSystemAccountParams,
  InviteSystemAccountResult,
  ReviewSystemApprovalFlowInstanceNodeParams,
  ReviewSystemAccountApplicationParams,
  ReviewSystemAccountApplicationResult,
  ResetSystemAccountPasswordParams,
  ResetSystemAccountPasswordResult,
  SystemAccountApplicationListPayload,
  SystemAccountApplicationListQuery,
  SystemAccountListPayload,
  SystemAccountListQuery,
  SystemAccountPermissionExplanationPayload,
  SystemApprovalConsensusType,
  SystemApprovalFlowInstanceListPayload,
  SystemApprovalFlowInstanceListQuery,
  SystemApprovalFlowInstanceRecord,
  SystemApprovalFlowListPayload,
  SystemApprovalFlowStep,
  SystemAuditLogExportPayload,
  SystemAuditLogListPayload,
  SystemAuditLogListQuery,
  SystemSettingRecord,
  SystemSettingsCategory,
  SystemSettingsPayload,
  SystemTestDataActionParams,
  SystemTestDataClearResult,
  SystemTestDataSeedResult,
  SystemRoleListPayload,
  UpdateSystemSettingParams,
  UpdateSystemApprovalFlowParams,
  UpdateSystemApprovalFlowResult,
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

function buildAccountApplicationQuery(params?: SystemAccountApplicationListQuery) {
  const query = new URLSearchParams()
  appendSystemQuery(query, params as Record<string, unknown> | undefined)
  return buildQueryString(query)
}

function buildApprovalFlowInstanceQuery(params?: SystemApprovalFlowInstanceListQuery) {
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

function normalizeConsensusType(value: unknown): SystemApprovalConsensusType {
  const normalized = normalizeOptionalStringParam(value)
  return normalized === 'any' || normalized === 'quorum' ? normalized : 'all'
}

function normalizeStringList(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const items: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const normalized = normalizeOptionalStringParam(item)
    if (!normalized || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    items.push(normalized)
  }
  return items
}

function normalizeApprovalFlowSteps(value: unknown): SystemApprovalFlowStep[] {
  if (!Array.isArray(value)) {
    return []
  }

  const steps: SystemApprovalFlowStep[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item as Partial<SystemApprovalFlowStep> | null | undefined
    const stepCode = normalizeOptionalStringParam(input?.stepCode)
    const stepName = normalizeOptionalStringParam(input?.stepName)
    const approverRoleCodes = normalizeStringList([input?.approverRoleCode, ...(input?.approverRoleCodes ?? [])])

    if (!stepCode || !stepName || approverRoleCodes.length === 0 || seen.has(stepCode)) {
      continue
    }

    const consensusType = normalizeConsensusType(input?.consensusType)
    const requiredApprovals = normalizeOptionalPositiveIntegerParam(input?.requiredApprovals)
      ?? (consensusType === 'all' ? approverRoleCodes.length : 1)

    seen.add(stepCode)
    steps.push({
      stepCode,
      stepName,
      approverRoleCode: approverRoleCodes[0],
      approverRoleCodes,
      required: input?.required !== false,
      requiredApprovals,
      consensusType,
      slaHours: normalizeOptionalPositiveIntegerParam(input?.slaHours) ?? null,
      sequence: normalizeOptionalPositiveIntegerParam(input?.sequence) ?? steps.length + 1
    })
  }

  return steps.sort((left, right) => (left.sequence ?? 0) - (right.sequence ?? 0))
}

function normalizeApplicationIds(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const ids: string[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const id = normalizeOptionalStringParam(item)
    if (!id || seen.has(id)) {
      continue
    }
    seen.add(id)
    ids.push(id)
  }

  return ids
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

export function fetchSystemAccountApplications(params?: SystemAccountApplicationListQuery) {
  return request<SystemAccountApplicationListPayload>(
    `/admin/v1/system/account-applications${buildAccountApplicationQuery(params)}`
  )
}

export function reviewSystemAccountApplication(data: ReviewSystemAccountApplicationParams) {
  const input = data as Partial<ReviewSystemAccountApplicationParams> | null | undefined
  const action = normalizeReviewActionParam(input?.action)

  return request<ReviewSystemAccountApplicationResult>(
    `/admin/v1/system/account-applications/${encodeRequiredPathParam(input?.applicationId, 'applicationId')}/review`,
    {
      method: 'POST',
      body: JSON.stringify({
        action,
        remark: normalizeRequiredStringParam(input?.remark, 'remark')
      })
    }
  )
}

export function fetchSystemApprovalFlows() {
  return request<SystemApprovalFlowListPayload>('/admin/v1/system/approval-flows')
}

export function updateSystemApprovalFlow(data: UpdateSystemApprovalFlowParams) {
  const input = data as Partial<UpdateSystemApprovalFlowParams> | null | undefined
  const steps = normalizeApprovalFlowSteps(input?.steps)
  if (steps.length === 0) {
    throw new TypeError('steps are required')
  }

  return request<UpdateSystemApprovalFlowResult>(
    `/admin/v1/system/approval-flows/${encodeRequiredPathParam(input?.roleCode, 'roleCode')}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        enabled: input?.enabled !== false,
        consensusType: normalizeConsensusType(input?.consensusType),
        slaHours: normalizeOptionalPositiveIntegerParam(input?.slaHours) ?? null,
        escalationRoleCode: normalizeOptionalStringParam(input?.escalationRoleCode) ?? null,
        steps,
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function fetchSystemApprovalFlowInstances(roleCode: string, params?: SystemApprovalFlowInstanceListQuery) {
  return request<SystemApprovalFlowInstanceListPayload>(
    `/admin/v1/system/approval-flows/${encodeRequiredPathParam(roleCode, 'roleCode')}/instances${buildApprovalFlowInstanceQuery(params)}`
  )
}

export function createSystemApprovalFlowInstance(data: CreateSystemApprovalFlowInstanceParams) {
  const input = data as Partial<CreateSystemApprovalFlowInstanceParams> | null | undefined
  return request<SystemApprovalFlowInstanceRecord>(
    `/admin/v1/system/approval-flows/${encodeRequiredPathParam(input?.roleCode, 'roleCode')}/instances`,
    {
      method: 'POST',
      body: JSON.stringify({
        businessType: normalizeRequiredStringParam(input?.businessType, 'businessType'),
        businessId: normalizeRequiredStringParam(input?.businessId, 'businessId'),
        reason: normalizeRequiredStringParam(input?.reason, 'reason'),
        metadata: input?.metadata && typeof input.metadata === 'object' ? input.metadata : undefined
      })
    }
  )
}

export function reviewSystemApprovalFlowInstanceNode(data: ReviewSystemApprovalFlowInstanceNodeParams) {
  const input = data as Partial<ReviewSystemApprovalFlowInstanceNodeParams> | null | undefined
  return request<SystemApprovalFlowInstanceRecord>(
    `/admin/v1/system/approval-flows/instances/${encodeRequiredPathParam(input?.instanceId, 'instanceId')}/nodes/${encodeRequiredPathParam(input?.nodeId, 'nodeId')}/approvals`,
    {
      method: 'POST',
      body: JSON.stringify({
        action: normalizeReviewActionParam(input?.action),
        remark: normalizeRequiredStringParam(input?.remark, 'remark')
      })
    }
  )
}

export function inviteSystemAccount(data: InviteSystemAccountParams) {
  const input = data as Partial<InviteSystemAccountParams> | null | undefined
  const body = {
    phone: normalizeRequiredStringParam(input?.phone, 'phone'),
    nickname: normalizeRequiredStringParam(input?.nickname, 'nickname'),
    targetUserType: normalizeRequiredStringParam(input?.targetUserType, 'targetUserType'),
    roleCode: normalizeRequiredStringParam(input?.roleCode, 'roleCode'),
    storeId: normalizeOptionalStringParam(input?.storeId),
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

export function bulkReviewSystemAccountApplications(data: BulkReviewSystemAccountApplicationsParams) {
  const input = data as Partial<BulkReviewSystemAccountApplicationsParams> | null | undefined
  const applicationIds = normalizeApplicationIds(input?.applicationIds)
  if (applicationIds.length === 0) {
    throw new TypeError('applicationIds are required')
  }

  return request<BulkReviewSystemAccountApplicationsResult>('/admin/v1/system/account-applications/bulk-review', {
    method: 'POST',
    body: JSON.stringify({
      applicationIds,
      action: normalizeReviewActionParam(input?.action),
      remark: normalizeRequiredStringParam(input?.remark, 'remark')
    })
  })
}
export function fetchSystemRoles() {
  return request<SystemRoleListPayload>('/admin/v1/system/roles')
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

export function fetchMapClientConfig() {
  return request<{ provider: 'amap' | 'tencent'; javascriptApiKey: string }>('/admin/v1/system/settings/map/client-config')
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
