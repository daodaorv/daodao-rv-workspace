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
  routeKey: string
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
  returnStore: AdminSpecialOfferStoreRecord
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
  routeKey?: string
  routeFrom?: string
  routeTo?: string
  vehicleId?: string
  pickupStoreId?: string
  returnStoreId?: string
  packagePrice?: number
  originalPrice?: number
  rentalDays?: number
  totalQuota?: number
  availableStartDate?: string
  availableEndDate?: string
  announcement?: string
  packageIncludes?: AdminSpecialOfferPackageIncludeRecord[]
  bookingNotices?: string[]
  cancellationPolicy?: AdminSpecialOfferCancellationPolicyRecord[]
  active?: boolean
  sort?: number
}

export type CreateAdminSpecialOfferParams = UpdateAdminSpecialOfferParams & {
  routeKey: string
  routeFrom: string
  routeTo: string
  vehicleId: string
  pickupStoreId: string
  returnStoreId: string
  packagePrice: number
  originalPrice: number
  rentalDays: number
  totalQuota: number
  availableStartDate: string
  availableEndDate: string
}
