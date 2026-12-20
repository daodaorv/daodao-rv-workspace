/**
 * 订单相关类型定义。
 * 共享状态码以 miniprogram/types/enums.ts 为准，字段形态以当前真实后端联调结果为准。
 */

export interface OrderStatus {
  code: string
  name: string
}

export interface VehicleSpecifications {
  seats: number
  fuelType: string
  transmission: string
}

export interface Vehicle {
  id: string
  name: string
  brand?: string
  model?: string
  plateNumber?: string
  image?: string
  images: string[]
  features?: string[]
  specifications?: VehicleSpecifications
}

export interface Store {
  id: string
  name: string
  address?: string
  phone?: string
  cityId?: string
}

export interface PaymentSummary {
  paymentNo: string
  paymentMethod: string
  paymentStatus: string
  amount: number
  paidAt?: string | null
  proofCount?: number
  latestProofAt?: string | null
  reviewStatus?: string | null
  reviewedAt?: string | null
  reviewRemark?: string | null
}

export interface RefundSummaryItem {
	refundNo: string;
	amount: number;
	status: string;
	reason: string;
	createdAt: string;
	succeededAt: string | null;
}

export interface RefundSummary {
	totalAmount: number;
	succeededAmount: number;
	processingAmount: number;
	latestStatus: string | null;
	items: RefundSummaryItem[];
	settlement?: {
		depositAmount: number;
		rateRefundableFeeAmount: number;
		cashRefundAmount: number;
		benefitRefundAmount: number;
		benefitRefundStatus: string;
		cashRefundStatus: string;
		settlementStatus: string;
	} | null;
}

export interface TransferProofRecord {
  id: string
  paymentId?: string | null
  orderNo: string
  assetIds: string[]
  remark?: string | null
  reviewStatus?: string | null
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  createdAt: string
}

export interface OrderAftersaleRenewalSummary {
  payable?: { id: string; totalAmount: number; paymentDeadline: string } | null
  total: number
  pendingCount: number
  approvedCount: number
  rejectedCount: number
  latest: {
    extensionNo: string
    requestedDays: number
    originalReturnTime?: string
    newReturnTime?: string
    dailyPrice?: number
    totalAmount: number
    status: string
    createdAt?: string
    updatedAt?: string
  } | null
}

export interface OrderAftersaleIncidentSummary {
  total: number
  statusCounts: Record<string, number>
  latest: {
    reportNo: string
    reportType: string
    status: string
    description?: string
    createdAt?: string
    updatedAt?: string
  } | null
}

export interface OrderAftersaleResolutionSummary {
  total: number
  statusCounts: Record<string, number>
  totalApprovedClaimAmount: number
  totalCompensationAmount: number
  totalDeductGuaranteeAmount: number
  latest: {
    resolutionNo: string
    responsibility: string
    claimStatus: string
    approvedClaimAmount?: number
    compensationType: string
    compensationAmount: number
    deductGuaranteeAmount?: number
    resolution?: string
    status: string
    settledAt?: string | null
    updatedAt?: string
  } | null
}

export interface OrderAftersaleExpenseSummary {
  total: number
  pendingCount: number
  approvedCount: number
  rejectedCount: number
  approvedAmount: number
  taxAmount: number
  statusCounts: Record<string, number>
  latest: {
    expenseType: string
    status: string
    amount: number
    taxValidationStatus?: string
    reviewedAt?: string | null
    updatedAt?: string
  } | null
}

export interface OrderAftersaleGuaranteeSummary {
  total: number
  frozenAmount: number
  deductedAmount: number
  releasedAmount: number
  statusCounts: Record<string, number>
  latest: {
    guaranteeType: string
    status: string
    amount: number
    frozenAmount: number
    deductedAmount: number
    releasedAmount: number
    updatedAt?: string
  } | null
}

export interface OrderAftersaleVendorSettlementSummary {
  total: number
  pendingCount: number
  confirmedCount: number
  paidCount: number
  cancelledCount: number
  payableAmount: number
  paidAmount: number
  statusCounts: Record<string, number>
  latest: {
    settlementNo: string
    expenseType: string
    status: string
    payableAmount: number
    paidAmount?: number | null
    paidAt?: string | null
    updatedAt?: string
  } | null
}

export interface OrderAftersaleSummary {
  hasAftersale: boolean
  renewals: OrderAftersaleRenewalSummary
  incidents: OrderAftersaleIncidentSummary
  resolutions: OrderAftersaleResolutionSummary
  expenses: OrderAftersaleExpenseSummary
  guarantees: OrderAftersaleGuaranteeSummary
  vendorSettlements: OrderAftersaleVendorSettlementSummary
}

export interface OrderAftersaleTimelineItem {
  id: string
  category: string
  title: string
  description?: string | null
  status: string
  occurredAt: string
  amount?: number | null
  meta?: Record<string, unknown>
}

export interface PendingSplitPayment {
  paymentNo: string
  paymentMethod: 'wechat' | 'alipay'
  balanceCents: number
  channelCents: number
}

