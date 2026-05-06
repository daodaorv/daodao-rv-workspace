import type {
  AdminStoreAuditLog,
  AdminStoreListPayload,
  AdminStoreRecord,
  AdminStoreCrossStoreReturnRules,
  AdminStoreDefaultAssignee,
  AdminStoreNotificationReceiver,
  AdminStoreServiceArea,
  AdminStoreServiceCapability,
  AdminStoreServiceFeeRule,
  AdminStoreSummary,
  CityItem,
  CreateAdminStoreParams,
  PaginationPayload,
  StoreItem,
  UpdateAdminStoreConfigurationParams,
  UpdateAdminStoreProfileParams,
  UpdateAdminStoreStatusParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>

export type CityCardDisplay = {
  rowKey: string
  name: string
  storeCount: number
}

export type StoreTableRowDisplay = {
  rowKey: string
  name: string
  cityName: string
  address: string
  phone: string
  businessHours: string
  vehicleCount: number
}

export type AdminStoreTableRowDisplay = StoreTableRowDisplay & {
  status: string
  openingDate: string
  reviewCount: number
  pickupOrderCount: number
  returnOrderCount: number
  hostingApplicationCount: number
  selfUseRequestCount: number
  facilitiesText: string
  servicesText: string
  updatedAt: string
}

export type AdminStoreProfileForm = {
  phone: string
  businessHours: string
  openingDate: string
  description: string
  latitude: number
  longitude: number
  serviceAreaRadiusKm: number
  serviceAreaCoverageCitiesText: string
  serviceAreaDescription: string
  reason: string
  facilitiesText: string
  servicesText: string
}

export type AdminStoreCreateForm = AdminStoreProfileForm & {
  id: string
  cityId: string
  name: string
  address: string
}

export type AdminStoreConfigurationForm = {
  serviceCapabilitiesText: string
  serviceFeeRulesText: string
  crossStoreReturnEnabled: boolean
  pricingMode: string
  baseFee: number
  perKmFee: number
  freeDistanceKm: number
  cityWhitelistText: string
  crossStoreReturnDescription: string
  notificationReceiversText: string
  defaultAssigneesText: string
}

export type AdminStoreConfigurationSummaryDisplay = {
  capabilityText: string
  feeText: string
  crossStoreReturnText: string
}

export function evaluateStoreListLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isPlainRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeNonNegativeNumber(value: unknown) {
  const numberValue = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof numberValue === 'number' && Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : 0
}

function normalizeFiniteNumber(value: unknown) {
  const numberValue = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof numberValue === 'number' && Number.isFinite(numberValue) ? numberValue : 0
}

function normalizeBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeStoreStatus(value: unknown) {
  const normalized = normalizeString(value)
  return normalized === 'disabled' ? 'disabled' : 'active'
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => normalizeString(item)).filter(Boolean)
    : []
}

function joinTextList(value: unknown) {
  return normalizeStringArray(value).join('\n')
}

function splitTextList(value: unknown) {
  const normalized = normalizeString(value)
  return normalized
    ? normalized
        .split(/[\n,，;；]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : []
}

function splitLineList(value: unknown) {
  const normalized = normalizeString(value)
  return normalized
    ? normalized
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean)
    : []
}

function parseDelimitedLine(line: string) {
  return line.split('|').map((item) => item.trim())
}

function normalizeEnabledToken(value: unknown, fallback = true) {
  const normalized = normalizeString(value).toLowerCase()
  if (!normalized) {
    return fallback
  }

  return !['disabled', 'false', '0', '停用', '否'].includes(normalized)
}

function normalizeObjectArray<T>(
  value: unknown,
  normalize: (item: UnsafeRecord) => T | null
) {
  return Array.isArray(value)
    ? value
        .filter(isPlainRecord)
        .map(normalize)
        .filter((item): item is T => Boolean(item))
    : []
}

function normalizeServiceCapabilities(value: unknown): AdminStoreServiceCapability[] {
  return normalizeObjectArray(value, (item) => {
    const code = normalizeString(item.code)
    const name = normalizeString(item.name)
    if (!code || !name) {
      return null
    }

    return {
      code,
      name,
      enabled: normalizeBoolean(item.enabled, true),
      description: normalizeString(item.description)
    }
  })
}

