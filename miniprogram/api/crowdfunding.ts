import { get, post } from '@/utils/request'
import { nextApiGet, nextApiPost, nextApiRequest } from '@/utils/next-api-routing'
import { NEXT_API_BASE_URL } from '@/config/api'
import {
  buildNextCrowdfundingParticipationPayload,
  canUseNextCrowdfundingParticipation
} from '@/utils/crowdfunding-next-adapter'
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
  return nextApiGet<PaginatedResponse<CrowdfundingVehicleModel>>('/v1/crowdfunding/models', params).then((response) => ({
    ...response,
    data: normalizeCrowdfundingModelListResponse(response.data) as PaginatedResponse<CrowdfundingVehicleModel>
  }))
}

export const getCrowdfundingModelDetail = (id: string) => {
  return nextApiGet<CrowdfundingVehicleModel>(`/v1/crowdfunding/models/${id}`).then((response) => ({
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
  return nextApiGet<PaginatedResponse<CrowdfundingProject>>('/v1/crowdfunding/projects', params).then((response) => ({
    ...response,
    data: normalizeCrowdfundingProjectListResponse(response.data) as PaginatedResponse<CrowdfundingProject>
  }))
}

export const getCrowdfundingProjectDetail = (id: string) => {
  return nextApiGet<CrowdfundingProject>(`/v1/crowdfunding/projects/${id}`).then((response) => ({
    ...response,
    data: normalizeCrowdfundingProject(response.data as Record<string, unknown>)
  }))
}

export const participateCrowdfunding = (data: ParticipateCrowdfundingParams) => {
  const payload = buildCrowdfundingParticipationPayload(data)
  const useNext = Boolean(NEXT_API_BASE_URL && canUseNextCrowdfundingParticipation(data))
  return useNext
    ? nextApiPost('/v1/crowdfunding/participate', buildNextCrowdfundingParticipationPayload(data))
    : post('/v1/crowdfunding/participate', payload)
}

export const getMyCrowdfundingProjects = () => {
  const call = NEXT_API_BASE_URL ? nextApiGet<CrowdfundingProject[]> : get<CrowdfundingProject[]>
  return call('/v1/crowdfunding/my-projects').then((response) => ({
    ...response,
    data: Array.isArray(response.data)
      ? response.data.map((item) => normalizeCrowdfundingProject(item as Record<string, unknown>))
      : []
  }))
}

export const getMyCrowdfundingShares = () => {
  const call = NEXT_API_BASE_URL ? nextApiGet<CrowdfundingShare[]> : get<CrowdfundingShare[]>
  return call('/v1/crowdfunding/my-shares').then((response) => ({
    ...response,
    data: normalizeCrowdfundingShareList(response.data)
  }))
}

export const getCrowdfundingStats = () => {
  return (NEXT_API_BASE_URL ? nextApiGet<CrowdfundingStats> : get<CrowdfundingStats>)('/v1/crowdfunding/statistics')
}

export const getShareDetail = (id: string) => {
  const call = NEXT_API_BASE_URL ? nextApiGet<CrowdfundingShare> : get<CrowdfundingShare>
  return call(`/v1/crowdfunding/shares/${id}`).then((response) => ({
    ...response,
    data: normalizeCrowdfundingShare(response.data as Record<string, unknown>)
  }))
}

export const listShareForSale = (data: ListShareForSaleParams) => {
  const payload = buildShareForSalePayload(data)
  const useNext = Boolean(NEXT_API_BASE_URL && /^\d+$/.test(String(payload.shareId || '')) && payload.clientRequestId)
  const call = useNext ? nextApiPost<ShareTransaction> : post<ShareTransaction>
  return call('/v1/crowdfunding/shares/sell', payload).then((response) => ({
    ...response,
    data: normalizeShareTransaction(response.data as Record<string, unknown>)
  }))
}

export const getShareMarket = (params?: ShareMarketQuery) => {
  const call = NEXT_API_BASE_URL ? nextApiGet<PaginatedResponse<ShareTransaction>> : get<PaginatedResponse<ShareTransaction>>
  return call('/v1/crowdfunding/share-market', params).then((response) => ({
    ...response,
    data: normalizeShareMarketResponse(response.data) as PaginatedResponse<ShareTransaction>
  }))
}

export const buyShare = (transactionId: string, paymentMethod: string) => {
  const useNext = Boolean(NEXT_API_BASE_URL && /^\d+$/.test(transactionId) && paymentMethod === 'wallet')
  return (useNext ? nextApiPost : post)(`/v1/crowdfunding/shares/${transactionId}/buy`, { paymentMethod })
}

export const cancelShareListing = (transactionId: string) => {
  const useNext = Boolean(NEXT_API_BASE_URL && /^\d+$/.test(transactionId))
  return (useNext ? nextApiPost : post)(`/v1/crowdfunding/shares/${transactionId}/cancel`)
}

export const getCrowdfundingIncome = (params?: { projectId?: string; page?: number; pageSize?: number }) => {
  const call = NEXT_API_BASE_URL ? nextApiGet<PaginatedResponse<CrowdfundingIncomeRecord>> : get<PaginatedResponse<CrowdfundingIncomeRecord>>
  return call('/v1/crowdfunding/income-records', params).then((response) => ({
    ...response,
    data: normalizeCrowdfundingIncomeResponse(response.data) as PaginatedResponse<CrowdfundingIncomeRecord>
  }))
}

export const getCrowdfundingMyTrades = () => {
  const call = NEXT_API_BASE_URL ? nextApiGet<Array<Record<string, unknown>>> : get<Array<Record<string, unknown>>>
  return call('/v1/crowdfunding/my-trades')
}

export const getCrowdfundingWithdrawals = () => {
  const call = NEXT_API_BASE_URL ? nextApiGet<Array<Record<string, unknown>>> : get<Array<Record<string, unknown>>>
  return call('/v1/crowdfunding/withdrawals')
}

export const withdrawCrowdfundingIncome = (data: CrowdfundingWithdrawParams) => {
  const payload = buildCrowdfundingWithdrawPayload(data)
  const useNext = Boolean(NEXT_API_BASE_URL && payload.clientRequestId && payload.clientRequestId.length <= 80)
  return useNext
    ? nextApiRequest({ url: '/v1/crowdfunding/withdraw', method: 'POST', data: payload, header: { 'idempotency-key': payload.clientRequestId } })
    : post('/v1/crowdfunding/withdraw', payload)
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
