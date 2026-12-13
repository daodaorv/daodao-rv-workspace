import type { AdminWalletTransactionRecord } from './finance'
import type { PaginationPayload } from './shared'

export interface AdminShareInviteSummaryPayload {
  totalShares: number
  totalViews: number
  totalConversions: number
  totalRegistrations?: number
  totalOrders?: number
  totalPaidOrders?: number
  totalCompletedOrders?: number
  clickConversionRate?: number
  registrationConversionRate?: number
  paidOrderConversionRate?: number
  completedOrderConversionRate?: number
  inviteRewardCount: number
  pendingRewardCount: number
  approvedRewardCount?: number
  grantedRewardCount: number
  revokedRewardCount?: number
  frozenRewardCount?: number
  pendingRewardAmount: number
  approvedRewardAmount?: number
  grantedRewardAmount: number
  attributionSummary?: AdminShareInviteAttributionSummary
  conversionQualitySummary?: AdminShareInviteConversionQualitySummary
  shareSceneFunnels?: AdminShareSceneFunnelRecord[]
  topInviters?: AdminShareInviteTopInviterRecord[]
}

export interface AdminShareInviteAttributionSummary {
  attributedGrossRevenue: number
  attributedRefundAmount: number
  attributedNetRevenue: number
  rewardPoolAmount: number
  rewardPoolRoi: number
  rewardPoolCostRate: number
}

export interface AdminShareInviteConversionQualitySummary {
  viewToRegistrationRate: number
  registrationToPaidRate: number
  paidToCompletedRate: number
  rewardCostPerRegistration: number
  rewardCostPerPaidAccount: number
  rewardCostPerCompletedAccount: number
  netRevenuePerRegistration: number
  netRevenuePerPaidAccount: number
  netRevenuePerCompletedAccount: number
}

export interface AdminShareInviteAccount {
  id: string
  phone: string
  nickname: string
  avatar?: string | null
  inviteCode?: string | null
}

export interface AdminShareRecord {
  id: string
  accountId: string
  scene: string
  method: string
  businessId: string
  shareTime: string
  viewCount: number
  conversionCount: number
  account?: AdminShareInviteAccount | null
}

export interface AdminShareSceneFunnelRecord {
  scene: string
  shareCount: number
  viewCount: number
  conversionCount: number
  clickConversionRate: number
  shareConversionRate: number
}

export interface AdminShareInviteTopInviterRecord {
  accountId: string
  account?: AdminShareInviteAccount | null
  registrationCount: number
  paidOrderCount: number
  completedOrderCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
  rewardPoolAmount: number
  rewardPoolRoi: number
  rewardPoolCostRate: number
}

export interface AdminShareRecordListQuery {
  scene?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminShareRecordListPayload {
  records: AdminShareRecord[]
  pagination: PaginationPayload
}

export type AdminInviteRewardStatus = 'pending' | 'approved' | 'granted' | 'revoked' | 'frozen' | (string & {})

export interface AdminInviteRewardRecord {
  id: string
  inviterAccountId: string
  invitedAccountId: string
  rewardAmount: number
  rewardStatus: AdminInviteRewardStatus
  rewardSource: string
  rewardType?: 'cash' | 'coupon' | (string & {})
  ruleId?: string | null
  couponId?: string | null
  orderId?: string | null
  orderNo?: string | null
  settledAt?: string | null
  reviewStatus?: string | null
  lifecycleStatus?: string | null
  riskStatus?: string | null
  riskReasons?: string[]
  createdAt: string
  updatedAt: string
  inviter?: AdminShareInviteAccount | null
  invited?: AdminShareInviteAccount | null
  walletTransaction?: AdminWalletTransactionRecord | Record<string, unknown> | null
}

export interface AdminInviteRewardListQuery {
  status?: string
  source?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminInviteRewardListPayload {
  rewards: AdminInviteRewardRecord[]
  pagination: PaginationPayload
}

export interface UpdateAdminInviteRewardStatusParams {
  rewardId: string
  status: 'pending' | 'approved' | 'granted' | 'revoked' | 'frozen'
  reason: string
}

export interface UpdateAdminInviteRewardStatusResult extends AdminInviteRewardRecord {
  previousStatus: string
}

export type AdminInviteRewardRuleTriggerEvent = 'register' | 'first_order_completed' | 'hosting_rental_shared_order'

export type AdminInviteRewardRuleRewardType = 'cash' | 'coupon'

export interface AdminInviteRewardRuleRecord {
  id: string
  name: string
  triggerEvent: AdminInviteRewardRuleTriggerEvent
  rewardType: AdminInviteRewardRuleRewardType
  rewardAmount: number
  rewardMode?: 'fixed' | 'order_rate'
  orderRateBps?: number | null
  couponId?: string | null
  startsAt?: string | null
  endsAt?: string | null
  audienceType?: string | null
  channelParams?: Record<string, unknown>
  campaignStatus?: string
  active: boolean
  limitPerInviter?: number | null
  sort: number
  createdAt: string
  updatedAt: string
}

export interface AdminInviteRewardRuleListPayload {
  rules: AdminInviteRewardRuleRecord[]
}

export interface CreateAdminInviteRewardRuleParams {
  id: string
  name: string
  triggerEvent: AdminInviteRewardRuleTriggerEvent
  rewardType: AdminInviteRewardRuleRewardType
  rewardAmount: number
  rewardMode?: 'fixed' | 'order_rate'
  orderRateBps?: number | null
  couponId?: string | null
  startsAt?: string | null
  endsAt?: string | null
  audienceType?: string
  channelParams?: Record<string, unknown>
  active?: boolean
  limitPerInviter?: number | null
  sort?: number
  reason: string
}

export interface UpdateAdminInviteRewardRuleParams {
  name?: string
  triggerEvent?: AdminInviteRewardRuleTriggerEvent
  rewardType?: AdminInviteRewardRuleRewardType
  rewardAmount?: number
  rewardMode?: 'fixed' | 'order_rate'
  orderRateBps?: number | null
  couponId?: string | null
  startsAt?: string | null
  endsAt?: string | null
  audienceType?: string
  channelParams?: Record<string, unknown>
  active?: boolean
  limitPerInviter?: number | null
  sort?: number
  reason: string
}

export interface AdminMarketingShareInviteOperationLogRecord {
  id: string
  module: string
  action: string
  actorId: string
  actorPhone: string
  actorName: string
  targetType: string
  targetId: string
  reason: string
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  metadata?: Record<string, unknown> | null
  createdAt: string
}

export interface AdminMarketingShareInviteOperationLogListQuery {
  action?: string
  targetType?: string
  targetId?: string
  page?: number
  pageSize?: number
}

export interface AdminMarketingShareInviteOperationLogListPayload {
  logs: AdminMarketingShareInviteOperationLogRecord[]
  pagination: PaginationPayload
}

export interface AdminShareAchievementRecord {
  id: string
  name: string
  description: string
  icon: string
  target: number
  sort: number
  createdAt: string
  updatedAt: string
}

export interface AdminShareAchievementListPayload {
  achievements: AdminShareAchievementRecord[]
}

export interface UpdateAdminShareAchievementParams {
  name?: string
  description?: string
  icon?: string
  target?: number
  sort?: number
  reason?: string
}
