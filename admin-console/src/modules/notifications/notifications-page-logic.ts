import type {
  AdminNotificationMessageRecord,
  AdminNotificationRecipientSummary,
  AdminNotificationStoreSummary,
  AdminNotificationTemplateRecord,
  AdminNotificationTemplateSummary,
  CreateAdminNotificationTemplateParams,
  PaginationPayload,
  SendAdminNotificationMessageParams,
  UpdateAdminNotificationTemplateParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 1 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizePagination(value: unknown, fallback: PaginationPayload): PaginationPayload {
  const source = isRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(source.current, fallback.current),
    pageSize: normalizePositiveInteger(source.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(source.total, fallback.total),
    pages: normalizeNonNegativeInteger(source.pages, fallback.pages)
  }
}

function normalizeMetadata(value: unknown) {
  return isRecord(value) ? value : {}
}

function normalizeRecipient(value: unknown): AdminNotificationRecipientSummary | null {
  if (!isRecord(value)) {
    return null
  }

  const id = normalizeString(value.id)
  if (!id) {
    return null
  }

  return {
    id,
    phone: normalizeString(value.phone),
    nickname: normalizeString(value.nickname),
    avatar: normalizeString(value.avatar)
  }
}

function normalizeStore(value: unknown): AdminNotificationStoreSummary | null {
  if (!isRecord(value)) {
    return null
  }

  const id = normalizeString(value.id)
  if (!id) {
    return null
  }

  return {
    id,
    name: normalizeString(value.name),
    phone: normalizeString(value.phone)
  }
}

function normalizeTemplateSummary(value: unknown): AdminNotificationTemplateSummary | null {
  if (!isRecord(value)) {
    return null
  }

  const id = normalizeString(value.id)
  if (!id) {
    return null
  }

  return {
    id,
    code: normalizeString(value.code),
    name: normalizeString(value.name)
  }
}

function normalizeOptionalInteger(value: unknown) {
  if (value === undefined || value === '') {
    return undefined
  }

  const parsed = Number(value)
  return Number.isInteger(parsed) ? parsed : Number.NaN
}

function parseMetadataText(value: unknown) {
  const text = normalizeString(value)
  if (!text) {
    return { ok: true, value: undefined } as const
  }

  try {
    const parsed = JSON.parse(text)
    if (!isRecord(parsed)) {
      return { ok: false } as const
    }

    return { ok: true, value: parsed } as const
  } catch {
    return { ok: false } as const
  }
}

export function evaluateAdminNotificationsLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeAdminNotificationFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeAdminNotificationTemplatePayload(value: unknown): AdminNotificationTemplateRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    code: normalizeString(source.code),
    name: normalizeString(source.name),
    type: normalizeString(source.type),
    channel: normalizeString(source.channel) || 'in_app',
    title: normalizeString(source.title),
    content: normalizeString(source.content),
    active: normalizeBoolean(source.active),
    sort: normalizeNonNegativeInteger(source.sort, 0),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminNotificationTemplateListPayload(payload: { templates?: unknown }) {
  const source = isRecord(payload) ? payload : {}

  return {
    templates: Array.isArray(source.templates)
      ? source.templates.map(normalizeAdminNotificationTemplatePayload).filter((template) => Boolean(template.id))
      : []
  }
}

export function normalizeAdminNotificationMessagePayload(value: unknown): AdminNotificationMessageRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    templateId: normalizeString(source.templateId),
    recipientAccountId: normalizeString(source.recipientAccountId),
    storeId: normalizeString(source.storeId),
    type: normalizeString(source.type),
    channel: normalizeString(source.channel) || 'in_app',
    title: normalizeString(source.title),
    content: normalizeString(source.content),
    status: normalizeString(source.status),
    failureReason: normalizeString(source.failureReason) || null,
    retryCount: typeof source.retryCount === 'number' ? source.retryCount : 0,
    lastRetriedAt: normalizeString(source.lastRetriedAt) || null,
    readAt: normalizeString(source.readAt),
    sentAt: normalizeString(source.sentAt),
    metadata: normalizeMetadata(source.metadata),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt),
    template: normalizeTemplateSummary(source.template),
    recipient: normalizeRecipient(source.recipient),
    store: normalizeStore(source.store)
  }
}

export function normalizeAdminNotificationMessageListPayload(
  payload: { messages?: unknown; pagination?: unknown },
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}

  return {
    messages: Array.isArray(source.messages)
      ? source.messages.map(normalizeAdminNotificationMessagePayload).filter((message) => Boolean(message.id))
      : [],
    pagination: normalizePagination(source.pagination, fallbackPagination)
  }
}

