import type {
  AdminVehicleListPayload,
  AdminVehicleInventoryCalendarDay,
  AdminVehicleInventoryCalendarPayload,
  AdminVehicleInventoryCalendarQuery,
  AdminVehicleInventoryCalendarSummary,
  AdminVehicleInventoryCalendarStoreBreakdownItem,
  AdminVehicleInventoryCalendarStoreRiskAlert,
  AdminVehicleInventoryCalendarTransferFlowRouteRecord,
  AdminVehicleInventoryCalendarTransferFlowSummary,
  AdminVehicleInventoryCalendarTransferFlowStatusItem,
  AdminVehicleInventoryCalendarVehicle,
  AdminVehicleInventoryCalendarVehicleDay,
  AdminVehicleInventoryCalendarVehicleUtilizationItem,
  AdminVehicleLockRecord,
  AdminVehicleModelListPayload,
  AdminVehicleModelRecord,
  AdminVehicleOperationRecord,
  AdminVehicleProfileRiskAlert,
  AdminVehicleRecord,
  AdminVehicleTelematicsReadiness,
  AdminVehicleTransferRecord,
  CreateAdminVehicleParams,
  CreateAdminVehicleLockParams,
  CreateAdminVehicleOperationRecordParams,
  PaginationPayload,
  RetireAdminVehicleParams,
  TransferAdminVehicleParams,
  UpsertAdminVehicleModelParams,
  UpdateAdminVehicleProfileParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>

export const VEHICLE_SOURCE_TYPE_OPTIONS = [
  { value: 'self_operated', label: '自有车辆' },
  { value: 'hosting', label: '托管车辆' },
  { value: 'agency', label: '代理商车辆' },
  { value: 'partner', label: '合作商车辆' }
] as const

export { VEHICLE_TYPE_OPTIONS, VEHICLE_TYPE_GROUPS, getVehicleTypeLabel, normalizeVehicleType } from '@/shared/vehicle-types'
import { normalizeVehicleType, isVehicleType } from '@/shared/vehicle-types'

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function normalizeRichTextHtml(value: unknown) {
  const normalized = normalizeString(value)
  if (!normalized) {
    return ''
  }

  const hasMedia = /<(img|video|audio|iframe)\b/i.test(normalized)
  const textContent = normalized
    .replace(/<br\s*\/?>/gi, '')
    .replace(/&nbsp;/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim()

  return hasMedia || textContent ? normalized : ''
}

export function normalizeVehicleSourceType(value: unknown) {
  const normalized = normalizeString(value)
  return ['hosting', 'agency', 'partner'].includes(normalized) ? normalized : 'self_operated'
}

export function getVehicleSourceTypeLabel(value: unknown) {
  const normalized = normalizeVehicleSourceType(value)
  return VEHICLE_SOURCE_TYPE_OPTIONS.find((item) => item.value === normalized)?.label ?? '自有车辆'
}



function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeOptionalNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []
}

function normalizeRecordArray<T>(value: unknown, normalizer: (item: unknown) => T) {
  return Array.isArray(value) ? value.map(normalizer).filter(Boolean) : []
}

function normalizeDateTimeInput(value: unknown) {
  const normalized = normalizeString(value)
  if (!normalized) {
    return ''
  }

  const time = Date.parse(normalized)
  return Number.isNaN(time) ? '' : normalized
}

function normalizeDateInput(value: unknown) {
  const normalized = normalizeString(value)
  if (!normalized) {
    return ''
  }

  const time = Date.parse(normalized)
  if (Number.isNaN(time)) {
    return normalized.slice(0, 10)
  }

  const date = new Date(time)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseComparableTime(value: string) {
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : time
}

export function evaluateAdminVehicleLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeAdminVehicleStatusFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeAdminVehicleLockPayload(value: unknown): AdminVehicleLockRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    vehicleId: normalizeString(source.vehicleId),
    accountId: normalizeString(source.accountId),
    accountName: normalizeString(source.accountName),
    accountPhone: normalizeString(source.accountPhone),
    orderNo: normalizeString(source.orderNo) || null,
    startDate: normalizeString(source.startDate),
    endDate: normalizeString(source.endDate),
    expiresAt: normalizeString(source.expiresAt),
    releasedAt: normalizeString(source.releasedAt) || null,
    lockType: normalizeString(source.lockType),
    reason: normalizeString(source.reason) || null,
    createdById: normalizeString(source.createdById) || null,
    createdAt: normalizeString(source.createdAt) || null,
    updatedAt: normalizeString(source.updatedAt) || null
  }
}

export function normalizeAdminVehicleOperationRecordPayload(value: unknown): AdminVehicleOperationRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    vehicleId: normalizeString(source.vehicleId),
    recordType: normalizeString(source.recordType),
    title: normalizeString(source.title),
    status: normalizeString(source.status),
    occurredAt: normalizeString(source.occurredAt),
    cost: normalizeNumber(source.cost),
    mileage: normalizeOptionalNumber(source.mileage) ?? null,
    handlerName: normalizeString(source.handlerName) || null,
    description: normalizeString(source.description) || null,
    attachments: normalizeStringArray(source.attachments),
    createdById: normalizeString(source.createdById) || null,
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminVehicleTransferPayload(value: unknown): AdminVehicleTransferRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    vehicleId: normalizeString(source.vehicleId),
    fromStoreId: normalizeString(source.fromStoreId),
    toStoreId: normalizeString(source.toStoreId),
    fromStoreName: normalizeString(source.fromStoreName) || null,
    toStoreName: normalizeString(source.toStoreName) || null,
    statusAfterTransfer: normalizeString(source.statusAfterTransfer) || null,
    reason: normalizeString(source.reason),
    scheduledAt: normalizeString(source.scheduledAt) || null,
    transferredAt: normalizeString(source.transferredAt),
    createdById: normalizeString(source.createdById) || null,
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminVehicleProfileRiskAlert(value: unknown): AdminVehicleProfileRiskAlert {
  const source = isRecord(value) ? value : {}

  return {
    level: normalizeString(source.level) || 'info',
    code: normalizeString(source.code),
    message: normalizeString(source.message),
    metric: normalizeString(source.metric),
    value: typeof source.value === 'string' ? source.value.trim() : normalizeOptionalNumber(source.value) ?? null,
    threshold: typeof source.threshold === 'string'
      ? source.threshold.trim()
      : normalizeOptionalNumber(source.threshold) ?? null
  }
}

