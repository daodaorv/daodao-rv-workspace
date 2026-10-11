import type { CrowdfundingModelListPayload, CrowdfundingModelRecord, CrowdfundingProjectListPayload, CrowdfundingProjectRecord, CrowdfundingProjectStatus, CrowdfundingShareLedgerListPayload, CrowdfundingShareLedgerRecord, CrowdfundingSubscriptionListPayload, CrowdfundingSubscriptionRecord, SubmitCrowdfundingModelParams } from '@/api/types/crowdfunding'

export type CrowdfundingProjectReviewAction = 'approve' | 'reject'

export type CrowdfundingProjectPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeCrowdfundingProjectListPayload = Partial<{
  projects: unknown
  pagination: Partial<Record<keyof CrowdfundingProjectPaginationState, unknown>> | null
}>

type UnsafeCrowdfundingModelListPayload = Partial<{
  models: unknown
  pagination: Partial<Record<keyof CrowdfundingProjectPaginationState, unknown>> | null
}>

type UnsafeCrowdfundingSubscriptionListPayload = Partial<{
  subscriptions: unknown
  pagination: Partial<Record<keyof CrowdfundingProjectPaginationState, unknown>> | null
}>

type UnsafeCrowdfundingShareLedgerListPayload = Partial<{
  ledgers: unknown
  pagination: Partial<Record<keyof CrowdfundingProjectPaginationState, unknown>> | null
}>

export function evaluateCrowdfundingProjectLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : fallback
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNumber(value: unknown, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  const parsed = typeof value === 'string' && value.trim() ? Number(value.trim()) : Number.NaN
  return Number.isFinite(parsed) ? parsed : fallback
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map(normalizeString).filter((item) => Boolean(item))
    : []
}

function normalizePagination(
  value: unknown,
  fallbackPagination: CrowdfundingProjectPaginationState,
  count: number
) {
  const pagination = isRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(pagination.current, fallbackPagination.current),
    pageSize: normalizePositiveInteger(pagination.pageSize, fallbackPagination.pageSize),
    total: normalizeNonNegativeInteger(pagination.total, count),
    pages: normalizeNonNegativeInteger(pagination.pages, fallbackPagination.pages)
  }
}

export function normalizeCrowdfundingProjectListPayload(
  payload: UnsafeCrowdfundingProjectListPayload | CrowdfundingProjectListPayload,
  fallbackPagination: CrowdfundingProjectPaginationState
) {
  const projects = Array.isArray(payload.projects) ? payload.projects as CrowdfundingProjectRecord[] : []

  return {
    projects,
    pagination: normalizePagination(payload.pagination, fallbackPagination, projects.length)
  }
}

export function normalizeCrowdfundingModelPayload(value: unknown): CrowdfundingModelRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    brand: normalizeString(source.brand),
    thumbnail: normalizeString(source.thumbnail),
    images: normalizeStringArray(source.images),
    purchasePrice: normalizeNumber(source.purchasePrice),
    suggestedShares: normalizePositiveInteger(source.suggestedShares, 0),
    suggestedPricePerShare: normalizeNumber(source.suggestedPricePerShare),
    estimatedMonthlyIncome: normalizeNumber(source.estimatedMonthlyIncome),
    estimatedAnnualReturn: normalizeNumber(source.estimatedAnnualReturn),
    description: normalizeString(source.description),
    specifications: isRecord(source.specifications) ? source.specifications : {},
    isRecommended: normalizeBoolean(source.isRecommended),
    sort: normalizeNonNegativeInteger(source.sort, 0),
    status: normalizeString(source.status) || 'inactive',
    projectCount: normalizeNonNegativeInteger(source.projectCount, 0),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeCrowdfundingModelListPayload(
  payload: UnsafeCrowdfundingModelListPayload | CrowdfundingModelListPayload,
  fallbackPagination: CrowdfundingProjectPaginationState
) {
  const models = Array.isArray(payload.models)
    ? payload.models.map(normalizeCrowdfundingModelPayload).filter((item) => Boolean(item.id))
    : []

  return {
    models,
    pagination: normalizePagination(payload.pagination, fallbackPagination, models.length)
  }
}

