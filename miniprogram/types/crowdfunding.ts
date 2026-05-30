import type { PaginatedResponse } from './common'

export type CrowdfundingStatus = 'pending' | 'funding' | 'success' | 'rejected'

export type CrowdfundingSortBy = 'time' | 'progress' | 'return'

export interface CrowdfundingModelSpecifications {
  seats?: number
  length?: number
  width?: number
  height?: number
  capacity?: number
  fuelType?: string
  transmission?: string
  [key: string]: unknown
}

export interface CrowdfundingVehicleModel {
  id: string
  name: string
  brand: string
  thumbnail: string
  images: string[]
  purchasePrice: number
  suggestedShares: number
  suggestedPricePerShare: number
  estimatedMonthlyIncome: number
  estimatedAnnualReturn: number
  description: string
  specifications: CrowdfundingModelSpecifications
  isRecommended: boolean
  projectCount: number
}

export interface CrowdfundingProjectModel {
  id: string
  name: string
  brand: string
  thumbnail: string
}

export interface CrowdfundingProjectInitiator {
  id: string
  name: string
  avatar: string
}

export interface CrowdfundingSuitabilityQuestion {
  id: string
  question: string
  requiredAnswer: boolean
}

export interface CrowdfundingSuitabilityAnswer {
  questionId: string
  answer: boolean
}

export interface CrowdfundingRiskDisclosure {
  version: string
  title: string
  summary: string
  projectSnapshot: {
    projectId: string
    projectNo: string
    title: string
    totalShares: number
    pricePerShare: number
    targetAmount: number
    estimatedMonthlyIncome: number
    estimatedAnnualReturn: number
    durationDays: number
  }
  items: string[]
  suitabilityQuestions: CrowdfundingSuitabilityQuestion[]
  requiredConfirmText: string
}

export interface CrowdfundingExitRuleDisclosure {
  version: string
  title: string
  summary: string
  projectSnapshot: {
    projectId: string
    projectNo: string
    title: string
    totalShares: number
    pricePerShare: number
    estimatedAnnualReturn: number
    status: string
  }
  items: string[]
  requiredConfirmText: string
}

export interface CrowdfundingProject {
  id: string
  projectNo: string
  title: string
  description: string
  images: string[]
  totalShares: number
  pricePerShare: number
  targetAmount: number
  soldShares: number
  remainingShares: number
  progress: number
  participantCount: number
  estimatedMonthlyIncome: number
  estimatedAnnualReturn: number
  durationDays: number
  status: CrowdfundingStatus
  statusText: string
  reviewRemark: string
  startTime: string
  endTime: string
  createdAt: string
  updatedAt: string
  contactName: string
  contactPhone: string
  initiator: CrowdfundingProjectInitiator
  model: CrowdfundingProjectModel
  myShares: number
  myInvestment: number
  myIncome: number
  isParticipated: boolean
  riskDisclosure: CrowdfundingRiskDisclosure
}

export interface CrowdfundingShareProject {
  id: string
  title: string
  status: CrowdfundingStatus
  statusText: string
  estimatedAnnualReturn: number
  totalShares?: number
  progress?: number
  contactName?: string
  contactPhone?: string
  model: CrowdfundingProjectModel
}

export interface CrowdfundingShare {
  id: string
  projectId: string
  shares: number
  amount: number
  holdingDays: number
  totalIncome: number
  project: CrowdfundingShareProject
  exitRuleDisclosure: CrowdfundingExitRuleDisclosure
}

export interface CrowdfundingStats {
  projectCount: number
  totalShares: number
  totalInvestment: number
  totalIncome: number
  averageReturn: number
  monthIncome: number
}

export interface CreateCrowdfundingProjectParams {
  modelId: string
  title: string
  description: string
  totalShares: number
  pricePerShare: number
  durationDays: number
  contactName: string
  contactPhone: string
  images?: string[]
}

export interface ParticipateCrowdfundingParams {
  projectId: string
  shareCount: number
  contactName: string
  contactPhone: string
  remark?: string
  riskDisclosureVersion: string
  riskConfirmed: true
  riskConfirmText: string
  suitabilityAnswers: CrowdfundingSuitabilityAnswer[]
}

export interface CrowdfundingModelQuery {
  page?: number
  pageSize?: number
}

export interface CrowdfundingProjectQuery {
  modelId?: string
  status?: CrowdfundingStatus
  sortBy?: CrowdfundingSortBy
  page?: number
  pageSize?: number
}

export interface CrowdfundingProjectsResponse extends PaginatedResponse<CrowdfundingProject> {}

export interface CrowdfundingModelsResponse extends PaginatedResponse<CrowdfundingVehicleModel> {}

export enum ParticipantType {
  INDIVIDUAL = 'individual',
  COMPANY = 'company'
}

export enum ShareTransactionStatus {
  LISTING = 'listing',
  TRADING = 'trading',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled'
}

export interface ShareTransaction {
  id: string
  projectId?: string
  shareId?: string
  project: {
    id: string
    title: string
    model: CrowdfundingProjectModel
    totalShares?: number
    progress?: number
    status?: CrowdfundingStatus | string
    statusText?: string
    estimatedAnnualReturn?: number
    contactName?: string
    contactPhone?: string
  }
  seller?: {
    id: string
    name: string
    avatar: string
  }
  quantity?: number
  shares?: number
  pricePerShare: number
  referencePrice: number
  priceChange: number
  returnRate?: number
  holdingDays?: number
  totalIncome?: number
  exitRuleVersion?: string
  exitConfirmedAt?: string | null
  exitConfirmText?: string | null
  status?: ShareTransactionStatus | string
  statusText?: string
  listedAt?: string
  createdAt?: string
  updatedAt?: string
}

export interface CrowdfundingIncomeRecord {
  id: string
  projectId?: string
  listingId?: string
  amount: number
  availableAmount?: number
  withdrawnAmount?: number
  pendingWithdrawalAmount?: number
  type?: string
  title?: string
  description?: string
  status?: string
  statusText?: string
  createdAt: string
}

export interface ShareMarketQuery {
  page?: number
  pageSize?: number
  sortBy?: string
  priceFilter?: string
}

export interface ListShareForSaleParams {
  shareId?: string
  projectId?: string
  quantity?: number
  shares?: number
  pricePerShare: number
  exitRuleVersion: string
  exitConfirmed: true
  exitConfirmText: string
}

export interface CrowdfundingSelfUseQuota {
  period: string
  total: number
  used: number
  remaining: number
}

export interface CrowdfundingSelfUseStore {
  id: string
  name: string
  address?: string
}

export interface CrowdfundingSelfUseAvailability {
  dates: string[]
  maxDaysPerMonth: number
  quota: CrowdfundingSelfUseQuota
  stores: CrowdfundingSelfUseStore[]
}

export interface CrowdfundingSelfUseBookingParams {
  projectId: string
  shareId?: string
  startDate: string
  endDate: string
  storeId?: string
  purpose?: string
}

export interface CrowdfundingWithdrawParams {
  amount: number
  method: string
  account: string
  projectId?: string
}