function normalizeAdminVehicleTelematicsReadiness(value: unknown): AdminVehicleTelematicsReadiness {
  const source = isRecord(value) ? value : {}

  return {
    provider: normalizeString(source.provider) || null,
    deviceId: normalizeString(source.deviceId) || null,
    bindingStatus: normalizeString(source.bindingStatus) || 'unbound',
    activatedAt: normalizeString(source.activatedAt) || null,
    lastEventAt: normalizeString(source.lastEventAt) || null,
    ready: source.ready === true,
    missing: normalizeRecordArray(source.missing, (item) => {
      const input = isRecord(item) ? item : {}
      return {
        code: normalizeString(input.code),
        message: normalizeString(input.message),
        metric: normalizeString(input.metric)
      }
    }).filter((item) => Boolean(item.code && item.message))
  }
}

export function normalizeAdminVehicleModelPayload(value: unknown): AdminVehicleModelRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    code: normalizeString(source.code),
    name: normalizeString(source.name),
    brand: normalizeString(source.brand),
    model: normalizeString(source.model),
    type: normalizeString(source.type),
    defaultDailyPrice: normalizeNumber(source.defaultDailyPrice),
    seats: normalizeNumber(source.seats),
    beds: normalizeNumber(source.beds),
    transmission: normalizeString(source.transmission),
    fuelType: normalizeString(source.fuelType),
    description: normalizeString(source.description),
    image: normalizeString(source.image),
    images: normalizeStringArray(source.images),
    features: normalizeStringArray(source.features),
    tags: normalizeStringArray(source.tags),
    status: normalizeString(source.status),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminVehiclePayload(value: unknown): AdminVehicleRecord {
  const source = isRecord(value) ? value : {}
  const store = isRecord(source.store) ? source.store : {}
  const summary = isRecord(source.summary) ? source.summary : {}

  return {
    id: normalizeString(source.id),
    modelCatalogId: normalizeString(source.modelCatalogId) || null,
    storeId: normalizeString(source.storeId),
    name: normalizeString(source.name),
    brand: normalizeString(source.brand),
    model: normalizeString(source.model),
    type: normalizeString(source.type),
    status: normalizeString(source.status),
    dailyPrice: normalizeNumber(source.dailyPrice),
    seats: normalizeNumber(source.seats),
    beds: normalizeNumber(source.beds),
    transmission: normalizeString(source.transmission),
    fuelType: normalizeString(source.fuelType),
    description: normalizeString(source.description),
    image: normalizeString(source.image),
    images: Array.isArray(source.images) ? source.images : [],
    features: Array.isArray(source.features) ? source.features : [],
    tags: Array.isArray(source.tags) ? source.tags : [],
    licensePlate: normalizeString(source.licensePlate) || null,
    vin: normalizeString(source.vin) || null,
    businessUses: Array.isArray(source.businessUses) ? source.businessUses.filter((v): v is string => typeof v === 'string') : ['rental'],
    sourceType: normalizeVehicleSourceType(source.sourceType),
    operationCertificateNo: normalizeString(source.operationCertificateNo) || null,
    insuranceStatus: normalizeString(source.insuranceStatus) || null,
    insuranceExpireAt: normalizeString(source.insuranceExpireAt) || null,
    inspectionExpireAt: normalizeString(source.inspectionExpireAt) || null,
    nextMaintenanceAt: normalizeString(source.nextMaintenanceAt) || null,
    assetOwner: normalizeString(source.assetOwner) || null,
    adminNotes: normalizeString(source.adminNotes) || null,
    telematicsProvider: normalizeString(source.telematicsProvider) || null,
    telematicsDeviceId: normalizeString(source.telematicsDeviceId) || null,
    telematicsBindingStatus: normalizeString(source.telematicsBindingStatus) || 'unbound',
    telematicsActivatedAt: normalizeString(source.telematicsActivatedAt) || null,
    telematicsLastEventAt: normalizeString(source.telematicsLastEventAt) || null,
    rating: normalizeNumber(source.rating),
    reviewCount: normalizeNumber(source.reviewCount),
    store: {
      id: normalizeString(store.id),
      cityId: normalizeString(store.cityId),
      cityName: normalizeString(store.cityName),
      name: normalizeString(store.name),
      address: normalizeString(store.address),
      phone: normalizeString(store.phone),
      businessHours: normalizeString(store.businessHours)
    },
    modelCatalog: source.modelCatalog ? normalizeAdminVehicleModelPayload(source.modelCatalog) : null,
    summary: {
      activeLockCount: normalizeNumber(summary.activeLockCount),
      orderCount: normalizeNumber(summary.orderCount),
      hostingBindingCount: normalizeNumber(summary.hostingBindingCount),
      latestMileage: normalizeOptionalNumber(summary.latestMileage) ?? null,
      latestMileageAt: normalizeString(summary.latestMileageAt) || null,
      latestOperationAt: normalizeString(summary.latestOperationAt) || null,
      riskAlerts: normalizeRecordArray(summary.riskAlerts, normalizeAdminVehicleProfileRiskAlert)
        .filter((alert) => Boolean(alert.code && alert.message)),
      telematicsReadiness: normalizeAdminVehicleTelematicsReadiness(summary.telematicsReadiness)
    },
    hostingBindings: Array.isArray(source.hostingBindings) ? source.hostingBindings as Array<Record<string, unknown>> : [],
    lockCalendar: normalizeRecordArray(source.lockCalendar, normalizeAdminVehicleLockPayload)
      .filter((lock) => Boolean(lock.id)),
    operationRecords: normalizeRecordArray(source.operationRecords, normalizeAdminVehicleOperationRecordPayload)
      .filter((record) => Boolean(record.id)),
    transferRecords: normalizeRecordArray(source.transferRecords, normalizeAdminVehicleTransferPayload)
      .filter((record) => Boolean(record.id)),
    recentOrders: Array.isArray(source.recentOrders) ? source.recentOrders as Array<Record<string, unknown>> : [],
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizeAdminVehicleInventoryCalendarSummary(value: unknown): AdminVehicleInventoryCalendarSummary {
  const source = isRecord(value) ? value : {}

  return {
    vehicleCount: normalizeNumber(source.vehicleCount),
    dayCount: normalizeNumber(source.dayCount),
    totalVehicleDays: normalizeNumber(source.totalVehicleDays),
    availableDays: normalizeNumber(source.availableDays),
    occupiedDays: normalizeNumber(source.occupiedDays),
    inTransitDays: normalizeNumber(source.inTransitDays),
    maintenanceDays: normalizeNumber(source.maintenanceDays),
    lockedDays: normalizeNumber(source.lockedDays),
    offlineDays: normalizeNumber(source.offlineDays),
    inUseDays: normalizeNumber(source.inUseDays),
    utilizationRate: normalizeNumber(source.utilizationRate),
    utilizationBreakdown: normalizeRecordArray(source.utilizationBreakdown, normalizeAdminVehicleInventoryCalendarBreakdownItem)
      .filter((item) => Boolean(item.status)),
    transferFlowSummary: normalizeAdminVehicleInventoryCalendarTransferFlowSummary(source.transferFlowSummary),
    storeBreakdown: normalizeRecordArray(source.storeBreakdown, normalizeAdminVehicleInventoryCalendarStoreBreakdownItem)
      .filter((item) => Boolean(item.storeId)),
    storeRiskAlerts: normalizeRecordArray(source.storeRiskAlerts, normalizeAdminVehicleInventoryCalendarStoreRiskAlert)
      .filter((item) => Boolean(item.storeId && item.code)),
    vehicleUtilization: normalizeRecordArray(source.vehicleUtilization, normalizeAdminVehicleInventoryCalendarVehicleUtilizationItem)
      .filter((item) => Boolean(item.vehicleId))
  }
}

function normalizeAdminVehicleInventoryCalendarTransferFlowStatusItem(
  value: unknown
): AdminVehicleInventoryCalendarTransferFlowStatusItem {
  const source = isRecord(value) ? value : {}

  return {
    status: normalizeString(source.status),
    label: normalizeString(source.label),
    count: normalizeNumber(source.count),
    percentage: normalizeNumber(source.percentage)
  }
}

function normalizeNumberRecord(value: unknown) {
  if (!isRecord(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value)
      .map(([key, entry]) => [normalizeString(key), normalizeNumber(entry)] as const)
      .filter(([key]) => Boolean(key))
  )
}

function normalizeAdminVehicleInventoryCalendarTransferFlowRouteRecord(
  value: unknown
): AdminVehicleInventoryCalendarTransferFlowRouteRecord {
  const source = isRecord(value) ? value : {}

  return {
    routeKey: normalizeString(source.routeKey),
    fromStoreId: normalizeString(source.fromStoreId),
    fromStoreName: normalizeString(source.fromStoreName),
    toStoreId: normalizeString(source.toStoreId),
    toStoreName: normalizeString(source.toStoreName),
    routeLabel: normalizeString(source.routeLabel),
    transferCount: normalizeNumber(source.transferCount),
    vehicleCount: normalizeNumber(source.vehicleCount),
    inTransitVehicleDays: normalizeNumber(source.inTransitVehicleDays),
    plannedTransferCount: normalizeNumber(source.plannedTransferCount),
    missingScheduleCount: normalizeNumber(source.missingScheduleCount),
    sameDayCompletedCount: normalizeNumber(source.sameDayCompletedCount),
    earlyCompletedCount: normalizeNumber(source.earlyCompletedCount),
    extendedTransferCount: normalizeNumber(source.extendedTransferCount),
    latestScheduledAt: normalizeString(source.latestScheduledAt) || null,
    latestTransferredAt: normalizeString(source.latestTransferredAt) || null,
    statusAfterTransferCounts: normalizeNumberRecord(source.statusAfterTransferCounts),
    reasons: normalizeStringArray(source.reasons),
    statusBreakdown: normalizeRecordArray(
      source.statusBreakdown,
      normalizeAdminVehicleInventoryCalendarTransferFlowStatusItem
    ).filter((item) => Boolean(item.status))
  }
}

function normalizeAdminVehicleInventoryCalendarTransferFlowSummary(
  value: unknown
): AdminVehicleInventoryCalendarTransferFlowSummary {
  const source = isRecord(value) ? value : {}

  return {
    transferCount: normalizeNumber(source.transferCount),
    vehicleCount: normalizeNumber(source.vehicleCount),
    routeCount: normalizeNumber(source.routeCount),
    inTransitVehicleDays: normalizeNumber(source.inTransitVehicleDays),
    plannedTransferCount: normalizeNumber(source.plannedTransferCount),
    missingScheduleCount: normalizeNumber(source.missingScheduleCount),
    sameDayCompletedCount: normalizeNumber(source.sameDayCompletedCount),
    earlyCompletedCount: normalizeNumber(source.earlyCompletedCount),
    extendedTransferCount: normalizeNumber(source.extendedTransferCount),
    statusBreakdown: normalizeRecordArray(
      source.statusBreakdown,
      normalizeAdminVehicleInventoryCalendarTransferFlowStatusItem
    ).filter((item) => Boolean(item.status)),
    routeRecords: normalizeRecordArray(
      source.routeRecords,
      normalizeAdminVehicleInventoryCalendarTransferFlowRouteRecord
    ).filter((item) => Boolean(item.routeKey))
  }
}

function normalizeAdminVehicleInventoryCalendarBreakdownItem(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    status: normalizeString(source.status),
    label: normalizeString(source.label),
    days: normalizeNumber(source.days),
    percentage: normalizeNumber(source.percentage)
  }
}

function normalizeAdminVehicleInventoryCalendarStoreBreakdownItem(
  value: unknown
): AdminVehicleInventoryCalendarStoreBreakdownItem {
  const source = isRecord(value) ? value : {}

  return {
    storeId: normalizeString(source.storeId),
    storeName: normalizeString(source.storeName),
    cityId: normalizeString(source.cityId),
    cityName: normalizeString(source.cityName),
    vehicleCount: normalizeNumber(source.vehicleCount),
    dayCount: normalizeNumber(source.dayCount),
    totalVehicleDays: normalizeNumber(source.totalVehicleDays),
    availableDays: normalizeNumber(source.availableDays),
    occupiedDays: normalizeNumber(source.occupiedDays),
    inTransitDays: normalizeNumber(source.inTransitDays),
    maintenanceDays: normalizeNumber(source.maintenanceDays),
    lockedDays: normalizeNumber(source.lockedDays),
    offlineDays: normalizeNumber(source.offlineDays),
    inUseDays: normalizeNumber(source.inUseDays),
    utilizationRate: normalizeNumber(source.utilizationRate),
    utilizationBreakdown: normalizeRecordArray(source.utilizationBreakdown, normalizeAdminVehicleInventoryCalendarBreakdownItem)
      .filter((item) => Boolean(item.status))
  }
}

function normalizeAdminVehicleInventoryCalendarStoreRiskAlert(
  value: unknown
): AdminVehicleInventoryCalendarStoreRiskAlert {
  const source = isRecord(value) ? value : {}

  return {
    storeId: normalizeString(source.storeId),
    storeName: normalizeString(source.storeName),
    level: normalizeString(source.level) || 'info',
    code: normalizeString(source.code),
    message: normalizeString(source.message),
    metric: normalizeString(source.metric),
    value: normalizeNumber(source.value),
    threshold: normalizeNumber(source.threshold)
  }
}

function normalizeAdminVehicleInventoryCalendarVehicleUtilizationItem(
  value: unknown
): AdminVehicleInventoryCalendarVehicleUtilizationItem {
  const source = isRecord(value) ? value : {}

  return {
    vehicleId: normalizeString(source.vehicleId),
    vehicleName: normalizeString(source.vehicleName),
    licensePlate: normalizeString(source.licensePlate) || null,
    storeId: normalizeString(source.storeId),
    storeName: normalizeString(source.storeName),
    cityId: normalizeString(source.cityId),
    cityName: normalizeString(source.cityName),
    sourceType: normalizeString(source.sourceType) || null,
    totalVehicleDays: normalizeNumber(source.totalVehicleDays),
    availableDays: normalizeNumber(source.availableDays),
    occupiedDays: normalizeNumber(source.occupiedDays),
    inTransitDays: normalizeNumber(source.inTransitDays),
    maintenanceDays: normalizeNumber(source.maintenanceDays),
    lockedDays: normalizeNumber(source.lockedDays),
    offlineDays: normalizeNumber(source.offlineDays),
    inUseDays: normalizeNumber(source.inUseDays),
    nonOrderBlockedDays: normalizeNumber(source.nonOrderBlockedDays),
    utilizationRate: normalizeNumber(source.utilizationRate),
    availableRate: normalizeNumber(source.availableRate),
    nonOrderBlockedRate: normalizeNumber(source.nonOrderBlockedRate)
  }
}

function normalizeAdminVehicleInventoryCalendarDay(value: unknown): AdminVehicleInventoryCalendarDay {
  const source = isRecord(value) ? value : {}

  return {
    date: normalizeString(source.date),
    total: normalizeNumber(source.total),
    available: normalizeNumber(source.available),
    occupied: normalizeNumber(source.occupied),
    inTransit: normalizeNumber(source.inTransit),
    maintenance: normalizeNumber(source.maintenance),
    locked: normalizeNumber(source.locked),
    offline: normalizeNumber(source.offline),
    inUse: normalizeNumber(source.inUse)
  }
}

function normalizeAdminVehicleInventoryCalendarVehicleDay(
  value: unknown
): AdminVehicleInventoryCalendarVehicleDay {
  const source = isRecord(value) ? value : {}

  return {
    date: normalizeString(source.date),
    status: normalizeString(source.status) || 'available',
    source: normalizeString(source.source) || 'vehicle',
    orderNos: normalizeStringArray(source.orderNos),
    orderStatuses: normalizeStringArray(source.orderStatuses),
    lockIds: normalizeStringArray(source.lockIds),
    lockTypes: normalizeStringArray(source.lockTypes),
    transferIds: normalizeStringArray(source.transferIds),
    transferRouteLabels: normalizeStringArray(source.transferRouteLabels),
    reasons: normalizeStringArray(source.reasons)
  }
}

function normalizeAdminVehicleInventoryCalendarVehicle(value: unknown): AdminVehicleInventoryCalendarVehicle {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    licensePlate: normalizeString(source.licensePlate) || null,
    status: normalizeString(source.status),
    sourceType: normalizeString(source.sourceType) || null,
    storeId: normalizeString(source.storeId),
    storeName: normalizeString(source.storeName),
    cityId: normalizeString(source.cityId),
    cityName: normalizeString(source.cityName),
    dailyPrice: normalizeNumber(source.dailyPrice),
    days: normalizeRecordArray(source.days, normalizeAdminVehicleInventoryCalendarVehicleDay)
  }
}

