export interface OrderStatusItem {
  code: string
  name: string
}

export type OrderArchiveStatus = 'active' | 'archived' | 'all'

export interface OrderVehicleItem {
  id: string
  name: string
  brand?: string
  model?: string
  licensePlate?: string | null
  image?: string
  images?: string[]
  specifications?: {
    seats?: number
    fuelType?: string
    transmission?: string
  }
}

export interface OrderStoreItem {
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
  id?: string
  settlementId?: string | null
  provider?: string | null
  payment?: { paymentMethod: string }
  refundNo: string
  amount: number
  status: string
  reason: string
  createdAt: string
  succeededAt: string | null
}

export interface RefundSummary {
  totalAmount: number
  succeededAmount: number
  processingAmount: number
  latestStatus: string | null
  items: RefundSummaryItem[]
  settlement?: {
    depositAmount: number
    rateRefundableFeeAmount: number
    cashRefundAmount: number
    benefitRefundAmount: number
    benefitRefundStatus: string
    cashRefundStatus: string
    settlementStatus: string
  } | null
}

export interface OrderInsurancePlan {
  id: string
  name: string
  fee: number
}

export interface OrderAdditionalService {
  id: string
  name: string
  quantity: number
  perDay?: boolean
  price: number
  totalPrice: number
}

export interface TransferProofRecord {
  id: string
  paymentId?: string | null
  orderNo: string
  assetIds?: string[]
  remark?: string | null
  reviewStatus?: string | null
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  createdAt: string
}

export interface SpecialOfferWrongReturnRecord {
  actualReturnStoreId: string
  actualReturnStoreName?: string
  actualReturnedAt: string
  transportCents: number
  transportEvidenceAssetIds: string[]
  wrongRouteCents: number
  note: string
  transferCompletedAt?: string
  transferNote?: string
}

export interface SpecialOfferReturnSettlementRecord {
  additionalChargeId?: string
  actualReturnStoreId: string
  actualReturnedAt: string
  reason: 'overdue' | 'wrong_store'
  rentalCents: number
  rentalQuote?: { days: Array<{ date: string; finalDailyPriceCents: number }> }
  paidPackageCents: number
  rentalCreditCents: number
  scheduledRouteCents: number
  wrongRouteCents: number
  transportCents: number
  amountDueCents: number
}