export function normalizeCrowdfundingSubscriptionPayload(value: unknown): CrowdfundingSubscriptionRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    subscriptionNo: normalizeString(source.subscriptionNo),
    projectId: normalizeString(source.projectId),
    projectNo: normalizeString(source.projectNo),
    projectTitle: normalizeString(source.projectTitle),
    projectStatus: normalizeString(source.projectStatus),
    accountId: normalizeString(source.accountId),
    account: isRecord(source.account)
      ? {
          id: normalizeString(source.account.id),
          phone: normalizeString(source.account.phone),
          nickname: normalizeString(source.account.nickname),
          avatar: normalizeString(source.account.avatar)
        }
      : { id: '' },
    model: isRecord(source.model)
      ? {
          id: normalizeString(source.model.id),
          name: normalizeString(source.model.name),
          brand: normalizeString(source.model.brand),
          thumbnail: normalizeString(source.model.thumbnail)
        }
      : null,
    shareCount: normalizeNonNegativeInteger(source.shareCount, 0),
    amount: normalizeNumber(source.amount),
    contactName: normalizeString(source.contactName),
    contactPhone: normalizeString(source.contactPhone),
    remark: normalizeString(source.remark),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeCrowdfundingSubscriptionListPayload(
  payload: UnsafeCrowdfundingSubscriptionListPayload | CrowdfundingSubscriptionListPayload,
  fallbackPagination: CrowdfundingProjectPaginationState
) {
  const subscriptions = Array.isArray(payload.subscriptions)
    ? payload.subscriptions.map(normalizeCrowdfundingSubscriptionPayload).filter((item) => Boolean(item.id))
    : []

  return {
    subscriptions,
    pagination: normalizePagination(payload.pagination, fallbackPagination, subscriptions.length)
  }
}

export function normalizeCrowdfundingShareLedgerPayload(value: unknown): CrowdfundingShareLedgerRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    projectId: normalizeString(source.projectId),
    projectNo: normalizeString(source.projectNo),
    projectTitle: normalizeString(source.projectTitle),
    projectStatus: normalizeString(source.projectStatus),
    account: isRecord(source.account)
      ? {
          id: normalizeString(source.account.id),
          phone: normalizeString(source.account.phone),
          nickname: normalizeString(source.account.nickname),
          avatar: normalizeString(source.account.avatar)
        }
      : { id: '' },
    model: isRecord(source.model)
      ? {
          id: normalizeString(source.model.id),
          name: normalizeString(source.model.name),
          brand: normalizeString(source.model.brand),
          thumbnail: normalizeString(source.model.thumbnail)
        }
      : null,
    shareCount: normalizeNonNegativeInteger(source.shareCount, 0),
    investmentAmount: normalizeNumber(source.investmentAmount),
    estimatedMonthlyIncome: normalizeNumber(source.estimatedMonthlyIncome),
    subscriptionCount: normalizeNonNegativeInteger(source.subscriptionCount, 0),
    latestSubscribedAt: normalizeString(source.latestSubscribedAt)
  }
}

export function normalizeCrowdfundingShareLedgerListPayload(
  payload: UnsafeCrowdfundingShareLedgerListPayload | CrowdfundingShareLedgerListPayload,
  fallbackPagination: CrowdfundingProjectPaginationState
) {
  const ledgers = Array.isArray(payload.ledgers)
    ? payload.ledgers.map(normalizeCrowdfundingShareLedgerPayload).filter((item) => Boolean(item.id))
    : []

  return {
    ledgers,
    pagination: normalizePagination(payload.pagination, fallbackPagination, ledgers.length)
  }
}

export function canReviewCrowdfundingProject(project: CrowdfundingProjectRecord) {
  return project.status === 'pending'
}