export function normalizeAdminVehicleInventoryCalendarPayload(
  payload: Partial<AdminVehicleInventoryCalendarPayload> | unknown
): AdminVehicleInventoryCalendarPayload {
  const source = isRecord(payload) ? payload : {}

  return {
    startDate: normalizeString(source.startDate),
    endDate: normalizeString(source.endDate),
    summary: normalizeAdminVehicleInventoryCalendarSummary(source.summary),
    days: normalizeRecordArray(source.days, normalizeAdminVehicleInventoryCalendarDay),
    vehicles: normalizeRecordArray(source.vehicles, normalizeAdminVehicleInventoryCalendarVehicle)
      .filter((vehicle) => Boolean(vehicle.id))
  }
}

export function normalizeAdminVehicleModelListPayload(
  payload: Partial<AdminVehicleModelListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const models = Array.isArray(source.models)
    ? source.models.map(normalizeAdminVehicleModelPayload).filter((model) => Boolean(model.id))
    : []

  return {
    models,
    pagination: normalizePagination(source.pagination, fallbackPagination, models.length)
  }
}

export interface AdminVehicleProfileForm {
  businessUses?: string[]
  storeId: string
  name: string
  brand: string
  model: string
  type: string
  dailyPrice: number
  seats: number
  beds: number
  transmission: string
  fuelType: string
  description: string
  image: string
  imagesText: string
  featuresText: string
  tagsText: string
  licensePlate: string
  vin: string
  sourceType: string
  operationCertificateNo: string
  insuranceStatus: string
  insuranceExpireAt: string
  inspectionExpireAt: string
  nextMaintenanceAt: string
  assetOwner: string
  adminNotes: string
  telematicsProvider: string
  telematicsDeviceId: string
  telematicsBindingStatus: string
  telematicsActivatedAt: string
  telematicsLastEventAt: string
  reason: string
}