export interface OrderRecord {
  specialOfferId?: string | null
  isSpecialOffer?: boolean
  specialOfferWrongReturn?: SpecialOfferWrongReturnRecord | null
  specialOfferReturnSettlement?: SpecialOfferReturnSettlementRecord | null
  cancellationRequestStatus?: 'pending' | 'approved' | 'rejected' | null
  cancellationRequestedAt?: string | null
  cancellationRequestReason?: string | null
  cancellationReviewReason?: string | null
  additionalCharges?: Array<{
    id: string
    amount: number
    reason: string
    status: string
    confirmedAt: string | null
    paidAt: string | null
  }>
  id: string
  orderNo: string
  status: OrderStatusItem | string
  statusText?: string
  canReviewInventory?: boolean
  canChangeDeliveryVehicle?: boolean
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
  vehicleDepositAmount?: number
  violationDepositAmount?: number
  guaranteeSnapshotStatus?: string
  guaranteeDetails?: Array<{
    guaranteeType: string
    requiredAmount: number | null
    paidAmount: number
    frozenAmount: number
    releasedAmount: number
    deductedAmount: number
    outstandingAmount: number | null
  }>
  outstandingIncidentTopUpAmount?: number | null
  vehicleId?: string
  vehicleName?: string
  vehicleBrand?: string
  vehicle?: OrderVehicleItem | null
  pickupStoreId?: string
  pickupStoreName?: string
  pickupStore?: OrderStoreItem | null
  returnStoreId?: string
  returnStoreName?: string
  returnStore?: OrderStoreItem | null
  pickupTime?: string
  returnTime?: string
  insuranceType?: string
  insurancePlanId?: string | null
  insurancePlanName?: string | null
  insurancePlan?: OrderInsurancePlan | null
  additionalServices?: OrderAdditionalService[]
  feeItems?: Array<{ feeId?: string; name: string; feeType?: string; amountCents?: number; amount?: number; quantity?: number }>
  couponId?: string
  remarks?: string
  rentalFee?: number
  insuranceFee?: number
  storeServiceFee?: number
  crossStoreReturnFee?: number
  pricingSnapshot?: {
    baseFees?: {
      storeServiceFee?: { storeId?: string; amountCents: number; excludeFromCommission: boolean } | null
      crossStoreReturn?: { distanceKm: number; perKmFeeCents: number; amountCents: number; provider?: string; pickupStoreId?: string; returnStoreId?: string; excludeFromCommission: boolean } | null
    }
  }
  serviceFee?: number
  depositAmount?: number
  totalAmount: number
  actualAmount: number
  contactName?: string
  contactPhone?: string
  driverLicenseSnapshot?: {
    name: string
    licenseNo: string
    carClass: string
    validTo: string
    frontAssetId: string
    backAssetId: string
    verifiedAt: string
  } | null
  createdAt: string
  updatedAt?: string
  archivedAt?: string | null
  archivedById?: string | null
  archiveReason?: string | null
  archiveCapabilities?: {
    canArchive: boolean
    canUnarchive: boolean
  }
  paymentSummary?: PaymentSummary | null
  refundSummary?: RefundSummary
  transferProofSubmitted?: boolean
  transferProofCount?: number
  latestTransferProofSubmittedAt?: string | null
  latestTransferProofReviewStatus?: string | null
  latestTransferProofReviewedAt?: string | null
  latestTransferProofReviewRemark?: string | null
  transferProofs?: TransferProofRecord[]
  aftersaleSummary?: {
    hasAftersale: boolean
    renewals: {
      total: number
      pendingCount: number
      approvedCount: number
      rejectedCount: number
      latest: Record<string, unknown> | null
    }
    incidents: {
      total: number
      statusCounts: Record<string, number>
      latest: Record<string, unknown> | null
    }
    resolutions: {
      total: number
      statusCounts: Record<string, number>
      totalApprovedClaimAmount: number
      totalCompensationAmount: number
      totalDeductGuaranteeAmount: number
      latest: Record<string, unknown> | null
    }
    expenses: {
      total: number
      pendingCount: number
      approvedCount: number
      rejectedCount: number
      approvedAmount: number
      taxAmount: number
      statusCounts: Record<string, number>
      latest: Record<string, unknown> | null
    }
    guarantees: {
      total: number
      frozenAmount: number
      deductedAmount: number
      releasedAmount: number
      statusCounts: Record<string, number>
      latest: Record<string, unknown> | null
    }
    vendorSettlements: {
      total: number
      pendingCount: number
      confirmedCount: number
      paidCount: number
      cancelledCount: number
      payableAmount: number
      paidAmount: number
      statusCounts: Record<string, number>
      latest: Record<string, unknown> | null
    }
  }
  aftersaleTimeline?: Array<{
    id: string
    category: string
    title: string
    description: string
    status: string
    occurredAt: string
    amount?: number
    meta?: Record<string, string | number | null>
  }>
}

export interface ReviewTransferProofParams {
  orderNo: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface ReviewTransferProofResult {
  orderNo: string
  action: 'approve' | 'reject'
  paymentNo: string
  paymentStatus: string
  orderStatus: string
  reviewedAt: string
  reviewedProofCount: number
  fulfillmentTaskCreated?: boolean
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
  cancelledFulfillmentTaskCount?: number
}

export interface ReviewAdminOrderDecisionParams {
  orderIdOrOrderNo: string
  action: 'approve' | 'reject'
  reason?: string
}

export interface ReviewAdminOrderDecisionResult {
  id: string
  orderNo: string
  action: 'approve' | 'reject'
  status: string
  reason?: string | null
  updatedAt: string
  fulfillmentTaskCreated?: boolean
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
  cancelledFulfillmentTaskCount?: number
}

export interface ArchiveOrderParams {
  id: string
  reason: string
}

export interface OrderArchiveResult {
  id: string
  orderNo: string
  status: string
  archivedAt: string | null
  archivedById: string | null
  archiveReason: string | null
}

export type RentalOrderSource = 'ordinary' | 'special-offer' | 'special-offer-return-exception'

export interface OrderListQuery {
  rentalSource?: RentalOrderSource
  status?: string
  archiveStatus?: OrderArchiveStatus
  keyword?: string
  page?: number
  pageSize?: number
}

export type OrderListRiskKind = 'return_overdue' | 'pickup_overdue' | 'payment_review' | 'aftersale'

export interface OrderListRiskPayload {
  kind: OrderListRiskKind
  orderNo: string
  vehicleName: string
  dueAt: string
}

export interface OrderListSummaryPayload {
  evaluatedAt: string
  statusCounts: {
    all: number
    pending: number
    paid: number
    pickup: number
    return: number
    completed: number
    aftersale: number
  }
  operationCounts: {
    payment_review: number
    order_confirm: number
    pickup_handover: number
    return_handover: number
    aftersale: number
    overdue: number
  }
  riskQueue: OrderListRiskPayload[]
}

export interface OrderListPayload {
  orders: OrderRecord[]
  list?: OrderRecord[]
  summary: OrderListSummaryPayload
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}
