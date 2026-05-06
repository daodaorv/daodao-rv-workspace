import type { SystemRoleListPayload, SystemRoleRecord } from '@/api/types'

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

export function normalizeSystemRoleListPayload(payload: unknown) {
  const inputPayload = payload && typeof payload === 'object' ? payload as Partial<SystemRoleListPayload> : {}
  const roles = Array.isArray(inputPayload.roles) ? inputPayload.roles : []

  return roles.map((role) => {
    const input = role as Partial<SystemRoleRecord>
    return {
      id: numberValue(input.id),
      code: text(input.code),
      name: text(input.name),
      type: text(input.type) === 'customer' ? 'customer' as const : 'admin' as const,
      description: text(input.description),
      permissions: normalizePermissionList(input.permissions),
      updatedAt: text(input.updatedAt)
    }
  }).filter((role) => role.id > 0 && role.code)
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
