import type { UserRole } from './auth'
import type { PaginationPayload } from './shared'

export interface AdminDriverLicenseRecord {
  id: string
  licenseNo?: string | null
  frontImage?: string | null
  backImage?: string | null
  status: string
  sensitiveMasked?: boolean
  createdAt?: string
  updatedAt?: string
}

export interface AdminUserSummary {
  orderCount: number
  couponCount: number
  contactCount: number
  walletTransactionCount: number
  walletWithdrawalCount?: number
  hostingVehicleCount?: number
  crowdfundingSubscriptionCount?: number
}

export type AdminInviteRelationStatus = 'active' | 'frozen' | 'cleared'

export type AdminInviteRelationAction = 'freeze' | 'clear' | 'restore' | 'rebind'

export interface AdminUserInviteRelationPayload {
  accountId: string
  status: AdminInviteRelationStatus | (string & {})
  referredById?: string | null
  referredAt?: string | null
  remark?: string | null
  updatedAt?: string | null
  updatedById?: string | null
}

export interface AdminUserInviteReferrerPayload {
  id: string
  phone?: string | null
  nickname?: string | null
  inviteCode?: string | null
}

export interface AdminUserInvitePayload {
  relation?: AdminUserInviteRelationPayload | null
  referrer?: AdminUserInviteReferrerPayload | null
  invitedAccounts?: Array<Record<string, unknown>>
}

export interface AdminUserRecord {
  id: string
  phone: string
  nickname: string
  avatar?: string
  userType: string
  status: string
  riskLevel: AdminUserRiskLevel
  riskTags: string[]
  riskRemark?: string | null
  riskUpdatedAt?: string | null
  riskUpdatedById?: string | null
  roles?: UserRole[]
  balance: number
  member?: {
    tagName?: string | null
    startedAt?: string | null
    endsAt?: string | null
    autoRenew?: boolean
  }
  inviteCode?: string | null
  inviteRelationStatus?: AdminInviteRelationStatus | (string & {})
  referredById?: string | null
  referredAt?: string | null
  driverLicense?: AdminDriverLicenseRecord | null
  summary: AdminUserSummary
  createdAt: string
  updatedAt?: string
}

export interface AdminUserListQuery {
  keyword?: string
  userType?: string
  status?: string
  riskLevel?: AdminUserRiskLevel | string
  page?: number
  pageSize?: number
}

export interface AdminUserListPayload {
  users: AdminUserRecord[]
  pagination: PaginationPayload
}

export interface AdminUserWalletFreezeLedgerRecord {
  id: string
  freezeNo?: string
  accountId: string
  freezeType: string
  status: string
  amount: number
  remainingAmount: number
  deductedAmount?: number
  releasedAmount?: number
  reason?: string | null
  releaseReason?: string | null
  deductReason?: string | null
  relatedType?: string | null
  relatedId?: string | null
  operatedAt?: string | null
  operatedById?: string | null
  operator?: Record<string, unknown> | null
  createdAt?: string
  updatedAt?: string
}

export interface AdminUserDetailPayload extends AdminUserRecord {
  contacts?: Array<Record<string, unknown>>
  recentOrders?: Array<Record<string, unknown>>
  wallet?: {
    balance: number
    frozenAmount: number
    manualFrozenAmount?: number
    availableBalance?: number
    totalIncome: number
    totalExpense: number
  }
  walletFreezeLedgers?: AdminUserWalletFreezeLedgerRecord[]
  coupons?: Array<Record<string, unknown>>
  hostingBindings?: Array<Record<string, unknown>>
  crowdfundingSubscriptions?: Array<Record<string, unknown>>
  invite?: AdminUserInvitePayload
}

export interface ReviewAdminUserDriverLicenseParams {
  accountId: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface ReviewAdminUserDriverLicenseResult {
  accountId: string
  action: 'approve' | 'reject'
  remark?: string | null
  driverLicense: AdminDriverLicenseRecord | null
}

export interface UpdateAdminUserStatusParams {
  accountId: string
  status: 'active' | 'disabled' | 'frozen'
  reason?: string
}

export interface UpdateAdminUserStatusResult {
  id: string
  phone?: string
  userType?: string
  status: string
  reason?: string | null
  updatedAt?: string
}

export type AdminUserRiskLevel = 'normal' | 'watch' | 'restricted' | 'blocked'

export interface UpdateAdminUserRiskParams {
  accountId: string
  riskLevel: AdminUserRiskLevel
  riskTags?: string[]
  riskRemark?: string | null
  reason: string
  secondConfirmText?: string
}

export interface UpdateAdminUserRiskResult {
  id: string
  phone?: string
  userType?: string
  riskLevel: AdminUserRiskLevel
  riskTags: string[]
  riskRemark?: string | null
  riskUpdatedAt?: string | null
  riskUpdatedById?: string | null
  reason?: string | null
  updatedAt?: string
}

export interface UpdateAdminUserInviteRelationParams {
  accountId: string
  action: AdminInviteRelationAction
  referrerAccountId?: string | null
  inviteCode?: string | null
  reason: string
}

export interface UpdateAdminUserInviteRelationResult {
  accountId: string
  status: AdminInviteRelationStatus | (string & {})
  referredById?: string | null
  referredAt?: string | null
  remark?: string | null
  updatedById?: string | null
  reason?: string | null
  updatedAt?: string | null
}

export interface CreateAdminUserWalletFreezeParams {
  accountId: string
  amount: number
  freezeType: string
  relatedType?: string
  relatedId?: string
  reason: string
}

export interface AdminUserWalletFreezeActionParams {
  accountId: string
  freezeId: string
  reason: string
}

export interface AdminUserWalletFreezeActionResult extends AdminUserWalletFreezeLedgerRecord {
  walletTransaction?: Record<string, unknown>
}

export interface AdminUserExportRow {
  id: string
  phone: string
  nickname: string
  userType: string
  status: string
  riskLevel: AdminUserRiskLevel
  riskTagsText: string
  riskRemark?: string | null
  balance: number
  memberTagName?: string | null
  memberEndsAt?: string | null
  inviteCode?: string | null
  driverLicenseStatus: string
  orderCount: number
  couponCount: number
  contactCount: number
  walletTransactionCount: number
  walletWithdrawalCount: number
  hostingVehicleCount: number
  crowdfundingSubscriptionCount: number
  createdAt: string
  updatedAt?: string
}

export interface AdminUserExportPayload {
  exportBatchNo: string
  generatedAt: string
  summary: {
    total: number
    statuses: Record<string, number>
    riskLevels: Record<string, number>
  }
  rows: AdminUserExportRow[]
  csvText: string
}