export interface AdminVehicleManualLockForm {
  lockType: string
  startDate: string
  endDate: string
  reason: string
}

export interface AdminVehicleOperationRecordForm {
  recordType: string
  title: string
  status?: string
  occurredAt?: string
  cost?: number
  mileage?: number
  handlerName?: string
  description?: string
  attachmentsText?: string
}

export interface AdminVehicleTransferForm {
  toStoreId: string
  scheduledAt?: string
  statusAfterTransfer?: string
  reason: string
}

export interface AdminVehicleRetireForm {
  retireType: string
  occurredAt?: string
  reason: string
  description?: string
  attachmentsText?: string
}

export interface AdminVehicleModelForm {
  code: string
  name: string
  brand: string
  model: string
  type: string
  defaultDailyPrice: number
  seats: number
  beds: number
  transmission: string
  fuelType: string
  description: string
  image: string
  imagesText: string
  featuresText: string
  tagsText: string
  status: string
  reason: string
}

export interface AdminVehicleCreateForm {
  businessUses?: string[]
  modelCatalogId: string
  storeId: string
  status?: string
  licensePlate: string
  vin: string
  sourceType?: string
  operationCertificateNo?: string
  insuranceStatus?: string
  insuranceExpireAt?: string
  inspectionExpireAt?: string
  nextMaintenanceAt?: string
  assetOwner?: string
  adminNotes?: string
  telematicsProvider?: string
  telematicsDeviceId?: string
  telematicsBindingStatus?: string
  telematicsActivatedAt?: string
  telematicsLastEventAt?: string
  reason: string
}