export interface OrderRecord {
  cancellationRequestStatus?: string | null
  bankTransferAllowed?: boolean
  pendingSplitPayment?: PendingSplitPayment | null
  hasRated?: boolean
  ratingId?: string | null
  specialOfferId?: string | null
  isSpecialOffer?: boolean
  id: string
  orderNo: string
  customerHiddenAt?: string | null
  status: OrderStatus | string
  statusText?: string
  inventoryDecisionStatus?: 'pending' | 'confirmed' | 'rejected' | string
  inventoryDecisionReason?: string | null
  inventoryDecisionAt?: string | null
  paymentDeadline?: string | null
  pricingVersion?: number
  paymentReconciliation?: {
    successfulPaymentAmount: number
    successfulRefundAmount: number
    netPaidAmount: number
    topUpAmount: number
    refundAmount: number
    depositAmount: number
    violationDepositAmount: number
  }
  vehicleId?: string
  vehicleName?: string
  vehicleBrand?: string
  vehicle?: Vehicle | null
  pickupStoreId?: string
  pickupStoreName?: string
  pickupStore?: Store | null
  returnStoreId?: string
  returnStoreName?: string
  returnStore?: Store | null
  pickupTime?: string
  returnTime?: string
  insuranceType?: string
  insurancePlanId?: string | null
  insurancePlanName?: string | null
  insurancePlan?: {
    id: string
    name: string
    fee: number
  } | null
  additionalServices?: OrderAdditionalService[]
  couponId?: string
  remarks?: string
  rentalFee?: number
  rentalPricing?: {
    basePrice?: number
    cityAdjustment?: number
    seasonAdjustment?: number
    customAdjustment?: number
    finalDailyPrice?: number
  } | null
  insuranceFee?: number
  serviceFee?: number
  feeItems?: Array<{ feeId?: string; name: string; group?: string | null; amountCents?: number; amount?: number; quantity?: number; quantityUnit?: string | null; participatesInCommission?: boolean | null; commissionExclusionReason?: string | null }>
  feeGroups?: Record<string, unknown[]>
  crossStoreReturnFee?: number
  crossStoreReturnDistanceKm?: number
  pricingSnapshot?: {
    crossStoreReturn?: {
      feeId: string
      ruleVersion: number
      pickupStoreId: string
      returnStoreId: string
      distanceKm: number
      billableDistanceKm: number
      amountCents: number
    } | null
    [key: string]: unknown
  } | null
  depositAmount?: number
  totalAmount: number
  actualAmount: number
  createdAt: string
  updatedAt?: string
  contactName?: string
  contactPhone?: string
  contactIdCard?: string
  contactDriverLicense?: string
  isRated?: boolean
  paymentSummary?: PaymentSummary | null
	refundSummary?: RefundSummary
  transferProofSubmitted?: boolean
  transferProofCount?: number
  latestTransferProofSubmittedAt?: string | null
  latestTransferProofReviewStatus?: string | null
  latestTransferProofReviewedAt?: string | null
  latestTransferProofReviewRemark?: string | null
  transferProofs?: TransferProofRecord[]
  aftersaleSummary?: OrderAftersaleSummary | null
  aftersaleTimeline?: OrderAftersaleTimelineItem[]
}

export interface OrderAdditionalService {
  id: string
  name: string
  quantity: number
  perDay?: boolean
  price: number
  totalPrice: number
}

export interface CalculatePriceParams extends Record<string, unknown> {
  isDifferentLocation?: boolean
  vehicleId: string
  pickupStoreId?: string
  returnStoreId?: string
  pickupTime: string
  returnTime: string
  insuranceType?: string
  insurancePlanName?: string
  additionalServices?: OrderAdditionalService[]
  couponId?: string
}

export interface PriceDetail {
  rentalDays?: number
  vehicleId?: string
  templateVersion?: number
  announcement?: string
  packageIncludes?: Array<{ name: string; description: string }>
  bookingNotices?: string[]
  ordinaryReferencePrice?: number
  quoteVersion?: string
  storeServiceFee?: number
  valueFees?: Array<{ feeId: string; feeType: string; name: string; amountCents: number }>
  rentalFee: number
  insuranceFee: number
  serviceFee: number
  insurancePlan?: {
    id: string
    name: string
    fee: number
  } | null
  additionalServices?: OrderAdditionalService[]
  depositAmount: number
  vehicleDepositAmount?: number
  violationDepositAmount?: number
  totalAmount: number
  priceVersion?: string
  actualAmount?: number
  couponDiscount?: number
  crossStoreReturnFee?: number
  crossStoreReturnDistanceKm?: number
}

export interface ContactInfo {
  name: string
  phone: string
  idCard?: string
  ocrToken: string
}

export interface CreateOrderParams extends Record<string, unknown> {
  rentalNoticeVersion: string
  rentalNoticeAccepted: true
  isDifferentLocation?: boolean
  vehicleId: string
  pickupStoreId: string
  returnStoreId: string
  pickupTime: string
  returnTime: string
  insuranceType?: string
  insurancePlanName?: string
  additionalServices?: OrderAdditionalService[]
  couponId?: string
  remarks?: string
  contactInfo: ContactInfo
}

export interface OrderListParams extends Record<string, unknown> {
  status?: string
  visibility?: 'visible' | 'hidden' | 'all'
  page?: number
  limit?: number
  pageSize?: number
}

export interface Pagination {
  current: number
  pageSize: number
  total: number
  pages: number
}

export interface OrderListResponse {
  orders: OrderRecord[]
  list?: OrderRecord[]
  pagination: Pagination
}
