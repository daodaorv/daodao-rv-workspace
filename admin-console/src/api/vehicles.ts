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
  AdminVehicleListPayload,
  AdminVehicleListQuery,
  AdminVehicleInventoryCalendarPayload,
  AdminVehicleInventoryCalendarQuery,
  AdminUploadAssetPayload,
  AdminVehicleModelListPayload,
  AdminVehicleModelListQuery,
  AdminVehicleModelRecord,
  AdminVehicleRecord,
  AdminVehicleTransferRecord,
  AdminVehicleLockRecord,
  AdminVehicleOperationRecord,
  CreateAdminVehicleParams,
  CreateAdminVehicleLockParams,
  CreateAdminVehicleOperationRecordParams,
  ReleaseAdminVehicleLockParams,
  RetireAdminVehicleParams,
  RetireAdminVehicleResult,
  TransferAdminVehicleParams,
  UpsertAdminVehicleModelParams,
  UpdateAdminVehicleProfileParams,
  UpdateAdminVehicleStatusParams,
  UpdateAdminVehicleStatusResult
} from './types'

function buildVehicleQuery(params?: AdminVehicleListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'businessUse', input.businessUse)
    appendOptionalStringParam(query, 'modelCatalogId', input.modelCatalogId)
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'cityId', input.cityId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'storeId', input.storeId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildVehicleModelQuery(params?: AdminVehicleModelListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildVehicleInventoryCalendarQuery(params: AdminVehicleInventoryCalendarQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'startDate', input.startDate)
    appendOptionalStringParam(query, 'endDate', input.endDate)
    appendOptionalStringParam(query, 'cityId', input.cityId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'storeId', input.storeId, { omitValues: ['all'] })
  }

  return buildQueryString(query)
}

export function fetchAdminVehicles(params?: AdminVehicleListQuery) {
  return request<AdminVehicleListPayload>(`/admin/v1/vehicles${buildVehicleQuery(params)}`)
}

export function fetchAdminVehicleInventoryCalendar(params: AdminVehicleInventoryCalendarQuery) {
  return request<AdminVehicleInventoryCalendarPayload>(
    `/admin/v1/vehicles/inventory-calendar${buildVehicleInventoryCalendarQuery(params)}`
  )
}

export function fetchAdminVehicleModels(params?: AdminVehicleModelListQuery) {
  return request<AdminVehicleModelListPayload>(`/admin/v1/vehicles/models${buildVehicleModelQuery(params)}`)
}

export function uploadAdminVehicleAsset(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  return request<AdminUploadAssetPayload>('/admin/v1/vehicles/assets/upload', {
    method: 'POST',
    body: formData
  })
}

export function fetchAdminVehicleDetail(vehicleId: string) {
  return request<AdminVehicleRecord>(`/admin/v1/vehicles/${encodeRequiredPathParam(vehicleId, 'vehicleId')}`)
}

function appendOptionalBodyString(body: Record<string, unknown>, key: string, value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (normalized) {
    body[key] = normalized
  }
}

function appendOptionalBodyNumber(body: Record<string, unknown>, key: string, value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    body[key] = value
  }
}

function appendOptionalBodyStringArray(body: Record<string, unknown>, key: string, value: unknown) {
  if (!Array.isArray(value)) {
    return
  }

  const normalized = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)

  if (normalized.length > 0) {
    body[key] = normalized
  }
}

function buildVehicleModelBody(data: UpsertAdminVehicleModelParams) {
  const input = data as Partial<UpsertAdminVehicleModelParams> | null | undefined
  const body: Record<string, unknown> = {}

  appendOptionalBodyString(body, 'name', input?.name)
  appendOptionalBodyString(body, 'brand', input?.brand)
  appendOptionalBodyString(body, 'model', input?.model)
  appendOptionalBodyString(body, 'type', input?.type)
  appendOptionalBodyNumber(body, 'defaultDailyPrice', input?.defaultDailyPrice)
  appendOptionalBodyNumber(body, 'seats', input?.seats)
  appendOptionalBodyNumber(body, 'beds', input?.beds)
  appendOptionalBodyString(body, 'transmission', input?.transmission)
  appendOptionalBodyString(body, 'fuelType', input?.fuelType)
  appendOptionalBodyString(body, 'description', input?.description)
  appendOptionalBodyString(body, 'image', input?.image)
  appendOptionalBodyStringArray(body, 'images', input?.images)
  appendOptionalBodyStringArray(body, 'features', input?.features)
  appendOptionalBodyStringArray(body, 'tags', input?.tags)
  appendOptionalBodyString(body, 'status', input?.status)
  appendOptionalBodyString(body, 'reason', input?.reason)

  return body
}

export function createAdminVehicleModel(data: UpsertAdminVehicleModelParams) {
  return request<AdminVehicleModelRecord>('/admin/v1/vehicles/models', {
    method: 'POST',
    body: JSON.stringify(buildVehicleModelBody(data))
  })
}

