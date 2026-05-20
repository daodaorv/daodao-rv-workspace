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
  AdminNotificationTemplatePreviewPayload,
  AdminNotificationTemplateListPayload,
  AdminNotificationTemplateRecord,
  CreateAdminNotificationTemplateParams,
  PreviewAdminNotificationTemplateParams,
  RetryAdminNotificationMessageParams,
  SendAdminNotificationMessageParams,
  TestSendAdminNotificationMessageParams,
  UpdateAdminNotificationTemplateStatusParams,
  UpdateAdminNotificationTemplateParams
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

function normalizeVariables(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function buildMessageQuery(params?: AdminNotificationMessageListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'type', input.type, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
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

function buildTemplateStatusPayload(params: UpdateAdminNotificationTemplateStatusParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  if (typeof input.active !== 'boolean') {
    throw new TypeError('active is required')
  }

  return {
    active: input.active,
    reason: normalizeRequiredStringParam(input.reason, 'reason')
  } as UpdateAdminNotificationTemplateStatusParams
}

function buildTemplatePreviewPayload(params?: PreviewAdminNotificationTemplateParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  return {
    variables: normalizeVariables(input.variables)
  } as PreviewAdminNotificationTemplateParams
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

function buildTestSendPayload(params: TestSendAdminNotificationMessageParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: Partial<TestSendAdminNotificationMessageParams> = {}

  payload.templateId = normalizeRequiredStringParam(input.templateId, 'templateId')
  for (const key of ['recipientAccountId', 'storeId'] as const) {
    const value = normalizeOptionalStringParam(input[key])
    if (value) {
      payload[key] = value
    }
  }
  if (!payload.recipientAccountId && !payload.storeId) {
    throw new TypeError('recipientAccountId or storeId is required')
  }
  payload.variables = normalizeVariables(input.variables)
  payload.reason = normalizeRequiredStringParam(input.reason, 'reason')

  return payload as TestSendAdminNotificationMessageParams
}

function buildRetryPayload(params: RetryAdminNotificationMessageParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  return {
    reason: normalizeRequiredStringParam(input.reason, 'reason')
  } as RetryAdminNotificationMessageParams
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

export function updateAdminNotificationTemplateStatus(
  templateId: string,
  params: UpdateAdminNotificationTemplateStatusParams
) {
  return request<AdminNotificationTemplateRecord>(
    `/admin/v1/notifications/templates/${encodeRequiredPathParam(templateId, 'templateId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildTemplateStatusPayload(params))
    }
  )
}

export function previewAdminNotificationTemplate(templateId: string, params?: PreviewAdminNotificationTemplateParams) {
  return request<AdminNotificationTemplatePreviewPayload>(
    `/admin/v1/notifications/templates/${encodeRequiredPathParam(templateId, 'templateId')}/preview`,
    {
      method: 'POST',
      body: JSON.stringify(buildTemplatePreviewPayload(params))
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

export function testSendAdminNotificationMessage(params: TestSendAdminNotificationMessageParams) {
  return request<AdminNotificationMessageRecord>('/admin/v1/notifications/messages/test-send', {
    method: 'POST',
    body: JSON.stringify(buildTestSendPayload(params))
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
