import type {
  FulfillmentTaskAssetIntakeInput,
  UpdateFulfillmentTaskStatusParams,
  HostingOwnerCarApplicationListPayload,
  HostingOwnerCarApplicationRecord,
  HostingOwnerCarApplicationStatus,
  ReviewHostingOwnerCarApplicationResult
} from '@/api/types'

export type HostingOwnerCarReviewAction = 'approve' | 'reject'

export type HostingOwnerCarVerificationDraft = {
  vin: string
  licensePlate: string
  vehicleName: string
  brand: string
  model: string
  vehicleStatus: FulfillmentTaskAssetIntakeInput['vehicleStatus']
  dailyPriceYuan: string
  seats: string
  beds: string
  transmission: string
  fuelType: string
  photoUrls: string
  signatureAssetUrl: string
  contractNo: string
  contractFileUrl: string
  contractSignedAt: string
  contractStartDate: string
  contractEndDate: string
  revenueSharePercent: string
  operationCertificateNo: string
  insuranceStatus: string
  insuranceExpireAt: string
  inspectionExpireAt: string
  nextMaintenanceAt: string
  summary: string
}

export type HostingOwnerCarVerificationPlan =
  | { status: 'busy' }
  | {
      status: 'invalid'
      reason:
        | 'missing_task_id'
        | 'invalid_status'
        | 'missing_vin'
        | 'missing_license_plate'
        | 'missing_signature'
        | 'missing_contract_no'
        | 'missing_contract_file'
        | 'missing_summary'
        | 'invalid_daily_price'
        | 'invalid_revenue_share'
      message: string
    }
  | { status: 'ready'; taskId: string; payload: UpdateFulfillmentTaskStatusParams }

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

