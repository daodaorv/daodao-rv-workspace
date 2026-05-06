import type { PaginationPayload, SystemAccountListPayload, SystemAccountRecord, UserRole } from '@/api/types'

export type SystemAccountStatusPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_account' | 'same_status' | 'missing_reason' }
  | { status: 'ready'; payload: { accountId: string; status: 'active' | 'disabled' | 'frozen'; reason: string } }

export type SystemAccountRolePlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_account' | 'missing_roles' | 'missing_reason' }
  | { status: 'ready'; payload: { accountId: string; roles: UserRole[]; reason: string } }

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function numberValue(value: unknown, fallback = 0) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function normalizePagination(value: unknown, fallback: PaginationPayload): PaginationPayload {
  const input = value && typeof value === 'object' ? value as Partial<PaginationPayload> : {}
  return {
    current: Math.max(1, numberValue(input.current, fallback.current)),
    pageSize: Math.max(1, numberValue(input.pageSize, fallback.pageSize)),
    total: Math.max(0, numberValue(input.total, fallback.total)),
    pages: Math.max(0, numberValue(input.pages, fallback.pages))
  }
}

export function normalizeSystemRoleRecords(value: unknown): UserRole[] {
  if (!Array.isArray(value)) {
    return []
  }

  const roles: UserRole[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item && typeof item === 'object' ? item as Partial<UserRole> : {}
    const id = numberValue(input.id)
    const code = text(input.code)
    const name = text(input.name)
    const type = text(input.type)

    if (!id || !code || !name || seen.has(code)) {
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

export function evaluateSystemAccountsLoad(input: { loading: boolean }) {
  return input.loading ? { status: 'busy' as const } : { status: 'ready' as const }
}

export function normalizeSystemAccountListPayload(
  payload: unknown,
  fallbackPagination: PaginationPayload
) {
  const inputPayload = payload && typeof payload === 'object' ? payload as Partial<SystemAccountListPayload> : {}
  const accounts = Array.isArray(inputPayload.accounts) ? inputPayload.accounts : []

  return {
    accounts: accounts.map((account) => {
      const input = account as Partial<SystemAccountRecord>
      return {
        id: text(input.id),
        phone: text(input.phone),
        nickname: text(input.nickname),
        avatar: text(input.avatar),
        userType: text(input.userType),
        status: text(input.status) || 'active',
        roles: normalizeSystemRoleRecords(input.roles),
        sessionSummary: {
          activeSessionCount: numberValue(input.sessionSummary?.activeSessionCount),
          lastLoginAt: text(input.sessionSummary?.lastLoginAt)
        },
        createdAt: text(input.createdAt),
        updatedAt: text(input.updatedAt)
      }
    }),
    pagination: normalizePagination(inputPayload.pagination, fallbackPagination)
  }
}

export function buildSystemAccountStatusUpdatePlan(input: {
  activeAccountId: string
  account?: Pick<SystemAccountRecord, 'id' | 'status'> | null
  status: string
  reason: string
}): SystemAccountStatusPlan {
  const accountId = text(input.account?.id)
  const status = text(input.status) as 'active' | 'disabled' | 'frozen'
  const reason = text(input.reason)

  if (text(input.activeAccountId)) {
    return { status: 'busy' }
  }
  if (!accountId || !status) {
    return { status: 'invalid', reason: 'missing_account' }
  }
  if (text(input.account?.status) === status) {
    return { status: 'invalid', reason: 'same_status' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: { accountId, status, reason }
  }
}

export function buildSystemAccountRoleUpdatePlan(input: {
  activeAccountId: string
  account?: Pick<SystemAccountRecord, 'id'> | null
  roles: unknown
  reason: string
}): SystemAccountRolePlan {
  const accountId = text(input.account?.id)
  const roles = normalizeSystemRoleRecords(input.roles)
  const reason = text(input.reason)

  if (text(input.activeAccountId)) {
    return { status: 'busy' }
  }
  if (!accountId) {
    return { status: 'invalid', reason: 'missing_account' }
  }
  if (roles.length === 0) {
    return { status: 'invalid', reason: 'missing_roles' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: { accountId, roles, reason }
  }
}
