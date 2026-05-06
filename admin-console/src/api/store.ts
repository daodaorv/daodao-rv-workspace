import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type {
  CreateAdminCityParams,
  CreateAdminStoreParams,
  AdminStoreDetailPayload,
  AdminStoreListPayload,
  AdminStoreListQuery,
  AdminStoreServiceArea,
  CityItem,
  StoreItem,
  UpdateAdminStoreConfigurationParams,
  UpdateAdminStoreProfileParams,
  UpdateAdminStoreStatusParams
} from './types'

export function fetchCities() {
  return request<CityItem[]>('/v1/stores/cities')
}

export function fetchStores(cityId?: string) {
  const normalizedCityId = normalizeOptionalStringParam(cityId)
  const query = normalizedCityId ? `?cityId=${encodeURIComponent(normalizedCityId)}` : ''
  return request<StoreItem[]>(`/v1/stores${query}`)
}

function buildAdminStoreQuery(params?: AdminStoreListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'cityId', input.cityId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function normalizeStringArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeBooleanBody(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeNonNegativeNumberBody(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

function normalizeFiniteNumberBody(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function normalizeRequiredFiniteNumberBody(value: unknown, fieldName: string) {
  const normalized = normalizeFiniteNumberBody(value)
  if (typeof normalized !== 'number') {
    throw new TypeError(`${fieldName} is required`)
  }

  return normalized
}

function normalizeCapabilityArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter(isRecord)
        .map((item) => {
          const code = normalizeOptionalStringParam(item.code) ?? ''
          const name = normalizeOptionalStringParam(item.name) ?? ''

          return {
            code,
            name,
            enabled: normalizeBooleanBody(item.enabled, true),
            description: normalizeOptionalStringParam(item.description) ?? ''
          }
        })
        .filter((item) => item.code && item.name)
    : undefined
}

function normalizeFeeRuleArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter(isRecord)
        .map((item) => {
          const code = normalizeOptionalStringParam(item.code) ?? ''
          const name = normalizeOptionalStringParam(item.name) ?? ''
          const unit = normalizeOptionalStringParam(item.unit) ?? ''
          const amount = typeof item.amount === 'number' && Number.isFinite(item.amount) && item.amount >= 0 ? item.amount : null

          return amount === null
            ? null
            : {
                code,
                name,
                amount,
                unit,
                enabled: normalizeBooleanBody(item.enabled, true),
                description: normalizeOptionalStringParam(item.description) ?? ''
              }
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item && item.code && item.name && item.unit))
    : undefined
}

function normalizeCrossStoreReturnRulesBody(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    enabled: normalizeBooleanBody(source.enabled),
    pricingMode: normalizeOptionalStringParam(source.pricingMode) ?? 'fixed',
    baseFee: normalizeNonNegativeNumberBody(source.baseFee),
    perKmFee: normalizeNonNegativeNumberBody(source.perKmFee),
    freeDistanceKm: normalizeNonNegativeNumberBody(source.freeDistanceKm),
    cityWhitelist: normalizeStringArrayBody(source.cityWhitelist) ?? [],
    description: normalizeOptionalStringParam(source.description) ?? ''
  }
}

function normalizeServiceAreaBody(value: unknown): AdminStoreServiceArea {
  const source = isRecord(value) ? value : {}

  return {
    radiusKm: normalizeNonNegativeNumberBody(source.radiusKm),
    coverageCities: normalizeStringArrayBody(source.coverageCities) ?? [],
    description: normalizeOptionalStringParam(source.description) ?? ''
  }
}

function normalizeStoreStatusBody(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'status')
  if (normalized !== 'active' && normalized !== 'disabled') {
    throw new TypeError('status is invalid')
  }

  return normalized
}

function normalizeNotificationReceiverArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter(isRecord)
        .map((item) => {
          const name = normalizeOptionalStringParam(item.name) ?? ''
          const phone = normalizeOptionalStringParam(item.phone) ?? ''
          const role = normalizeOptionalStringParam(item.role) ?? ''

          return {
            name,
            phone,
            role,
            channels: normalizeStringArrayBody(item.channels) ?? []
          }
        })
        .filter((item) => item.name && item.phone && item.role)
    : undefined
}

function normalizeDefaultAssigneeArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter(isRecord)
        .map((item) => {
          const taskType = normalizeOptionalStringParam(item.taskType) ?? ''
          const assigneeId = normalizeOptionalStringParam(item.assigneeId) ?? ''
          const assigneeName = normalizeOptionalStringParam(item.assigneeName) ?? ''
          const assigneePhone = normalizeOptionalStringParam(item.assigneePhone) ?? ''

          return {
            taskType,
            assigneeId,
            assigneeName,
            assigneePhone
          }
        })
        .filter((item) => item.taskType && item.assigneeId && item.assigneeName && item.assigneePhone)
    : undefined
}

export function fetchAdminStores(params?: AdminStoreListQuery) {
  return request<AdminStoreListPayload>(`/admin/v1/stores${buildAdminStoreQuery(params)}`)
}

export function fetchAdminStoreDetail(storeId: string) {
  return request<AdminStoreDetailPayload>(`/admin/v1/stores/${encodeRequiredPathParam(storeId, 'storeId')}`)
}

export function createAdminCity(data: CreateAdminCityParams) {
  const input = data as Partial<CreateAdminCityParams> | null | undefined
  return request<CityItem>('/admin/v1/stores/cities', {
    method: 'POST',
    body: JSON.stringify({
      id: normalizeRequiredStringParam(input?.id, 'city id'),
      name: normalizeRequiredStringParam(input?.name, 'city name')
    })
  })
}

