import type { HostingAssetOperationSummary, HostingAssetRiskRecord, HostingIncomeLedgerPayload, HostingIncomeLedgerRecord, HostingIncomeSummary, HostingVehicleBindingListPayload, HostingVehicleBindingRecord, HostingWithdrawLedgerRecord, SubmitHostingVehicleBindingParams } from '@/api/types/hosting'

type PermissionSet = ReadonlySet<string>

const HOSTING_OPERATIONS_ACTION_CODE = 'hosting.operations.manage'

export type HostingOperationsPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

function buildForbiddenAction(actionCode: string, message: string) {
  return {
    status: 'forbidden',
    actionCode,
    message
  } as const
}

function checkActionPermission(permissionSet: PermissionSet | undefined, actionCode: string, message: string) {
  return permissionSet && !permissionSet.has(actionCode) ? buildForbiddenAction(actionCode, message) : null
}

type UnsafeListPayload = Partial<{
  bindings: unknown
  assetOperationSummary: unknown
  pagination: Partial<Record<keyof HostingOperationsPaginationState, unknown>> | null
}>

type UnsafeIncomePayload = Partial<{
  summary: unknown
  incomeRecords: unknown
  withdrawRecords: unknown
  pagination: Partial<Record<keyof HostingOperationsPaginationState, unknown>> | null
}>

export function evaluateHostingOperationsLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNullableString(value: unknown) {
  if (value === null) {
    return null
  }

  const normalized = normalizeString(value)
  return normalized || undefined
}

function normalizeNumber(value: unknown, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  const parsed = typeof value === 'string' && value.trim() ? Number(value.trim()) : Number.NaN
  return Number.isFinite(parsed) ? parsed : fallback
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : fallback
}

function normalizePagination(
  value: unknown,
  fallbackPagination: HostingOperationsPaginationState,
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

function normalizeIncomeSummary(value: unknown): HostingIncomeSummary {
  const source = isRecord(value) ? value : {}

  return {
    totalIncome: normalizeNumber(source.totalIncome),
    todayPending: normalizeNumber(source.todayPending),
    monthEstimate: normalizeNumber(source.monthEstimate)
  }
}

function normalizeAssetRiskRecord(value: unknown): HostingAssetRiskRecord {
  const source = isRecord(value) ? value : {}

  return {
    bindingId: normalizeString(source.bindingId),
    vehicleId: normalizeString(source.vehicleId),
    vehicleName: normalizeString(source.vehicleName),
    plateNumber: normalizeString(source.plateNumber),
    riskType: normalizeString(source.riskType),
    riskLevel: normalizeString(source.riskLevel) || 'warning',
    message: normalizeString(source.message),
    dueAt: normalizeNullableString(source.dueAt)
  }
}

export function normalizeHostingAssetOperationSummary(value: unknown): HostingAssetOperationSummary {
  const source = isRecord(value) ? value : {}
  const riskRecords = Array.isArray(source.assetRiskRecords)
    ? source.assetRiskRecords.map(normalizeAssetRiskRecord).filter((item) => Boolean(item.bindingId && item.message))
    : []

  return {
    totalBindingCount: normalizeNumber(source.totalBindingCount),
    activeBindingCount: normalizeNumber(source.activeBindingCount),
    pausedBindingCount: normalizeNumber(source.pausedBindingCount),
    terminatedBindingCount: normalizeNumber(source.terminatedBindingCount),
    pendingBindingCount: normalizeNumber(source.pendingBindingCount),
    contractActiveCount: normalizeNumber(source.contractActiveCount),
    contractExpiringSoonCount: normalizeNumber(source.contractExpiringSoonCount),
    contractMissingCount: normalizeNumber(source.contractMissingCount),
    assetReadyCount: normalizeNumber(source.assetReadyCount),
    assetRiskCount: normalizeNumber(source.assetRiskCount),
    totalIncome: normalizeNumber(source.totalIncome),
    todayPending: normalizeNumber(source.todayPending),
    monthEstimate: normalizeNumber(source.monthEstimate),
    averageIncomePerActiveVehicle: normalizeNumber(source.averageIncomePerActiveVehicle),
    assetRiskRecords: riskRecords
  }
}

function normalizeAccount(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    nickname: normalizeNullableString(source.nickname),
    phone: normalizeNullableString(source.phone),
    avatar: normalizeNullableString(source.avatar)
  }
}

