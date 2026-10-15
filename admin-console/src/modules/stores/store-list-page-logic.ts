import type { AdminStoreAuditLog, AdminStoreListPayload, AdminStoreRecord, AdminStoreCrossStoreReturnRules, AdminStoreDefaultAssignee, AdminStoreNotificationReceiver, AdminStoreServiceArea, AdminStoreServiceCapability, AdminStoreServiceFeeRule, AdminStoreSummary, CityItem, CreateAdminStoreParams, UpdateAdminCityParams, StoreItem, UpdateAdminStoreConfigurationParams, UpdateAdminStoreProfileParams, UpdateAdminStoreStatusParams } from '@/api/types/stores'
import type { PaginationPayload } from '@/api/types/shared'

type UnsafeRecord = Record<string, unknown>

export function buildStoreImageUploadPlan(input: {
  storeId: string
  uploading: boolean
  file: { type: string; size: number } | null | undefined
}) {
  if (input.uploading) return { status: 'busy' } as const
  if (!input.storeId) return { status: 'invalid', message: '请先保存门店，再上传图片' } as const
  if (!input.file || !['image/jpeg', 'image/png', 'image/webp'].includes(input.file.type)) {
    return { status: 'invalid', message: '请选择 JPG、PNG 或 WebP 图片' } as const
  }
  if (input.file.size === 0 || input.file.size > 20 * 1024 * 1024) {
    return { status: 'invalid', message: '图片不能为空且大小不能超过 20 MB' } as const
  }
  return { status: 'ready', storeId: input.storeId } as const
}

export type CityCardDisplay = {
  rowKey: string
  name: string
  storeCount: number
}

export type StoreTableRowDisplay = {
  rowKey: string
  name: string
  storeType: string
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
  facilitiesText: string
  servicesText: string
  updatedAt: string
}

export type AdminStoreProfileForm = {
  storeType: string
  ownerPartnerId?: string | null
  supportsCrossStoreReturn?: boolean
  address: string
  phone: string
  businessHours: string
  openingDate: string
  description: string
  latitude: number
  longitude: number
  serviceAreaRadiusKm: number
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

export const STORE_TYPE_OPTIONS = [
  { value: 'direct', label: '直营店' },
  { value: 'agency', label: '代理商门店' },
  { value: 'partner', label: '合作商门店' }
] as const

export type AdminStoreServiceCapabilityForm = AdminStoreServiceCapability

export type AdminStoreConfigurationForm = {
  mallViewingCapacity: number
  serviceCapabilities: AdminStoreServiceCapabilityForm[]
  notificationReceivers: AdminStoreNotificationReceiverForm[]
  defaultAssignees: AdminStoreDefaultAssigneeForm[]
}

export type AdminStoreNotificationReceiverForm = {
  accountId: string
  name: string
  phone: string
  role: string
  channels: string[]
}

export type AdminStoreDefaultAssigneeForm = {
  taskType: string
  assigneeId: string
  assigneeName: string
  assigneePhone: string
}

export type AdminStoreConfigurationSummaryDisplay = {
  capabilityText: string
}

export type SystemStoreFeeSummaryDisplay = {
  enabledText: string
  serviceFeeText: string
  crossStoreReturnText: string
  description: string
}

export type AdminCityUpdatePlan =
  | { status: 'busy' }
  | { status: 'invalid'; message: string }
  | { status: 'ready'; cityId: string; payload: UpdateAdminCityParams }

export type AdminCityDeletePlan =
  | { status: 'busy' }
  | { status: 'invalid'; message: string }
  | { status: 'ready'; cityId: string }

export const STORE_DESCRIPTION_TEMPLATE = [
  '门店定位：城市核心交付与还车服务点。',
  '服务对象：个人租车、托管车辆核验和车辆运营服务。',
  '运营重点：按预约时段完成交付讲解、车辆检查、异常上报和客服协同。'
].join('\n')

export const SERVICE_AREA_DESCRIPTION_TEMPLATE = '门店负责所在城市及服务半径内的交付、调度、咨询与基础支持。'

export const STORE_FACILITIES_TEMPLATE = ['停车位', '交付验车区', '充电设施', '客户休息区'].join('\n')

export const STORE_SERVICES_TEMPLATE = ['取车交付', '还车验收', '托管核验', '异店还车咨询', '道路救援协同'].join('\n')

export const DEFAULT_STORE_SERVICE_CAPABILITIES: AdminStoreServiceCapability[] = [
  {
    code: 'pickup',
    name: '取车交付',
    enabled: true,
    description: '支持预约取车、现场讲解和交付检查'
  },
  {
    code: 'return',
    name: '还车验收',
    enabled: true,
    description: '支持还车检查、费用确认和异常上报'
  },
  {
    code: 'hosting_verify',
    name: '托管核验',
    enabled: true,
    description: '支持自有车托管现场核验'
  },
  {
    code: 'maintenance',
    name: '维保整备',
    enabled: true,
    description: '支持基础维保、清洁整备与出车前检查'
  },
  {
    code: 'rescue',
    name: '道路救援',
    enabled: true,
    description: '支持门店道路救援响应与异地协同'
  }
]

export const SERVICE_CAPABILITIES_TEMPLATE = DEFAULT_STORE_SERVICE_CAPABILITIES.map(
  (item) => `${item.code}|${item.name}|${item.enabled ? 'enabled' : 'disabled'}|${item.description ?? ''}`
).join('\n')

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

export function normalizeStoreType(value: unknown) {
  const normalized = normalizeString(value)
  return ['agency', 'partner'].includes(normalized) ? normalized : 'direct'
}

export function getStoreTypeLabel(value: unknown) {
  const normalized = normalizeStoreType(value)
  return STORE_TYPE_OPTIONS.find((item) => item.value === normalized)?.label ?? '直营店'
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
    description: normalizeString(source.description)
  }
}