export function createAdminStore(data: CreateAdminStoreParams) {
  const input = data as Partial<CreateAdminStoreParams> | null | undefined
  const body: CreateAdminStoreParams = {
    id: normalizeRequiredStringParam(input?.id, 'store id'),
    cityId: normalizeRequiredStringParam(input?.cityId, 'city id'),
    name: normalizeRequiredStringParam(input?.name, 'name'),
    address: normalizeRequiredStringParam(input?.address, 'address'),
    phone: normalizeRequiredStringParam(input?.phone, 'phone'),
    latitude: normalizeRequiredFiniteNumberBody(input?.latitude, 'latitude'),
    longitude: normalizeRequiredFiniteNumberBody(input?.longitude, 'longitude'),
    businessHours: normalizeRequiredStringParam(input?.businessHours, 'businessHours'),
    openingDate: normalizeOptionalStringParam(input?.openingDate) ?? null,
    description: normalizeOptionalStringParam(input?.description) ?? null,
    images: normalizeStringArrayBody(input?.images) ?? [],
    facilities: normalizeStringArrayBody(input?.facilities) ?? [],
    services: normalizeStringArrayBody(input?.services) ?? []
  }

  if (input && Object.prototype.hasOwnProperty.call(input, 'serviceArea')) {
    body.serviceArea = normalizeServiceAreaBody(input.serviceArea)
  }
  const reason = normalizeOptionalStringParam(input?.reason)
  if (reason) {
    body.reason = reason
  }

  return request<AdminStoreDetailPayload>('/admin/v1/stores', {
    method: 'POST',
    body: JSON.stringify(body)
  })
}

export function updateAdminStoreProfile(data: UpdateAdminStoreProfileParams) {
  const input = data as Partial<UpdateAdminStoreProfileParams> | null | undefined
  const body: Partial<Omit<UpdateAdminStoreProfileParams, 'storeId'>> = {}
  const stringFields = ['cityId', 'name', 'address', 'phone', 'businessHours'] as const

  for (const field of stringFields) {
    const normalized = normalizeOptionalStringParam(input?.[field])
    if (normalized) {
      body[field] = normalized
    }
  }

  if (input && Object.prototype.hasOwnProperty.call(input, 'openingDate')) {
    body.openingDate = normalizeOptionalStringParam(input.openingDate) ?? null
  }
  if (input && Object.prototype.hasOwnProperty.call(input, 'description')) {
    body.description = normalizeOptionalStringParam(input.description) ?? null
  }

  const latitude = normalizeFiniteNumberBody(input?.latitude)
  if (typeof latitude === 'number') {
    body.latitude = latitude
  }
  const longitude = normalizeFiniteNumberBody(input?.longitude)
  if (typeof longitude === 'number') {
    body.longitude = longitude
  }
  if (input && Object.prototype.hasOwnProperty.call(input, 'serviceArea')) {
    body.serviceArea = normalizeServiceAreaBody(input.serviceArea)
  }
  const reason = normalizeOptionalStringParam(input?.reason)
  if (reason) {
    body.reason = reason
  }

  const facilities = normalizeStringArrayBody(input?.facilities)
  if (facilities) {
    body.facilities = facilities
  }
  const services = normalizeStringArrayBody(input?.services)
  if (services) {
    body.services = services
  }
  const images = normalizeStringArrayBody(input?.images)
  if (images) {
    body.images = images
  }

  return request<AdminStoreDetailPayload>(
    `/admin/v1/stores/${encodeRequiredPathParam(input?.storeId, 'storeId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminStoreStatus(data: UpdateAdminStoreStatusParams) {
  const input = data as Partial<UpdateAdminStoreStatusParams> | null | undefined
  const body = {
    status: normalizeStoreStatusBody(input?.status),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<AdminStoreDetailPayload>(
    `/admin/v1/stores/${encodeRequiredPathParam(input?.storeId, 'storeId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminStoreConfiguration(data: UpdateAdminStoreConfigurationParams) {
  const input = data as Partial<UpdateAdminStoreConfigurationParams> | null | undefined
  const body: Partial<Omit<UpdateAdminStoreConfigurationParams, 'storeId'>> = {}

  const serviceCapabilities = normalizeCapabilityArrayBody(input?.serviceCapabilities)
  if (serviceCapabilities) {
    body.serviceCapabilities = serviceCapabilities
  }

  const serviceFeeRules = normalizeFeeRuleArrayBody(input?.serviceFeeRules)
  if (serviceFeeRules) {
    body.serviceFeeRules = serviceFeeRules
  }

  if (input && Object.prototype.hasOwnProperty.call(input, 'crossStoreReturnRules')) {
    body.crossStoreReturnRules = normalizeCrossStoreReturnRulesBody(input.crossStoreReturnRules)
  }

  const notificationReceivers = normalizeNotificationReceiverArrayBody(input?.notificationReceivers)
  if (notificationReceivers) {
    body.notificationReceivers = notificationReceivers
  }

  const defaultAssignees = normalizeDefaultAssigneeArrayBody(input?.defaultAssignees)
  if (defaultAssignees) {
    body.defaultAssignees = defaultAssignees
  }

  return request<AdminStoreDetailPayload>(
    `/admin/v1/stores/${encodeRequiredPathParam(input?.storeId, 'storeId')}/configuration`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}