function normalizeVehicle(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeNullableString(source.name),
    brand: normalizeNullableString(source.brand),
    model: normalizeNullableString(source.model),
    storeId: normalizeNullableString(source.storeId),
    storeName: normalizeNullableString(source.storeName),
    cityId: normalizeNullableString(source.cityId),
    cityName: normalizeNullableString(source.cityName),
    status: normalizeNullableString(source.status),
    licensePlate: normalizeNullableString(source.licensePlate),
    image: normalizeNullableString(source.image)
  }
}

export function normalizeHostingBindingPayload(value: unknown): HostingVehicleBindingRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    accountId: normalizeString(source.accountId),
    vehicleId: normalizeString(source.vehicleId),
    status: normalizeString(source.status) || 'pending',
    sourceType: normalizeString(source.sourceType),
    plateNumber: normalizeString(source.plateNumber),
    location: normalizeNullableString(source.location),
    insuranceStatus: normalizeNullableString(source.insuranceStatus),
    nextMaintenanceAt: normalizeNullableString(source.nextMaintenanceAt),
    contractNo: normalizeNullableString(source.contractNo),
    contractStatus: normalizeNullableString(source.contractStatus),
    contractSignedAt: normalizeNullableString(source.contractSignedAt),
    contractStartDate: normalizeNullableString(source.contractStartDate),
    contractEndDate: normalizeNullableString(source.contractEndDate),
    contractFileUrl: normalizeNullableString(source.contractFileUrl),
    signatureAssetUrl: normalizeNullableString(source.signatureAssetUrl),
    revenueSharePercent: normalizeNumber(source.revenueSharePercent),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeNullableString(source.updatedAt) ?? undefined,
    account: isRecord(source.account) ? normalizeAccount(source.account) : null,
    vehicle: isRecord(source.vehicle) ? normalizeVehicle(source.vehicle) : null,
    incomeSummary: normalizeIncomeSummary(source.incomeSummary)
  }
}

export function normalizeHostingBindingListPayload(
  payload: UnsafeListPayload | HostingVehicleBindingListPayload,
  fallbackPagination: HostingOperationsPaginationState
) {
  const bindings = Array.isArray(payload.bindings)
    ? payload.bindings.map(normalizeHostingBindingPayload).filter((item) => Boolean(item.id))
    : []

  return {
    bindings,
    assetOperationSummary: normalizeHostingAssetOperationSummary(payload.assetOperationSummary),
    pagination: normalizePagination(payload.pagination, fallbackPagination, bindings.length)
  }
}

function normalizeIncomeRecord(value: unknown): HostingIncomeLedgerRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    account: isRecord(source.account) ? normalizeAccount(source.account) : null,
    vehicleId: normalizeString(source.vehicleId),
    vehicleName: normalizeNullableString(source.vehicleName),
    plateNumber: normalizeNullableString(source.plateNumber),
    orderAmount: normalizeNumber(source.orderAmount),
    amount: normalizeNumber(source.amount),
    period: normalizeNullableString(source.period),
    settleDate: normalizeNullableString(source.settleDate),
    status: normalizeString(source.status),
    statusText: normalizeNullableString(source.statusText)
  }
}

function normalizeWithdrawRecord(value: unknown): HostingWithdrawLedgerRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    withdrawalNo: normalizeNullableString(source.withdrawalNo),
    amount: normalizeNumber(source.amount),
    status: normalizeString(source.status),
    statusText: normalizeNullableString(source.statusText),
    accountType: normalizeNullableString(source.accountType),
    accountInfo: normalizeNullableString(source.accountInfo),
    createdAt: normalizeNullableString(source.createdAt),
    date: normalizeNullableString(source.date)
  }
}

