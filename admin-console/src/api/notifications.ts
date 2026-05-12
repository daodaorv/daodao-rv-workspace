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
  AdminNotificationMessageListPayload,
  AdminNotificationMessageListQuery,
  AdminNotificationMessageRecord,
  AdminNotificationTemplateListPayload,
  AdminNotificationTemplateRecord,
  CreateAdminNotificationTemplateParams,
  RetryAdminNotificationMessageParams,
  SendAdminNotificationMessageParams,
  UpdateAdminNotificationTemplateParams,
  ValidateAdminNotificationTemplateVariablesParams,
  AdminNotificationTemplateValidationPayload
} from './types'

function normalizeOptionalNonNegativeInteger(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeMetadata(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

function buildMessageQuery(params?: AdminNotificationMessageListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'type', input.type, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'failureReason', input.failureReason)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildTemplateCreatePayload(params: CreateAdminNotificationTemplateParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const id = normalizeOptionalStringParam(input.id)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)
  const payload: Partial<CreateAdminNotificationTemplateParams> = {}

  if (id) payload.id = id
  payload.code = normalizeRequiredStringParam(input.code, 'code')
  payload.name = normalizeRequiredStringParam(input.name, 'name')
  payload.type = normalizeRequiredStringParam(input.type, 'type')
  payload.channel = normalizeOptionalStringParam(input.channel) ?? 'in_app'
  payload.title = normalizeRequiredStringParam(input.title, 'title')
  payload.content = normalizeRequiredStringParam(input.content, 'content')
  payload.active = typeof input.active === 'boolean' ? input.active : true
  if (typeof sort === 'number') payload.sort = sort
  payload.reason = normalizeRequiredStringParam(input.reason, 'reason')

  return payload as CreateAdminNotificationTemplateParams
}

function buildTemplateUpdatePayload(params: UpdateAdminNotificationTemplateParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: Partial<UpdateAdminNotificationTemplateParams> = {}
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  for (const key of ['code', 'name', 'type', 'channel', 'title', 'content'] as const) {
    const value = normalizeOptionalStringParam(input[key])
    if (value) {
      payload[key] = value
    }
  }
  if (typeof input.active === 'boolean') payload.active = input.active
  if (typeof sort === 'number') payload.sort = sort

  if (Object.keys(payload).length === 0) {
    throw new TypeError('notification template update payload is required')
  }

  return {
    ...payload,
    reason: normalizeRequiredStringParam(input.reason, 'reason')
  } as UpdateAdminNotificationTemplateParams
}

function buildValidationPayload(params: ValidateAdminNotificationTemplateVariablesParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: ValidateAdminNotificationTemplateVariablesParams = {}
  const title = normalizeOptionalStringParam(input.title)
  const content = normalizeOptionalStringParam(input.content)
  const metadata = normalizeMetadata(input.metadata)

  if (title) payload.title = title
  if (content) payload.content = content
  if (metadata) payload.metadata = metadata
  if (!payload.title && !payload.content) {
    throw new TypeError('title or content is required')
  }

  return payload
}

function buildRetryPayload(params: RetryAdminNotificationMessageParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const metadata = normalizeMetadata(input.metadata)
  const payload: RetryAdminNotificationMessageParams = {
    reason: normalizeRequiredStringParam(input.reason, 'reason')
  }

  if (metadata) payload.metadata = metadata
  return payload
}
function buildSendPayload(params: SendAdminNotificationMessageParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: Partial<SendAdminNotificationMessageParams> = {}

  for (const key of ['templateId', 'recipientAccountId', 'storeId', 'type', 'channel', 'title', 'content'] as const) {
    const value = normalizeOptionalStringParam(input[key])
    if (value) {
      payload[key] = value
    }
  }

  const metadata = normalizeMetadata(input.metadata)
  if (metadata) {
    payload.metadata = metadata
  }

  if (!payload.recipientAccountId && !payload.storeId) {
    throw new TypeError('recipientAccountId or storeId is required')
  }
  if (!payload.templateId && !(payload.type && payload.title && payload.content)) {
    throw new TypeError('templateId or custom type/title/content is required')
  }

  payload.reason = normalizeRequiredStringParam(input.reason, 'reason')
  return payload as SendAdminNotificationMessageParams
}

export function fetchAdminNotificationTemplates() {
  return request<AdminNotificationTemplateListPayload>('/admin/v1/notifications/templates')
}

export function createAdminNotificationTemplate(params: CreateAdminNotificationTemplateParams) {
  return request<AdminNotificationTemplateRecord>('/admin/v1/notifications/templates', {
    method: 'POST',
    body: JSON.stringify(buildTemplateCreatePayload(params))
  })
}

export function updateAdminNotificationTemplate(templateId: string, params: UpdateAdminNotificationTemplateParams) {
  return request<AdminNotificationTemplateRecord>(
    `/admin/v1/notifications/templates/${encodeRequiredPathParam(templateId, 'templateId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildTemplateUpdatePayload(params))
    }
  )
}

export function fetchAdminNotificationMessages(params?: AdminNotificationMessageListQuery) {
  return request<AdminNotificationMessageListPayload>(`/admin/v1/notifications/messages${buildMessageQuery(params)}`)
}

export function sendAdminNotificationMessage(params: SendAdminNotificationMessageParams) {
  return request<AdminNotificationMessageRecord>('/admin/v1/notifications/messages/send', {
    method: 'POST',
    body: JSON.stringify(buildSendPayload(params))
  })
}
export function validateAdminNotificationTemplateVariables(params: ValidateAdminNotificationTemplateVariablesParams) {
  return request<AdminNotificationTemplateValidationPayload>('/admin/v1/notifications/templates/validate', {
    method: 'POST',
    body: JSON.stringify(buildValidationPayload(params))
  })
}

export function retryAdminNotificationMessage(messageId: string, params: RetryAdminNotificationMessageParams) {
  return request<AdminNotificationMessageRecord>(
    `/admin/v1/notifications/messages/${encodeRequiredPathParam(messageId, 'messageId')}/retry`,
    {
      method: 'POST',
      body: JSON.stringify(buildRetryPayload(params))
    }
  )
}
