import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeReviewActionParam
} from './params'
import type { CrowdfundingModelRecord, CrowdfundingModelListPayload, CrowdfundingModelListQuery, CrowdfundingProjectListPayload, CrowdfundingProjectListQuery, CrowdfundingShareLedgerListPayload, CrowdfundingShareLedgerListQuery, CrowdfundingSubscriptionListPayload, CrowdfundingSubscriptionListQuery, ReviewCrowdfundingProjectParams, ReviewCrowdfundingProjectResult, SubmitCrowdfundingModelParams } from './types/crowdfunding'
import type { AdminUploadAssetPayload } from './types/shared'

function buildCrowdfundingProjectQuery(params?: CrowdfundingProjectListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildCrowdfundingModelQuery(params?: CrowdfundingModelListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildCrowdfundingAssetQuery(params?: CrowdfundingSubscriptionListQuery | CrowdfundingShareLedgerListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'projectId', input.projectId)
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function normalizeOptionalNumberParam(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (normalized === '' || normalized === null || normalized === undefined) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
}

function normalizeOptionalBooleanParam(value: unknown) {
  return typeof value === 'boolean' ? value : undefined
}

function normalizeOptionalStringArrayParam(value: unknown) {
  return Array.isArray(value)
    ? value
        .map((item) => normalizeOptionalStringParam(item))
        .filter((item): item is string => Boolean(item))
    : undefined
}

function buildCrowdfundingModelBody(data: Partial<SubmitCrowdfundingModelParams>) {
  const body: Record<string, unknown> = {}
  const id = normalizeOptionalStringParam(data.id)
  const name = normalizeOptionalStringParam(data.name)
  const brand = normalizeOptionalStringParam(data.brand)
  const thumbnailAssetId = normalizeOptionalStringParam(data.thumbnailAssetId)
  const imageAssetIds = normalizeOptionalStringArrayParam(data.imageAssetIds)
  const purchasePrice = normalizeOptionalNumberParam(data.purchasePrice)
  const suggestedShares = normalizeOptionalNumberParam(data.suggestedShares)
  const suggestedPricePerShare = normalizeOptionalNumberParam(data.suggestedPricePerShare)
  const estimatedMonthlyIncome = normalizeOptionalNumberParam(data.estimatedMonthlyIncome)
  const estimatedAnnualReturn = normalizeOptionalNumberParam(data.estimatedAnnualReturn)
  const description = normalizeOptionalStringParam(data.description)
  const isRecommended = normalizeOptionalBooleanParam(data.isRecommended)
  const sort = normalizeOptionalNumberParam(data.sort)
  const status = normalizeOptionalStringParam(data.status)
  const reason = normalizeOptionalStringParam(data.reason)

  if (id) {
    body.id = id
  }
  if (name) {
    body.name = name
  }
  if (brand) {
    body.brand = brand
  }
  if (thumbnailAssetId) {
    body.thumbnailAssetId = thumbnailAssetId
  }
  if (imageAssetIds && imageAssetIds.length > 0) {
    body.imageAssetIds = imageAssetIds
  }
  if (typeof purchasePrice === 'number') {
    body.purchasePrice = purchasePrice
  }
  if (typeof suggestedShares === 'number') {
    body.suggestedShares = suggestedShares
  }
  if (typeof suggestedPricePerShare === 'number') {
    body.suggestedPricePerShare = suggestedPricePerShare
  }
  if (typeof estimatedMonthlyIncome === 'number') {
    body.estimatedMonthlyIncome = estimatedMonthlyIncome
  }
  if (typeof estimatedAnnualReturn === 'number') {
    body.estimatedAnnualReturn = estimatedAnnualReturn
  }
  if (description) {
    body.description = description
  }
  if (data.specifications && typeof data.specifications === 'object' && !Array.isArray(data.specifications)) {
    body.specifications = data.specifications
  }
  if (typeof isRecommended === 'boolean') {
    body.isRecommended = isRecommended
  }
  if (typeof sort === 'number') {
    body.sort = sort
  }
  if (status) {
    body.status = status
  }
  if (reason) {
    body.reason = reason
  }

  return body
}

export function fetchCrowdfundingProjects(params?: CrowdfundingProjectListQuery) {
  return request<CrowdfundingProjectListPayload>(`/admin/v1/crowdfunding/projects${buildCrowdfundingProjectQuery(params)}`)
}

export function fetchCrowdfundingModels(params?: CrowdfundingModelListQuery) {
  return request<CrowdfundingModelListPayload>(`/admin/v1/crowdfunding/models${buildCrowdfundingModelQuery(params)}`)
}

export function createCrowdfundingModel(data: SubmitCrowdfundingModelParams) {
  return request<CrowdfundingModelRecord>('/admin/v1/crowdfunding/models', {
    method: 'POST',
    body: JSON.stringify(buildCrowdfundingModelBody(data))
  })
}

export function uploadCrowdfundingModelAsset(modelId: string, file: File, purpose: 'cover' | 'gallery' | 'detail' | 'video' = 'gallery') {
  const formData = new FormData()
  formData.append('file', file)
  return request<AdminUploadAssetPayload & { assetId: string; purpose: string }>(
    `/admin/v1/crowdfunding/models/${encodeRequiredPathParam(modelId, 'modelId')}/assets/upload?purpose=${encodeURIComponent(purpose)}`,
    { method: 'POST', body: formData }
  )
}

export function updateCrowdfundingModel(data: SubmitCrowdfundingModelParams & { id: string }) {
  const id = encodeRequiredPathParam(data.id, 'id')
  return request<CrowdfundingModelRecord>(`/admin/v1/crowdfunding/models/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(buildCrowdfundingModelBody({ ...data, id: undefined }))
  })
}

export function fetchCrowdfundingSubscriptions(params?: CrowdfundingSubscriptionListQuery) {
  return request<CrowdfundingSubscriptionListPayload>(
    `/admin/v1/crowdfunding/subscriptions${buildCrowdfundingAssetQuery(params)}`
  )
}

export function fetchCrowdfundingShareLedger(params?: CrowdfundingShareLedgerListQuery) {
  return request<CrowdfundingShareLedgerListPayload>(
    `/admin/v1/crowdfunding/share-ledger${buildCrowdfundingAssetQuery(params)}`
  )
}

export function reviewCrowdfundingProject(data: ReviewCrowdfundingProjectParams) {
  const input = data as Partial<ReviewCrowdfundingProjectParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)
  const body: { action: string; remark?: string } = {
    action: normalizeReviewActionParam(input?.action)
  }

  if (remark) {
    body.remark = remark
  }

  return request<ReviewCrowdfundingProjectResult>(
    `/admin/v1/crowdfunding/projects/${encodeRequiredPathParam(input?.id, 'id')}/review`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}
