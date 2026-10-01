import type { PaginationPayload } from '@/api/types/shared'
import type { SystemAuditLogListPayload, SystemAuditLogRecord } from '@/api/types/system'

const REDACTED_TEXT = '[REDACTED]'
const SENSITIVE_KEY_NAMES = new Set([
  'accesscredential',
  'accesssecret',
  'accesstoken',
  'accountinfo',
  'accountno',
  'accountnumber',
  'authorization',
  'bankaccount',
  'bankaccountname',
  'bankaccountno',
  'bankaccountnumber',
  'bankcardno',
  'bankname',
  'businesslicense',
  'businesslicenseno',
  'cardno',
  'credential',
  'driverlicense',
  'driverlicenseback',
  'driverlicensebackurl',
  'driverlicensefront',
  'driverlicensefronturl',
  'driverlicenseno',
  'idcard',
  'idcardno',
  'identitycard',
  'identitycardno',
  'identitydocument',
  'identitydocumentno',
  'invoiceattachment',
  'invoiceattachments',
  'password',
  'paymentproof',
  'paymentproofattachment',
  'paymentproofattachments',
  'paymentreferenceno',
  'proofattachment',
  'proofattachments',
  'refreshtoken',
  'secret',
  'supplieraccount',
  'supplieraccountname',
  'supplieraccountno',
  'supplierbankaccount',
  'supplierbankaccountno',
  'supplierbankname',
  'taxvalidationattachment',
  'taxvalidationattachments',
  'token'
])
const SENSITIVE_KEY_PARTS = ['password', 'token', 'secret']

export const SYSTEM_AUDIT_MODULE_OPTIONS = [
  { label: '全部模块', value: 'all' },
  { label: '系统权限', value: 'system' },
  { label: '履约协同', value: 'fulfillment' },
  { label: '订单售后', value: 'orders' },
  { label: '财务资金', value: 'finance' },
  { label: '托管运营', value: 'hosting' },
  { label: '车辆库存', value: 'vehicles' },
  { label: '内容运营', value: 'content' },
  { label: '营销增长', value: 'marketing' }
] as const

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

export function evaluateSystemAuditLogLoad(input: { loading: boolean }) {
  return input.loading ? { status: 'busy' as const } : { status: 'ready' as const }
}

function cleanFilter(value: unknown) {
  const normalized = text(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

function positiveInteger(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined
}

function normalizeAuditKey(key: string) {
  return key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
}

function isSensitiveAuditKey(key: string) {
  const normalized = normalizeAuditKey(key)
  return SENSITIVE_KEY_NAMES.has(normalized) || SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part))
}

export function redactSystemAuditPayload(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null
  }

  if (Array.isArray(value)) {
    return value.map(redactSystemAuditPayload)
  }

  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        isSensitiveAuditKey(key) ? REDACTED_TEXT : redactSystemAuditPayload(item)
      ])
    )
  }

  return value
}

export function buildSystemAuditLogExportPlan(input: {
  exporting: boolean
  filters: Record<string, unknown>
}) {
  if (input.exporting) {
    return { status: 'busy' as const }
  }

  const query = {
    module: cleanFilter(input.filters.module),
    action: cleanFilter(input.filters.action),
    actorId: cleanFilter(input.filters.actorId),
    targetType: cleanFilter(input.filters.targetType),
    targetId: cleanFilter(input.filters.targetId),
    from: cleanFilter(input.filters.from),
    to: cleanFilter(input.filters.to),
    page: positiveInteger(input.filters.page),
    pageSize: positiveInteger(input.filters.pageSize)
  }

  return {
    status: 'ready' as const,
    query: Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined))
  }
}

export function normalizeSystemAuditLogListPayload(
  payload: Partial<SystemAuditLogListPayload> | null | undefined,
  fallbackPagination: PaginationPayload
) {
  const logs = Array.isArray(payload?.logs) ? payload.logs : []

  return {
    logs: logs.map((log) => {
      const input = log as Partial<SystemAuditLogRecord>
      return {
        id: text(input.id),
        module: text(input.module),
        action: text(input.action),
        actorId: text(input.actorId),
        actorPhone: text(input.actorPhone),
        actorName: text(input.actorName),
        targetType: text(input.targetType),
        targetId: text(input.targetId),
        reason: text(input.reason),
        before: redactSystemAuditPayload(input.before),
        after: redactSystemAuditPayload(input.after),
        metadata: redactSystemAuditPayload(input.metadata),
        createdAt: text(input.createdAt)
      }
    }),
    pagination: normalizePagination(payload?.pagination, fallbackPagination)
  }
}