function normalizeServiceFeeRules(value: unknown): AdminStoreServiceFeeRule[] {
  return normalizeObjectArray(value, (item) => {
    const code = normalizeString(item.code)
    const name = normalizeString(item.name)
    const unit = normalizeString(item.unit)
    const amount = normalizeNonNegativeNumber(item.amount)
    if (!code || !name || !unit || normalizeNumber(item.amount) < 0) {
      return null
    }

    return {
      code,
      name,
      amount,
      unit,
      enabled: normalizeBoolean(item.enabled, true),
      description: normalizeString(item.description)
    }
  })
}

function normalizeCrossStoreReturnRules(value: unknown): AdminStoreCrossStoreReturnRules {
  const source = isPlainRecord(value) ? value : {}

  return {
    enabled: normalizeBoolean(source.enabled),
    pricingMode: normalizeString(source.pricingMode) || 'fixed',
    baseFee: normalizeNonNegativeNumber(source.baseFee),
    perKmFee: normalizeNonNegativeNumber(source.perKmFee),
    freeDistanceKm: normalizeNonNegativeNumber(source.freeDistanceKm),
    cityWhitelist: normalizeStringArray(source.cityWhitelist),
    description: normalizeString(source.description)
  }
}

function normalizeServiceArea(value: unknown): AdminStoreServiceArea {
  const source = isPlainRecord(value) ? value : {}

  return {
    radiusKm: normalizeNonNegativeNumber(source.radiusKm),
    coverageCities: normalizeStringArray(source.coverageCities),
    description: normalizeString(source.description)
  }
}

function normalizeAuditLogs(value: unknown): AdminStoreAuditLog[] {
  return normalizeObjectArray(value, (item) => {
    const id = normalizeString(item.id)
    const action = normalizeString(item.action)
    if (!id || !action) {
      return null
    }

    return {
      id,
      action,
      operatorId: normalizeString(item.operatorId),
      reason: normalizeString(item.reason),
      before: item.before,
      after: item.after,
      createdAt: normalizeString(item.createdAt)
    }
  })
}

function normalizeNotificationReceivers(value: unknown): AdminStoreNotificationReceiver[] {
  return normalizeObjectArray(value, (item) => {
    const name = normalizeString(item.name)
    const phone = normalizeString(item.phone)
    const role = normalizeString(item.role)
    if (!name || !phone || !role) {
      return null
    }

    return {
      name,
      phone,
      role,
      channels: normalizeStringArray(item.channels)
    }
  })
}

function normalizeDefaultAssignees(value: unknown): AdminStoreDefaultAssignee[] {
  return normalizeObjectArray(value, (item) => {
    const taskType = normalizeString(item.taskType)
    const assigneeId = normalizeString(item.assigneeId)
    const assigneeName = normalizeString(item.assigneeName)
    const assigneePhone = normalizeString(item.assigneePhone)
    if (!taskType || !assigneeId || !assigneeName || !assigneePhone) {
      return null
    }

    return {
      taskType,
      assigneeId,
      assigneeName,
      assigneePhone
    }
  })
}

export function normalizeAdminStoreConfiguration(value: unknown) {
  const source = isPlainRecord(value) ? value : {}

  return {
    serviceCapabilities: normalizeServiceCapabilities(source.serviceCapabilities),
    serviceFeeRules: normalizeServiceFeeRules(source.serviceFeeRules),
    crossStoreReturnRules: normalizeCrossStoreReturnRules(source.crossStoreReturnRules),
    notificationReceivers: normalizeNotificationReceivers(source.notificationReceivers),
    defaultAssignees: normalizeDefaultAssignees(source.defaultAssignees)
  }
}

function parseServiceCapabilitiesText(value: unknown): AdminStoreServiceCapability[] {
  return splitLineList(value)
    .map((line) => {
      const [code = '', name = '', enabled = '', description = ''] = parseDelimitedLine(line)
      return {
        code: normalizeString(code),
        name: normalizeString(name),
        enabled: normalizeEnabledToken(enabled, true),
        description: normalizeString(description)
      }
    })
    .filter((item) => item.code && item.name)
}

function parseServiceFeeRulesText(value: unknown): AdminStoreServiceFeeRule[] {
  return splitLineList(value)
    .map((line) => {
      const [code = '', name = '', amount = '', unit = '', enabled = '', description = ''] = parseDelimitedLine(line)
      return {
        code: normalizeString(code),
        name: normalizeString(name),
        amount: normalizeNonNegativeNumber(amount),
        unit: normalizeString(unit),
        enabled: normalizeEnabledToken(enabled, true),
        description: normalizeString(description)
      }
    })
    .filter((item) => item.code && item.name && item.unit)
}