export function buildAdminNotificationTemplateCreatePlan(options: {
  activeTemplateId: string
  id?: unknown
  code: unknown
  name: unknown
  type: unknown
  channel: unknown
  title: unknown
  content: unknown
  active: unknown
  sort?: unknown
  reason: unknown
}) {
  if (options.activeTemplateId) {
    return { status: 'busy' } as const
  }

  const code = normalizeString(options.code)
  if (!code) {
    return { status: 'invalid', message: 'code is required' } as const
  }

  const name = normalizeString(options.name)
  if (!name) {
    return { status: 'invalid', message: 'name is required' } as const
  }

  const type = normalizeString(options.type)
  if (!type) {
    return { status: 'invalid', message: 'type is required' } as const
  }

  const channel = normalizeString(options.channel) || 'in_app'
  const title = normalizeString(options.title)
  if (!title) {
    return { status: 'invalid', message: 'title is required' } as const
  }

  const content = normalizeString(options.content)
  if (!content) {
    return { status: 'invalid', message: 'content is required' } as const
  }

  const sort = normalizeOptionalInteger(options.sort)
  if (typeof sort === 'number' && (!Number.isInteger(sort) || sort < 0)) {
    return { status: 'invalid', message: 'sort must be non-negative' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  const payload: CreateAdminNotificationTemplateParams = {
    code,
    name,
    type,
    channel,
    title,
    content,
    active: normalizeBoolean(options.active, true),
    reason
  }
  const id = normalizeString(options.id)
  if (id) payload.id = id
  if (typeof sort === 'number' && sort >= 0) payload.sort = sort

  return {
    status: 'ready',
    payload
  } as const
}

export function buildAdminNotificationTemplateUpdatePlan(options: {
  activeTemplateId: string
  templateId: unknown
  code?: unknown
  name?: unknown
  type?: unknown
  channel?: unknown
  title?: unknown
  content?: unknown
  active?: unknown
  sort?: unknown
  reason: unknown
}) {
  if (options.activeTemplateId) {
    return { status: 'busy' } as const
  }

  const templateId = normalizeString(options.templateId)
  if (!templateId) {
    return { status: 'invalid', message: 'template id is required' } as const
  }

  const payload: Partial<UpdateAdminNotificationTemplateParams> = {}
  for (const key of ['code', 'name', 'type', 'channel', 'title', 'content'] as const) {
    const value = normalizeString(options[key])
    if (value) payload[key] = value
  }
  if (typeof options.active === 'boolean') payload.active = options.active
  if (options.sort !== undefined && options.sort !== '') {
    const sort = Number(options.sort)
    if (!Number.isInteger(sort) || sort < 0) {
      return { status: 'invalid', message: 'sort must be non-negative' } as const
    }
    payload.sort = sort
  }

  if (Object.keys(payload).length === 0) {
    return { status: 'invalid', message: 'notification template update payload is required' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  return {
    status: 'ready',
    templateId,
    payload: {
      ...payload,
      reason
    } as UpdateAdminNotificationTemplateParams
  } as const
}

export function buildAdminNotificationSendPlan(options: {
  sending: boolean
  templateId?: unknown
  recipientAccountId?: unknown
  storeId?: unknown
  type?: unknown
  channel?: unknown
  title?: unknown
  content?: unknown
  metadataText?: unknown
  reason: unknown
}) {
  if (options.sending) {
    return { status: 'busy' } as const
  }

  const recipientAccountId = normalizeString(options.recipientAccountId)
  const storeId = normalizeString(options.storeId)
  if (!recipientAccountId && !storeId) {
    return { status: 'invalid', message: 'recipient account or store is required' } as const
  }

  const templateId = normalizeString(options.templateId)
  const type = normalizeString(options.type)
  const title = normalizeString(options.title)
  const content = normalizeString(options.content)
  if (!templateId && !(type && title && content)) {
    return { status: 'invalid', message: 'template or custom message is required' } as const
  }

  const metadata = parseMetadataText(options.metadataText)
  if (!metadata.ok) {
    return { status: 'invalid', message: 'metadata must be valid JSON object' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  const payload: SendAdminNotificationMessageParams = {
    channel: normalizeString(options.channel) || 'in_app',
    reason
  }
  if (templateId) payload.templateId = templateId
  if (recipientAccountId) payload.recipientAccountId = recipientAccountId
  if (storeId) payload.storeId = storeId
  if (type) payload.type = type
  if (title) payload.title = title
  if (content) payload.content = content
  if (metadata.value) payload.metadata = metadata.value

  return {
    status: 'ready',
    payload
  } as const
}

export function buildAdminNotificationVariableValidationPlan(options: {
  validating: boolean
  title?: unknown
  content?: unknown
  metadataText?: unknown
}) {
  if (options.validating) {
    return { status: 'busy' } as const
  }

  const title = normalizeString(options.title)
  const content = normalizeString(options.content)
  if (!title && !content) {
    return { status: 'invalid', message: 'template title or content is required' } as const
  }

  const metadata = parseMetadataText(options.metadataText)
  if (!metadata.ok) {
    return { status: 'invalid', message: 'metadata must be valid JSON object' } as const
  }

  return {
    status: 'ready',
    payload: {
      title,
      content,
      ...(metadata.value ? { metadata: metadata.value } : {})
    }
  } as const
}

export function buildAdminNotificationRetryPlan(options: {
  retryingMessageId: string
  messageId: unknown
  metadataText?: unknown
  reason: unknown
}) {
  const messageId = normalizeString(options.messageId)
  if (options.retryingMessageId && options.retryingMessageId === messageId) {
    return { status: 'busy' } as const
  }
  if (!messageId) {
    return { status: 'invalid', message: 'message id is required' } as const
  }

  const metadata = parseMetadataText(options.metadataText)
  if (!metadata.ok) {
    return { status: 'invalid', message: 'metadata must be valid JSON object' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  return {
    status: 'ready',
    messageId,
    payload: {
      ...(metadata.value ? { metadata: metadata.value } : {}),
      reason
    }
  } as const
}

export function explainAdminNotificationSendResult(message: Pick<AdminNotificationMessageRecord, 'status' | 'title' | 'content' | 'metadata'>) {
  if (message.status === 'failed') {
    const metadata = normalizeMetadata(message.metadata)
    const failureReason = normalizeString(metadata.failureReason) || '请检查模板变量、接收方和发送通道'
    return {
      type: 'error',
      message: `测试发送失败：${failureReason}`
    } as const
  }

  return {
    type: 'success',
    message: `测试发送成功：${normalizeString(message.title) || '--'} / ${normalizeString(message.content) || '--'}`
  } as const
}
