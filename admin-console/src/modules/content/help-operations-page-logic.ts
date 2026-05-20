import type {
  AdminAgreementVersionRecord,
  AdminFeedbackTicketRecord,
  CreateAdminAgreementVersionParams,
  PaginationPayload,
  UpdateAdminAgreementVersionParams,
  UpdateAdminFeedbackTicketParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>

export type HelpOperationsPaginationState = PaginationPayload

export type EditableAgreementVersionDraft = {
  type: string
  version: string
  title: string
  summary: string
  content: string
  status: 'draft' | 'published' | 'archived'
  effectiveAt: string
}

export type EditableFeedbackTicketDraft = {
  status: 'pending' | 'processing' | 'waiting_user' | 'resolved' | 'closed'
  priority: 'low' | 'normal' | 'high' | 'urgent'
  assigneeId: string
  tags: string[]
  linkedOrderId: string
  linkedVehicleId: string
  linkedAftersaleId: string
  quickReplyId: string
  handleRemark: string
}

export function evaluateHelpOperationsLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => normalizeString(item)).filter(Boolean)
    : []
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeNullableString(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || null
}

function normalizeAgreementStatus(value: unknown): EditableAgreementVersionDraft['status'] {
  const normalized = normalizeString(value)
  return normalized === 'published' || normalized === 'archived' ? normalized : 'draft'
}

function normalizeFeedbackStatus(value: unknown): EditableFeedbackTicketDraft['status'] {
  const normalized = normalizeString(value)
  return normalized === 'processing' || normalized === 'waiting_user' || normalized === 'resolved' || normalized === 'closed' ? normalized : 'pending'
}

function normalizeFeedbackPriority(value: unknown): EditableFeedbackTicketDraft['priority'] {
  const normalized = normalizeString(value)
  return normalized === 'low' || normalized === 'high' || normalized === 'urgent' ? normalized : 'normal'
}

export function normalizeHelpOperationsFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

export function normalizeAgreementVersionPayload(value: unknown): AdminAgreementVersionRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    type: normalizeString(source.type),
    version: normalizeString(source.version),
    title: normalizeString(source.title),
    summary: normalizeString(source.summary),
    content: normalizeString(source.content),
    status: normalizeAgreementStatus(source.status),
    effectiveAt: normalizeNullableString(source.effectiveAt),
    publishedAt: normalizeNullableString(source.publishedAt),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizeFeedbackAccount(value: unknown) {
  const source = isRecord(value) ? value : null
  if (!source) {
    return null
  }

  return {
    id: normalizeString(source.id),
    phone: normalizeString(source.phone),
    nickname: normalizeString(source.nickname),
    avatar: normalizeNullableString(source.avatar)
  }
}

export function normalizeFeedbackTicketPayload(value: unknown): AdminFeedbackTicketRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    accountId: normalizeNullableString(source.accountId),
    account: normalizeFeedbackAccount(source.account),
    category: normalizeString(source.category),
    title: normalizeString(source.title),
    content: normalizeString(source.content),
    contactPhone: normalizeString(source.contactPhone),
    images: normalizeStringArray(source.images),
    status: normalizeFeedbackStatus(source.status),
    statusText: normalizeString(source.statusText) || ({ pending: '待处理', processing: '处理中', waiting_user: '待用户回复', resolved: '已解决', closed: '已关闭' }[normalizeFeedbackStatus(source.status)]),
    priority: normalizeFeedbackPriority(source.priority),
    assigneeId: normalizeNullableString(source.assigneeId),
    tags: normalizeStringArray(source.tags),
    linkedOrderId: normalizeNullableString(source.linkedOrderId),
    linkedVehicleId: normalizeNullableString(source.linkedVehicleId),
    linkedAftersaleId: normalizeNullableString(source.linkedAftersaleId),
    linkedOrder: normalizeSimpleRecord(source.linkedOrder, ['id', 'orderNo', 'status', 'contactPhone']) as AdminFeedbackTicketRecord['linkedOrder'],
    linkedVehicle: normalizeSimpleRecord(source.linkedVehicle, ['id', 'name', 'licensePlate', 'storeId']) as AdminFeedbackTicketRecord['linkedVehicle'],
    linkedAftersale: normalizeSimpleRecord(source.linkedAftersale, ['id', 'reportNo', 'incidentNo', 'reportType', 'status']) as AdminFeedbackTicketRecord['linkedAftersale'],
    sla: isRecord(source.sla) ? {
      firstResponseDueAt: normalizeNullableString(source.sla.firstResponseDueAt),
      firstRespondedAt: normalizeNullableString(source.sla.firstRespondedAt),
      overdue: normalizeBoolean(source.sla.overdue)
    } : undefined,
    records: Array.isArray(source.records) ? source.records.map(normalizeFeedbackTicketRecordPayload).filter((item) => item.id) : [],
    quickReplies: Array.isArray(source.quickReplies) ? source.quickReplies.map(normalizeQuickReplyPayload).filter((item) => item.id) : [],
    quickReplyId: normalizeNullableString(source.quickReplyId),
    handledById: normalizeNullableString(source.handledById),
    handleRemark: normalizeString(source.handleRemark),
    handledAt: normalizeNullableString(source.handledAt),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizeSimpleRecord(value: unknown, keys: string[]) {
  const source = isRecord(value) ? value : null
  if (!source) return null
  return Object.fromEntries(keys.map((key) => [key, normalizeNullableString(source[key]) ?? '']))
}

export function normalizeFeedbackTicketRecordPayload(value: unknown) {
  const source = isRecord(value) ? value : {}
  return {
    id: normalizeString(source.id),
    action: normalizeString(source.action),
    actorId: normalizeNullableString(source.actorId),
    actorPhone: normalizeNullableString(source.actorPhone),
    remark: normalizeString(source.remark),
    createdAt: normalizeString(source.createdAt)
  }
}

