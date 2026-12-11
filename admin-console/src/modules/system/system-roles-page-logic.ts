import type { SystemPermissionCatalogItem, SystemRoleListPayload, SystemRoleRecord } from '@/api/types/system'

export type SystemRolePermissionPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_role' | 'missing_permissions' | 'missing_reason' }
  | { status: 'ready'; payload: { roleCode: string; permissions: string[]; reason: string } }

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function numberValue(value: unknown, fallback = 0) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function normalizePermissionList(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const permissions: string[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const permission = text(item)
    if (!permission || seen.has(permission)) {
      continue
    }
    seen.add(permission)
    permissions.push(permission)
  }

  return permissions
}

export function normalizePermissionCatalog(value: unknown): SystemPermissionCatalogItem[] {
  if (!Array.isArray(value)) {
    return []
  }

  const catalog: SystemPermissionCatalogItem[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item && typeof item === 'object' ? item as Partial<SystemPermissionCatalogItem> : {}
    const actionCode = text(input.actionCode)
    if (!actionCode || seen.has(actionCode)) {
      continue
    }

    seen.add(actionCode)
    catalog.push({
      actionCode,
      moduleCode: text(input.moduleCode),
      label: text(input.label),
      dataScopeType: text(input.dataScopeType),
      riskLevel: text(input.riskLevel) === 'high' ? 'high' : 'normal',
      requiresSecondConfirm: input.requiresSecondConfirm === true
    })
  }

  return catalog
}

export function normalizeSystemRoleListPayload(payload: unknown) {
  const inputPayload = payload && typeof payload === 'object' ? payload as Partial<SystemRoleListPayload> : {}
  const roles = Array.isArray(inputPayload.roles) ? inputPayload.roles : []

  return {
    roles: roles.map((role) => {
      const input = role as Partial<SystemRoleRecord>
      return {
        id: numberValue(input.id),
        code: text(input.code),
        name: text(input.name),
        type: text(input.type) === 'customer' ? 'customer' as const : 'admin' as const,
        ...(Array.isArray(input.assignmentScopes) ? { assignmentScopes: input.assignmentScopes.filter(scope => scope === 'headquarters' || scope === 'store') } : {}),
        description: text(input.description),
        permissions: normalizePermissionList(input.permissions),
        updatedAt: text(input.updatedAt)
      }
    }).filter((role) => role.id > 0 && role.code),
    permissionCatalog: normalizePermissionCatalog(inputPayload.permissionCatalog)
  }
}

export function buildSystemRolePermissionUpdatePlan(input: {
  activeRoleCode: string
  role?: Pick<SystemRoleRecord, 'code'> | null
  permissions: unknown
  reason: string
}): SystemRolePermissionPlan {
  const roleCode = text(input.role?.code)
  const permissions = normalizePermissionList(input.permissions)
  const reason = text(input.reason)

  if (text(input.activeRoleCode)) {
    return { status: 'busy' }
  }
  if (!roleCode) {
    return { status: 'invalid', reason: 'missing_role' }
  }
  if (permissions.length === 0) {
    return { status: 'invalid', reason: 'missing_permissions' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: { roleCode, permissions, reason }
  }
}
