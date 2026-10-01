import type { PaginationPayload } from './shared'

export type AdminAgreementVersionStatus = 'draft' | 'published' | 'archived' | (string & {})

export interface AdminAgreementVersionRecord {
  id: string
  type: string
  version: string
  title: string
  summary: string
  content: string
  status: AdminAgreementVersionStatus
  effectiveAt?: string | null
  publishedAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminAgreementVersionListQuery {
  type?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminAgreementVersionListPayload {
  agreements: AdminAgreementVersionRecord[]
  pagination: PaginationPayload
}

export interface CreateAdminAgreementVersionParams {
  type: string
  version: string
  title: string
  summary?: string
  content: string
  status?: 'draft' | 'published' | 'archived'
  effectiveAt?: string
}

export interface UpdateAdminAgreementVersionParams {
  title?: string
  summary?: string
  content?: string
  status?: 'draft' | 'published' | 'archived'
  effectiveAt?: string | null
}