export interface AdminVehicleInventoryCalendarFilterForm {
  startDate: string
  endDate: string
  cityId?: string
  storeId?: string
}

function linesToStrings(value: unknown) {
  return normalizeString(value)
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function buildDayRange(date: Date) {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  const isoDate = `${year}-${month}-${day}`
  return {
    dayKey: isoDate,
    startDate: `${isoDate}T00:00:00.000Z`,
    endDate: `${isoDate}T23:59:59.000Z`
  }
}

export function buildAdminVehicleInventoryCalendarQuery(form: AdminVehicleInventoryCalendarFilterForm): {
  status: 'ready'
  query: AdminVehicleInventoryCalendarQuery
} | {
  status: 'invalid'
  message: string
} {
  const startDate = normalizeDateInput(form.startDate)
  const endDate = normalizeDateInput(form.endDate)
  const cityId = normalizeString(form.cityId)
  const storeId = normalizeString(form.storeId)

  if (!startDate || !endDate) {
    return { status: 'invalid', message: '请选择库存日历日期范围' }
  }

  const startTime = parseComparableTime(startDate)
  const endTime = parseComparableTime(endDate)
  if (startTime === null || endTime === null || endTime < startTime) {
    return { status: 'invalid', message: '库存日历结束日期不能早于开始日期' }
  }

  const query: AdminVehicleInventoryCalendarQuery = {
    startDate,
    endDate
  }

  if (cityId && cityId !== 'all') {
    query.cityId = cityId
  }

  if (storeId && storeId !== 'all') {
    query.storeId = storeId
  }

  return {
    status: 'ready',
    query
  }
}

export function buildVehicleLockBatchesFromDates(value: unknown) {
  const items = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []

  const days = items
    .map((item) => {
      const parsed = new Date(`${item}T00:00:00.000Z`)
      return Number.isNaN(parsed.getTime()) ? null : parsed
    })
    .filter((item): item is Date => Boolean(item))
    .sort((left, right) => left.getTime() - right.getTime())

  const uniqueDays = days.filter((item, index) => index === 0 || item.getTime() !== days[index - 1]?.getTime())
  if (uniqueDays.length === 0) {
    return []
  }

  const batches: Array<{ startDate: string; endDate: string; dates: string[] }> = []
  let groupStart = uniqueDays[0]
  let previous = uniqueDays[0]
  let groupDates = [buildDayRange(uniqueDays[0]).dayKey]

  for (let index = 1; index < uniqueDays.length; index += 1) {
    const current = uniqueDays[index]
    const dayDistance = Math.round((current.getTime() - previous.getTime()) / 86400000)

    if (dayDistance === 1) {
      groupDates.push(buildDayRange(current).dayKey)
      previous = current
      continue
    }

    batches.push({
      startDate: buildDayRange(groupStart).startDate,
      endDate: buildDayRange(previous).endDate,
      dates: [...groupDates]
    })
    groupStart = current
    previous = current
    groupDates = [buildDayRange(current).dayKey]
  }

  batches.push({
    startDate: buildDayRange(groupStart).startDate,
    endDate: buildDayRange(previous).endDate,
    dates: [...groupDates]
  })

  return batches
}

export function buildVehicleProfileForm(vehicle: AdminVehicleRecord | undefined): AdminVehicleProfileForm {
  return {
    storeId: vehicle?.storeId ?? '',
    name: vehicle?.name ?? '',
    brand: vehicle?.brand ?? '',
    model: vehicle?.model ?? '',
    type: normalizeVehicleType(vehicle?.type),
    dailyPrice: vehicle?.dailyPrice ?? 0,
    seats: vehicle?.seats ?? 0,
    beds: vehicle?.beds ?? 0,
    transmission: vehicle?.transmission ?? '',
    fuelType: vehicle?.fuelType ?? '',
    description: vehicle?.description ?? '',
    image: vehicle?.image ?? '',
    imagesText: normalizeStringArray(vehicle?.images).join('\n'),
    featuresText: normalizeStringArray(vehicle?.features).join('\n'),
    tagsText: normalizeStringArray(vehicle?.tags).join('\n'),
    licensePlate: vehicle?.licensePlate ?? '',
    vin: vehicle?.vin ?? '',
    businessUses: vehicle?.businessUses ?? ['rental'],
    sourceType: normalizeVehicleSourceType(vehicle?.sourceType),
    operationCertificateNo: vehicle?.operationCertificateNo ?? '',
    insuranceStatus: vehicle?.insuranceStatus ?? '',
    insuranceExpireAt: normalizeDateInput(vehicle?.insuranceExpireAt),
    inspectionExpireAt: normalizeDateInput(vehicle?.inspectionExpireAt),
    nextMaintenanceAt: normalizeDateInput(vehicle?.nextMaintenanceAt),
    assetOwner: vehicle?.assetOwner ?? '',
    adminNotes: vehicle?.adminNotes ?? '',
    telematicsProvider: vehicle?.telematicsProvider ?? '',
    telematicsDeviceId: vehicle?.telematicsDeviceId ?? '',
    telematicsBindingStatus: vehicle?.telematicsBindingStatus ?? 'unbound',
    telematicsActivatedAt: normalizeDateTimeInput(vehicle?.telematicsActivatedAt),
    telematicsLastEventAt: normalizeDateTimeInput(vehicle?.telematicsLastEventAt),
    reason: ''
  }
}

export function buildVehicleModelForm(model: AdminVehicleModelRecord | undefined): AdminVehicleModelForm {
  return {
    code: model?.code ?? '',
    name: model?.name ?? '',
    brand: model?.brand ?? '',
    model: model?.model ?? '',
    type: normalizeVehicleType(model?.type),
    defaultDailyPrice: model?.defaultDailyPrice ?? 0,
    seats: model?.seats ?? 0,
    beds: model?.beds ?? 0,
    transmission: model?.transmission ?? 'automatic',
    fuelType: model?.fuelType ?? 'diesel',
    description: model?.description ?? '',
    image: model?.image ?? '',
    imagesText: normalizeStringArray(model?.images).join('\n'),
    featuresText: normalizeStringArray(model?.features).join('\n'),
    tagsText: normalizeStringArray(model?.tags).join('\n'),
    status: model?.status ?? 'active',
    reason: ''
  }
}

export function buildVehicleModelPlan(options: {
  activeVehicleId: string
  modelId: string | undefined
  form: AdminVehicleModelForm
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const defaultDailyPrice = normalizeNumber(options.form.defaultDailyPrice)
  const name = normalizeString(options.form.name)
  const brand = normalizeString(options.form.brand)

  if (!name || !brand || defaultDailyPrice < 0) {
    return { status: 'invalid', message: 'invalid vehicle model form' } as const
  }

  if (!options.modelId && !isVehicleType(normalizeVehicleType(options.form.type))) {
    return { status: 'invalid', message: '请选择房车类型' } as const
  }

  const payload: UpsertAdminVehicleModelParams = {
    name,
    brand,
    model: normalizeString(options.form.model),
    ...(isVehicleType(normalizeVehicleType(options.form.type)) ? { type: normalizeVehicleType(options.form.type) } : {}),
    defaultDailyPrice,
    seats: normalizeNumber(options.form.seats),
    beds: normalizeNumber(options.form.beds),
    transmission: normalizeString(options.form.transmission) || 'automatic',
    fuelType: normalizeString(options.form.fuelType) || 'diesel',
    description: normalizeRichTextHtml(options.form.description),
    image: normalizeString(options.form.image),
    images: linesToStrings(options.form.imagesText),
    features: linesToStrings(options.form.featuresText),
    tags: linesToStrings(options.form.tagsText),
    status: normalizeString(options.form.status) || 'active',
    reason: normalizeString(options.form.reason)
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => Array.isArray(value) ? value.length > 0 : value !== '' && value !== undefined)
  ) as UpsertAdminVehicleModelParams

  return {
    status: 'ready',
    modelId: normalizeString(options.modelId),
    payload: cleaned
  } as const
}

export function buildVehicleCreatePlan(options: {
  activeVehicleId: string
  form: AdminVehicleCreateForm
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const modelCatalogId = normalizeString(options.form.modelCatalogId)
  const storeId = normalizeString(options.form.storeId)
  const licensePlate = normalizeString(options.form.licensePlate)
  const vin = normalizeString(options.form.vin)
  const reason = normalizeString(options.form.reason)

  if (!modelCatalogId || !storeId || !licensePlate || !vin || !reason) {
    return { status: 'invalid', message: 'invalid vehicle create form' } as const
  }

  const payload: CreateAdminVehicleParams = {
    modelCatalogId,
    storeId,
    status: normalizeString(options.form.status) || 'offline',
    licensePlate,
    vin,
    businessUses: options.form.businessUses,
    sourceType: normalizeVehicleSourceType(options.form.sourceType),
    operationCertificateNo: normalizeString(options.form.operationCertificateNo),
    insuranceStatus: normalizeString(options.form.insuranceStatus),
    insuranceExpireAt: normalizeDateTimeInput(options.form.insuranceExpireAt),
    inspectionExpireAt: normalizeDateTimeInput(options.form.inspectionExpireAt),
    nextMaintenanceAt: normalizeDateTimeInput(options.form.nextMaintenanceAt),
    assetOwner: normalizeString(options.form.assetOwner),
    adminNotes: normalizeString(options.form.adminNotes),
    telematicsProvider: normalizeString(options.form.telematicsProvider),
    telematicsDeviceId: normalizeString(options.form.telematicsDeviceId),
    telematicsBindingStatus: normalizeString(options.form.telematicsBindingStatus) || 'unbound',
    telematicsActivatedAt: normalizeDateTimeInput(options.form.telematicsActivatedAt),
    telematicsLastEventAt: normalizeDateTimeInput(options.form.telematicsLastEventAt),
    reason
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== '' && value !== undefined)
  ) as CreateAdminVehicleParams

  return {
    status: 'ready',
    payload: cleaned
  } as const
}

export function buildVehicleProfileUpdatePlan(options: {
  activeVehicleId: string
  vehicleId: string | undefined
  form: AdminVehicleProfileForm
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const vehicleId = normalizeString(options.vehicleId)
  if (!vehicleId) {
    return { status: 'invalid', message: 'missing vehicle id' } as const
  }

  const payload: Omit<UpdateAdminVehicleProfileParams, 'vehicleId'> = {
    storeId: normalizeString(options.form.storeId),
    name: normalizeString(options.form.name),
    brand: normalizeString(options.form.brand),
    model: normalizeString(options.form.model),
    ...(isVehicleType(normalizeVehicleType(options.form.type)) ? { type: normalizeVehicleType(options.form.type) } : {}),
    dailyPrice: normalizeNumber(options.form.dailyPrice),
    seats: normalizeNumber(options.form.seats),
    beds: normalizeNumber(options.form.beds),
    transmission: normalizeString(options.form.transmission),
    fuelType: normalizeString(options.form.fuelType),
    description: normalizeRichTextHtml(options.form.description),
    image: normalizeString(options.form.image),
    images: linesToStrings(options.form.imagesText),
    features: linesToStrings(options.form.featuresText),
    tags: linesToStrings(options.form.tagsText),
    licensePlate: normalizeString(options.form.licensePlate),
    vin: normalizeString(options.form.vin),
    businessUses: options.form.businessUses,
    sourceType: normalizeVehicleSourceType(options.form.sourceType),
    operationCertificateNo: normalizeString(options.form.operationCertificateNo),
    insuranceStatus: normalizeString(options.form.insuranceStatus),
    insuranceExpireAt: normalizeDateTimeInput(options.form.insuranceExpireAt),
    inspectionExpireAt: normalizeDateTimeInput(options.form.inspectionExpireAt),
    nextMaintenanceAt: normalizeDateTimeInput(options.form.nextMaintenanceAt),
    assetOwner: normalizeString(options.form.assetOwner),
    adminNotes: normalizeString(options.form.adminNotes),
    telematicsProvider: normalizeString(options.form.telematicsProvider),
    telematicsDeviceId: normalizeString(options.form.telematicsDeviceId),
    telematicsBindingStatus: normalizeString(options.form.telematicsBindingStatus) || 'unbound',
    telematicsActivatedAt: normalizeDateTimeInput(options.form.telematicsActivatedAt),
    telematicsLastEventAt: normalizeDateTimeInput(options.form.telematicsLastEventAt),
    reason: normalizeString(options.form.reason)
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => Array.isArray(value) ? value.length > 0 : value !== '' && value !== undefined)
  ) as Omit<UpdateAdminVehicleProfileParams, 'vehicleId'>

  if (Object.keys(cleaned).length === 0) {
    return { status: 'invalid', message: 'profile payload is empty' } as const
  }

  return {
    status: 'ready',
    vehicleId,
    payload: cleaned
  } as const
}

export function buildVehicleManualLockPlan(options: {
  activeVehicleId: string
  vehicleId: string | undefined
  form: AdminVehicleManualLockForm
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const vehicleId = normalizeString(options.vehicleId)
  const startDate = normalizeDateTimeInput(options.form.startDate)
  const endDate = normalizeDateTimeInput(options.form.endDate)
  const reason = normalizeString(options.form.reason)
  const startTime = parseComparableTime(startDate)
  const endTime = parseComparableTime(endDate)

  if (!vehicleId || !startDate || !endDate || !reason || startTime === null || endTime === null || endTime < startTime) {
    return { status: 'invalid', message: 'invalid manual lock form' } as const
  }

  return {
    status: 'ready',
    vehicleId,
    payload: {
      lockType: normalizeString(options.form.lockType) || 'manual_unavailable',
      startDate,
      endDate,
      reason
    } satisfies Omit<CreateAdminVehicleLockParams, 'vehicleId'>
  } as const
}

export function buildVehicleOperationRecordPlan(options: {
  activeVehicleId: string
  vehicleId: string | undefined
  form: AdminVehicleOperationRecordForm
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const vehicleId = normalizeString(options.vehicleId)
  const recordType = normalizeString(options.form.recordType)
  const title = normalizeString(options.form.title)
  const cost = normalizeNumber(options.form.cost)

  if (!vehicleId || !recordType || !title || cost < 0) {
    return { status: 'invalid', message: 'invalid operation record form' } as const
  }

  const payload: Omit<CreateAdminVehicleOperationRecordParams, 'vehicleId'> = {
    recordType,
    title,
    status: normalizeString(options.form.status) || 'completed',
    occurredAt: normalizeDateTimeInput(options.form.occurredAt),
    cost,
    mileage: normalizeOptionalNumber(options.form.mileage),
    handlerName: normalizeString(options.form.handlerName),
    description: normalizeString(options.form.description),
    attachments: linesToStrings(options.form.attachmentsText)
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => Array.isArray(value) ? value.length > 0 : value !== '' && value !== undefined)
  ) as Omit<CreateAdminVehicleOperationRecordParams, 'vehicleId'>

  return {
    status: 'ready',
    vehicleId,
    payload: cleaned
  } as const
}

export function buildVehicleTransferPlan(options: {
  activeVehicleId: string
  vehicle: AdminVehicleRecord | undefined
  form: AdminVehicleTransferForm
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const vehicleId = normalizeString(options.vehicle?.id)
  const currentStoreId = normalizeString(options.vehicle?.storeId)
  const toStoreId = normalizeString(options.form.toStoreId)
  const scheduledAt = normalizeDateTimeInput(options.form.scheduledAt)
  const reason = normalizeString(options.form.reason)

  if (!vehicleId || !toStoreId || !reason || toStoreId === currentStoreId) {
    return { status: 'invalid', message: 'invalid vehicle transfer form' } as const
  }

  const payload: Omit<TransferAdminVehicleParams, 'vehicleId'> = {
    toStoreId,
    scheduledAt,
    statusAfterTransfer: normalizeString(options.form.statusAfterTransfer),
    reason
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== '' && value !== undefined)
  ) as Omit<TransferAdminVehicleParams, 'vehicleId'>

  return {
    status: 'ready',
    vehicleId,
    payload: cleaned
  } as const
}

export function buildVehicleRetirePlan(options: {
  activeVehicleId: string
  vehicleId: string | undefined
  form: AdminVehicleRetireForm
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const vehicleId = normalizeString(options.vehicleId)
  const retireType = normalizeString(options.form.retireType) || 'retired'
  const occurredAt = normalizeDateTimeInput(options.form.occurredAt)
  const reason = normalizeString(options.form.reason)

  if (!vehicleId || !reason) {
    return { status: 'invalid', message: 'invalid vehicle retire form' } as const
  }

  const payload: Omit<RetireAdminVehicleParams, 'vehicleId'> = {
    retireType,
    occurredAt,
    reason,
    description: normalizeString(options.form.description),
    attachments: linesToStrings(options.form.attachmentsText)
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => Array.isArray(value) ? value.length > 0 : value !== '' && value !== undefined)
  ) as Omit<RetireAdminVehicleParams, 'vehicleId'>

  return {
    status: 'ready',
    vehicleId,
    payload: cleaned
  } as const
}

function normalizePagination(value: unknown, fallback: PaginationPayload, count: number): PaginationPayload {
  const source = isRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(source.current, fallback.current),
    pageSize: normalizePositiveInteger(source.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(source.total, count),
    pages: normalizeNonNegativeInteger(source.pages, fallback.pages)
  }
}

export function normalizeAdminVehicleListPayload(
  payload: Partial<AdminVehicleListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const vehicles = Array.isArray(source.vehicles)
    ? source.vehicles.map(normalizeAdminVehiclePayload).filter((vehicle) => Boolean(vehicle.id))
    : []

  return {
    vehicles,
    pagination: normalizePagination(source.pagination, fallbackPagination, vehicles.length)
  }
}

export function buildVehicleStatusPlan(options: {
  activeVehicleId: string
  vehicle: AdminVehicleRecord | undefined
  status: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning' | 'retired'
  reason?: string
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const vehicleId = options.vehicle?.id.trim() ?? ''
  const reason = normalizeString(options.reason)
  if (!vehicleId) {
    return { status: 'invalid', message: 'missing vehicle id' } as const
  }

  if (options.vehicle?.status === options.status) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  if (!reason) {
    return { status: 'invalid', message: 'missing status reason' } as const
  }

  return {
    status: 'ready',
    vehicleId,
    nextStatus: options.status,
    reason
  } as const
}