function normalizeServiceArea(value: unknown): AdminStoreServiceArea {
  const source = isPlainRecord(value) ? value : {}

  return {
    radiusKm: normalizeNonNegativeNumber(source.radiusKm),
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
    const accountId = normalizeString(item.accountId)
    const name = normalizeString(item.name)
    const phone = normalizeString(item.phone)
    const role = normalizeString(item.role)
    if ((!accountId && !name) || !phone || !role) {
      return null
    }

    return {
      accountId,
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
    mallViewingCapacity: typeof source.mallViewingCapacity === 'number' && Number.isInteger(source.mallViewingCapacity) && source.mallViewingCapacity >= 1 && source.mallViewingCapacity <= 50 ? source.mallViewingCapacity : 1,
    serviceCapabilities: normalizeServiceCapabilities(source.serviceCapabilities),
    serviceFeeRules: normalizeServiceFeeRules(source.serviceFeeRules),
    crossStoreReturnRules: normalizeCrossStoreReturnRules(source.crossStoreReturnRules),
    notificationReceivers: normalizeNotificationReceivers(source.notificationReceivers),
    defaultAssignees: normalizeDefaultAssignees(source.defaultAssignees)
  }
}

function createCapabilitySelectionCatalog() {
  return DEFAULT_STORE_SERVICE_CAPABILITIES.map((item) => ({
    ...item,
    enabled: false
  }))
}

function mergeServiceCapabilitySelections(value: unknown): AdminStoreServiceCapabilityForm[] {
  const catalog = createCapabilitySelectionCatalog()
  const indexByCode = new Map(catalog.map((item, index) => [item.code, index]))

  for (const capability of normalizeServiceCapabilities(value)) {
    const existingIndex = indexByCode.get(capability.code)
    if (existingIndex === undefined) {
      catalog.push(capability)
      indexByCode.set(capability.code, catalog.length - 1)
      continue
    }

    catalog[existingIndex] = {
      ...catalog[existingIndex],
      name: capability.name || catalog[existingIndex].name,
      description: capability.description || catalog[existingIndex].description,
      enabled: capability.enabled
    }
  }

  return catalog
}

export function normalizeNotificationReceiverRows(value: unknown): AdminStoreNotificationReceiver[] {
  return Array.isArray(value)
    ? value
        .filter(isPlainRecord)
        .map((item) => {
          const accountId = normalizeString(item.accountId)
          const name = normalizeString(item.name)
          const phone = normalizeString(item.phone)
          const role = normalizeString(item.role)
          return {
            accountId,
            name,
            phone,
            role,
            channels: normalizeStringArray(item.channels)
          }
        })
        .filter((item) => (item.accountId || item.name) && item.phone && item.role)
    : []
}

export function normalizeDefaultAssigneeRows(value: unknown): AdminStoreDefaultAssignee[] {
  return Array.isArray(value)
    ? value
        .filter(isPlainRecord)
        .map((item) => {
          const taskType = normalizeString(item.taskType)
          const assigneeId = normalizeString(item.assigneeId)
          const assigneeName = normalizeString(item.assigneeName)
          const assigneePhone = normalizeString(item.assigneePhone)
          return {
            taskType,
            assigneeId,
            assigneeName,
            assigneePhone
          }
        })
        .filter((item) => item.taskType && item.assigneeId && item.assigneeName && item.assigneePhone)
    : []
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
    storeType: normalizeStoreType(source.storeType),
    ...(Object.prototype.hasOwnProperty.call(source, 'ownerPartnerId') ? { ownerPartnerId: typeof source.ownerPartnerId === 'string' ? source.ownerPartnerId : null } : {}),
    ...(Object.prototype.hasOwnProperty.call(source, 'supportsCrossStoreReturn') ? { supportsCrossStoreReturn: normalizeBoolean(source.supportsCrossStoreReturn) } : {}),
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

export function buildAdminCityUpdatePlan(input: {
  activeCityId: string
  cityId: unknown
  name: unknown
}): AdminCityUpdatePlan {
  if (input.activeCityId) {
    return { status: 'busy' }
  }

  const cityId = normalizeString(input.cityId)
  if (!cityId) {
    return { status: 'invalid', message: 'missing city id' }
  }

  const name = normalizeString(input.name)
  if (!name) {
    return { status: 'invalid', message: 'missing city name' }
  }

  return {
    status: 'ready',
    cityId,
    payload: {
      id: cityId,
      name
    }
  }
}

export function buildAdminCityDeletePlan(input: { activeCityId: string; city: CityItem }): AdminCityDeletePlan {
  if (input.activeCityId) {
    return { status: 'busy' }
  }

  const city = normalizeCityPayload(input.city)
  if (!city.id) {
    return { status: 'invalid', message: 'missing city id' }
  }
  if (city.storeCount > 0) {
    return { status: 'invalid', message: 'city has stores' }
  }

  return {
    status: 'ready',
    cityId: city.id
  }
}

export function createStoreTableRowDisplay(store: StoreItem): StoreTableRowDisplay {
  const normalizedStore = normalizeStorePayload(store)

  return {
    rowKey: normalizedStore.id || normalizedStore.name || 'unknown-store',
    name: normalizedStore.name || '--',
    storeType: getStoreTypeLabel(normalizedStore.storeType),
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
    facilitiesText: normalizedStore.facilities?.length ? normalizedStore.facilities.join(' / ') : '--',
    servicesText: normalizedStore.services?.length ? normalizedStore.services.join(' / ') : '--',
    updatedAt: normalizedStore.updatedAt
  }
}

export function createAdminStoreConfigurationSummaryDisplay(store: AdminStoreRecord | null | undefined): AdminStoreConfigurationSummaryDisplay {
  const normalizedStore = store ? normalizeAdminStorePayload(store) : null
  const capabilities = normalizedStore?.serviceCapabilities ?? []

  return {
    capabilityText: capabilities.length
      ? capabilities.map((item) => `${item.name}${item.enabled ? '' : '(停用)'}`).join(' / ')
      : '--'
  }
}

export function createAdminStoreProfileForm(store: AdminStoreRecord | null | undefined): AdminStoreProfileForm {
  if (!store) {
    return {
      address: '',
      storeType: 'direct',
      phone: '',
      businessHours: '',
      openingDate: '',
      description: '',
      latitude: 0,
      longitude: 0,
      serviceAreaRadiusKm: 0,
      serviceAreaDescription: '',
      reason: '',
      facilitiesText: '',
      servicesText: ''
    }
  }

  const normalizedStore = normalizeAdminStorePayload(store)
  const facilities = normalizedStore.facilities ?? []
  const services = normalizedStore.services ?? []

  return {
    address: normalizedStore.address,
    storeType: normalizeStoreType(normalizedStore.storeType),
    ...(Object.prototype.hasOwnProperty.call(normalizedStore, 'ownerPartnerId') ? { ownerPartnerId: normalizedStore.ownerPartnerId ?? null } : {}),
    ...(Object.prototype.hasOwnProperty.call(normalizedStore, 'supportsCrossStoreReturn') ? { supportsCrossStoreReturn: normalizedStore.supportsCrossStoreReturn ?? false } : {}),
    phone: normalizedStore.phone,
    businessHours: normalizedStore.businessHours,
    openingDate: normalizedStore.openingDate,
    description: normalizedStore.description || STORE_DESCRIPTION_TEMPLATE,
    latitude: normalizedStore.latitude,
    longitude: normalizedStore.longitude,
    serviceAreaRadiusKm: normalizedStore.serviceArea.radiusKm,
    serviceAreaDescription: normalizedStore.serviceArea.description || SERVICE_AREA_DESCRIPTION_TEMPLATE,
    reason: '',
    facilitiesText: joinTextList(facilities),
    servicesText: joinTextList(services)
  }
}

export function createSystemStoreFeeSummaryDisplay(storeFee: unknown): SystemStoreFeeSummaryDisplay {
  const normalized = isPlainRecord(storeFee) ? storeFee : {}
  const enabled = normalizeBoolean(normalized.enabled, true)
  const unitLabels: Record<string, string> = {
    per_order: '单',
    per_day: '天',
    per_km: '公里',
    per_person: '人'
  }
  const serviceFeeRules = Array.isArray(normalized.serviceFeeRules)
    ? normalized.serviceFeeRules
        .filter(isPlainRecord)
        .filter((item) => normalizeBoolean(item.enabled, true))
        .map((item) => {
          const unit = normalizeString(item.unit) || 'per_order'
          const amount = `${normalizeNumber(item.amount)}元`
          const price = unit === 'fixed' ? `${amount}（固定金额）` : `${amount}/${unitLabels[unit] || (/[\u4e00-\u9fff]/.test(unit) ? unit : '其他单位')}`
          return `${normalizeString(item.name) || normalizeString(item.code)} ${price}`
        })
        .filter(Boolean)
    : []
  const crossStoreReturnRules = isPlainRecord(normalized.crossStoreReturnRules) ? normalized.crossStoreReturnRules : {}
  const pricingMode = normalizeString(crossStoreReturnRules.pricingMode) || 'fixed'
  const crossStoreReturnText = !enabled || !normalizeBoolean(crossStoreReturnRules.enabled)
    ? '未启用'
    : pricingMode === 'distance'
      ? `按距离计费：基础费 ${normalizeNumber(crossStoreReturnRules.baseFee)}元，前 ${normalizeNumber(crossStoreReturnRules.freeDistanceKm)}公里免费，超出部分 ${normalizeNumber(crossStoreReturnRules.perKmFee)}元/公里`
      : pricingMode === 'fixed'
        ? `固定金额：${normalizeNumber(crossStoreReturnRules.baseFee)}元`
        : '其他计费方式，请到增值费用中心核对'

  return {
    enabledText: enabled ? '启用' : '停用',
    serviceFeeText: enabled && serviceFeeRules.length ? serviceFeeRules.join(' / ') : '暂无启用费用',
    crossStoreReturnText,
    description: normalizeString(normalized.description)
  }
}

export function createAdminStoreCreateForm(store: AdminStoreRecord | null | undefined): AdminStoreCreateForm {
  const profile = createAdminStoreProfileForm(store)
  const normalizedStore = store ? normalizeAdminStorePayload(store) : null

  return {
    ...profile,
    id: normalizedStore?.id ?? '',
    cityId: normalizedStore?.cityId ?? '',
    storeType: normalizeStoreType(normalizedStore?.storeType),
    name: normalizedStore?.name ?? '',
    address: normalizedStore?.address ?? '',
    description: normalizedStore?.description ?? STORE_DESCRIPTION_TEMPLATE,
    serviceAreaDescription: normalizedStore?.serviceArea.description ?? SERVICE_AREA_DESCRIPTION_TEMPLATE,
    facilitiesText: normalizedStore ? joinTextList(normalizedStore.facilities) : STORE_FACILITIES_TEMPLATE,
    servicesText: normalizedStore ? joinTextList(normalizedStore.services) : STORE_SERVICES_TEMPLATE
  }
}

export function createAdminStoreConfigurationForm(store: AdminStoreRecord | null | undefined): AdminStoreConfigurationForm {
  if (!store) {
    return {
      mallViewingCapacity: 1,
      serviceCapabilities: createCapabilitySelectionCatalog(),
      notificationReceivers: [],
      defaultAssignees: []
    }
  }

  const normalizedStore = normalizeAdminStorePayload(store)

  return {
    mallViewingCapacity: normalizedStore.mallViewingCapacity ?? 1,
    serviceCapabilities: mergeServiceCapabilitySelections(normalizedStore.serviceCapabilities),
    notificationReceivers: normalizedStore.notificationReceivers.map((item) => ({
      accountId: normalizeString(item.accountId),
      name: item.name,
      phone: item.phone,
      role: item.role,
      channels: [...item.channels]
    })),
    defaultAssignees: normalizedStore.defaultAssignees.map((item) => ({
      taskType: item.taskType,
      assigneeId: item.assigneeId,
      assigneeName: item.assigneeName,
      assigneePhone: item.assigneePhone
    }))
  }
}

function buildServiceAreaFromForm(form: UnsafeRecord): AdminStoreServiceArea {
  return {
    radiusKm: normalizeNonNegativeNumber(form.serviceAreaRadiusKm),
    description: normalizeString(form.serviceAreaDescription)
  }
}

function hasUsableCoordinates(latitude: unknown, longitude: unknown) {
  const normalizedLatitude = normalizeFiniteNumber(latitude)
  const normalizedLongitude = normalizeFiniteNumber(longitude)

  return normalizedLatitude !== 0 || normalizedLongitude !== 0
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
  const address = normalizeString(form.address)
  if (Object.prototype.hasOwnProperty.call(form, 'address') && !address) {
    return { status: 'invalid', message: 'missing store address' } as const
  }

  const payload: UpdateAdminStoreProfileParams = {
    storeId,
    storeType: normalizeStoreType(form.storeType),
    ...(Object.prototype.hasOwnProperty.call(form, 'ownerPartnerId') ? { ownerPartnerId: typeof form.ownerPartnerId === 'string' && form.ownerPartnerId ? form.ownerPartnerId : null } : {}),
    ...(Object.prototype.hasOwnProperty.call(form, 'supportsCrossStoreReturn') ? { supportsCrossStoreReturn: normalizeBoolean(form.supportsCrossStoreReturn) } : {}),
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
  if (address) {
    payload.address = address
  }
  if (Object.prototype.hasOwnProperty.call(form, 'latitude')) {
    payload.latitude = normalizeFiniteNumber(form.latitude)
  }
  if (Object.prototype.hasOwnProperty.call(form, 'longitude')) {
    payload.longitude = normalizeFiniteNumber(form.longitude)
  }
  if (
    Object.prototype.hasOwnProperty.call(form, 'serviceAreaRadiusKm') ||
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
  configuration?: AdminStoreConfigurationForm
}) {
  if (options.activeStoreId) {
    return { status: 'busy' } as const
  }

  const form = isPlainRecord(options.form) ? options.form : {}
  const id = normalizeString(form.id)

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
  if (!hasUsableCoordinates(form.latitude, form.longitude)) {
    return { status: 'invalid', message: 'missing store coordinates' } as const
  }

  const payload: CreateAdminStoreParams = {
    cityId,
    storeType: normalizeStoreType(form.storeType),
    ...(Object.prototype.hasOwnProperty.call(form, 'ownerPartnerId') ? { ownerPartnerId: typeof form.ownerPartnerId === 'string' && form.ownerPartnerId ? form.ownerPartnerId : null } : {}),
    ...(Object.prototype.hasOwnProperty.call(form, 'supportsCrossStoreReturn') ? { supportsCrossStoreReturn: normalizeBoolean(form.supportsCrossStoreReturn) } : {}),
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
    ...(Object.prototype.hasOwnProperty.call(form, 'serviceAreaRadiusKm') || Object.prototype.hasOwnProperty.call(form, 'serviceAreaDescription')
      ? { serviceArea: buildServiceAreaFromForm(form) } : {})
  }
  if (options.configuration) {
    payload.mallViewingCapacity = options.configuration.mallViewingCapacity
    payload.serviceCapabilities = normalizeServiceCapabilities(options.configuration.serviceCapabilities)
    payload.notificationReceivers = normalizeNotificationReceiverRows(options.configuration.notificationReceivers)
    payload.defaultAssignees = normalizeDefaultAssigneeRows(options.configuration.defaultAssignees)
  }
  if (id) {
    payload.id = id
  }

  const reason = normalizeString(form.reason)
  if (reason) {
    payload.reason = reason
  }

  return {
    status: 'ready',
    storeId: id || 'creating',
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
    ...(form.mallViewingCapacity !== undefined ? { mallViewingCapacity: Number(form.mallViewingCapacity) } : {}),
    serviceCapabilities: normalizeServiceCapabilities(form.serviceCapabilities),
    notificationReceivers: normalizeNotificationReceiverRows(form.notificationReceivers),
    defaultAssignees: normalizeDefaultAssigneeRows(form.defaultAssignees)
  }

  return {
    status: 'ready',
    storeId,
    payload
  } as const
}
