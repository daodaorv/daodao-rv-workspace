import type { PaginationPayload } from './shared'

export type AdminMembershipBenefitType = 'DISCOUNT' | 'COUPON' | 'FREE_SERVICE' | 'PRIORITY_BOOKING' | 'DEPOSIT_WAIVER' | 'DEDICATED_SUPPORT' | (string & {})

export interface AdminMembershipBenefitRecord {
  id: string
  name: string
  description: string
  icon: string
  type: AdminMembershipBenefitType
  value?: string
  grantQuantity: number
  validityDays?: number
  active: boolean
  sort: number
  packageCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminMembershipBenefitListQuery {
  status?: string
  type?: string
  keyword?: string
}

export interface AdminMembershipBenefitListPayload {
  benefits: AdminMembershipBenefitRecord[]
}

export interface UpdateAdminMembershipBenefitParams {
  name?: string
  description?: string
  icon?: string
  type?: 'DISCOUNT' | 'COUPON' | 'FREE_SERVICE' | 'PRIORITY_BOOKING' | 'DEPOSIT_WAIVER' | 'DEDICATED_SUPPORT'
  value?: string
  grantQuantity?: number
  validityDays?: number
  active?: boolean
  sort?: number
}

export type CreateAdminMembershipBenefitParams = Omit<UpdateAdminMembershipBenefitParams, 'type'> & { name: string; description: string; icon: string; type: AdminMembershipBenefitType }

export interface AdminMembershipPackageBenefitRecord {
  id: string
  name: string
  description: string
  icon: string
  type: AdminMembershipBenefitType
  value?: string
}

export interface AdminMembershipPackageRecord {
  id: string
  name: string
  price: number
  originalPrice: number
  durationMonths: number
  isRecommended: boolean
  active: boolean
  autoRenewEnabled: boolean
  autoRenewDescription: string
  sort: number
  benefitCount: number
  benefits: AdminMembershipPackageBenefitRecord[]
  createdAt: string
  updatedAt: string
}

export interface AdminMembershipPackageListQuery {
  status?: string
  keyword?: string
}

export interface AdminMembershipPackageListPayload {
  packages: AdminMembershipPackageRecord[]
}

export interface UpdateAdminMembershipPackageParams {
  name?: string
  price?: number
  originalPrice?: number
  durationMonths?: number
  isRecommended?: boolean
  active?: boolean
  autoRenewEnabled?: boolean
  autoRenewDescription?: string
  sort?: number
  benefitIds?: string[]
}

export type CreateAdminMembershipPackageParams = Required<Pick<UpdateAdminMembershipPackageParams, 'name' | 'price' | 'originalPrice' | 'durationMonths' | 'autoRenewDescription' | 'benefitIds'>> & Omit<UpdateAdminMembershipPackageParams, 'name' | 'price' | 'originalPrice' | 'durationMonths' | 'autoRenewDescription' | 'benefitIds'>

export interface AdminMembershipEntitlementAccountSummary {
  id: string
  phone: string
  nickname: string
  avatar?: string | null
  status: string
}

export interface AdminMembershipEntitlementMembershipSummary {
  id: string
  userId: string
  packageId?: string | null
  packageName?: string | null
  tagName: string
  startDate: string
  endDate: string
  autoRenew: boolean
  status: string
}

export interface AdminMembershipEntitlementEventRecord {
  id: string
  action: string
  quantity?: number | null
  beforeRemaining?: number | null
  afterRemaining?: number | null
  reason: string
  operatorId?: string | null
  createdAt: string
}

export interface AdminMembershipEntitlementRecord {
  id: string
  accountId: string
  benefitId: string
  benefitName: string
  benefitDescription: string
  benefitType: AdminMembershipBenefitType
  benefitValue?: string
  benefitIcon: string
  sourcePackageId?: string | null
  sourcePackageName?: string | null
  sourceType: string
  sourceId?: string | null
  reason: string
  status: string
  totalQuantity: number
  remainingQuantity: number
  usedQuantity: number
  validFrom: string
  expiresAt?: string | null
  issuedAt: string
  createdAt: string
  updatedAt: string
  events: AdminMembershipEntitlementEventRecord[]
}

export interface AdminMembershipUserEntitlementsQuery {
  keyword: string
}

export interface AdminMembershipUserEntitlementsPayload {
  account: AdminMembershipEntitlementAccountSummary
  membership: AdminMembershipEntitlementMembershipSummary
  entitlements: AdminMembershipEntitlementRecord[]
}

export interface AdminMembershipEntitlementConsumeParams extends AdminMembershipEntitlementActionParams {
  quantity: number
  reason: string
}

export interface AdminMembershipEntitlementActionParams {
  accountId?: string
  expectedVersion?: number
  idempotencyKey?: string
  reason: string
}

export interface AdminMembershipOrderRecord {
  id: string
  orderNo: string
  accountId: string
  packageId: string
  orderType: string
  orderTypeText: string
  paymentMethod: string
  amount: number
  autoRenew: boolean
  status: string
  statusText: string
  paidAt?: string | null
  activatedAt?: string | null
  refundedAt?: string | null
  source: string
  createdAt: string
  updatedAt: string
  account: AdminMembershipEntitlementAccountSummary
  package: {
    id: string
    name: string
    durationMonths: number
  }
}

export interface AdminMembershipOrderListQuery {
  status?: string
  orderType?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminMembershipOrderListPayload {
  orders: AdminMembershipOrderRecord[]
  pagination: PaginationPayload
}

export interface AdminMembershipRefundRecord {
  id: string
  refundNo: string
  orderId: string
  orderNo: string
  accountId: string
  amount: number
  reason: string
  status: string
  statusText: string
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  createdAt: string
  updatedAt: string
  order: {
    id: string
    orderNo: string
    packageId: string
    packageName: string
    paymentMethod: string
  }
  account: {
    id: string
    phone: string
    nickname: string
  }
  reviewer?: {
    id: string
    phone?: string | null
    nickname?: string | null
  } | null
}

export interface AdminMembershipRefundListQuery {
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminMembershipRefundListPayload {
  refunds: AdminMembershipRefundRecord[]
  pagination: PaginationPayload
}

export interface CreateAdminMembershipRefundParams {
  orderNo: string
  amount: number
  reason: string
}

export interface ReviewAdminMembershipRefundParams {
  action: 'approve' | 'reject'
  remark?: string
}

export interface AdminMembershipGrowthLedgerRecord {
  id: string
  accountId: string
  eventType: string
  sourceType: string
  sourceId?: string | null
  points: number
  balanceAfter: number
  reason: string
  operatorId?: string | null
  createdAt: string
  updatedAt: string
  account: {
    id: string
    phone: string
    nickname: string
  }
  operator?: {
    id: string
    phone?: string | null
    nickname?: string | null
  } | null
}

export interface AdminMembershipGrowthLedgerListQuery {
  accountId?: string
  eventType?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminMembershipGrowthLedgerListPayload {
  ledgers: AdminMembershipGrowthLedgerRecord[]
  pagination: PaginationPayload
}

export interface AdjustAdminMembershipGrowthParams {
  accountId: string
  points: number
  reason: string
  sourceId?: string
}

export interface GrantAdminMembershipParams {
  accountId: string
  packageId: string
  reason: string
  idempotencyKey: string
}