function parseNotificationReceiversText(value: unknown): AdminStoreNotificationReceiver[] {
  return splitLineList(value)
    .map((line) => {
      const [name = '', phone = '', role = '', channels = ''] = parseDelimitedLine(line)
      return {
        name: normalizeString(name),
        phone: normalizeString(phone),
        role: normalizeString(role),
        channels: splitTextList(channels)
      }
    })
    .filter((item) => item.name && item.phone && item.role)
}

function parseDefaultAssigneesText(value: unknown): AdminStoreDefaultAssignee[] {
  return splitLineList(value)
    .map((line) => {
      const [taskType = '', assigneeId = '', assigneeName = '', assigneePhone = ''] = parseDelimitedLine(line)
      return {
        taskType: normalizeString(taskType),
        assigneeId: normalizeString(assigneeId),
        assigneeName: normalizeString(assigneeName),
        assigneePhone: normalizeString(assigneePhone)
      }
    })
    .filter((item) => item.taskType && item.assigneeId && item.assigneeName && item.assigneePhone)
}

export function normalizeSelectedCityId(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeCityPayload(item: unknown): CityItem {
  const source = isPlainRecord(item) ? item : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    storeCount: normalizeNumber(source.storeCount)
  }
}

export function normalizeStorePayload(item: unknown): StoreItem {
  const source = isPlainRecord(item) ? item : {}

  return {
    id: normalizeString(source.id),
    cityId: normalizeString(source.cityId),
    cityName: normalizeString(source.cityName),
    name: normalizeString(source.name),
    address: normalizeString(source.address),
    phone: normalizeString(source.phone),
    latitude: normalizeNumber(source.latitude),
    longitude: normalizeNumber(source.longitude),
    businessHours: normalizeString(source.businessHours),
    vehicleCount: normalizeNumber(source.vehicleCount),
    rating: normalizeNumber(source.rating),
    images: normalizeStringArray(source.images),
    facilities: normalizeStringArray(source.facilities),
    services: normalizeStringArray(source.services)
  }
}

export function normalizeStoreListPayload(payload: unknown) {
  const source = isPlainRecord(payload) ? payload : {}

  return {
    cities: Array.isArray(source.cities)
      ? source.cities
          .filter(isPlainRecord)
          .map(normalizeCityPayload)
          .filter((city) => Boolean(city.id))
      : [],
    stores: Array.isArray(source.stores)
      ? source.stores
          .filter(isPlainRecord)
          .map(normalizeStorePayload)
          .filter((store) => Boolean(store.id))
      : []
  }
}

function normalizeAdminStoreSummary(value: unknown): AdminStoreSummary {
  const source = isPlainRecord(value) ? value : {}

  return {
    vehicleCount: normalizeNumber(source.vehicleCount),
    pickupOrderCount: normalizeNumber(source.pickupOrderCount),
    returnOrderCount: normalizeNumber(source.returnOrderCount),
    hostingApplicationCount: normalizeNumber(source.hostingApplicationCount),
    selfUseRequestCount: normalizeNumber(source.selfUseRequestCount)
  }
}

