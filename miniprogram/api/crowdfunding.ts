import { get, post } from '@/utils/request'
import type {
  CrowdfundingIncomeRecord,
  CrowdfundingModelQuery,
  CrowdfundingProject,
  CrowdfundingProjectQuery,
  CrowdfundingShare,
  CrowdfundingStats,
  CrowdfundingVehicleModel,
  CreateCrowdfundingProjectParams,
  ListShareForSaleParams,
  ParticipateCrowdfundingParams,
  ShareMarketQuery,
  ShareTransaction
} from '@/types/crowdfunding'
import type { PaginatedResponse } from '@/types/common'

export const getCrowdfundingModels = (params?: CrowdfundingModelQuery) => {
  return get<PaginatedResponse<CrowdfundingVehicleModel>>('/v1/crowdfunding/models', params)
}

export const getCrowdfundingModelDetail = (id: string) => {
  return get<CrowdfundingVehicleModel>(`/v1/crowdfunding/models/${id}`)
}

export const createCrowdfundingProject = (data: CreateCrowdfundingProjectParams) => {
  return post<CrowdfundingProject>('/v1/crowdfunding/projects', data)
}

export const getCrowdfundingProjects = (params?: CrowdfundingProjectQuery) => {
  return get<PaginatedResponse<CrowdfundingProject>>('/v1/crowdfunding/projects', params)
}

export const getCrowdfundingProjectDetail = (id: string) => {
  return get<CrowdfundingProject>(`/v1/crowdfunding/projects/${id}`)
}

export const participateCrowdfunding = (data: ParticipateCrowdfundingParams) => {
  return post('/v1/crowdfunding/participate', data)
}

export const getMyCrowdfundingProjects = () => {
  return get<CrowdfundingProject[]>('/v1/crowdfunding/my-projects')
}

export const getMyCrowdfundingShares = () => {
  return get<CrowdfundingShare[]>('/v1/crowdfunding/my-shares')
}

export const getCrowdfundingStats = () => {
  return get<CrowdfundingStats>('/v1/crowdfunding/statistics')
}

export const getShareDetail = (id: string) => {
  return get<CrowdfundingShare>(`/v1/crowdfunding/shares/${id}`)
}

export const listShareForSale = (data: ListShareForSaleParams) => {
  return post<ShareTransaction>('/v1/crowdfunding/shares/sell', data)
}

export const getShareMarket = (params?: ShareMarketQuery) => {
  return get<PaginatedResponse<ShareTransaction>>('/v1/crowdfunding/share-transactions', params)
}

export const buyShare = (transactionId: string, paymentMethod: string) => {
  return post(`/v1/crowdfunding/shares/buy/${transactionId}`, { paymentMethod })
}

export const cancelShareListing = (transactionId: string) => {
  return post(`/v1/crowdfunding/shares/cancel/${transactionId}`)
}

export const getCrowdfundingIncome = (params?: { projectId?: string; page?: number; pageSize?: number }) => {
  return get<PaginatedResponse<CrowdfundingIncomeRecord>>('/v1/crowdfunding/income-records', params)
}

export const withdrawCrowdfundingIncome = (data: { amount: number; method: string; account: string }) => {
  return post('/v1/crowdfunding/withdraw', data)
}

export default {
  getCrowdfundingModels,
  getCrowdfundingModelDetail,
  createCrowdfundingProject,
  getCrowdfundingProjects,
  getCrowdfundingProjectDetail,
  participateCrowdfunding,
  getMyCrowdfundingProjects,
  getMyCrowdfundingShares,
  getCrowdfundingStats,
  getShareDetail,
  listShareForSale,
  getShareMarket,
  buyShare,
  cancelShareListing,
  getCrowdfundingIncome,
  withdrawCrowdfundingIncome
}