export function normalizeHostingIncomeLedgerPayload(
  payload: UnsafeIncomePayload | HostingIncomeLedgerPayload,
  fallbackPagination: HostingOperationsPaginationState
) {
  const incomeRecords = Array.isArray(payload.incomeRecords)
    ? payload.incomeRecords.map(normalizeIncomeRecord).filter((item) => Boolean(item.id))
    : []
  const withdrawRecords = Array.isArray(payload.withdrawRecords)
    ? payload.withdrawRecords.map(normalizeWithdrawRecord).filter((item) => Boolean(item.id))
    : []

  return {
    summary: normalizeIncomeSummary(payload.summary),
    incomeRecords,
    withdrawRecords,
    pagination: normalizePagination(payload.pagination, fallbackPagination, incomeRecords.length)
  }
}

function hasInvalidContractRange(form: SubmitHostingVehicleBindingParams) {
  const start = normalizeString(form.contractStartDate)
  const end = normalizeString(form.contractEndDate)

  if (!start || !end) {
    return false
  }

  const startDate = new Date(start)
  const endDate = new Date(end)

  return !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime()) && endDate <= startDate
}

export function buildHostingBindingSubmitPlan(options: {
  activeBindingId: string
  form: SubmitHostingVehicleBindingParams
}) {
  if (options.activeBindingId) {
    return {
      status: 'busy'
    } as const
  }

  const payload: SubmitHostingVehicleBindingParams = {}
  const id = normalizeString(options.form.id)
  const accountId = normalizeString(options.form.accountId)
  const vehicleId = normalizeString(options.form.vehicleId)
  const plateNumber = normalizeString(options.form.plateNumber)
  const sourceType = normalizeString(options.form.sourceType)

  if (!accountId) {
    return {
      status: 'invalid',
      message: 'missing owner account'
    } as const
  }

  if (!vehicleId) {
    return {
      status: 'invalid',
      message: 'missing hosting vehicle'
    } as const
  }

  if (!plateNumber) {
    return {
      status: 'invalid',
      message: 'missing plate number'
    } as const
  }

  if (!sourceType) {
    return {
      status: 'invalid',
      message: 'missing source type'
    } as const
  }

  if (hasInvalidContractRange(options.form)) {
    return {
      status: 'invalid',
      message: 'contract end date must be after start date'
    } as const
  }

  if (id) {
    payload.id = id
  }
  payload.accountId = accountId
  payload.vehicleId = vehicleId
  payload.plateNumber = plateNumber
  payload.sourceType = sourceType

  for (const field of [
    'status',
    'location',
    'insuranceStatus',
    'nextMaintenanceAt',
    'contractNo',
    'contractStatus',
    'contractSignedAt',
    'contractStartDate',
    'contractEndDate',
    'contractFileUrl',
    'signatureAssetUrl',
    'reason'
  ] as const) {
    const value = normalizeString(options.form[field])
    if (value) {
      payload[field] = value
    }
  }

  if (!id) {
    const revenueSharePercent = options.form.revenueSharePercent
    if (revenueSharePercent !== 30 && revenueSharePercent !== 40) {
      return { status: 'invalid', message: '请选择托管方案，车主分成仅支持 30% 或 40%' } as const
    }
    payload.revenueSharePercent = revenueSharePercent
  }

  return {
    status: 'ready',
    bindingId: id,
    payload
  } as const
}

export function buildHostingBindingOperationStatusPlan(options: {
  activeBindingId: string
  binding: Pick<HostingVehicleBindingRecord, 'id' | 'status'>
  status: string
  reason: string
  permissionSet?: PermissionSet
}) {
  if (options.activeBindingId) {
    return {
      status: 'busy'
    } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    HOSTING_OPERATIONS_ACTION_CODE,
    '暂无托管运营管理权限'
  )
  if (forbidden) {
    return forbidden
  }

  const bindingId = normalizeString(options.binding.id)
  if (!bindingId) {
    return {
      status: 'invalid',
      message: 'missing hosting binding'
    } as const
  }

  const nextStatus = normalizeString(options.status)
  if (!nextStatus) {
    return {
      status: 'invalid',
      message: 'missing hosting operation status'
    } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return {
      status: 'invalid',
      message: 'missing operation reason'
    } as const
  }

  if (normalizeString(options.binding.status) === nextStatus) {
    return {
      status: 'noop',
      message: 'hosting binding already in target status'
    } as const
  }

  return {
    status: 'ready',
    bindingId,
    payload: {
      id: bindingId,
      status: nextStatus,
      reason
    }
  } as const
}
