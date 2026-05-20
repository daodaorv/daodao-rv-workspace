import type {
  HostingOwnerCarApplicationListPayload,
  HostingOwnerCarApplicationRecord,
  HostingOwnerCarApplicationStatus,
  ReviewHostingOwnerCarApplicationResult
} from '@/api/types'

export type HostingOwnerCarReviewAction = 'approve' | 'reject'

export type HostingOwnerCarPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeHostingOwnerCarListPayload = Partial<{
  applications: unknown
  pagination: Partial<Record<keyof HostingOwnerCarPaginationState, unknown>> | null
}>
type UnsafeHostingOwnerCarApplicationRecord = Partial<
  Record<keyof HostingOwnerCarApplicationRecord, unknown>
>

export function evaluateHostingOwnerCarLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value : undefined
}

function normalizeNullableString(value: unknown) {
  if (value === null) {
    return null
  }

  return typeof value === 'string' ? value : undefined
}

function normalizeTrimmedNullableString(value: unknown) {
  if (value === null) {
    return null
  }

  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized || undefined
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

export function normalizeHostingOwnerCarStatusFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeHostingOwnerCarApplicationPayload(
  item: unknown
): HostingOwnerCarApplicationRecord {
  const application = item && typeof item === 'object' && !Array.isArray(item)
    ? item as UnsafeHostingOwnerCarApplicationRecord
    : {}

  return {
    id: normalizeString(application.id),
    applicationNo: normalizeString(application.applicationNo),
    ownerName: normalizeString(application.ownerName),
    phone: normalizeString(application.phone),
    cityId: normalizeString(application.cityId),
    cityName: normalizeString(application.cityName),
    storeId: normalizeString(application.storeId),
    storeName: normalizeString(application.storeName),
    licenseImage: normalizeNullableString(application.licenseImage),
    photos: normalizeStringArray(application.photos),
    status: normalizeString(application.status) as HostingOwnerCarApplicationStatus,
    reviewRemark: normalizeNullableString(application.reviewRemark),
    createdAt: normalizeString(application.createdAt),
    updatedAt: normalizeOptionalString(application.updatedAt),
    reviewedAt: normalizeNullableString(application.reviewedAt),
    fulfillmentTaskId: normalizeNullableString(application.fulfillmentTaskId),
    fulfillmentTaskNo: normalizeNullableString(application.fulfillmentTaskNo),
    fulfillmentTaskStatus: normalizeNullableString(application.fulfillmentTaskStatus),
    fulfillmentAssigneeId: normalizeTrimmedNullableString(application.fulfillmentAssigneeId),
    fulfillmentAssigneeName: normalizeTrimmedNullableString(application.fulfillmentAssigneeName),
    fulfillmentAssigneePhone: normalizeTrimmedNullableString(application.fulfillmentAssigneePhone),
    assetStatus: normalizeTrimmedNullableString(application.assetStatus),
    vin: normalizeTrimmedNullableString(application.vin),
    vehicleId: normalizeTrimmedNullableString(application.vehicleId),
    bindingId: normalizeTrimmedNullableString(application.bindingId),
    contractNo: normalizeTrimmedNullableString(application.contractNo),
    contractFileUrl: normalizeTrimmedNullableString(application.contractFileUrl),
    signatureAssetUrl: normalizeTrimmedNullableString(application.signatureAssetUrl),
    onboardedAt: normalizeTrimmedNullableString(application.onboardedAt)
  }
}

export function normalizeHostingOwnerCarPagination(
  value: Partial<Record<keyof HostingOwnerCarPaginationState, unknown>> | null | undefined,
  fallback: HostingOwnerCarPaginationState,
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

export function normalizeHostingOwnerCarListPayload(
  payload: UnsafeHostingOwnerCarListPayload | HostingOwnerCarApplicationListPayload,
  fallbackPagination: HostingOwnerCarPaginationState
) {
  const applications = Array.isArray(payload.applications)
    ? payload.applications.map((item) => normalizeHostingOwnerCarApplicationPayload(item))
    : []

  return {
    applications,
    pagination: normalizeHostingOwnerCarPagination(payload.pagination, fallbackPagination, applications.length)
  }
}

export function canReviewHostingOwnerCarApplication(application: HostingOwnerCarApplicationRecord) {
  return application.status === 'pending'
}

export function buildHostingOwnerCarReviewPlan(options: {
  activeApplicationId: string
  activeAction: HostingOwnerCarReviewAction | ''
  application: HostingOwnerCarApplicationRecord
  action: HostingOwnerCarReviewAction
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
      message: '缺少自有车托管申请 ID'
    } as const
  }

  if (!canReviewHostingOwnerCarApplication(options.application)) {
    return {
      status: 'not_reviewable',
      message: '当前自有车托管申请不支持审核'
    } as const
  }

  return {
    status: 'ready',
    applicationId,
    applicationNo: options.application.applicationNo.trim() || applicationId,
    action: options.action
  } as const
}

export function buildHostingOwnerCarReviewSuccessPlan(
  result: ReviewHostingOwnerCarApplicationResult,
  action: HostingOwnerCarReviewAction
) {
  const applicationNo = result.applicationNo.trim() || result.id.trim()
  const taskId = typeof result.fulfillmentTaskId === 'string' ? result.fulfillmentTaskId.trim() : ''
  const taskNo = typeof result.fulfillmentTaskNo === 'string' ? result.fulfillmentTaskNo.trim() : ''

  if (action === 'approve' && taskId) {
    return {
      status: 'reload_with_assignment',
      applicationNo,
      taskId,
      taskNo: taskNo || null
    } as const
  }

  return {
    status: 'reload',
    applicationNo
  } as const
}
