import type { PaginationPayload } from './shared'

export interface AdminNotificationTemplateRecord {
  id: string
  code: string
  name: string
  type: string
  channel: string
  title: string
  content: string
  active: boolean
  sort: number
  createdAt: string
  updatedAt: string
}

export interface AdminNotificationTemplateVariablePreview {
  key: string
  sampleValue: string
  required: boolean
  missing: boolean
}

export interface AdminNotificationTemplatePreviewPayload {
  templateId: string
  version: number
  variables: AdminNotificationTemplateVariablePreview[]
  rendered: {
    title: string
    content: string
  }
}

export interface PreviewAdminNotificationTemplateParams {
  variables?: Record<string, unknown>
}

export interface AdminNotificationTemplateListPayload {
  templates: AdminNotificationTemplateRecord[]
}

export interface CreateAdminNotificationTemplateParams {
  id?: string
  code: string
  name: string
  type: string
  channel?: string
  title: string
  content: string
  active?: boolean
  sort?: number
  reason: string
}

export interface UpdateAdminNotificationTemplateParams {
  code?: string
  name?: string
  type?: string
  channel?: string
  title?: string
  content?: string
  active?: boolean
  sort?: number
  reason: string
}

export interface UpdateAdminNotificationTemplateStatusParams {
  active: boolean
  reason: string
}

export interface AdminNotificationRecipientSummary {
  id: string
  phone: string
  nickname: string
  avatar?: string | null
}

export interface AdminNotificationStoreSummary {
  id: string
  name: string
  phone: string
}

export interface AdminNotificationTemplateSummary {
  id: string
  code: string
  name: string
}

export interface AdminNotificationMessageRecord {
  id: string
  templateId?: string | null
  recipientAccountId?: string | null
  storeId?: string | null
  type: string
  channel: string
  title: string
  content: string
  status: string
  failureReason?: string | null
  retryCount?: number
  readAt?: string | null
  sentAt?: string | null
  metadata?: Record<string, unknown>
  createdAt: string
  updatedAt: string
  template?: AdminNotificationTemplateSummary | null
  recipient?: AdminNotificationRecipientSummary | null
  store?: AdminNotificationStoreSummary | null
}

export interface AdminNotificationMessageListQuery {
  type?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminNotificationMessageListPayload {
  messages: AdminNotificationMessageRecord[]
  pagination: PaginationPayload
}

export interface SendAdminNotificationMessageParams {
  templateId?: string
  recipientAccountId?: string
  storeId?: string
  type?: string
  channel?: string
  title?: string
  content?: string
  metadata?: Record<string, unknown>
  reason: string
}

export interface TestSendAdminNotificationMessageParams {
  templateId: string
  recipientAccountId?: string
  storeId?: string
  variables?: Record<string, unknown>
  reason: string
}

export interface RetryAdminNotificationMessageParams {
  reason: string
}
