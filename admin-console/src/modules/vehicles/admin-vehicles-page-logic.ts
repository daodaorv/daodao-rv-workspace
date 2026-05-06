import type {
  AdminVehicleListPayload,
  AdminVehicleLockRecord,
  AdminVehicleModelListPayload,
  AdminVehicleModelRecord,
  AdminVehicleOperationRecord,
  AdminVehicleRecord,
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

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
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
    sourceType: normalizeString(source.sourceType) || null,
    operationCertificateNo: normalizeString(source.operationCertificateNo) || null,
    insuranceStatus: normalizeString(source.insuranceStatus) || null,
    insuranceExpireAt: normalizeString(source.insuranceExpireAt) || null,
    inspectionExpireAt: normalizeString(source.inspectionExpireAt) || null,
    nextMaintenanceAt: normalizeString(source.nextMaintenanceAt) || null,
    assetOwner: normalizeString(source.assetOwner) || null,
    adminNotes: normalizeString(source.adminNotes) || null,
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
      hostingBindingCount: normalizeNumber(summary.hostingBindingCount)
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
  id?: string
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
  reason: string
}

function linesToStrings(value: unknown) {
  return normalizeString(value)
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function buildVehicleProfileForm(vehicle: AdminVehicleRecord | undefined): AdminVehicleProfileForm {
  return {
    storeId: vehicle?.storeId ?? '',
    name: vehicle?.name ?? '',
    brand: vehicle?.brand ?? '',
    model: vehicle?.model ?? '',
    type: vehicle?.type ?? '',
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
    sourceType: vehicle?.sourceType ?? 'self_operated',
    operationCertificateNo: vehicle?.operationCertificateNo ?? '',
    insuranceStatus: vehicle?.insuranceStatus ?? '',
    insuranceExpireAt: vehicle?.insuranceExpireAt ?? '',
    inspectionExpireAt: vehicle?.inspectionExpireAt ?? '',
    nextMaintenanceAt: vehicle?.nextMaintenanceAt ?? '',
    assetOwner: vehicle?.assetOwner ?? '',
    adminNotes: vehicle?.adminNotes ?? '',
    reason: ''
  }
}

export function buildVehicleModelForm(model: AdminVehicleModelRecord | undefined): AdminVehicleModelForm {
  return {
    code: model?.code ?? '',
    name: model?.name ?? '',
    brand: model?.brand ?? '',
    model: model?.model ?? '',
    type: model?.type ?? 'motorhome',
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

  const payload: UpsertAdminVehicleModelParams = {
    code: normalizeString(options.form.code),
    name,
    brand,
    model: normalizeString(options.form.model),
    type: normalizeString(options.form.type) || 'motorhome',
    defaultDailyPrice,
    seats: normalizeNumber(options.form.seats),
    beds: normalizeNumber(options.form.beds),
    transmission: normalizeString(options.form.transmission) || 'automatic',
    fuelType: normalizeString(options.form.fuelType) || 'diesel',
    description: normalizeString(options.form.description),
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
    id: normalizeString(options.form.id),
    modelCatalogId,
    storeId,
    status: normalizeString(options.form.status) || 'offline',
    licensePlate,
    vin,
    sourceType: normalizeString(options.form.sourceType),
    operationCertificateNo: normalizeString(options.form.operationCertificateNo),
    insuranceStatus: normalizeString(options.form.insuranceStatus),
    insuranceExpireAt: normalizeDateTimeInput(options.form.insuranceExpireAt),
    inspectionExpireAt: normalizeDateTimeInput(options.form.inspectionExpireAt),
    nextMaintenanceAt: normalizeDateTimeInput(options.form.nextMaintenanceAt),
    assetOwner: normalizeString(options.form.assetOwner),
    adminNotes: normalizeString(options.form.adminNotes),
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
    type: normalizeString(options.form.type),
    dailyPrice: normalizeNumber(options.form.dailyPrice),
    seats: normalizeNumber(options.form.seats),
    beds: normalizeNumber(options.form.beds),
    transmission: normalizeString(options.form.transmission),
    fuelType: normalizeString(options.form.fuelType),
    description: normalizeString(options.form.description),
    image: normalizeString(options.form.image),
    images: linesToStrings(options.form.imagesText),
    features: linesToStrings(options.form.featuresText),
    tags: linesToStrings(options.form.tagsText),
    licensePlate: normalizeString(options.form.licensePlate),
    vin: normalizeString(options.form.vin),
    sourceType: normalizeString(options.form.sourceType),
    operationCertificateNo: normalizeString(options.form.operationCertificateNo),
    insuranceStatus: normalizeString(options.form.insuranceStatus),
    insuranceExpireAt: normalizeDateTimeInput(options.form.insuranceExpireAt),
    inspectionExpireAt: normalizeDateTimeInput(options.form.inspectionExpireAt),
    nextMaintenanceAt: normalizeDateTimeInput(options.form.nextMaintenanceAt),
    assetOwner: normalizeString(options.form.assetOwner),
    adminNotes: normalizeString(options.form.adminNotes),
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
  status: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning'
}) {
  if (options.activeVehicleId) {
    return { status: 'busy' } as const
  }

  const vehicleId = options.vehicle?.id.trim() ?? ''
  if (!vehicleId) {
    return { status: 'invalid', message: 'missing vehicle id' } as const
  }

  if (options.vehicle?.status === options.status) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  return {
    status: 'ready',
    vehicleId,
    nextStatus: options.status
  } as const
}