export function updateAdminVehicleModel(data: UpsertAdminVehicleModelParams & { modelId: string }) {
  const input = data as Partial<UpsertAdminVehicleModelParams & { modelId: string }> | null | undefined

  return request<AdminVehicleModelRecord>(
    `/admin/v1/vehicles/models/${encodeRequiredPathParam(input?.modelId, 'modelId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildVehicleModelBody(data))
    }
  )
}

export function createAdminVehicle(data: CreateAdminVehicleParams) {
  const input = data as Partial<CreateAdminVehicleParams> | null | undefined
  const body: Record<string, unknown> = {}

  appendOptionalBodyString(body, 'modelCatalogId', input?.modelCatalogId)
  appendOptionalBodyString(body, 'storeId', input?.storeId)
  appendOptionalBodyString(body, 'status', input?.status)
  appendOptionalBodyString(body, 'licensePlate', input?.licensePlate)
  appendOptionalBodyString(body, 'vin', input?.vin)
  appendOptionalBodyString(body, 'sourceType', input?.sourceType)
  appendOptionalBodyString(body, 'operationCertificateNo', input?.operationCertificateNo)
  appendOptionalBodyString(body, 'insuranceStatus', input?.insuranceStatus)
  appendOptionalBodyString(body, 'insuranceExpireAt', input?.insuranceExpireAt)
  appendOptionalBodyString(body, 'inspectionExpireAt', input?.inspectionExpireAt)
  appendOptionalBodyString(body, 'nextMaintenanceAt', input?.nextMaintenanceAt)
  appendOptionalBodyString(body, 'assetOwner', input?.assetOwner)
  appendOptionalBodyString(body, 'adminNotes', input?.adminNotes)
  appendOptionalBodyString(body, 'telematicsProvider', input?.telematicsProvider)
  appendOptionalBodyString(body, 'telematicsDeviceId', input?.telematicsDeviceId)
  appendOptionalBodyString(body, 'telematicsBindingStatus', input?.telematicsBindingStatus)
  appendOptionalBodyString(body, 'telematicsActivatedAt', input?.telematicsActivatedAt)
  appendOptionalBodyString(body, 'telematicsLastEventAt', input?.telematicsLastEventAt)
  appendOptionalBodyString(body, 'reason', input?.reason)
  appendOptionalBodyString(body, 'name', input?.name)
  appendOptionalBodyString(body, 'brand', input?.brand)
  appendOptionalBodyString(body, 'model', input?.model)
  appendOptionalBodyString(body, 'type', input?.type)
  appendOptionalBodyNumber(body, 'dailyPrice', input?.dailyPrice)
  appendOptionalBodyNumber(body, 'seats', input?.seats)
  appendOptionalBodyNumber(body, 'beds', input?.beds)
  appendOptionalBodyString(body, 'transmission', input?.transmission)
  appendOptionalBodyString(body, 'fuelType', input?.fuelType)
  appendOptionalBodyString(body, 'description', input?.description)
  appendOptionalBodyString(body, 'image', input?.image)
  appendOptionalBodyStringArray(body, 'images', input?.images)
  appendOptionalBodyStringArray(body, 'features', input?.features)
  appendOptionalBodyStringArray(body, 'tags', input?.tags)

  return request<AdminVehicleRecord>('/admin/v1/vehicles', {
    method: 'POST',
    body: JSON.stringify(body)
  })
}

export function updateAdminVehicleProfile(data: UpdateAdminVehicleProfileParams) {
  const input = data as Partial<UpdateAdminVehicleProfileParams> | null | undefined
  const body: Record<string, unknown> = {}

  appendOptionalBodyString(body, 'storeId', input?.storeId)
  appendOptionalBodyString(body, 'name', input?.name)
  appendOptionalBodyString(body, 'brand', input?.brand)
  appendOptionalBodyString(body, 'model', input?.model)
  appendOptionalBodyString(body, 'type', input?.type)
  appendOptionalBodyNumber(body, 'dailyPrice', input?.dailyPrice)
  appendOptionalBodyNumber(body, 'seats', input?.seats)
  appendOptionalBodyNumber(body, 'beds', input?.beds)
  appendOptionalBodyString(body, 'transmission', input?.transmission)
  appendOptionalBodyString(body, 'fuelType', input?.fuelType)
  appendOptionalBodyString(body, 'description', input?.description)
  appendOptionalBodyString(body, 'image', input?.image)
  appendOptionalBodyStringArray(body, 'images', input?.images)
  appendOptionalBodyStringArray(body, 'features', input?.features)
  appendOptionalBodyStringArray(body, 'tags', input?.tags)
  appendOptionalBodyString(body, 'licensePlate', input?.licensePlate)
  appendOptionalBodyString(body, 'vin', input?.vin)
  appendOptionalBodyString(body, 'sourceType', input?.sourceType)
  appendOptionalBodyString(body, 'operationCertificateNo', input?.operationCertificateNo)
  appendOptionalBodyString(body, 'insuranceStatus', input?.insuranceStatus)
  appendOptionalBodyString(body, 'insuranceExpireAt', input?.insuranceExpireAt)
  appendOptionalBodyString(body, 'inspectionExpireAt', input?.inspectionExpireAt)
  appendOptionalBodyString(body, 'nextMaintenanceAt', input?.nextMaintenanceAt)
  appendOptionalBodyString(body, 'assetOwner', input?.assetOwner)
  appendOptionalBodyString(body, 'adminNotes', input?.adminNotes)
  appendOptionalBodyString(body, 'telematicsProvider', input?.telematicsProvider)
  appendOptionalBodyString(body, 'telematicsDeviceId', input?.telematicsDeviceId)
  appendOptionalBodyString(body, 'telematicsBindingStatus', input?.telematicsBindingStatus)
  appendOptionalBodyString(body, 'telematicsActivatedAt', input?.telematicsActivatedAt)
  appendOptionalBodyString(body, 'telematicsLastEventAt', input?.telematicsLastEventAt)
  appendOptionalBodyString(body, 'reason', input?.reason)

  return request<AdminVehicleRecord>(
    `/admin/v1/vehicles/${encodeRequiredPathParam(input?.vehicleId, 'vehicleId')}/profile`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function createAdminVehicleLock(data: CreateAdminVehicleLockParams) {
  const input = data as Partial<CreateAdminVehicleLockParams> | null | undefined
  const body = {
    lockType: normalizeRequiredStringParam(input?.lockType, 'lockType'),
    startDate: normalizeRequiredStringParam(input?.startDate, 'startDate'),
    endDate: normalizeRequiredStringParam(input?.endDate, 'endDate'),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<AdminVehicleLockRecord>(
    `/admin/v1/vehicles/${encodeRequiredPathParam(input?.vehicleId, 'vehicleId')}/locks`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

export function releaseAdminVehicleLock(data: ReleaseAdminVehicleLockParams) {
  const input = data as Partial<ReleaseAdminVehicleLockParams> | null | undefined
  const body = {
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<AdminVehicleLockRecord & { released: boolean }>(
    `/admin/v1/vehicles/${encodeRequiredPathParam(input?.vehicleId, 'vehicleId')}/locks/${encodeRequiredPathParam(input?.lockId, 'lockId')}/release`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function createAdminVehicleOperationRecord(data: CreateAdminVehicleOperationRecordParams) {
  const input = data as Partial<CreateAdminVehicleOperationRecordParams> | null | undefined
  const body: Record<string, unknown> = {
    recordType: normalizeRequiredStringParam(input?.recordType, 'recordType'),
    title: normalizeRequiredStringParam(input?.title, 'title')
  }

  appendOptionalBodyString(body, 'status', input?.status)
  appendOptionalBodyString(body, 'occurredAt', input?.occurredAt)
  appendOptionalBodyNumber(body, 'cost', input?.cost)
  appendOptionalBodyNumber(body, 'mileage', input?.mileage)
  appendOptionalBodyString(body, 'handlerName', input?.handlerName)
  appendOptionalBodyString(body, 'description', input?.description)
  appendOptionalBodyStringArray(body, 'attachments', input?.attachments)

  return request<AdminVehicleOperationRecord>(
    `/admin/v1/vehicles/${encodeRequiredPathParam(input?.vehicleId, 'vehicleId')}/operation-records`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

export function transferAdminVehicle(data: TransferAdminVehicleParams) {
  const input = data as Partial<TransferAdminVehicleParams> | null | undefined
  const body: Record<string, unknown> = {
    toStoreId: normalizeRequiredStringParam(input?.toStoreId, 'toStoreId'),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  appendOptionalBodyString(body, 'scheduledAt', input?.scheduledAt)
  appendOptionalBodyString(body, 'statusAfterTransfer', input?.statusAfterTransfer)

  return request<AdminVehicleTransferRecord>(
    `/admin/v1/vehicles/${encodeRequiredPathParam(input?.vehicleId, 'vehicleId')}/transfers`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

export function retireAdminVehicle(data: RetireAdminVehicleParams) {
  const input = data as Partial<RetireAdminVehicleParams> | null | undefined
  const body: Record<string, unknown> = {
    retireType: normalizeRequiredStringParam(input?.retireType, 'retireType'),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  appendOptionalBodyString(body, 'occurredAt', input?.occurredAt)
  appendOptionalBodyString(body, 'description', input?.description)
  appendOptionalBodyStringArray(body, 'attachments', input?.attachments)

  return request<RetireAdminVehicleResult>(
    `/admin/v1/vehicles/${encodeRequiredPathParam(input?.vehicleId, 'vehicleId')}/retire`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminVehicleStatus(data: UpdateAdminVehicleStatusParams) {
  const input = data as Partial<UpdateAdminVehicleStatusParams> | null | undefined
  const reason = normalizeOptionalStringParam(input?.reason)
  const body: { status: string; reason?: string } = {
    status: normalizeRequiredStringParam(input?.status, 'status')
  }

  if (reason) {
    body.reason = reason
  }

  return request<UpdateAdminVehicleStatusResult>(
    `/admin/v1/vehicles/${encodeRequiredPathParam(input?.vehicleId, 'vehicleId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}
