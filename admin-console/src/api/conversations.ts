import { request } from './http'
import type {
  AdminConversationContextPayload,
  AdminConversationInquiry,
  AdminConversationListPayload,
  AdminConversationMessage,
  AdminConversationRecord,
  UpdateAdminConversationInquiryParams
} from './types'

function id(value: string) {
  const normalized = value.trim()
  if (!normalized) throw new TypeError('conversationId is required')
  return encodeURIComponent(normalized)
}

export function fetchAdminConversations(params: { status?: string; channel?: string; keyword?: string; page?: number; pageSize?: number } = {}, signal?: AbortSignal) {
  const query = new URLSearchParams()
  if (params.status?.trim()) query.set('status', params.status.trim())
  if (params.channel?.trim()) query.set('channel', params.channel.trim())
  if (params.keyword?.trim()) query.set('keyword', params.keyword.trim())
  if (params.page) query.set('page', String(params.page))
  if (params.pageSize) query.set('pageSize', String(params.pageSize))
  const suffix = query.size ? `?${query.toString()}` : ''
  return request<AdminConversationListPayload>(`/admin/v1/conversations${suffix}`, { signal })
}

export function fetchAdminConversationDetail(conversationId: string, signal?: AbortSignal) {
  return request<AdminConversationRecord>(`/admin/v1/conversations/${id(conversationId)}`, { signal })
}

export function fetchAdminConversationContext(conversationId: string) {
  return request<AdminConversationContextPayload>(`/admin/v1/conversations/${id(conversationId)}/context`)
}

export function replyAdminConversation(conversationId: string, content: string) {
  const normalized = content.trim()
  if (!normalized) throw new TypeError('reply content is required')
  return request<AdminConversationMessage>(`/admin/v1/conversations/${id(conversationId)}/replies`, {
    method: 'POST', body: JSON.stringify({ content: normalized })
  })
}

export function closeAdminConversation(conversationId: string, reason?: string) {
  return request<AdminConversationRecord>(`/admin/v1/conversations/${id(conversationId)}/close`, {
    method: 'POST', body: JSON.stringify(reason?.trim() ? { reason: reason.trim() } : {})
  })
}

export function updateAdminConversationInquiry(conversationId: string, params: UpdateAdminConversationInquiryParams) {
  return request<AdminConversationInquiry>(`/admin/v1/conversations/${id(conversationId)}/inquiry`, {
    method: 'PATCH', body: JSON.stringify(params)
  })
}
