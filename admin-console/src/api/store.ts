import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type { AdminStoreConfigurationOptionsPayload, AdminStoreOwnerPartnerOption, CreateAdminCityParams, DeleteAdminCityPayload, CreateAdminStoreParams, AdminStoreDetailPayload, AdminStoreListPayload, AdminStoreListQuery, AdminStoreServiceArea, CityItem, LocationGeocodePayload, StoreItem, UpdateAdminStoreConfigurationParams, UpdateAdminStoreProfileParams, UpdateAdminStoreStatusParams, UpdateAdminCityParams } from './types/stores'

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

function normalizeServiceAreaBody(value: unknown): AdminStoreServiceArea {
  const source = isRecord(value) ? value : {}

  return {
    radiusKm: normalizeNonNegativeNumberBody(source.radiusKm),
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
          const accountId = normalizeOptionalStringParam(item.accountId) ?? ''
          const name = normalizeOptionalStringParam(item.name) ?? ''
          const phone = normalizeOptionalStringParam(item.phone) ?? ''
          const role = normalizeOptionalStringParam(item.role) ?? ''

          return {
            accountId,
            name,
            phone,
            role,
            channels: normalizeStringArrayBody(item.channels) ?? []
          }
        })
        .filter((item) => (item.accountId || item.name) && item.phone && item.role)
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

export function fetchAdminStoreConfigurationOptions() {
  return request<AdminStoreConfigurationOptionsPayload>('/admin/v1/stores/configuration-options')
}

export function fetchAdminStoreOwnerPartners(params: { storeType: 'agency' | 'partner'; keyword?: string; page?: number; pageSize?: number }) {
  const query = new URLSearchParams({ storeType: params.storeType })
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.page) query.set('page', String(params.page))
  if (params.pageSize) query.set('pageSize', String(params.pageSize))
  return request<{ items: AdminStoreOwnerPartnerOption[]; pagination: { page: number; pageSize: number; total: number; pages: number } }>(`/admin/v1/stores/owner-partners?${query.toString()}`)
}

export function createAdminCity(data: CreateAdminCityParams) {
  const input = data as Partial<CreateAdminCityParams> | null | undefined
  const body: CreateAdminCityParams = {
    name: normalizeRequiredStringParam(input?.name, 'city name')
  }
  const id = normalizeOptionalStringParam(input?.id)
  if (id) {
    body.id = id
  }

  return request<CityItem>('/admin/v1/stores/cities', {
    method: 'POST',
    body: JSON.stringify(body)
  })
}

export function updateAdminCity(data: UpdateAdminCityParams) {
  const input = data as Partial<UpdateAdminCityParams> | null | undefined
  const cityId = normalizeRequiredStringParam(input?.id, 'city id')
  return request<CityItem>(`/admin/v1/stores/cities/${encodeRequiredPathParam(cityId, 'city id')}`, {
    method: 'PATCH',
    body: JSON.stringify({
      name: normalizeRequiredStringParam(input?.name, 'city name')
    })
  })
}

export function deleteAdminCity(cityId: string) {
  return request<DeleteAdminCityPayload>(`/admin/v1/stores/cities/${encodeRequiredPathParam(cityId, 'city id')}`, {
    method: 'DELETE'
  })
}

export function createAdminStore(data: CreateAdminStoreParams) {
  const input = data as Partial<CreateAdminStoreParams> | null | undefined
  const body: CreateAdminStoreParams = {
    cityId: normalizeRequiredStringParam(input?.cityId, 'city id'),
    storeType: normalizeOptionalStringParam(input?.storeType) as CreateAdminStoreParams['storeType'],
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
  if (input && Object.prototype.hasOwnProperty.call(input, 'rentalServiceFeeCents')) body.rentalServiceFeeCents = input.rentalServiceFeeCents
  if (input && Object.prototype.hasOwnProperty.call(input, 'ownerPartnerId')) body.ownerPartnerId = normalizeOptionalStringParam(input.ownerPartnerId) ?? null
  if (input && Object.prototype.hasOwnProperty.call(input, 'supportsCrossStoreReturn')) body.supportsCrossStoreReturn = normalizeBooleanBody(input.supportsCrossStoreReturn)
  const serviceCapabilities = normalizeCapabilityArrayBody(input?.serviceCapabilities)
  const notificationReceivers = normalizeNotificationReceiverArrayBody(input?.notificationReceivers)
  const defaultAssignees = normalizeDefaultAssigneeArrayBody(input?.defaultAssignees)
  if (serviceCapabilities) body.serviceCapabilities = serviceCapabilities
  if (notificationReceivers) body.notificationReceivers = notificationReceivers
  if (defaultAssignees) body.defaultAssignees = defaultAssignees
  if (input?.mallViewingCapacity !== undefined) body.mallViewingCapacity = input.mallViewingCapacity
  const id = normalizeOptionalStringParam(input?.id)
  if (id) {
    body.id = id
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
  const stringFields = ['cityId', 'storeType', 'name', 'address', 'phone', 'businessHours'] as const

  for (const field of stringFields) {
    const normalized = normalizeOptionalStringParam(input?.[field])
    if (normalized) {
      body[field] = normalized
    }
  }

  if (input && Object.prototype.hasOwnProperty.call(input, 'rentalServiceFeeCents')) body.rentalServiceFeeCents = input.rentalServiceFeeCents
  if (input && Object.prototype.hasOwnProperty.call(input, 'ownerPartnerId')) {
    body.ownerPartnerId = normalizeOptionalStringParam(input.ownerPartnerId) ?? null
  }
  if (input && Object.prototype.hasOwnProperty.call(input, 'supportsCrossStoreReturn')) {
    body.supportsCrossStoreReturn = normalizeBooleanBody(input.supportsCrossStoreReturn)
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

export function uploadAdminStoreImage(storeId: string, file: File | { assetId: string }, purpose: 'cover' | 'gallery' | 'location' = 'gallery') {
  const body = typeof file === 'object' && 'assetId' in file ? JSON.stringify({ assetId: file.assetId }) : new FormData()
  if (body instanceof FormData) body.append('file', file as File)
  return request<{ assetId: string; url: string; store: AdminStoreDetailPayload }>(
    `/admin/v1/stores/${encodeRequiredPathParam(storeId, 'storeId')}/images/upload?purpose=${encodeURIComponent(purpose)}`,
    { method: 'POST', body }
  )
}

export function geocodeAddress(params: { address: string; cityName?: string }) {
  const query = new URLSearchParams()
  query.set('address', normalizeRequiredStringParam(params.address, 'address'))
  const cityName = normalizeOptionalStringParam(params.cityName)
  if (cityName) {
    query.set('city', cityName)
  }

  return request<LocationGeocodePayload>(`/v1/location/geocode?${query.toString()}`)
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
  if (input?.mallViewingCapacity !== undefined) body.mallViewingCapacity = input.mallViewingCapacity

  const serviceCapabilities = normalizeCapabilityArrayBody(input?.serviceCapabilities)
  if (serviceCapabilities) {
    body.serviceCapabilities = serviceCapabilities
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