export function normalizeAdminStorePayload(item: unknown): AdminStoreRecord {
  const source = isPlainRecord(item) ? item : {}
  const base = normalizeStorePayload(source)

  return {
    ...base,
    status: normalizeStoreStatus(source.status),
    openingDate: normalizeString(source.openingDate),
    description: normalizeString(source.description),
    reviewCount: normalizeNumber(source.reviewCount),
    serviceArea: normalizeServiceArea(source.serviceArea),
    ...normalizeAdminStoreConfiguration(source),
    auditLogs: normalizeAuditLogs(source.auditLogs),
    summary: normalizeAdminStoreSummary(source.summary),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizePagination(value: unknown, fallback: PaginationPayload, count: number): PaginationPayload {
  const source = isPlainRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(source.current, fallback.current),
    pageSize: normalizePositiveInteger(source.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(source.total, count),
    pages: normalizeNonNegativeInteger(source.pages, fallback.pages)
  }
}

export function normalizeAdminStoreListPayload(
  payload: Partial<AdminStoreListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isPlainRecord(payload) ? payload : {}
  const stores = Array.isArray(source.stores)
    ? source.stores.map(normalizeAdminStorePayload).filter((store) => Boolean(store.id))
    : []

  return {
    stores,
    pagination: normalizePagination(source.pagination, fallbackPagination, stores.length)
  }
}

export function createCityCardDisplay(city: CityItem): CityCardDisplay {
  const normalizedCity = normalizeCityPayload(city)

  return {
    rowKey: normalizedCity.id || normalizedCity.name || 'unknown-city',
    name: normalizedCity.name || '--',
    storeCount: normalizedCity.storeCount
  }
}

export function createStoreTableRowDisplay(store: StoreItem): StoreTableRowDisplay {
  const normalizedStore = normalizeStorePayload(store)

  return {
    rowKey: normalizedStore.id || normalizedStore.name || 'unknown-store',
    name: normalizedStore.name || '--',
    cityName: normalizedStore.cityName || '--',
    address: normalizedStore.address || '--',
    phone: normalizedStore.phone || '--',
    businessHours: normalizedStore.businessHours || '--',
    vehicleCount: normalizedStore.vehicleCount
  }
}

export function createAdminStoreTableRowDisplay(store: AdminStoreRecord): AdminStoreTableRowDisplay {
  const normalizedStore = normalizeAdminStorePayload(store)
  const base = createStoreTableRowDisplay(normalizedStore)

  return {
    ...base,
    status: normalizedStore.status === 'disabled' ? 'disabled' : 'active',
    openingDate: normalizedStore.openingDate || '--',
    reviewCount: normalizedStore.reviewCount,
    pickupOrderCount: normalizedStore.summary.pickupOrderCount,
    returnOrderCount: normalizedStore.summary.returnOrderCount,
    hostingApplicationCount: normalizedStore.summary.hostingApplicationCount,
    selfUseRequestCount: normalizedStore.summary.selfUseRequestCount,
    facilitiesText: normalizedStore.facilities?.length ? normalizedStore.facilities.join(' / ') : '--',
    servicesText: normalizedStore.services?.length ? normalizedStore.services.join(' / ') : '--',
    updatedAt: normalizedStore.updatedAt
  }
}

export function createAdminStoreConfigurationSummaryDisplay(store: AdminStoreRecord | null | undefined): AdminStoreConfigurationSummaryDisplay {
  const normalizedStore = store ? normalizeAdminStorePayload(store) : null
  const capabilities = normalizedStore?.serviceCapabilities ?? []
  const fees = normalizedStore?.serviceFeeRules ?? []
  const crossStoreReturnRules = normalizedStore?.crossStoreReturnRules ?? normalizeCrossStoreReturnRules(null)

  return {
    capabilityText: capabilities.length
      ? capabilities.map((item) => `${item.name}${item.enabled ? '' : '(停用)'}`).join(' / ')
      : '--',
    feeText: fees.length
      ? fees.map((item) => `${item.name}${item.enabled ? '' : '(停用)'} ${item.amount}元/${item.unit}`).join(' / ')
      : '--',
    crossStoreReturnText: crossStoreReturnRules.enabled
      ? `支持 ${crossStoreReturnRules.pricingMode} / 基础 ${crossStoreReturnRules.baseFee}元 / 免费 ${crossStoreReturnRules.freeDistanceKm}km`
      : '不支持'
  }
}

export function createAdminStoreProfileForm(store: AdminStoreRecord | null | undefined): AdminStoreProfileForm {
  if (!store) {
    return {
      phone: '',
      businessHours: '',
      openingDate: '',
      description: '',
      latitude: 0,
      longitude: 0,
      serviceAreaRadiusKm: 0,
      serviceAreaCoverageCitiesText: '',
      serviceAreaDescription: '',
      reason: '',
      facilitiesText: '',
      servicesText: ''
    }
  }

  const normalizedStore = normalizeAdminStorePayload(store)

  return {
    phone: normalizedStore.phone,
    businessHours: normalizedStore.businessHours,
    openingDate: normalizedStore.openingDate,
    description: normalizedStore.description,
    latitude: normalizedStore.latitude,
    longitude: normalizedStore.longitude,
    serviceAreaRadiusKm: normalizedStore.serviceArea.radiusKm,
    serviceAreaCoverageCitiesText: normalizedStore.serviceArea.coverageCities.join('\n'),
    serviceAreaDescription: normalizedStore.serviceArea.description ?? '',
    reason: '',
    facilitiesText: joinTextList(normalizedStore.facilities),
    servicesText: joinTextList(normalizedStore.services)
  }
}

export function createAdminStoreCreateForm(store: AdminStoreRecord | null | undefined): AdminStoreCreateForm {
  const profile = createAdminStoreProfileForm(store)
  const normalizedStore = store ? normalizeAdminStorePayload(store) : null

  return {
    ...profile,
    id: normalizedStore?.id ?? '',
    cityId: normalizedStore?.cityId ?? '',
    name: normalizedStore?.name ?? '',
    address: normalizedStore?.address ?? ''
  }
}

export function createAdminStoreConfigurationForm(store: AdminStoreRecord | null | undefined): AdminStoreConfigurationForm {
  if (!store) {
    return {
      serviceCapabilitiesText: '',
      serviceFeeRulesText: '',
      crossStoreReturnEnabled: false,
      pricingMode: 'fixed',
      baseFee: 0,
      perKmFee: 0,
      freeDistanceKm: 0,
      cityWhitelistText: '',
      crossStoreReturnDescription: '',
      notificationReceiversText: '',
      defaultAssigneesText: ''
    }
  }

  const normalizedStore = normalizeAdminStorePayload(store)

  return {
    serviceCapabilitiesText: normalizedStore.serviceCapabilities
      .map((item) => `${item.code}|${item.name}|${item.enabled ? 'enabled' : 'disabled'}|${item.description ?? ''}`)
      .join('\n'),
    serviceFeeRulesText: normalizedStore.serviceFeeRules
      .map((item) => `${item.code}|${item.name}|${item.amount}|${item.unit}|${item.enabled ? 'enabled' : 'disabled'}|${item.description ?? ''}`)
      .join('\n'),
    crossStoreReturnEnabled: normalizedStore.crossStoreReturnRules.enabled,
    pricingMode: normalizedStore.crossStoreReturnRules.pricingMode,
    baseFee: normalizedStore.crossStoreReturnRules.baseFee,
    perKmFee: normalizedStore.crossStoreReturnRules.perKmFee,
    freeDistanceKm: normalizedStore.crossStoreReturnRules.freeDistanceKm,
    cityWhitelistText: normalizedStore.crossStoreReturnRules.cityWhitelist.join('\n'),
    crossStoreReturnDescription: normalizedStore.crossStoreReturnRules.description ?? '',
    notificationReceiversText: normalizedStore.notificationReceivers
      .map((item) => `${item.name}|${item.phone}|${item.role}|${item.channels.join(',')}`)
      .join('\n'),
    defaultAssigneesText: normalizedStore.defaultAssignees
      .map((item) => `${item.taskType}|${item.assigneeId}|${item.assigneeName}|${item.assigneePhone}`)
      .join('\n')
  }
}

function buildServiceAreaFromForm(form: UnsafeRecord): AdminStoreServiceArea {
  return {
    radiusKm: normalizeNonNegativeNumber(form.serviceAreaRadiusKm),
    coverageCities: splitTextList(form.serviceAreaCoverageCitiesText),
    description: normalizeString(form.serviceAreaDescription)
  }
}

export function buildAdminStoreUpdatePlan(options: {
  activeStoreId: string
  storeId: unknown
  form: Partial<AdminStoreProfileForm> | UnsafeRecord
}) {
  if (options.activeStoreId) {
    return { status: 'busy' } as const
  }

  const storeId = normalizeString(options.storeId)
  if (!storeId) {
    return { status: 'invalid', message: 'missing store id' } as const
  }

  const form = isPlainRecord(options.form) ? options.form : {}
  const phone = normalizeString(form.phone)
  const businessHours = normalizeString(form.businessHours)
  const payload: UpdateAdminStoreProfileParams = {
    storeId,
    openingDate: normalizeString(form.openingDate) || null,
    description: normalizeString(form.description) || null,
    facilities: splitTextList(form.facilitiesText),
    services: splitTextList(form.servicesText)
  }

  if (phone) {
    payload.phone = phone
  }
  if (businessHours) {
    payload.businessHours = businessHours
  }
  if (Object.prototype.hasOwnProperty.call(form, 'latitude')) {
    payload.latitude = normalizeFiniteNumber(form.latitude)
  }
  if (Object.prototype.hasOwnProperty.call(form, 'longitude')) {
    payload.longitude = normalizeFiniteNumber(form.longitude)
  }
  if (
    Object.prototype.hasOwnProperty.call(form, 'serviceAreaRadiusKm') ||
    Object.prototype.hasOwnProperty.call(form, 'serviceAreaCoverageCitiesText') ||
    Object.prototype.hasOwnProperty.call(form, 'serviceAreaDescription')
  ) {
    payload.serviceArea = buildServiceAreaFromForm(form)
  }
  const reason = normalizeString(form.reason)
  if (reason) {
    payload.reason = reason
  }

  return {
    status: 'ready',
    storeId,
    payload
  } as const
}

export function buildAdminStoreCreatePlan(options: {
  activeStoreId: string
  form: Partial<AdminStoreCreateForm> | UnsafeRecord
}) {
  if (options.activeStoreId) {
    return { status: 'busy' } as const
  }

  const form = isPlainRecord(options.form) ? options.form : {}
  const id = normalizeString(form.id)
  if (!id) {
    return { status: 'invalid', message: 'missing store id' } as const
  }

  const cityId = normalizeString(form.cityId)
  if (!cityId) {
    return { status: 'invalid', message: 'missing city id' } as const
  }

  const name = normalizeString(form.name)
  const address = normalizeString(form.address)
  const phone = normalizeString(form.phone)
  const businessHours = normalizeString(form.businessHours)
  if (!name || !address || !phone || !businessHours) {
    return { status: 'invalid', message: 'missing required store fields' } as const
  }

  const payload: CreateAdminStoreParams = {
    id,
    cityId,
    name,
    address,
    phone,
    latitude: normalizeFiniteNumber(form.latitude),
    longitude: normalizeFiniteNumber(form.longitude),
    businessHours,
    openingDate: normalizeString(form.openingDate) || null,
    description: normalizeString(form.description) || null,
    facilities: splitTextList(form.facilitiesText),
    services: splitTextList(form.servicesText),
    serviceArea: buildServiceAreaFromForm(form)
  }

  const reason = normalizeString(form.reason)
  if (reason) {
    payload.reason = reason
  }

  return {
    status: 'ready',
    storeId: id,
    payload
  } as const
}

export function buildAdminStoreStatusUpdatePlan(options: {
  activeStoreId: string
  storeId: unknown
  currentStatus: unknown
  nextStatus: unknown
  reason: unknown
}) {
  if (options.activeStoreId) {
    return { status: 'busy' } as const
  }

  const storeId = normalizeString(options.storeId)
  if (!storeId) {
    return { status: 'invalid', message: 'missing store id' } as const
  }

  const currentStatus = normalizeStoreStatus(options.currentStatus)
  const nextStatus = normalizeStoreStatus(options.nextStatus)
  if (currentStatus === nextStatus) {
    return { status: 'noop' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'missing reason' } as const
  }

  const payload: UpdateAdminStoreStatusParams = {
    storeId,
    status: nextStatus,
    reason
  }

  return {
    status: 'ready',
    storeId,
    payload
  } as const
}

export function buildAdminStoreConfigurationUpdatePlan(options: {
  activeStoreId: string
  storeId: unknown
  form: Partial<AdminStoreConfigurationForm> | UnsafeRecord
}) {
  if (options.activeStoreId) {
    return { status: 'busy' } as const
  }

  const storeId = normalizeString(options.storeId)
  if (!storeId) {
    return { status: 'invalid', message: 'missing store id' } as const
  }

  const form = isPlainRecord(options.form) ? options.form : {}
  const payload: UpdateAdminStoreConfigurationParams = {
    storeId,
    serviceCapabilities: parseServiceCapabilitiesText(form.serviceCapabilitiesText),
    serviceFeeRules: parseServiceFeeRulesText(form.serviceFeeRulesText),
    crossStoreReturnRules: {
      enabled: normalizeBoolean(form.crossStoreReturnEnabled),
      pricingMode: normalizeString(form.pricingMode) || 'fixed',
      baseFee: normalizeNonNegativeNumber(form.baseFee),
      perKmFee: normalizeNonNegativeNumber(form.perKmFee),
      freeDistanceKm: normalizeNonNegativeNumber(form.freeDistanceKm),
      cityWhitelist: splitTextList(form.cityWhitelistText),
      description: normalizeString(form.crossStoreReturnDescription)
    },
    notificationReceivers: parseNotificationReceiversText(form.notificationReceiversText),
    defaultAssignees: parseDefaultAssigneesText(form.defaultAssigneesText)
  }

  return {
    status: 'ready',
    storeId,
    payload
  } as const
}
