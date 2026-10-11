import type { PaginationPayload } from './shared'

export type AdminHelpArticleStatus = 'published' | 'hidden' | (string & {})

export interface AdminHelpCategoryRecord {
  id: string
  name: string
  icon: string
  articleCount: number
  sort: number
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface AdminHelpCategoryListQuery {
  keyword?: string
  status?: string
}

export interface AdminHelpCategoryListPayload {
  categories: AdminHelpCategoryRecord[]
}

export interface AdminHelpArticleRecord {
  id: string
  categoryId: string
  categoryName: string
  title: string
  summary: string
  richContent: unknown
  views: number
  helpful: number
  isHot: boolean
  status: AdminHelpArticleStatus
  sort: number
  createdAt: string
  updatedAt: string
}

export interface AdminHelpArticleListQuery {
  categoryId?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminHelpArticleListPayload {
  articles: AdminHelpArticleRecord[]
  pagination: PaginationPayload
}

export interface UpdateAdminHelpArticleParams {
  categoryId?: string
  title?: string
  summary?: string
  richContent?: unknown
  isHot?: boolean
  status?: 'published' | 'hidden'
  sort?: number
}

export interface CreateAdminHelpArticleParams {
  id?: string
  categoryId: string
  title: string
  summary: string
  richContent: unknown
  isHot?: boolean
  status?: 'published' | 'hidden'
  sort?: number
}

export interface DeleteAdminHelpArticleResult {
  id: string
  deleted: boolean
}

export interface UpdateAdminHelpCategoryParams {
  name?: string
  icon?: string
  sort?: number
  active?: boolean
}

export type AdminFeedbackTicketStatus = 'pending' | 'processing' | 'waiting_user' | 'resolved' | 'closed' | (string & {})

export type AdminFeedbackTicketPriority = 'low' | 'normal' | 'high' | 'urgent' | (string & {})

export interface AdminFeedbackTicketAccountSummary {
  id: string
  phone: string
  nickname: string
  avatar?: string | null
}

export interface AdminFeedbackTicketLinkedOrder { id: string; orderNo: string; status?: string; contactPhone?: string }

export interface AdminFeedbackTicketLinkedVehicle { id: string; name: string; licensePlate?: string | null; storeId?: string }

export interface AdminFeedbackTicketLinkedAftersale { id: string; reportNo?: string; incidentNo?: string; reportType?: string; status?: string }

export interface AdminFeedbackTicketSla { firstResponseDueAt?: string | null; firstRespondedAt?: string | null; overdue: boolean }

export interface AdminFeedbackTicketRecordLog { id: string; action: string; actorId?: string | null; actorPhone?: string | null; remark: string; createdAt: string }

export interface AdminFeedbackQuickReply { id: string; title: string; content: string }

export interface AdminFeedbackTicketRecord {
  id: string
  accountId?: string | null
  account?: AdminFeedbackTicketAccountSummary | null
  category: string
  title: string
  content: string
  contactPhone: string
  images: string[]
  status: AdminFeedbackTicketStatus
  statusText?: string
  priority: AdminFeedbackTicketPriority
  assigneeId?: string | null
  tags: string[]
  linkedOrderId?: string | null
  linkedVehicleId?: string | null
  linkedAftersaleId?: string | null
  linkedOrder?: AdminFeedbackTicketLinkedOrder | null
  linkedVehicle?: AdminFeedbackTicketLinkedVehicle | null
  linkedAftersale?: AdminFeedbackTicketLinkedAftersale | null
  sla?: AdminFeedbackTicketSla
  records?: AdminFeedbackTicketRecordLog[]
  quickReplies?: AdminFeedbackQuickReply[]
  quickReplyId?: string | null
  handledById?: string | null
  handleRemark: string
  handledAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminFeedbackTicketListQuery {
  status?: string
  priority?: string
  category?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminFeedbackTicketListPayload {
  tickets: AdminFeedbackTicketRecord[]
  pagination: PaginationPayload
}

export interface UpdateAdminFeedbackTicketParams {
  status?: 'pending' | 'processing' | 'waiting_user' | 'resolved' | 'closed'
  priority?: 'low' | 'normal' | 'high' | 'urgent'
  assigneeId?: string | null
  tags?: string[]
  linkedOrderId?: string | null
  linkedVehicleId?: string | null
  linkedAftersaleId?: string | null
  quickReplyId?: string | null
  handleRemark?: string
}
