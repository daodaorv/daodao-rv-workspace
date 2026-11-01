import { get, post } from '@/utils/request'

import type {
  CrowdfundingIncomeRecord,
  CrowdfundingModelQuery,
  CrowdfundingProject,
  CrowdfundingProjectQuery,
  CrowdfundingShare,
  CrowdfundingStats,
  CrowdfundingVehicleModel,
  CrowdfundingWithdrawParams,
  CreateCrowdfundingProjectParams,
  ListShareForSaleParams,
  ParticipateCrowdfundingParams,
  ShareMarketQuery,
  ShareTransaction
} from '@/types/crowdfunding'
import type { PaginatedResponse } from '@/types/common'
import {
  buildCrowdfundingParticipationPayload,
  buildCrowdfundingWithdrawPayload,
  buildShareForSalePayload,
  normalizeCrowdfundingIncomeResponse,
  normalizeCrowdfundingModelListResponse,
  normalizeCrowdfundingModelSummary,
  normalizeCrowdfundingProject,
  normalizeCrowdfundingProjectListResponse,
  normalizeCrowdfundingShare,
  normalizeCrowdfundingShareList,
  normalizeShareMarketResponse,
  normalizeShareTransaction
} from '@/utils/crowdfunding'

export const getCrowdfundingModels = (params?: CrowdfundingModelQuery) => {
  return get<PaginatedResponse<CrowdfundingVehicleModel>>('/v1/crowdfunding/models', params).then((response) => ({
    ...response,
    data: normalizeCrowdfundingModelListResponse(response.data) as PaginatedResponse<CrowdfundingVehicleModel>
  }))
}

export const getCrowdfundingModelDetail = (id: string) => {
  return get<CrowdfundingVehicleModel>(`/v1/crowdfunding/models/${id}`).then((response) => ({
    ...response,
    data: normalizeCrowdfundingModelSummary(response.data as Record<string, unknown>)
  }))
}

export const createCrowdfundingProject = (data: CreateCrowdfundingProjectParams) => {
  return post<CrowdfundingProject>('/v1/crowdfunding/projects', data).then((response) => ({
    ...response,
    data: normalizeCrowdfundingProject(response.data as Record<string, unknown>)
  }))
}

export const getCrowdfundingProjects = (params?: CrowdfundingProjectQuery) => {
  return get<PaginatedResponse<CrowdfundingProject>>('/v1/crowdfunding/projects', params).then((response) => ({
    ...response,
    data: normalizeCrowdfundingProjectListResponse(response.data) as PaginatedResponse<CrowdfundingProject>
  }))
}

export const getCrowdfundingProjectDetail = (id: string) => {
  return get<CrowdfundingProject>(`/v1/crowdfunding/projects/${id}`).then((response) => ({
    ...response,
    data: normalizeCrowdfundingProject(response.data as Record<string, unknown>)
  }))
}

export const participateCrowdfunding = (data: ParticipateCrowdfundingParams) => {
  const payload = buildCrowdfundingParticipationPayload(data)

  return post('/v1/crowdfunding/participate', payload)
}

export const getMyCrowdfundingProjects = () => {
  return get<CrowdfundingProject[]>('/v1/crowdfunding/my-projects').then((response) => ({
    ...response,
    data: Array.isArray(response.data)
      ? response.data.map((item) => normalizeCrowdfundingProject(item as Record<string, unknown>))
      : []
  }))
}

export const getMyCrowdfundingShares = () => {
  return get<CrowdfundingShare[]>('/v1/crowdfunding/my-shares').then((response) => ({
    ...response,
    data: normalizeCrowdfundingShareList(response.data)
  }))
}

export const getCrowdfundingStats = () => {
  return get<CrowdfundingStats>('/v1/crowdfunding/statistics')
}

export const getShareDetail = (id: string) => {
  return get<CrowdfundingShare>(`/v1/crowdfunding/shares/${id}`).then((response) => ({
    ...response,
    data: normalizeCrowdfundingShare(response.data as Record<string, unknown>)
  }))
}

export const listShareForSale = (data: ListShareForSaleParams) => {
  const payload = buildShareForSalePayload(data)

  return post<ShareTransaction>('/v1/crowdfunding/shares/sell', payload).then((response) => ({
    ...response,
    data: normalizeShareTransaction(response.data as Record<string, unknown>)
  }))
}

export const getShareMarket = (params?: ShareMarketQuery) => {
  return get<PaginatedResponse<ShareTransaction>>('/v1/crowdfunding/share-market', params).then((response) => ({
    ...response,
    data: normalizeShareMarketResponse(response.data) as PaginatedResponse<ShareTransaction>
  }))
}

export const buyShare = (transactionId: string, paymentMethod: string) => {
  return post(`/v1/crowdfunding/shares/${transactionId}/buy`, { paymentMethod })
}

export const cancelShareListing = (transactionId: string) => {
  return post(`/v1/crowdfunding/shares/${transactionId}/cancel`)
}

export const getCrowdfundingIncome = (params?: { projectId?: string; page?: number; pageSize?: number }) => {
  return get<PaginatedResponse<CrowdfundingIncomeRecord>>('/v1/crowdfunding/income-records', params).then((response) => ({
    ...response,
    data: normalizeCrowdfundingIncomeResponse(response.data) as PaginatedResponse<CrowdfundingIncomeRecord>
  }))
}

export const getCrowdfundingMyTrades = () => {
  return get<Array<Record<string, unknown>>>('/v1/crowdfunding/my-trades')
}

export const getCrowdfundingWithdrawals = () => {
  return get<Array<Record<string, unknown>>>('/v1/crowdfunding/withdrawals')
}

export const withdrawCrowdfundingIncome = (data: CrowdfundingWithdrawParams) => {
  const payload = buildCrowdfundingWithdrawPayload(data)

  return post('/v1/crowdfunding/withdraw', payload)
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
  getCrowdfundingMyTrades,
  getCrowdfundingWithdrawals,
  withdrawCrowdfundingIncome,
}
