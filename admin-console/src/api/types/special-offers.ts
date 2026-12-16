import type { PaginationPayload } from './shared'

export interface AdminSpecialOfferDateRange {
  start: string
  end: string
}

export interface AdminSpecialOfferVehicleSpecification {
  label: string
  value: string
}

export interface AdminSpecialOfferVehicleRecord {
  id: string
  name: string
  vehicleType: string
  image: string
  images: string[]
  seats: number
  beds: number
  features: string[]
  specifications: AdminSpecialOfferVehicleSpecification[]
}

export interface AdminSpecialOfferStoreRecord {
  id: string
  name: string
  address: string
}

export interface AdminSpecialOfferPackageIncludeRecord {
  name: string
  description: string
}

export interface AdminSpecialOfferCancellationPolicyRecord {
  condition: string
  result: string
}

export interface AdminSpecialOfferRecord {
  id: string
  saleReason: string
  route: {
    from: string
    to: string
  }
  vehicle: AdminSpecialOfferVehicleRecord
  packagePrice: number
  originalPrice: number
  rentalDays: number
  availableTimeRange: AdminSpecialOfferDateRange
  remainingQuota: number
  totalQuota: number
  announcement: string
  pickupStore: AdminSpecialOfferStoreRecord
  returnStores: AdminSpecialOfferStoreRecord[]
  packageIncludes: AdminSpecialOfferPackageIncludeRecord[]
  bookingNotices: string[]
  cancellationPolicy: AdminSpecialOfferCancellationPolicyRecord[]
  active: boolean
  sort: number
  bookedCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminSpecialOfferListQuery {
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminSpecialOfferListPayload {
  offers: AdminSpecialOfferRecord[]
  pagination: PaginationPayload
}

export type AdminSpecialOfferDetailPayload = AdminSpecialOfferRecord

export interface UpdateAdminSpecialOfferParams {
  expectedUpdatedAt?: string
  vehicleId?: string
  pickupStoreId?: string
  returnStoreIds?: string[]
  packagePrice?: number
  rentalDays?: number
  totalQuota?: number
  availableStartDate?: string
  availableEndDate?: string
  active?: boolean
  sort?: number
}

export type CreateAdminSpecialOfferParams = UpdateAdminSpecialOfferParams & {
  vehicleId: string
  pickupStoreId: string
  returnStoreIds: string[]
  packagePrice: number
  rentalDays: number
  totalQuota: number
  availableStartDate: string
  availableEndDate: string
}

export interface OfferTemplate {
  version: number
  announcement: string
  packageIncludes: AdminSpecialOfferPackageIncludeRecord[]
  bookingNotices: string[]
  turnaroundMinutes: number | null
}
export type OfferTemplateWithHistory = OfferTemplate & { history: OfferTemplate[] }
export interface OfferSchedule {
  vehicleId: string
  storeName: string
  status: string
  items: Array<{
    kind: string
    status: string
    start: string
    end: string | null
    dueAt?: string | null
    from: string
    to: string
    orderId: string | null
    orderNo: string | null
    offerId: string | null
  }>
}
export interface OfferEstimateParams {
  vehicleId: string
  pickupStoreId: string
  availableStartDate: string
  availableEndDate: string
  rentalDays: number
}
export interface OfferEstimate {
  originalPrice: number
  averageDailyPrice: number
}
export interface OfferStoreOption {
  id: string
  name: string
  cityId?: string
  cityName?: string
  supportsCrossStoreReturn?: boolean
}
export interface OfferVehicleOption {
  id: string
  name: string
  licensePlate?: string | null
  storeId: string
  image?: string | null
}
export interface OfferOptionByKind {
  stores: OfferStoreOption
  vehicles: OfferVehicleOption
}
export type OfferOptionsFilter = { kind: 'stores' } | { kind: 'vehicles'; pickupStoreId: string }
export interface OfferOptionsPage<T> {
  items: T[]
  pagination: PaginationPayload
}
export interface OfferAsset {
  assetId: string
  purpose: 'cover' | 'gallery' | 'detail' | 'video'
  url: string
  filename: string
}
