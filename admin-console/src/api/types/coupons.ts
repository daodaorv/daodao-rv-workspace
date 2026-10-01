import type { PaginationPayload } from './shared'

export interface AdminCouponRecord {
  id: string
  name: string
  type: string
  amount: number
  minAmount: number
  scope: string
  description: string
  stackRule: string
  specialLimit: string
  price: number
  stock: number
  claimedCount: number
  availableStock: number
  limitPerUser: number
  validFrom: string
  validTo: string
  badge: string
  isNew: boolean
  isVip: boolean
  isHot: boolean
  categoryCode: string
  categoryName: string
  applicableProducts: string[]
  status: string
  statusText: string
  lifecycleActions: string[]
  claimedUserCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminCouponListQuery {
  keyword?: string
  category?: string
  status?: string
  page?: number
  pageSize?: number
}

export interface AdminCouponListPayload {
  coupons: AdminCouponRecord[]
  pagination: PaginationPayload
}

export interface AdminCouponDetailPayload extends AdminCouponRecord {}

export interface AdminCouponLifecycleSummary {
  status: string
  statusText: string
  nextActions: string[]
}

export interface AdminCouponStockSummary {
  stock: number
  claimedCount: number
  availableStock: number
  claimRate: number
}

export interface AdminCouponClaimStats {
  total: number
  available: number
  used: number
  expired: number
  unavailable: number
  useRate: number
}

export interface AdminCouponOperationSummaryPayload {
  couponId: string
  lifecycle: AdminCouponLifecycleSummary
  stockSummary: AdminCouponStockSummary
  claimStats: AdminCouponClaimStats
  riskHints: string[]
}

export interface AdminCouponPreviewParams {
  couponId: string
  accountId?: string
  orderAmount?: number
  productType?: string
  cityCode?: string
  memberLevel?: string
}

export interface AdminCouponPreviewPayload {
  couponId: string
  available: boolean
  discountAmount: number
  payableAmount: number
  explanations: string[]
  blockers: string[]
  riskHints: string[]
}

export interface UpdateAdminCouponStatusParams {
  couponId: string
  status: string
  reason?: string
}

export interface UpdateAdminCouponStatusResult extends AdminCouponRecord {
  previousStatus: string
  operationSummary?: AdminCouponOperationSummaryPayload
}

export interface CopyAdminCouponParams {
  couponId: string
  reason?: string
}

export interface CopyAdminCouponResult extends AdminCouponRecord {}

export interface CreateAdminCouponParams {
  name: string
  type: string
  couponKind?: 'amount_discount' | 'daily_rental_day'
  unit?: 'amount' | 'day'
  quantity?: number
  amount: number
  minAmount?: number
  scope: string
  description?: string
  stackRule?: string
  specialLimit?: string
  price?: number
  stock?: number
  limitPerUser?: number
  validFrom?: string
  validTo?: string
  badge?: string
  isNew?: boolean
  isVip?: boolean
  isHot?: boolean
  categoryCode: string
  categoryName: string
  applicableProducts?: string[]
}
