import type { PaginationPayload } from './shared'

export type CrowdfundingProjectStatus = 'pending' | 'funding' | 'success' | 'rejected'

export interface CrowdfundingProjectInitiator {
  id: string
  name: string
  avatar?: string | null
}

export interface CrowdfundingProjectModel {
  id: string
  name: string
  brand?: string | null
  thumbnail?: string | null
}

export interface CrowdfundingProjectRecord {
  id: string
  projectNo: string
  modelId?: string | null
  title: string
  description?: string | null
  images?: string[]
  totalShares: number
  pricePerShare: number
  targetAmount?: number | null
  soldShares: number
  remainingShares: number
  progress: number
  participantCount: number
  estimatedMonthlyIncome?: number | null
  estimatedAnnualReturn?: number | null
  status: CrowdfundingProjectStatus | (string & {})
  statusText?: string | null
  reviewRemark?: string | null
  reviewedAt?: string | null
  durationDays?: number | null
  startTime?: string | null
  endTime?: string | null
  createdAt: string
  updatedAt?: string
  initiator?: CrowdfundingProjectInitiator | null
  model?: CrowdfundingProjectModel | null
  myShares?: number
  isParticipated?: boolean
}

export interface CrowdfundingProjectListQuery {
  status?: CrowdfundingProjectStatus
  page?: number
  pageSize?: number
}

export interface CrowdfundingProjectListPayload {
  projects: CrowdfundingProjectRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface ReviewCrowdfundingProjectParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface ReviewCrowdfundingProjectResult {
  id: string
  projectNo: string
  action: 'approve' | 'reject'
  status: CrowdfundingProjectStatus | (string & {})
  reviewRemark?: string | null
  reviewedAt?: string | null
}

export type CrowdfundingModelStatus = 'active' | 'inactive' | (string & {})

export interface CrowdfundingModelRecord {
  id: string
  name: string
  brand: string
  thumbnail?: string | null
  images?: string[]
  purchasePrice: number
  suggestedShares: number
  suggestedPricePerShare: number
  estimatedMonthlyIncome: number
  estimatedAnnualReturn: number
  description?: string | null
  specifications?: Record<string, unknown>
  isRecommended: boolean
  sort: number
  status: CrowdfundingModelStatus
  projectCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface CrowdfundingModelListQuery {
  status?: CrowdfundingModelStatus
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CrowdfundingModelListPayload {
  models: CrowdfundingModelRecord[]
  pagination: PaginationPayload
}

export interface SubmitCrowdfundingModelParams {
  id?: string
  name?: string
  brand?: string
  thumbnailAssetId?: string
  imageAssetIds?: string[]
  purchasePrice?: number
  suggestedShares?: number
  suggestedPricePerShare?: number
  estimatedMonthlyIncome?: number
  estimatedAnnualReturn?: number
  description?: string
  specifications?: Record<string, unknown>
  isRecommended?: boolean
  sort?: number
  status?: 'active' | 'inactive'
  reason?: string
}

export interface CrowdfundingSubscriptionRecord {
  id: string
  subscriptionNo: string
  projectId: string
  projectNo: string
  projectTitle: string
  projectStatus: CrowdfundingProjectStatus | (string & {})
  accountId: string
  account: {
    id: string
    phone?: string | null
    nickname?: string | null
    avatar?: string | null
  }
  model?: CrowdfundingProjectModel | null
  shareCount: number
  amount: number
  contactName?: string | null
  contactPhone?: string | null
  remark?: string | null
  createdAt: string
  updatedAt?: string
}

export interface CrowdfundingSubscriptionListQuery {
  projectId?: string
  accountId?: string
  status?: CrowdfundingProjectStatus
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CrowdfundingSubscriptionListPayload {
  subscriptions: CrowdfundingSubscriptionRecord[]
  pagination: PaginationPayload
}

export interface CrowdfundingShareLedgerRecord {
  id: string
  projectId: string
  projectNo: string
  projectTitle: string
  projectStatus: CrowdfundingProjectStatus | (string & {})
  account: {
    id: string
    phone?: string | null
    nickname?: string | null
    avatar?: string | null
  }
  model?: CrowdfundingProjectModel | null
  shareCount: number
  investmentAmount: number
  estimatedMonthlyIncome: number
  subscriptionCount: number
  latestSubscribedAt: string
}

export interface CrowdfundingShareLedgerListQuery {
  projectId?: string
  accountId?: string
  status?: CrowdfundingProjectStatus
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CrowdfundingShareLedgerListPayload {
  ledgers: CrowdfundingShareLedgerRecord[]
  pagination: PaginationPayload
}
