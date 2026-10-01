import type { AdminBookingAdditionalService, AdminBookingInsurancePlan } from './shared'
import type { AdminResourceSupplierType } from './vehicles'

export type AdminTourBatchStatus = 'recruiting' | 'confirmed' | 'departed' | 'completed' | (string & {})

export type AdminTourBookingStatus =
  | 'pending_payment'
  | 'paid'
  | 'confirmed'
  | 'departed'
  | 'completed'
  | 'cancelled'
  | (string & {})

export type AdminTourPaymentStatus = 'pending' | 'success' | 'unpaid' | (string & {})

export type AdminTourCalendarStatus = 'available' | 'closed' | (string & {})

export type AdminTourRefundStatus = 'pending' | 'succeeded' | 'rejected' | (string & {})

export interface AdminTourRecord {
  id: string
  supplierType?: AdminResourceSupplierType
  supplierName?: string
  supplierContactName?: string
  supplierContactPhone?: string
  supplierProductName?: string
  supplierProductCode?: string
  title: string
  destination: string
  days: number
  minPeople: number
  maxPeople: number
  minPrice: number
  childPrice: number
  isHot: boolean
  status: string
  batchCount: number
  activeBatchCount: number
  bookingCount: number
  createdAt?: string
  updatedAt?: string
}

export interface AdminTourItineraryDay {
  title: string
  content: string
  highlights: string[]
}

export interface AdminTourCancellationPolicy {
  condition: string
  result: string
}

export interface AdminTourBatchRecord {
  id: string
  tourId: string
  departureDate: string
  status: AdminTourBatchStatus
  currentPeople: number
  maxPeople: number
  createdAt: string
  updatedAt: string
}

export interface AdminTourDetailPayload extends AdminTourRecord {
  coverImage: string
  images: string[]
  tags: string[]
  pricePerPerson: number
  announcement: string
  itinerary: AdminTourItineraryDay[]
  priceIncludes: string[]
  priceExcludes: string[]
  bookingNotices: string[]
  cancellationPolicy: AdminTourCancellationPolicy[]
  batches: AdminTourBatchRecord[]
  fees?: AdminTourFeeItem[]
}

export interface AdminTourListQuery {
  status?: string
  keyword?: string
}

export interface AdminTourFeeItem {
  id: string
  tourId: string
  code: string
  feeType: 'insurance_fee' | 'services_fee' | 'adult_fee' | 'child_fee' | string
  name: string
  description?: string | null
  pricingUnit: 'per_person' | 'per_child' | 'per_order' | 'fixed' | string
  priceCents: number
  supplierProductId?: string | null
  excludeFromCommission: boolean
  status: string
  effectiveFrom?: string | null
  effectiveTo?: string | null
}

export interface CreateAdminTourParams {
  title: string
  destination: string
  coverImage: string
  images: string[]
  tags?: string[]
  days: number
  minPeople: number
  maxPeople: number
  pricePerPerson: number
  childPrice: number
  announcement?: string | null
  itinerary?: unknown[]
  priceIncludes?: string[]
  priceExcludes?: string[]
  bookingNotices?: string[]
  cancellationPolicy?: AdminTourCancellationPolicy[]
  status?: 'active' | 'inactive'
}

export interface AdminTourSupplierLine {
  id: string
  tourId: string
  supplierProductId: string
  role: string
  basisPoints: number | null
  status: string
  supplierProduct?: {
    id: string
    code: string
    name: string
    partner?: { id: string; partnerNo: string; name: string }
  }
}

export interface CreateAdminTourSupplierLineParams {
  tourId: string
  supplierProductId: string
  role: string
  costRule?: Record<string, unknown>
  basisPoints?: number | null
}

export interface UpdateAdminTourProfileParams {
  tourId: string
  supplierType?: AdminResourceSupplierType
  supplierName?: string | null
  supplierContactName?: string | null
  supplierContactPhone?: string | null
  supplierProductName?: string | null
  supplierProductCode?: string | null
  pricePerPerson?: number
  childPrice?: number
  minPeople?: number
  maxPeople?: number
  isHot?: boolean
  status?: 'active' | 'inactive'
  announcement?: string | null
  tags?: string[]
  priceIncludes?: string[]
  priceExcludes?: string[]
  bookingNotices?: string[]
  cancellationPolicy?: AdminTourCancellationPolicy[]
}

export interface UpdateAdminTourBatchParams {
  batchId: string
  departureDate?: string
  status?: 'recruiting' | 'confirmed' | 'departed' | 'completed' | 'cancelled'
  maxPeople?: number
}

export interface AddAdminTourImageParams {
  tourId: string
  url: string
  sort?: number
}

export interface ReorderAdminTourImagesParams {
  tourId: string
  images: string[]
}

export interface DeleteAdminTourImageParams {
  tourId: string
  url: string
}

export interface AdminTourBatchCalendarItem {
  date: string
  adultPrice: number
  childPrice: number
  stock: number
  status: AdminTourCalendarStatus
  remark?: string
}

export interface AdminTourBatchCalendarPayload {
  batchId: string
  currentPeople: number
  items: AdminTourBatchCalendarItem[]
}

export interface AdminTourBatchCalendarQuery {
  batchId: string
  startDate?: string
  endDate?: string
}

export interface UpdateAdminTourBatchCalendarParams {
  batchId: string
  items: AdminTourBatchCalendarItem[]
}

export interface AdminTourBookingRefundPayload {
  refundNo: string
  orderNo: string
  paymentNo: string
  amount: number
  reason: string
  status: AdminTourRefundStatus
  reviewRemark: string | null
  reviewedAt: string | null
  createdAt: string
}

export interface CreateAdminTourBookingRefundParams {
  orderNo: string
  amount: number
  reason: string
}

export interface ReviewAdminTourRefundParams {
  refundNo: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface AdminTourBookingRecord {
  id: string
  orderNo: string
  status: AdminTourBookingStatus
  statusText?: string
  batchStatus: AdminTourBatchStatus
  batchStatusText?: string
  tourId: string
  tourTitle: string
  destination: string
  batchId: string
  batchDate: string
  adults: number
  children: number
  guests: number
  contactName: string
  contactPhone: string
  insurancePlan?: AdminBookingInsurancePlan | null
  insurancePlanId?: string | null
  insurancePlanName?: string | null
  additionalServices?: AdminBookingAdditionalService[]
  adultFee?: number
  childFee?: number
  insuranceFee?: number
  servicesFee?: number
  couponDiscount?: number
  totalAmount: number
  actualAmount: number
  paymentStatus: AdminTourPaymentStatus
  paymentMethod?: string
  createdAt: string
}

export interface AdminTourBookingListQuery {
  status?: AdminTourBookingStatus
  batchStatus?: AdminTourBatchStatus
  tourId?: string
  page?: number
  pageSize?: number
}

export interface UpdateAdminTourBookingStatusParams {
  orderNo: string
  status: 'confirmed' | 'departed' | 'completed'
  remark?: string
}

export interface UpdateAdminTourBookingStatusResult {
  orderNo: string
  status: AdminTourBookingStatus
  batchStatus?: AdminTourBatchStatus
  remark?: string | null
}

export interface AdminTourBookingListPayload {
  bookings: AdminTourBookingRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}