export function buildCrowdfundingProjectReviewPlan(options: {
  activeProjectId: string
  activeAction: CrowdfundingProjectReviewAction | ''
  project: CrowdfundingProjectRecord
  action: CrowdfundingProjectReviewAction
}) {
  if (options.activeProjectId || options.activeAction) {
    return {
      status: 'busy'
    } as const
  }

  const projectId = options.project.id.trim()

  if (!projectId) {
    return {
      status: 'invalid',
      reason: 'missing_project_id',
      message: '缺少众筹项目 ID'
    } as const
  }

  if (!canReviewCrowdfundingProject(options.project)) {
    return {
      status: 'not_reviewable',
      message: '当前众筹项目不支持审核'
    } as const
  }

  return {
    status: 'ready',
    projectId,
    projectNo: options.project.projectNo.trim() || projectId,
    action: options.action
  } as const
}

export function normalizeCrowdfundingStatusFilter(value: CrowdfundingProjectStatus | '') {
  return value || undefined
}

export function buildCrowdfundingModelSubmitPlan(options: {
  activeModelId: string
  form: SubmitCrowdfundingModelParams
}) {
  if (options.activeModelId) {
    return { status: 'busy' } as const
  }

  const payload: SubmitCrowdfundingModelParams = {}
  const modelId = normalizeString(options.form.id)
  const name = normalizeString(options.form.name)
  const brand = normalizeString(options.form.brand)
  const thumbnailAssetId = normalizeString(options.form.thumbnailAssetId)
  const imageAssetIds = normalizeStringArray(options.form.imageAssetIds)
  const purchasePrice = normalizeNumber(options.form.purchasePrice)
  const suggestedShares = normalizeNumber(options.form.suggestedShares)
  const suggestedPricePerShare = normalizeNumber(options.form.suggestedPricePerShare)
  const estimatedMonthlyIncome = normalizeNumber(options.form.estimatedMonthlyIncome)
  const estimatedAnnualReturn = normalizeNumber(options.form.estimatedAnnualReturn)
  const description = normalizeString(options.form.description)
  const status = normalizeString(options.form.status)

  if (!name) {
    return {
      status: 'invalid',
      message: '请填写车型名称'
    } as const
  }

  if (!brand) {
    return {
      status: 'invalid',
      message: '请填写车型品牌'
    } as const
  }

  if (purchasePrice <= 0) {
    return {
      status: 'invalid',
      message: '请填写有效采购价'
    } as const
  }

  if (modelId) {
    payload.id = modelId
  }
  payload.name = name
  payload.brand = brand
  if (thumbnailAssetId) {
    payload.thumbnailAssetId = thumbnailAssetId
  }
  if (imageAssetIds.length > 0) {
    payload.imageAssetIds = imageAssetIds
  }
  payload.purchasePrice = purchasePrice
  if (suggestedShares > 0) {
    payload.suggestedShares = suggestedShares
  }
  if (suggestedPricePerShare > 0) {
    payload.suggestedPricePerShare = suggestedPricePerShare
  }
  if (estimatedMonthlyIncome >= 0 && options.form.estimatedMonthlyIncome !== undefined) {
    payload.estimatedMonthlyIncome = estimatedMonthlyIncome
  }
  if (estimatedAnnualReturn >= 0 && options.form.estimatedAnnualReturn !== undefined) {
    payload.estimatedAnnualReturn = estimatedAnnualReturn
  }
  if (description) {
    payload.description = description
  }
  if (options.form.specifications && typeof options.form.specifications === 'object') {
    payload.specifications = options.form.specifications
  }
  if (typeof options.form.isRecommended === 'boolean') {
    payload.isRecommended = options.form.isRecommended
  }
  if (typeof options.form.sort === 'number') {
    payload.sort = options.form.sort
  }
  if (status) {
    payload.status = status as 'active' | 'inactive'
  }

  return {
    status: 'ready',
    modelId,
    payload
  } as const
}
