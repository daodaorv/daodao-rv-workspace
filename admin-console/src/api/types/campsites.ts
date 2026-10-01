import type { AdminBookingAdditionalService, AdminBookingInsurancePlan } from './shared'
import type { AdminResourceSupplierType } from './vehicles'

export type AdminCampsiteType = 'lake' | 'forest' | 'desert' | 'grassland' | (string & {})

export type AdminCampsiteBookingStatus =
  | 'pending_payment'
  | 'paid'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'completed'
  | 'cancelled'
  | (string & {})

export type AdminCampsitePaymentStatus = 'pending' | 'success' | 'unpaid' | (string & {})

export type AdminCampsiteCalendarStatus = 'available' | 'closed' | (string & {})

export type AdminCampsiteRefundStatus = 'pending' | 'succeeded' | 'rejected' | (string & {})

export interface AdminCampsiteRecord {
  id: string
  cityId: string
  cityName: string
  supplierType?: AdminResourceSupplierType
  supplierName?: string
  supplierContactName?: string
  supplierContactPhone?: string
  supplierProductName?: string
  supplierProductCode?: string
  name: string
  type: AdminCampsiteType
  minPrice: number
  isHot: boolean
  address: string
  rating: number
  reviewCount: number
  siteTypeCount: number
  totalStock: number
  bookingCount: number
  status?: string
}

export interface AdminCampsiteFacility {
  name: string
  icon?: string
}

export interface AdminCampsiteCancellationPolicy {
  condition: string
  result: string
}

export interface AdminCampsiteSiteTypeRecord {
  id: string
  campsiteId: string
  name: string
  description: string
  area: number
  capacity: number
  price: number
  totalStock: number
  sort: number
  status: string
}

export interface AdminCampsiteDetailPayload extends AdminCampsiteRecord {
  coverImage: string
  images: string[]
  tags: string[]
  latitude: number
  longitude: number
  announcement: string
  description: string
  descriptionHtml: string
  features: string[]
  facilities: AdminCampsiteFacility[]
  checkInNotices: string[]
  cancellationPolicy: AdminCampsiteCancellationPolicy[]
  siteTypes: AdminCampsiteSiteTypeRecord[]
  createdAt: string
  updatedAt: string
}

export interface AdminCampsiteListQuery {
  status?: string
  keyword?: string
}

export interface UpdateAdminCampsiteProfileParams {
  campsiteId: string
  supplierType?: AdminResourceSupplierType
  supplierName?: string | null
  supplierContactName?: string | null
  supplierContactPhone?: string | null
  supplierProductName?: string | null
  supplierProductCode?: string | null
  minPrice?: number
  isHot?: boolean
  status?: 'active' | 'inactive'
  announcement?: string | null
  tags?: string[]
  features?: string[]
  facilities?: AdminCampsiteFacility[]
  checkInNotices?: string[]
  cancellationPolicy?: AdminCampsiteCancellationPolicy[]
}

export interface UpdateAdminCampsiteSiteTypeParams {
  siteTypeId: string
  price?: number
  totalStock?: number
  status?: 'active' | 'inactive'
}

export interface AddAdminCampsiteImageParams {
  campsiteId: string
  url: string
  sort?: number
}

export interface ReorderAdminCampsiteImagesParams {
  campsiteId: string
  images: string[]
}

export interface DeleteAdminCampsiteImageParams {
  campsiteId: string
  url: string
}

export interface AdminCampsiteSiteCalendarItem {
  date: string
  price: number
  stock: number
  status: AdminCampsiteCalendarStatus
  remark?: string
}

export interface AdminCampsiteSiteCalendarPayload {
  siteTypeId: string
  items: AdminCampsiteSiteCalendarItem[]
}

export interface AdminCampsiteSiteCalendarQuery {
  siteTypeId: string
  startDate?: string
  endDate?: string
}

export interface UpdateAdminCampsiteSiteCalendarParams {
  siteTypeId: string
  items: AdminCampsiteSiteCalendarItem[]
}

export interface AdminCampsiteBookingRefundPayload {
  refundNo: string
  orderNo: string
  paymentNo: string
  amount: number
  reason: string
  status: AdminCampsiteRefundStatus
  reviewRemark: string | null
  reviewedAt: string | null
  createdAt: string
}

export interface CreateAdminCampsiteBookingRefundParams {
  orderNo: string
  amount: number
  reason: string
}

export interface ReviewAdminCampsiteRefundParams {
  refundNo: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface AdminCampsiteBookingRecord {
  id: string
  orderNo: string
  status: AdminCampsiteBookingStatus
  statusText?: string
  campsiteId: string
  campsiteName: string
  siteTypeId: string
  siteTypeName: string
  checkInDate: string
  checkOutDate: string
  guests: number
  contactName: string
  contactPhone: string
  insurancePlan?: AdminBookingInsurancePlan | null
  insurancePlanId?: string | null
  insurancePlanName?: string | null
  additionalServices?: AdminBookingAdditionalService[]
  siteFee?: number
  cleaningFee?: number
  insuranceFee?: number
  servicesFee?: number
  couponDiscount?: number
  totalAmount: number
  actualAmount: number
  paymentStatus: AdminCampsitePaymentStatus
  paymentMethod?: string
  createdAt: string
}

export interface AdminCampsiteBookingListQuery {
  status?: AdminCampsiteBookingStatus
  campsiteId?: string
  page?: number
  pageSize?: number
}

export interface UpdateAdminCampsiteBookingStatusParams {
  orderNo: string
  status: 'confirmed' | 'checked_in' | 'checked_out' | 'completed'
  remark?: string
}

export interface UpdateAdminCampsiteBookingStatusResult {
  orderNo: string
  status: AdminCampsiteBookingStatus
  remark?: string | null
}

export interface AdminCampsiteBookingListPayload {
  bookings: AdminCampsiteBookingRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface CreateAdminCampsiteParams {
  name: string
  type: string
  address: string
  latitude: number
  longitude: number
  coverImage: string
  minPrice: number
  description: string
  cityId?: string
  status?: 'active' | 'inactive'
  isHot?: boolean
}
