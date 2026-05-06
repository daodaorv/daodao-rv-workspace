import type {
  HostingPurchaseApplicationApplicant,
  HostingPurchaseApplicationListPayload,
  HostingPurchaseApplicationModel,
  HostingPurchaseApplicationRecord,
  HostingPurchaseApplicationStatus
} from '@/api/types'

export type HostingPurchaseReviewAction = 'approve' | 'reject'

export type HostingPurchasePaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeHostingPurchaseListPayload = Partial<{
  applications: unknown
  pagination: Partial<Record<keyof HostingPurchasePaginationState, unknown>> | null
}>
type UnsafeHostingPurchaseApplicationRecord = Partial<
  Record<keyof HostingPurchaseApplicationRecord, unknown>
>
type UnsafeHostingPurchaseApplicant = Partial<Record<keyof HostingPurchaseApplicationApplicant, unknown>>
type UnsafeHostingPurchaseModel = Partial<Record<keyof HostingPurchaseApplicationModel, unknown>>

export function evaluateHostingPurchaseLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function normalizeNullableString(value: unknown) {
  if (value === null) {
    return null
  }

  return typeof value === 'string' ? value : undefined
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value : undefined
}

function normalizeNullableNumber(value: unknown) {
  if (value === null) {
    return null
  }

  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

export function normalizeHostingPurchaseStatusFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

function normalizeHostingPurchaseApplicant(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const applicant = value as UnsafeHostingPurchaseApplicant

  return {
    id: normalizeString(applicant.id),
    nickname: normalizeString(applicant.nickname),
    phone: normalizeString(applicant.phone)
  }
}

function normalizeHostingPurchaseModel(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const model = value as UnsafeHostingPurchaseModel

  return {
    id: normalizeString(model.id),
    name: normalizeString(model.name),
    brand: normalizeNullableString(model.brand),
    image: normalizeNullableString(model.image)
  }
}

export function normalizeHostingPurchaseApplicationPayload(
  item: unknown
): HostingPurchaseApplicationRecord {
  const application = item && typeof item === 'object' && !Array.isArray(item)
    ? item as UnsafeHostingPurchaseApplicationRecord
    : {}

  return {
    id: normalizeString(application.id),
    applicationNo: normalizeString(application.applicationNo),
    source: normalizeString(application.source),
    modelId: normalizeNullableString(application.modelId),
    modelName: normalizeNullableString(application.modelName),
    contactName: normalizeString(application.contactName),
    contactPhone: normalizeString(application.contactPhone),
    city: normalizeNullableString(application.city),
    purchaseMethod: normalizeNullableString(application.purchaseMethod),
    budget: normalizeNullableNumber(application.budget),
    remark: normalizeNullableString(application.remark),
    status: normalizeString(application.status) as HostingPurchaseApplicationStatus,
    reviewRemark: normalizeNullableString(application.reviewRemark),
    reviewedAt: normalizeNullableString(application.reviewedAt),
    createdAt: normalizeString(application.createdAt),
    updatedAt: normalizeOptionalString(application.updatedAt),
    applicant: normalizeHostingPurchaseApplicant(application.applicant),
    model: normalizeHostingPurchaseModel(application.model)
  }
}

export function normalizeHostingPurchasePagination(
  value: Partial<Record<keyof HostingPurchasePaginationState, unknown>> | null | undefined,
  fallback: HostingPurchasePaginationState,
  applicationCount: number
) {
  const pagination = value && typeof value === 'object' && !Array.isArray(value) ? value : {}

  return {
    current: normalizePositiveInteger(pagination.current, fallback.current),
    pageSize: normalizePositiveInteger(pagination.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(pagination.total, applicationCount),
    pages: normalizeNonNegativeInteger(pagination.pages, fallback.pages)
  }
}

export function normalizeHostingPurchaseListPayload(
  payload: UnsafeHostingPurchaseListPayload | HostingPurchaseApplicationListPayload,
  fallbackPagination: HostingPurchasePaginationState
) {
  const applications = Array.isArray(payload.applications)
    ? payload.applications.map((item) => normalizeHostingPurchaseApplicationPayload(item))
    : []

  return {
    applications,
    pagination: normalizeHostingPurchasePagination(payload.pagination, fallbackPagination, applications.length)
  }
}

export function canReviewHostingPurchaseApplication(application: HostingPurchaseApplicationRecord) {
  return application.status === 'pending'
}

export function buildHostingPurchaseReviewPlan(options: {
  activeApplicationId: string
  activeAction: HostingPurchaseReviewAction | ''
  application: HostingPurchaseApplicationRecord
  action: HostingPurchaseReviewAction
}) {
  if (options.activeApplicationId || options.activeAction) {
    return {
      status: 'busy'
    } as const
  }

  const applicationId = options.application.id.trim()

  if (!applicationId) {
    return {
      status: 'invalid',
      reason: 'missing_application_id',
      message: '缺少托管购车申请 ID'
    } as const
  }

  if (!canReviewHostingPurchaseApplication(options.application)) {
    return {
      status: 'not_reviewable',
      message: '当前托管购车申请不支持审核'
    } as const
  }

  return {
    status: 'ready',
    applicationId,
    applicationNo: options.application.applicationNo.trim() || applicationId,
    action: options.action
  } as const
}