function normalizeQuickReplyPayload(value: unknown) {
  const source = isRecord(value) ? value : {}
  return {
    id: normalizeString(source.id),
    title: normalizeString(source.title),
    content: normalizeString(source.content)
  }
}

function normalizePagination(
  value: Partial<Record<keyof HelpOperationsPaginationState, unknown>> | null | undefined,
  fallback: HelpOperationsPaginationState,
  itemCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, itemCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeAgreementVersionListPayload(
  payload: {
    agreements: unknown
    pagination?: Partial<Record<keyof HelpOperationsPaginationState, unknown>> | null
  },
  fallbackPagination: HelpOperationsPaginationState
) {
  const agreements = Array.isArray(payload.agreements)
    ? payload.agreements.map(normalizeAgreementVersionPayload).filter((agreement) => Boolean(agreement.id))
    : []

  return {
    agreements,
    pagination: normalizePagination(payload.pagination, fallbackPagination, agreements.length)
  }
}

export function normalizeFeedbackTicketListPayload(
  payload: {
    tickets: unknown
    pagination?: Partial<Record<keyof HelpOperationsPaginationState, unknown>> | null
  },
  fallbackPagination: HelpOperationsPaginationState
) {
  const tickets = Array.isArray(payload.tickets)
    ? payload.tickets.map(normalizeFeedbackTicketPayload).filter((ticket) => Boolean(ticket.id))
    : []

  return {
    tickets,
    pagination: normalizePagination(payload.pagination, fallbackPagination, tickets.length)
  }
}

export function createEditableAgreementVersionDraft(agreement: unknown): EditableAgreementVersionDraft {
  const source = isRecord(agreement) ? agreement : {}

  return {
    type: normalizeString(source.type),
    version: normalizeString(source.version),
    title: normalizeString(source.title),
    summary: normalizeString(source.summary),
    content: normalizeString(source.content),
    status: normalizeAgreementStatus(source.status),
    effectiveAt: normalizeString(source.effectiveAt)
  }
}

export function createEditableFeedbackTicketDraft(ticket: unknown): EditableFeedbackTicketDraft {
  const source = isRecord(ticket) ? ticket : {}

  return {
    status: normalizeFeedbackStatus(source.status),
    priority: normalizeFeedbackPriority(source.priority),
    assigneeId: normalizeString(source.assigneeId),
    tags: normalizeStringArray(source.tags),
    linkedOrderId: normalizeString(source.linkedOrderId),
    linkedVehicleId: normalizeString(source.linkedVehicleId),
    linkedAftersaleId: normalizeString(source.linkedAftersaleId),
    quickReplyId: normalizeString(source.quickReplyId),
    handleRemark: normalizeString(source.handleRemark)
  }
}

export function buildAgreementVersionSavePlan(options: {
  activeAgreementId: string
  agreementId?: unknown
  draft: EditableAgreementVersionDraft
}) {
  if (options.activeAgreementId) {
    return { status: 'busy' } as const
  }

  const title = normalizeString(options.draft.title)
  if (!title) {
    return { status: 'invalid', message: '请填写协议标题' } as const
  }

  const content = normalizeString(options.draft.content)
  if (!content) {
    return { status: 'invalid', message: '请填写协议正文' } as const
  }

  const agreementId = normalizeString(options.agreementId)
  const payload: Record<string, unknown> = {
    title,
    content,
    status: normalizeAgreementStatus(options.draft.status)
  }
  for (const key of ['summary', 'effectiveAt'] as const) {
    const value = normalizeString(options.draft[key])
    if (value) payload[key] = value
  }

  if (agreementId) {
    return { status: 'ready', mode: 'update', agreementId, payload: payload as UpdateAdminAgreementVersionParams } as const
  }

  const type = normalizeString(options.draft.type)
  if (!type) {
    return { status: 'invalid', message: '请填写协议类型' } as const
  }
  const version = normalizeString(options.draft.version)
  if (!version) {
    return { status: 'invalid', message: '请填写协议版本' } as const
  }

  return {
    status: 'ready',
    mode: 'create',
    payload: {
      ...payload,
      type,
      version
    } as CreateAdminAgreementVersionParams
  } as const
}

export function buildFeedbackTicketHandlePlan(options: {
  activeTicketId: string
  ticketId: unknown
  draft: EditableFeedbackTicketDraft
}) {
  if (options.activeTicketId) {
    return { status: 'busy' } as const
  }

  const ticketId = normalizeString(options.ticketId)
  if (!ticketId) {
    return { status: 'invalid', message: 'missing feedback ticket id' } as const
  }

  const handleRemark = normalizeString(options.draft.handleRemark)
  if (!handleRemark && (options.draft.status === 'resolved' || options.draft.status === 'closed')) {
    return { status: 'invalid', message: '请填写处理说明' } as const
  }

  const payload: UpdateAdminFeedbackTicketParams = {
    status: normalizeFeedbackStatus(options.draft.status),
    priority: normalizeFeedbackPriority(options.draft.priority)
  }
  const assigneeId = normalizeString(options.draft.assigneeId)
  if (assigneeId) payload.assigneeId = assigneeId
  const tags = normalizeStringArray(options.draft.tags)
  if (tags.length) payload.tags = tags
  for (const key of ['linkedOrderId', 'linkedVehicleId', 'linkedAftersaleId', 'quickReplyId'] as const) {
    const value = normalizeString(options.draft[key])
    if (value) payload[key] = value
  }
  if (handleRemark) payload.handleRemark = handleRemark

  return { status: 'ready', ticketId, payload } as const
}
