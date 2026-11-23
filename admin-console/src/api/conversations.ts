import { request } from './http'
import type { AdminConversationInquiry, AdminConversationListPayload, AdminConversationMessage, AdminConversationRecord, UpdateAdminConversationInquiryParams } from './types/reception'

function id(value: string) {
  const normalized = value.trim()
  if (!normalized) throw new TypeError('conversationId is required')
  return encodeURIComponent(normalized)
}

export function fetchAdminConversations(params: { status?: string; channel?: string; channelAccountId?: string; keyword?: string; page?: number; pageSize?: number } = {}, signal?: AbortSignal) {
  const query = new URLSearchParams()
  if (params.status?.trim()) query.set('status', params.status.trim())
  if (params.channel?.trim()) query.set('channel', params.channel.trim())
  if (params.channelAccountId) query.set('channelAccountId', params.channelAccountId)
  if (params.keyword?.trim()) query.set('keyword', params.keyword.trim())
  if (params.page) query.set('page', String(params.page))
  if (params.pageSize) query.set('pageSize', String(params.pageSize))
  const suffix = query.size ? `?${query.toString()}` : ''
  return request<AdminConversationListPayload>(`/admin/v1/conversations${suffix}`, { signal })
}

export function fetchAdminConversationDetail(conversationId: string, signal?: AbortSignal) {
  return request<AdminConversationRecord>(`/admin/v1/conversations/${id(conversationId)}`, { signal })
}

export function replyAdminConversation(conversationId: string, content: string, requestId = crypto.randomUUID() as string) {
  const normalized = content.trim()
  if (!normalized) throw new TypeError('reply content is required')
  return request<AdminConversationMessage>(`/admin/v1/conversations/${id(conversationId)}/replies`, {
    method: 'POST', body: JSON.stringify({ content: normalized, requestId })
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
