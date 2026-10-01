import type { PaginationPayload } from './shared'

export type AdminConversationStatus = 'open' | 'closed'

export interface AdminCustomerIdentitySummary {
  id: string
  channel: string
  externalId: string
  displayName?: string | null
  phone?: string | null
  account?: { id: string; phone: string; nickname: string; status?: string } | null
}

export interface AdminConversationOrderContext {
  id: string
  orderNo: string
  status: string
  contactName: string
  contactPhone: string
  createdAt: string
}

export interface AdminConversationInquiry {
  id: string
  conversationId: string
  type: string
  status: 'collecting' | 'confirmed' | 'cancelled' | (string & {})
  summary?: string | null
  details: Record<string, unknown>
  updatedById?: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminConversationMessage {
  id: string
  conversationId: string
  direction: 'inbound' | 'outbound' | (string & {})
  authorType: 'customer' | 'admin' | 'system' | (string & {})
  authorAccountId?: string | null
  authorAccount?: { id: string; phone: string; nickname: string } | null
  content: string
  externalMessageId?: string | null
  sendStatus?: 'pending' | 'sent' | 'failed' | null
  metadata: Record<string, unknown>
  createdAt: string
}

export interface AdminConversationRecord {
  id: string
  subject?: string | null
  status: AdminConversationStatus
  lastMessageAt?: string | null
  closedAt?: string | null
  createdAt: string
  updatedAt: string
  customerIdentity: AdminCustomerIdentitySummary
  linkedOrder?: AdminConversationOrderContext | null
  inquiry?: AdminConversationInquiry | null
  messages?: AdminConversationMessage[]
}

export interface AdminConversationListPayload {
  conversations: AdminConversationRecord[]
  pagination: PaginationPayload
}

export interface AdminConversationContextPayload {
  conversationId: string
  customerIdentity: AdminCustomerIdentitySummary
  linkedOrder?: AdminConversationOrderContext | null
  inquiry?: AdminConversationInquiry | null
}

export interface UpdateAdminConversationInquiryParams {
  type?: string
  status?: 'collecting' | 'confirmed' | 'cancelled'
  summary?: string | null
  details?: Record<string, unknown>
}
