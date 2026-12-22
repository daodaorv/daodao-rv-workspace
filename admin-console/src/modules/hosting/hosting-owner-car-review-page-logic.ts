import type { FulfillmentTaskAssetIntakeInput, UpdateFulfillmentTaskStatusParams } from '@/api/types/fulfillment'
import type { HostingOwnerCarApplicationListPayload, HostingOwnerCarApplicationRecord, HostingOwnerCarApplicationStatus, ReviewHostingOwnerCarApplicationResult } from '@/api/types/hosting'

export type HostingOwnerCarReviewAction = 'approve' | 'reject'

export type HostingOwnerCarVerificationDraft = {
  vehicleId: string
  licensePlate: string
  vehicleStatus: FulfillmentTaskAssetIntakeInput['vehicleStatus']
  photoAssetIds: string
  signatureAssetId: string
  contractNo: string
  contractFileAssetId: string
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
        | 'missing_vehicle'
        | 'vehicle_store_mismatch'
        | 'vehicle_plate_mismatch'
        | 'vehicle_not_hosting'
        | 'missing_license_plate'
        | 'missing_signature'
        | 'missing_contract_no'
        | 'missing_contract_file'
        | 'missing_summary'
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

function normalizeAssetIdListText(value: unknown) {
  if (typeof value !== 'string') {
    return []
  }

  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean)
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
  return parsed === 30 || parsed === 40 ? parsed : NaN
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
    ...(typeof application.revenueSharePercent === 'number'
      ? { revenueSharePercent: application.revenueSharePercent }
      : {}),
    phone: normalizeString(application.phone),
    cityId: normalizeString(application.cityId),
    cityName: normalizeString(application.cityName),
    storeId: normalizeString(application.storeId),
    storeName: normalizeString(application.storeName),
    licenseAssetId: normalizeTrimmedNullableString(application.licenseAssetId),
    photoAssetIds: normalizeStringArray(application.photoAssetIds),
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
    vehicleId: normalizeTrimmedNullableString(application.vehicleId),
    bindingId: normalizeTrimmedNullableString(application.bindingId),
    contractNo: normalizeTrimmedNullableString(application.contractNo),
    contractFileAssetId: normalizeTrimmedNullableString(application.contractFileAssetId),
    signatureAssetId: normalizeTrimmedNullableString(application.signatureAssetId),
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

export function canReturnLegacyHostingOwnerCarApplication(application: HostingOwnerCarApplicationRecord) {
  return ['pending', 'verify_pending', 'verified'].includes(application.status) &&
    [null, 60, 70].includes(application.revenueSharePercent ?? null) && application.assetStatus === 'pending' &&
    !application.bindingId && !application.contractNo && !application.onboardedAt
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

  const legacyReturn = options.action === 'reject' && canReturnLegacyHostingOwnerCarApplication(options.application)
  if (!legacyReturn && (!canReviewHostingOwnerCarApplication(options.application) ||
      (options.action === 'approve' && ![30, 40].includes(options.application.revenueSharePercent ?? 0)))) {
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
    vehicleId: application?.vehicleId ?? '',
    licensePlate: '',
    vehicleStatus: 'available',
    photoAssetIds: '',
    signatureAssetId: application?.signatureAssetId ?? '',
    contractNo: application?.contractNo ?? '',
    contractFileAssetId: application?.contractFileAssetId ?? '',
    contractSignedAt: '',
    contractStartDate: '',
    contractEndDate: '',
    revenueSharePercent: application?.revenueSharePercent?.toString() ?? '',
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
  selectedVehicle?: {
    id: string
    storeId: string
    licensePlate?: string | null
    businessForms?: readonly string[]
  } | null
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

  if (options.application.status !== 'verified' || options.application.fulfillmentTaskStatus !== 'completed' || options.application.assetStatus === 'onboarded') {
    return {
      status: 'invalid',
      reason: 'invalid_status',
      message: '仅可为已完成入场验收且尚未入库签约的申请录入合同'
    }
  }

  const vehicleId = options.draft.vehicleId.trim()
  const selectedVehicle = options.selectedVehicle
  if (!vehicleId || selectedVehicle?.id !== vehicleId) {
    return {
      status: 'invalid',
      reason: 'missing_vehicle',
      message: '请从车辆库选择车辆'
    }
  }

  if (selectedVehicle.storeId !== options.application.storeId) {
    return { status: 'invalid', reason: 'vehicle_store_mismatch', message: '车辆属于其他门店，请先完成车辆调拨' }
  }

  const licensePlate = options.draft.licensePlate.trim()
  if (!licensePlate) {
    return {
      status: 'invalid',
      reason: 'missing_license_plate',
      message: '请填写车牌号'
    }
  }
  if (selectedVehicle.licensePlate?.trim() !== licensePlate) {
    return { status: 'invalid', reason: 'vehicle_plate_mismatch', message: '车牌与车辆库不一致，请先核对车辆资料' }
  }
  if (!selectedVehicle.businessForms?.includes('hosting')) {
    return { status: 'invalid', reason: 'vehicle_not_hosting', message: '请先在车辆库为该车辆勾选托管业务形态' }
  }

  const signatureAssetId = options.draft.signatureAssetId.trim()
  if (!signatureAssetId) {
    return {
      status: 'invalid',
      reason: 'missing_signature',
      message: '请填写签名凭证资产编号'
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

  const contractFileAssetId = options.draft.contractFileAssetId.trim()
  if (!contractFileAssetId) {
    return {
      status: 'invalid',
      reason: 'missing_contract_file',
      message: '请填写托管合同文件资产编号'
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

  const revenueSharePercent = normalizeOptionalPercent(options.draft.revenueSharePercent)
  if (revenueSharePercent === undefined || Number.isNaN(revenueSharePercent)) {
    return {
      status: 'invalid',
      reason: 'invalid_revenue_share',
      message: '车主分成比例仅支持 30% 或 40%'
    }
  }

  if (revenueSharePercent !== options.application.revenueSharePercent) {
    return { status: 'invalid', reason: 'invalid_revenue_share', message: '合同分成比例与车主申请选择的方案不一致' }
  }

  const assetIntake: FulfillmentTaskAssetIntakeInput = {
    vehicleId,
    licensePlate,
    vehicleStatus: options.draft.vehicleStatus || 'available',
    signatureAssetId,
    contractNo,
    contractFileAssetId
  }

  const optionalStringFields = {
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

  const photoAssetIds = normalizeAssetIdListText(options.draft.photoAssetIds)
  if (photoAssetIds.length > 0) {
    assetIntake.photoAssetIds = photoAssetIds
    assetIntake.imageAssetId = photoAssetIds[0]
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
            assetIds: photoAssetIds
          }
        ],
        assetIds: photoAssetIds
      },
      assetIntake
    }
  }
}
