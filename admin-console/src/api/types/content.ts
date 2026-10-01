export interface ContentBannerItem {
  id?: string
  title?: string
  image: string
  link?: string
  sort?: number
}

export interface ContentNoticeItem {
  id?: string
  content: string
  link?: string
  sort?: number
}

export type ContentPageStatus = 'draft' | 'published' | 'offline' | 'archived' | (string & {})

export type ContentPageBlockType =
  | 'banner'
  | 'notice'
  | 'visual_hero'
  | 'feature_card'
  | 'empty_state'
  | 'poster_template'
  | 'vehicle_recommendation'
  | 'activity_entry'
  | 'campsite_recommendation'
  | 'article_list'
  | 'customer_service'
  | (string & {})

export interface ContentPageBlockRecord {
  id: string
  type: ContentPageBlockType
  title: string
  sort: number
  enabled: boolean
  config: Record<string, unknown>
  createdAt?: string | null
  updatedAt?: string | null
}

export interface ContentPageVersionRecord {
  id: string
  pageKey: string
  versionNo: number
  status: string
  sourceVersionNo?: number | null
  remark: string
  createdById?: string | null
  createdAt: string
}

export interface ContentPageRecord {
  key: string
  title: string
  channel: string
  description: string
  status: ContentPageStatus
  publishedVersionNo: number | null
  publishedAt: string | null
  createdById?: string | null
  updatedById?: string | null
  createdAt: string
  updatedAt: string
  blocks: ContentPageBlockRecord[]
  versions: ContentPageVersionRecord[]
}

export interface ContentPageListQuery {
  channel?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface ContentPageListPayload {
  pages: ContentPageRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface CreateContentPageParams {
  key: string
  title: string
  channel?: string
  description?: string
}

export interface SaveContentPageDraftParams {
  blocks: ContentPageBlockRecord[]
  action?: 'save_draft' | 'publish'
  remark?: string
}

export interface PublishContentPageParams {
  remark?: string
}

export interface RollbackContentPageParams {
  versionNo: number
  remark?: string
}

export interface ContentPageValidationError {
  blockId: string
  field: string
  message: string
}

export interface ContentPagePreviewPayload {
  pageKey: string
  source: 'draft' | 'version' | string
  versionNo?: number
  validation: {
    ok: boolean
    errors: ContentPageValidationError[]
  }
  blocks: ContentPageBlockRecord[]
}
