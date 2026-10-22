import { request, type ResponseData } from '@/utils/request'
import { nextApiRequest } from '@/utils/next-api-routing'
import { NEXT_API_BASE_URL } from '@/config/api'
import { buildNextTourBookingPayload, canUseNextTourBooking, normalizeNextTourBooking } from '@/utils/tour-next-adapter'
import {
  normalizeTourDetail,
  normalizeTourListResponse
} from '@/utils/tour'

export type TourBatchStatus = 'recruiting' | 'confirmed' | 'departed' | 'completed'
export type TourBookingStatus = 'pending_payment' | 'paid' | 'cancelled'
export type TourPaymentMethod = 'balance' | 'wechat' | 'alipay'

export interface TourListParams extends Record<string, unknown> {
  page?: number
  pageSize?: number
  duration?: string
  price?: string
  status?: string
  keyword?: string
}

export interface Tour {
  id: string
  title: string
  image: string
  images?: string[]
  tags: string[]
  days: number
  minPeople: number
  maxPeople: number
  currentPeople: number
  price: number
  childPrice: number
  status: TourBatchStatus
  isHot: boolean
  available: number
}

export interface TourListResponse {
  list: Tour[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface TourBatch {
  id: string
  departureDate: string
  status: TourBatchStatus
  currentPeople: number
  maxPeople: number
}

export interface ItineraryDay {
  title: string
  content: string
  highlights: string[]
}

export interface CancellationPolicy {
  condition: string
  result: string
}

export interface TourDetail {
  id: string
  title: string
  images: string[]
  tags: string[]
  duration: number
  minPeople: number
  maxPeople: number
  destination: string
  pricePerPerson: number
  childPrice: number
  isHot: boolean
  announcement: string
  batches: TourBatch[]
  itinerary: ItineraryDay[]
  priceIncludes: string[]
  priceExcludes: string[]
  bookingNotices: string[]
  cancellationPolicy: CancellationPolicy[]
  fees: TourFeeCatalogItem[]
}

export interface TourFeeCatalogItem {
  id: string
  name: string
  description: string
  feeType: string
  pricingUnit: string
  price: number
  excludeFromCommission: boolean
}

export interface TourBookingParams extends Record<string, unknown> {
  tourId: string
  batchId: string
  adults: number
  children: number
  contactName: string
  contactPhone: string
  idCard: string
  emergencyContact: string
  emergencyPhone: string
  remark?: string
  couponId?: string
  channelCode?: string
  contactId?: string
  insurancePlanId?: string
  insurancePlanName?: string
  additionalServices?: Array<{
    id: string
    name: string
    quantity: number
    perPerson?: boolean
    price?: number
  }>
  serviceDate?: string
  amountSnapshot?: number
  idempotencyKey?: string
}

export interface TourAdditionalService {
  id: string
  name: string
  quantity: number
  perPerson?: boolean
  price?: number
  totalPrice?: number
}

export interface TourInsurancePlan {
  id: string
  name: string
  fee: number
}

export interface TourBookingResponse {
  orderId: string
  orderNo: string
  status: TourBookingStatus
  totalPrice: number
  paymentDeadline: string
}

export interface TourPriceCalculateParams extends Record<string, unknown> {
  tourId: string
  batchId: string
  adults: number
  children: number
  insurancePlanId?: string
  insurancePlanName?: string
  additionalServices?: TourAdditionalService[]
  serviceDate?: string
}

export interface PriceBreakdownItem {
  name: string
  amount: number
  description: string
}

export interface TourPriceCalculateResponse {
  adultFee: number
  childFee: number
  insuranceFee: number
  servicesFee: number
  totalPrice: number
  breakdown: PriceBreakdownItem[]
}

export interface TourAvailabilityCheckParams extends Record<string, unknown> {
  tourId: string
  batchId: string
  people: number
  serviceDate?: string
  adults?: number
  children?: number
}

export interface TourAvailabilityCheckResponse {
  available: boolean
  remainingSeats: number
  message?: string
}

export interface TourPaymentSummary {
  paymentNo: string
  paymentMethod: string
  paymentStatus: string
  amount: number
  paidAt: string | null
}

export interface TourFeeDetails {
  adultFee: number
  childFee: number
  insuranceFee: number
  servicesFee: number
  couponDiscount: number
}

export interface TourBookingDetail {
  id: string
  orderId: string
  orderNo: string
  orderType: 'tour'
  status: TourBookingStatus
  statusText: string
  batchStatus: TourBatchStatus
  batchStatusText: string
  vehicleId: string
  vehicleName: string
  vehicle: {
    id: string
    name: string
    model: string
    images: string[]
  }
  storeName: string
  pickupStoreName: string
  returnStoreName: string
  tour: {
    id: string
    title: string
    image: string
    destination: string
    days: number
  }
  batch: TourBatch
  startDate: string
  endDate: string
  pickupTime: string
  returnTime: string
  adults: number
  children: number
  guests: number
  contactName: string
  contactPhone: string
  idCard: string
  emergencyContact: string
  emergencyPhone: string
  remark: string
  insurancePlan?: TourInsurancePlan | null
  insurancePlanId?: string | null
  insurancePlanName?: string | null
  additionalServices: TourAdditionalService[]
  createdAt: string
  updatedAt: string
  paymentDeadline: string
  totalPrice: number
  actualPrice: number
  totalAmount: number
  actualAmount: number
  paymentSummary: TourPaymentSummary | null
  tourFeeDetails: TourFeeDetails
}

export interface TourCancelResult {
  success: boolean
  orderNo: string
  status: TourBookingStatus
}

export interface TourPaymentParams extends Record<string, unknown> {
  authCode?: string
  paymentMethod: TourPaymentMethod
  amount: number
}

export interface TourPaymentResult {
  paymentNo: string
  orderNo: string
  status: 'pending' | 'success' | 'failed' | 'cancelled'
  paymentMethod: TourPaymentMethod
  amount: number
  paidAt?: string | null
  paymentParams?: Record<string, unknown> | null
}

export const getTourList = (params: TourListParams): Promise<ResponseData<TourListResponse>> =>
  nextApiRequest({
    url: '/v1/tours',
    method: 'GET',
    data: params
  }).then((response) => ({
    ...response,
    data: normalizeTourListResponse(response.data) as TourListResponse
  }))

export const getTourDetail = (id: string): Promise<ResponseData<TourDetail>> =>
  nextApiRequest({
    url: `/v1/tours/${id}`,
    method: 'GET'
  }).then((response) => ({
    ...response,
    data: normalizeTourDetail(response.data) as TourDetail
  }))

export const getTourBatches = (tourId: string): Promise<ResponseData<TourBatch[]>> =>
  nextApiRequest({
    url: `/v1/tours/${tourId}/batches`,
    method: 'GET'
  })

export const calculateTourPrice = (
  params: TourPriceCalculateParams
): Promise<ResponseData<TourPriceCalculateResponse>> =>
  (NEXT_API_BASE_URL && params.serviceDate && (!params.insurancePlanId || /^\d+$/.test(params.insurancePlanId)) &&
    (params.additionalServices || []).every((item) => /^\d+$/.test(item.id) && item.quantity > 0)
    ? nextApiRequest({
        url: '/v1/tours/calculate-price', method: 'POST', data: {
          productId: params.tourId, serviceDate: params.serviceDate, adults: params.adults, children: params.children,
          insurancePlanId: params.insurancePlanId, additionalServices: params.additionalServices
        }
      }).then((response) => ({ ...response, data: {
        adultFee: params.adults * Number(response.data.unitPrice || 0),
        childFee: params.children * Number(response.data.unitPrice || 0),
        insuranceFee: Number(response.data.insuranceFee || 0),
        servicesFee: Number(response.data.servicesFee || 0),
        totalPrice: Number(response.data.totalPrice || 0),
        breakdown: []
      } }))
    : request({ url: '/v1/tours/calculate-price', method: 'POST', data: params }))

export const checkTourAvailability = (
  params: TourAvailabilityCheckParams
): Promise<ResponseData<TourAvailabilityCheckResponse>> =>
  NEXT_API_BASE_URL && params.serviceDate && Number.isInteger(params.adults) && Number.isInteger(params.children)
    ? nextApiRequest({
        url: '/v1/tours/check-availability', method: 'POST', data: {
          productId: params.tourId, serviceDate: params.serviceDate, adults: params.adults, children: params.children
        }
      })
    : request({ url: '/v1/tours/check-availability', method: 'POST', data: params })

export const createTourBooking = (
  params: TourBookingParams
): Promise<ResponseData<TourBookingResponse>> => {
  const useNext = Boolean(NEXT_API_BASE_URL && canUseNextTourBooking(params))
  const call = useNext ? nextApiRequest : request
  return call<TourBookingResponse>({
    url: '/v1/tours/bookings',
    method: 'POST',
    data: useNext ? buildNextTourBookingPayload(params) : params
  }).then((response) => ({
    ...response,
    data: useNext
      ? normalizeNextTourBooking(response.data as unknown as Record<string, unknown>) as unknown as TourBookingResponse
      : response.data
  }))
}

export const getTourBookingDetail = (
  orderNo: string
): Promise<ResponseData<TourBookingDetail>> =>
  (NEXT_API_BASE_URL ? nextApiRequest : request)({
    url: `/v1/tours/bookings/${orderNo}`,
    method: 'GET'
  }).then((response) => ({
    ...response,
    data: NEXT_API_BASE_URL
      ? normalizeNextTourBooking(response.data as unknown as Record<string, unknown>) as unknown as TourBookingDetail
      : response.data as unknown as TourBookingDetail
  }))

export const cancelTourBooking = (
  orderNo: string,
  reason?: string
): Promise<ResponseData<TourCancelResult>> =>
  (NEXT_API_BASE_URL ? nextApiRequest : request)({
    url: `/v1/tours/bookings/${orderNo}/cancel`,
    method: 'POST',
    data: {
      reason
    }
  }).then((response) => ({ ...response, data: response.data as TourCancelResult }))

export const createTourPayment = (
  orderNo: string,
  params: TourPaymentParams
): Promise<ResponseData<TourPaymentResult>> =>
  (NEXT_API_BASE_URL ? nextApiRequest : request)({
    url: `/v1/tours/bookings/${orderNo}/payments`,
    method: 'POST',
    data: params
  }).then((response) => ({ ...response, data: response.data as unknown as TourPaymentResult }))

export const getTourPaymentStatus = (
  paymentNo: string
): Promise<ResponseData<TourPaymentResult>> =>
  (NEXT_API_BASE_URL ? nextApiRequest : request)({
    url: `/v1/tours/payments/${paymentNo}/status`,
    method: 'GET'
  })
