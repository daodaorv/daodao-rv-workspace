import type {
  HostingSelfUseRequestApplicant,
  HostingSelfUseRequestListPayload,
  HostingSelfUseRequestRecord,
  HostingSelfUseRequestStatus,
  ReviewHostingSelfUseRequestResult
} from '@/api/types'

export type HostingSelfUseReviewAction = 'approve' | 'reject'

export type HostingSelfUsePaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeHostingSelfUseListPayload = Partial<{
  applications: unknown
  pagination: Partial<Record<keyof HostingSelfUsePaginationState, unknown>> | null
}>
type UnsafeHostingSelfUseRequestRecord = Partial<
  Record<keyof HostingSelfUseRequestRecord, unknown>
>
type UnsafeHostingSelfUseApplicant = Partial<Record<keyof HostingSelfUseRequestApplicant, unknown>>

export function evaluateHostingSelfUseLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function normalizeTrimmedString(value: unknown) {
  return normalizeString(value).trim()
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

function normalizeNullableTrimmedString(value: unknown) {
  if (value === null) {
    return null
  }

  return typeof value === 'string' ? value.trim() : undefined
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : fallback
}

export function normalizeHostingSelfUseStatusFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

function normalizeHostingSelfUseApplicant(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const applicant = value as UnsafeHostingSelfUseApplicant

  return {
    id: normalizeString(applicant.id),
    nickname: normalizeString(applicant.nickname),
    phone: normalizeString(applicant.phone)
  }
}

export function normalizeHostingSelfUseRequestPayload(
  item: unknown
): HostingSelfUseRequestRecord {
  const application = item && typeof item === 'object' && !Array.isArray(item)
    ? item as UnsafeHostingSelfUseRequestRecord
    : {}

  return {
    id: normalizeString(application.id),
    applicationNo: normalizeString(application.applicationNo),
    vehicleId: normalizeString(application.vehicleId),
    vehicleName: normalizeNullableString(application.vehicleName),
    plateNumber: normalizeNullableString(application.plateNumber),
    pickupStoreId: normalizeString(application.pickupStoreId),
    pickupStoreName: normalizeNullableString(application.pickupStoreName),
    returnStoreId: normalizeString(application.returnStoreId),
    returnStoreName: normalizeNullableString(application.returnStoreName),
    pickupTime: normalizeString(application.pickupTime),
    returnTime: normalizeString(application.returnTime),
    insurancePlan: normalizeNullableString(application.insurancePlan),
    differentLocation: normalizeBoolean(application.differentLocation),
    serviceFee: normalizeNumber(application.serviceFee),
    insuranceFee: normalizeNumber(application.insuranceFee),
    crossCityFee: normalizeNumber(application.crossCityFee),
    totalFee: normalizeNumber(application.totalFee),
    status: normalizeString(application.status) as HostingSelfUseRequestStatus,
    reviewRemark: normalizeNullableString(application.reviewRemark),
    reviewedAt: normalizeNullableString(application.reviewedAt),
    orderId: normalizeNullableString(application.orderId),
    orderNo: normalizeNullableString(application.orderNo),
    fulfillmentTaskId: normalizeNullableString(application.fulfillmentTaskId),
    fulfillmentTaskNo: normalizeNullableString(application.fulfillmentTaskNo),
    createdAt: normalizeString(application.createdAt),
    updatedAt: normalizeOptionalString(application.updatedAt),
    applicant: normalizeHostingSelfUseApplicant(application.applicant)
  }
}

export function normalizeHostingSelfUsePagination(
  value: Partial<Record<keyof HostingSelfUsePaginationState, unknown>> | null | undefined,
  fallback: HostingSelfUsePaginationState,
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

export function normalizeHostingSelfUseListPayload(
  payload: UnsafeHostingSelfUseListPayload | HostingSelfUseRequestListPayload,
  fallbackPagination: HostingSelfUsePaginationState
) {
  const applications = Array.isArray(payload.applications)
    ? payload.applications.map((item) => normalizeHostingSelfUseRequestPayload(item))
    : []

  return {
    applications,
    pagination: normalizeHostingSelfUsePagination(payload.pagination, fallbackPagination, applications.length)
  }
}

export function canReviewHostingSelfUseRequest(application: HostingSelfUseRequestRecord) {
  return application.status === 'pending'
}

export function buildHostingSelfUseReviewPlan(options: {
  activeApplicationId: string
  activeAction: HostingSelfUseReviewAction | ''
  application: HostingSelfUseRequestRecord
  action: HostingSelfUseReviewAction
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
      message: '缺少托管自用申请 ID'
    } as const
  }

  if (!canReviewHostingSelfUseRequest(options.application)) {
    return {
      status: 'not_reviewable',
      message: '当前托管自用申请不支持审核'
    } as const
  }

  return {
    status: 'ready',
    applicationId,
    applicationNo: options.application.applicationNo.trim() || applicationId,
    action: options.action
  } as const
}

function normalizeHostingSelfUseReviewResult(
  result: ReviewHostingSelfUseRequestResult,
  action: HostingSelfUseReviewAction
): ReviewHostingSelfUseRequestResult {
  return {
    id: normalizeTrimmedString(result.id),
    applicationNo: normalizeTrimmedString(result.applicationNo),
    action,
    status: normalizeString(result.status) as HostingSelfUseRequestStatus,
    reviewRemark: normalizeNullableString(result.reviewRemark),
    reviewedAt: normalizeNullableString(result.reviewedAt),
    orderId: normalizeNullableTrimmedString(result.orderId),
    orderNo: normalizeNullableTrimmedString(result.orderNo),
    fulfillmentTaskId: normalizeNullableTrimmedString(result.fulfillmentTaskId),
    fulfillmentTaskNo: normalizeNullableTrimmedString(result.fulfillmentTaskNo)
  }
}

export function buildHostingSelfUseReviewSuccessPlan(
  result: ReviewHostingSelfUseRequestResult,
  action: HostingSelfUseReviewAction
) {
  const normalizedResult = normalizeHostingSelfUseReviewResult(result, action)
  const applicationNo = normalizedResult.applicationNo || normalizedResult.id

  if (action === 'approve') {
    return {
      status: 'record_approval_result',
      applicationNo,
      result: normalizedResult
    } as const
  }

  return {
    status: 'reload',
    applicationNo
  } as const
}
