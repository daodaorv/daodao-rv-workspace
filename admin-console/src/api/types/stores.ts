import type { PaginationPayload } from './shared'
import type { SystemStoreFeeSettings } from './system'

export interface CityItem {
  id: string
  name: string
  storeCount: number
}

export interface StoreItem {
  id: string
  cityId: string
  cityName: string
  storeType?: 'direct' | 'agency' | 'partner' | (string & {})
  ownerPartnerId?: string | null
  ownerPartner?: AdminStoreOwnerPartner | null
  supportsCrossStoreReturn?: boolean
  name: string
  address: string
  phone: string
  latitude: number
  longitude: number
  businessHours: string
  vehicleCount: number
  rating: number
  images?: string[]
  facilities?: string[]
  services?: string[]
}

export interface AdminStoreOwnerPartner {
  id: string
  partnerNo: string
  name: string
  entityName: string
  status: string
  roles: string[]
}

export interface AdminStoreOwnerPartnerOption {
  id: string
  partnerNo: string
  name: string
  entityName: string
}

export interface AdminStoreSummary {
  vehicleCount: number
  pickupOrderCount: number
  returnOrderCount: number
  hostingApplicationCount: number
}

export type AdminStoreStatus = 'active' | 'disabled'

export interface AdminStoreServiceArea {
  radiusKm: number
  description?: string
}

export interface AdminStoreAuditLog {
  id: string
  action: string
  operatorId?: string
  reason?: string
  mileage?: number
  before?: unknown
  after?: unknown
  createdAt: string
}

export interface AdminStoreServiceCapability {
  code: string
  name: string
  enabled: boolean
  description?: string
}

export interface AdminStoreServiceFeeRule {
  code: string
  name: string
  amount: number
  unit: string
  enabled: boolean
  description?: string
}

export interface AdminStoreCrossStoreReturnRules {
  enabled: boolean
  pricingMode: string
  baseFee: number
  perKmFee: number
  freeDistanceKm: number
  description?: string
}

export interface AdminStoreNotificationReceiver {
  accountId?: string
  name: string
  phone: string
  role: string
  channels: string[]
}

export interface AdminStoreDefaultAssignee {
  taskType: string
  assigneeId: string
  assigneeName: string
  assigneePhone: string
}

export interface AdminStoreContactOption {
  id: string
  nickname: string
  phone: string
  roleCode?: string
  roleName?: string
}

export interface AdminStoreConfigurationOptionsPayload {
  storeFee: SystemStoreFeeSettings
  notificationAccounts: AdminStoreContactOption[]
  assignees: AdminStoreContactOption[]
  channelOptions: Array<{
    code: string
    name: string
  }>
  taskTypeOptions: Array<{
    code: string
    name: string
  }>
}

export interface AdminStoreRecord extends StoreItem {
  mallViewingCapacity?: number
  status: AdminStoreStatus
  openingDate: string
  description: string
  reviewCount: number
  serviceArea: AdminStoreServiceArea
  serviceCapabilities: AdminStoreServiceCapability[]
  serviceFeeRules: AdminStoreServiceFeeRule[]
  crossStoreReturnRules: AdminStoreCrossStoreReturnRules
  notificationReceivers: AdminStoreNotificationReceiver[]
  defaultAssignees: AdminStoreDefaultAssignee[]
  auditLogs: AdminStoreAuditLog[]
  summary: AdminStoreSummary
  createdAt: string
  updatedAt: string
}

export interface AdminStoreListQuery {
  cityId?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminStoreListPayload {
  stores: AdminStoreRecord[]
  pagination: PaginationPayload
}

export interface AdminStoreDetailPayload extends AdminStoreRecord {}

export interface CreateAdminCityParams {
  id?: string
  name: string
}

export interface UpdateAdminCityParams {
  id: string
  name: string
}

export interface DeleteAdminCityPayload {
  id: string
  deleted: boolean
}

export interface CreateAdminStoreParams extends Omit<UpdateAdminStoreConfigurationParams, 'storeId'> {
  id?: string
  cityId: string
  storeType?: 'direct' | 'agency' | 'partner' | (string & {})
  ownerPartnerId?: string | null
  supportsCrossStoreReturn?: boolean
  name: string
  address: string
  phone: string
  latitude: number
  longitude: number
  businessHours: string
  openingDate?: string | null
  description?: string | null
  facilities?: string[]
  services?: string[]
  images?: string[]
  serviceArea?: AdminStoreServiceArea
  reason?: string
}

export interface LocationGeocodePayload {
  status: number
  message?: string
  result?: unknown
}

export interface UpdateAdminStoreProfileParams {
  storeId: string
  cityId?: string
  storeType?: 'direct' | 'agency' | 'partner' | (string & {})
  ownerPartnerId?: string | null
  supportsCrossStoreReturn?: boolean
  name?: string
  address?: string
  phone?: string
  latitude?: number
  longitude?: number
  businessHours?: string
  openingDate?: string | null
  description?: string | null
  facilities?: string[]
  services?: string[]
  images?: string[]
  serviceArea?: AdminStoreServiceArea
  reason?: string
}

export interface UpdateAdminStoreConfigurationParams {
  mallViewingCapacity?: number
  storeId: string
  serviceCapabilities?: AdminStoreServiceCapability[]
  notificationReceivers?: AdminStoreNotificationReceiver[]
  defaultAssignees?: AdminStoreDefaultAssignee[]
}

export interface UpdateAdminStoreStatusParams {
  storeId: string
  status: AdminStoreStatus
  reason: string
}