function normalizeUrlListText(value: unknown) {
  if (typeof value !== 'string') {
    return []
  }

  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function normalizeOptionalIntegerText(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  if (!normalized) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeOptionalMoneyToCents(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  if (!normalized) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : NaN
}

function normalizeOptionalPercent(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  if (!normalized) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : NaN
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

export function buildDefaultHostingOwnerCarVerificationDraft(
  application?: HostingOwnerCarApplicationRecord | null
): HostingOwnerCarVerificationDraft {
  return {
    vin: application?.vin ?? '',
    licensePlate: '',
    vehicleName: application?.ownerName ? `${application.ownerName}的托管房车` : '',
    brand: '',
    model: '',
    vehicleStatus: 'available',
    dailyPriceYuan: '',
    seats: '',
    beds: '',
    transmission: '',
    fuelType: '',
    photoUrls: Array.isArray(application?.photos) ? application.photos.join('\n') : '',
    signatureAssetUrl: application?.signatureAssetUrl ?? '',
    contractNo: application?.contractNo ?? '',
    contractFileUrl: application?.contractFileUrl ?? '',
    contractSignedAt: '',
    contractStartDate: '',
    contractEndDate: '',
    revenueSharePercent: '',
    operationCertificateNo: '',
    insuranceStatus: '',
    insuranceExpireAt: '',
    inspectionExpireAt: '',
    nextMaintenanceAt: '',
    summary: ''
  }
}

export function buildHostingOwnerCarVerificationCompletionPlan(options: {
  acting: boolean
  application: HostingOwnerCarApplicationRecord
  draft: HostingOwnerCarVerificationDraft
}): HostingOwnerCarVerificationPlan {
  if (options.acting) {
    return {
      status: 'busy'
    }
  }

  const taskId = options.application.fulfillmentTaskId?.trim() ?? ''
  if (!taskId) {
    return {
      status: 'invalid',
      reason: 'missing_task_id',
      message: '当前申请尚未生成核验任务'
    }
  }

  if (options.application.status !== 'verify_pending') {
    return {
      status: 'invalid',
      reason: 'invalid_status',
      message: '只有待现场核验的申请可以在 PC 端完成核验'
    }
  }

  const vin = options.draft.vin.trim().toUpperCase()
  if (!vin) {
    return {
      status: 'invalid',
      reason: 'missing_vin',
      message: '请填写 VIN'
    }
  }

  const licensePlate = options.draft.licensePlate.trim()
  if (!licensePlate) {
    return {
      status: 'invalid',
      reason: 'missing_license_plate',
      message: '请填写车牌号'
    }
  }

  const signatureAssetUrl = options.draft.signatureAssetUrl.trim()
  if (!signatureAssetUrl) {
    return {
      status: 'invalid',
      reason: 'missing_signature',
      message: '请填写签名凭证 URL'
    }
  }

  const contractNo = options.draft.contractNo.trim()
  if (!contractNo) {
    return {
      status: 'invalid',
      reason: 'missing_contract_no',
      message: '请填写托管合同编号'
    }
  }

  const contractFileUrl = options.draft.contractFileUrl.trim()
  if (!contractFileUrl) {
    return {
      status: 'invalid',
      reason: 'missing_contract_file',
      message: '请填写托管合同文件 URL'
    }
  }

  const summary = options.draft.summary.trim()
  if (!summary) {
    return {
      status: 'invalid',
      reason: 'missing_summary',
      message: '请填写核验结论摘要'
    }
  }

  const dailyPriceCents = normalizeOptionalMoneyToCents(options.draft.dailyPriceYuan)
  if (Number.isNaN(dailyPriceCents)) {
    return {
      status: 'invalid',
      reason: 'invalid_daily_price',
      message: '日租金必须是大于等于 0 的数字'
    }
  }

  const revenueSharePercent = normalizeOptionalPercent(options.draft.revenueSharePercent)
  if (Number.isNaN(revenueSharePercent)) {
    return {
      status: 'invalid',
      reason: 'invalid_revenue_share',
      message: '车主分成比例必须是 0 到 100 的整数'
    }
  }

  const assetIntake: FulfillmentTaskAssetIntakeInput = {
    vin,
    licensePlate,
    vehicleStatus: options.draft.vehicleStatus || 'available',
    signatureAssetUrl,
    contractNo,
    contractFileUrl
  }

  const optionalStringFields = {
    vehicleName: options.draft.vehicleName,
    brand: options.draft.brand,
    model: options.draft.model,
    transmission: options.draft.transmission,
    fuelType: options.draft.fuelType,
    contractSignedAt: options.draft.contractSignedAt,
    contractStartDate: options.draft.contractStartDate,
    contractEndDate: options.draft.contractEndDate,
    operationCertificateNo: options.draft.operationCertificateNo,
    insuranceStatus: options.draft.insuranceStatus,
    insuranceExpireAt: options.draft.insuranceExpireAt,
    inspectionExpireAt: options.draft.inspectionExpireAt,
    nextMaintenanceAt: options.draft.nextMaintenanceAt
  }

  for (const [key, value] of Object.entries(optionalStringFields)) {
    const normalized = value.trim()
    if (normalized) {
      ;(assetIntake as unknown as Record<string, unknown>)[key] = normalized
    }
  }

  const photos = normalizeUrlListText(options.draft.photoUrls)
  if (photos.length > 0) {
    assetIntake.photos = photos
    assetIntake.image = photos[0]
  }

  const seats = normalizeOptionalIntegerText(options.draft.seats)
  if (seats !== undefined) {
    assetIntake.seats = seats
  }

  const beds = normalizeOptionalIntegerText(options.draft.beds)
  if (beds !== undefined) {
    assetIntake.beds = beds
  }

  if (dailyPriceCents !== undefined) {
    assetIntake.dailyPriceCents = dailyPriceCents
  }

  if (revenueSharePercent !== undefined) {
    assetIntake.revenueSharePercent = revenueSharePercent
  }

  return {
    status: 'ready',
    taskId,
    payload: {
      status: 'completed',
      note: summary,
      completionResult: {
        resultType: 'pc_admin_hosting_verification',
        summary,
        checklist: [
          {
            code: 'pc_asset_intake',
            label: 'PC 端核验入库',
            passed: true,
            remark: summary,
            attachments: photos
          }
        ],
        attachments: photos
      },
      assetIntake
    }
  }
}
