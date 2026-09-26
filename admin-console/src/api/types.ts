export interface ApiResponse<T> {
  code: number
  message: string
  data: T
}

export interface UserRole {
  id: number
  code: string
  name: string
  type: 'customer' | 'admin'
}

export interface UserProfile {
  id: string
  nickname: string
  avatar: string
  phone: string
  gender: number
  realName?: string | null
  idCard?: string | null
  driverLicenseNo?: string | null
  driverLicenseFront?: string | null
  driverLicenseBack?: string | null
  roles: UserRole[]
  permissions: string[]
}

export interface LoginPayload {
  token: string
  refreshToken: string
  user: UserProfile
  isNewUser?: boolean
}

export interface LoginParams {
  phone: string
  password: string
}

export interface CityItem {
  id: string
  name: string
  storeCount: number
}

export interface StoreItem {
  id: string
  cityId: string
  cityName: string
  storeType?: 'direct' | 'agency' | 'partner' | (string & {})
  name: string
  address: string
  phone: string
  latitude: number
  longitude: number
  businessHours: string
  vehicleCount: number
  rating: number
  images?: string[]
  facilities?: string[]
  services?: string[]
}

export interface AdminStoreSummary {
  vehicleCount: number
  pickupOrderCount: number
  returnOrderCount: number
  hostingApplicationCount: number
  selfUseRequestCount: number
}

export type AdminStoreStatus = 'active' | 'disabled'

export interface AdminStoreServiceArea {
  radiusKm: number
  description?: string
}

export interface AdminStoreAuditLog {
  id: string
  action: string
  operatorId?: string
  reason?: string
  before?: unknown
  after?: unknown
  createdAt: string
}

export interface AdminStoreServiceCapability {
  code: string
  name: string
  enabled: boolean
  description?: string
}

export interface AdminStoreServiceFeeRule {
  code: string
  name: string
  amount: number
  unit: string
  enabled: boolean
  description?: string
}

export interface AdminStoreCrossStoreReturnRules {
  enabled: boolean
  pricingMode: string
  baseFee: number
  perKmFee: number
  freeDistanceKm: number
  description?: string
}

export interface AdminStoreNotificationReceiver {
  accountId?: string
  name: string
  phone: string
  role: string
  channels: string[]
}

export interface AdminStoreDefaultAssignee {
  taskType: string
  assigneeId: string
  assigneeName: string
  assigneePhone: string
}

export interface AdminStoreContactOption {
  id: string
  nickname: string
  phone: string
  roleCode?: string
  roleName?: string
}

export interface AdminStoreConfigurationOptionsPayload {
  storeFee: SystemStoreFeeSettings
  notificationAccounts: AdminStoreContactOption[]
  assignees: AdminStoreContactOption[]
  channelOptions: Array<{
    code: string
    name: string
  }>
  taskTypeOptions: Array<{
    code: string
    name: string
  }>
}

export interface AdminStoreRecord extends StoreItem {
  status: AdminStoreStatus
  openingDate: string
  description: string
  reviewCount: number
  serviceArea: AdminStoreServiceArea
  serviceCapabilities: AdminStoreServiceCapability[]
  serviceFeeRules: AdminStoreServiceFeeRule[]
  crossStoreReturnRules: AdminStoreCrossStoreReturnRules
  notificationReceivers: AdminStoreNotificationReceiver[]
  defaultAssignees: AdminStoreDefaultAssignee[]
  auditLogs: AdminStoreAuditLog[]
  summary: AdminStoreSummary
  createdAt: string
  updatedAt: string
}

export interface AdminStoreListQuery {
  cityId?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminStoreListPayload {
  stores: AdminStoreRecord[]
  pagination: PaginationPayload
}

export interface AdminStoreDetailPayload extends AdminStoreRecord {}

export interface CreateAdminCityParams {
  id?: string
  name: string
}

export interface UpdateAdminCityParams {
  id: string
  name: string
}

export interface DeleteAdminCityPayload {
  id: string
  deleted: boolean
}

export interface CreateAdminStoreParams extends Omit<UpdateAdminStoreConfigurationParams, 'storeId'> {
  id?: string
  cityId: string
  storeType?: 'direct' | 'agency' | 'partner' | (string & {})
  name: string
  address: string
  phone: string
  latitude: number
  longitude: number
  businessHours: string
  openingDate?: string | null
  description?: string | null
  facilities?: string[]
  services?: string[]
  images?: string[]
  serviceArea?: AdminStoreServiceArea
  reason?: string
}

export interface LocationGeocodePayload {
  status: number
  message?: string
  result?: unknown
}

export interface UpdateAdminStoreProfileParams {
  storeId: string
  cityId?: string
  storeType?: 'direct' | 'agency' | 'partner' | (string & {})
  name?: string
  address?: string
  phone?: string
  latitude?: number
  longitude?: number
  businessHours?: string
  openingDate?: string | null
  description?: string | null
  facilities?: string[]
  services?: string[]
  images?: string[]
  serviceArea?: AdminStoreServiceArea
  reason?: string
}

export interface UpdateAdminStoreConfigurationParams {
  storeId: string
  serviceCapabilities?: AdminStoreServiceCapability[]
  notificationReceivers?: AdminStoreNotificationReceiver[]
  defaultAssignees?: AdminStoreDefaultAssignee[]
}

export interface UpdateAdminStoreStatusParams {
  storeId: string
  status: AdminStoreStatus
  reason: string
}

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

export interface HostingSelfUseOrderSummary {
  applicationNo: string
  serviceFee: number
  insuranceFee: number
  crossCityFee: number
}

export interface TransferProofRecord {
  id: string
  paymentId?: string | null
  orderNo: string
  imageUrls: string[]
  remark?: string | null
  reviewStatus?: string | null
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  createdAt: string
}

export interface OrderRecord {
  id: string
  orderNo: string
  status: OrderStatusItem | string
  statusText?: string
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
  couponId?: string
  remarks?: string
  rentalFee?: number
  insuranceFee?: number
  serviceFee?: number
  depositAmount?: number
  totalAmount: number
  actualAmount: number
  contactName?: string
  contactPhone?: string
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
  transferProofSubmitted?: boolean
  transferProofCount?: number
  latestTransferProofSubmittedAt?: string | null
  latestTransferProofReviewStatus?: string | null
  latestTransferProofReviewedAt?: string | null
  latestTransferProofReviewRemark?: string | null
  transferProofs?: TransferProofRecord[]
  hostingSelfUseRequest?: HostingSelfUseOrderSummary | null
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

export interface AssignOrderFulfillmentParams {
  orderIdOrOrderNo: string
  vehicleId: string
  assigneeId: string
  dueAt?: string
  reason?: string
}

export interface AssignOrderFulfillmentResult {
  id: string
  orderNo: string
  status: string
  vehicleId: string
  vehicleName: string
  licensePlate?: string | null
  assigneeId: string
  assigneeName?: string | null
  assigneePhone?: string | null
  fulfillmentTaskId: string
  fulfillmentTaskNo: string
  fulfillmentTaskCreated?: boolean
  dueAt: string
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

export type WalletWithdrawalStatus = 'pending' | 'approved' | 'rejected'
export type WalletWithdrawalAccountType = 'wechat' | 'alipay' | 'bank'

export interface WalletWithdrawalApplicant {
  id: string
  nickname: string
  phone: string
}

export interface WalletWithdrawalRecord {
  id: string
  withdrawalNo: string
  accountId: string
  amount: number
  accountType: WalletWithdrawalAccountType
  accountInfo: string
  status: WalletWithdrawalStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  createdAt: string
  applicant?: WalletWithdrawalApplicant | null
}

export interface WalletWithdrawalListQuery {
  status?: WalletWithdrawalStatus
  page?: number
  pageSize?: number
}

export interface WalletWithdrawalListPayload {
  withdrawals: WalletWithdrawalRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface ReviewWalletWithdrawalParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
  secondConfirmText: string
}

export interface ReviewWalletWithdrawalResult {
  id: string
  withdrawalNo: string
  action: 'approve' | 'reject'
  status: WalletWithdrawalStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  restoredAmount: number
}

export interface PaginationPayload {
  current: number
  pageSize: number
  total: number
  pages: number
}

export type EnterpriseBookingStatus = 'pending' | 'reviewing' | 'approved' | 'rejected' | 'converted' | 'cancelled'

export type EnterpriseBookingScenario = 'enterprise_rental' | 'team_building' | 'event_support' | 'long_term_contract'

export type EnterpriseBookingReadinessStatus = 'not_required' | 'pending' | 'ready' | 'blocked'

export type EnterpriseBookingSettlementMethod = 'offline_bank_transfer' | 'platform_balance' | 'monthly_settlement'

export interface EnterpriseBookingReadinessItem {
  code: 'contract' | 'invoice' | 'credit' | 'settlement'
  label: string
  required: boolean
  status: EnterpriseBookingReadinessStatus
  statusText: string
}

export interface EnterpriseBookingReadinessSummary {
  items: EnterpriseBookingReadinessItem[]
  requiredTotal: number
  readyTotal: number
  blockedTotal: number
  allRequiredReady: boolean
}

export interface EnterpriseBookingRecord {
  id: string
  requestNo: string
  accountId: string
  companyName: string
  contactName: string
  contactPhone: string
  contactEmail: string
  businessScenario: EnterpriseBookingScenario
  vehicleCount: number
  attendeeCount: number
  startTime: string
  endTime: string
  pickupCity: string
  pickupStoreId: string
  pickupStoreName: string
  returnStoreId: string
  returnStoreName: string
  itinerary: string
  budgetAmount: number | null
  contractRequired: boolean
  invoiceRequired: boolean
  creditRequired: boolean
  settlementMethod: EnterpriseBookingSettlementMethod
  contractStatus: EnterpriseBookingReadinessStatus
  invoiceStatus: EnterpriseBookingReadinessStatus
  creditStatus: EnterpriseBookingReadinessStatus
  settlementStatus: EnterpriseBookingReadinessStatus
  readinessSummary: EnterpriseBookingReadinessSummary
  status: EnterpriseBookingStatus
  statusText: string
  riskNotes: string
  reviewRemark: string
  reviewedAt: string | null
  reviewedById: string | null
  approvedAt: string | null
  rejectedAt: string | null
  metadata?: unknown
  createdAt: string
  updatedAt: string
}

export interface EnterpriseBookingListSummary {
  total: number
  pendingCount: number
  reviewingCount: number
  approvedCount: number
  convertedCount: number
  blockedReadinessCount: number
  budgetAmount: number
}

export interface EnterpriseBookingListPayload {
  requests: EnterpriseBookingRecord[]
  summary: EnterpriseBookingListSummary
  pagination: PaginationPayload
}

export interface EnterpriseBookingListQuery {
  status?: string
  businessScenario?: string
  settlementStatus?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CreateEnterpriseBookingParams {
  accountId?: string
  companyName: string
  contactName: string
  contactPhone: string
  contactEmail?: string
  businessScenario: EnterpriseBookingScenario
  vehicleCount: number
  attendeeCount: number
  startTime: string
  endTime: string
  pickupCity?: string
  pickupStoreId?: string
  returnStoreId?: string
  itinerary?: string
  budgetAmount?: number
  contractRequired?: boolean
  invoiceRequired?: boolean
  creditRequired?: boolean
  settlementMethod?: EnterpriseBookingSettlementMethod
  riskNotes?: string
}

export interface UpdateEnterpriseBookingParams {
  id: string
  status?: EnterpriseBookingStatus
  contractStatus?: EnterpriseBookingReadinessStatus
  invoiceStatus?: EnterpriseBookingReadinessStatus
  creditStatus?: EnterpriseBookingReadinessStatus
  settlementStatus?: EnterpriseBookingReadinessStatus
  riskNotes?: string | null
  reviewRemark?: string | null
}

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

export interface AdminVehicleRecord {
  businessForms?: string[]
  id: string
  storeId: string
  name: string
  brand: string
  model: string
  vehicleType: string
  status: string
  rentalBasePriceCents: number
  seats: number
  beds: number
  transmission: string
  fuelType: string
  description?: string
  image?: string
  images?: unknown[]
  features?: unknown[]
  tags?: unknown[]
  licensePlate?: string | null
  vin?: string | null
  sourceType?: 'self_operated' | 'hosting' | 'agency' | 'partner' | (string & {}) | null
  operationCertificateNo?: string | null
  insuranceStatus?: string | null
  insuranceExpireAt?: string | null
  inspectionExpireAt?: string | null
  nextMaintenanceAt?: string | null
  assetOwner?: string | null
  adminNotes?: string | null
  telematicsProvider?: string | null
  telematicsDeviceId?: string | null
  telematicsBindingStatus?: string | null
  telematicsActivatedAt?: string | null
  telematicsLastEventAt?: string | null
  rating?: number
  reviewCount?: number
  store: {
    id: string
    cityId: string
    cityName?: string
    name: string
    address?: string
    phone?: string
    businessHours?: string
  }
  summary: {
    activeLockCount: number
    orderCount: number
    hostingBindingCount: number
    latestMileage?: number | null
    latestMileageAt?: string | null
    latestOperationAt?: string | null
    riskAlerts: AdminVehicleProfileRiskAlert[]
    telematicsReadiness: AdminVehicleTelematicsReadiness
  }
  hostingBindings?: Array<Record<string, unknown>>
  lockCalendar?: AdminVehicleLockRecord[]
  operationRecords?: AdminVehicleOperationRecord[]
  transferRecords?: AdminVehicleTransferRecord[]
  recentOrders?: Array<Record<string, unknown>>
  createdAt: string
  updatedAt?: string
}

export type AdminResourceSupplierType = 'direct' | 'agency' | 'partner' | 'other' | (string & {})

export interface AdminVehicleTransferRecord {
  id: string
  vehicleId?: string
  fromStoreId: string
  toStoreId: string
  fromStoreName?: string | null
  toStoreName?: string | null
  statusAfterTransfer?: string | null
  reason: string
  scheduledAt?: string | null
  transferredAt?: string
  createdById?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface AdminVehicleLockRecord {
  id: string
  vehicleId?: string
  accountId?: string
  accountName?: string
  accountPhone?: string
  orderNo?: string | null
  startDate: string
  endDate: string
  expiresAt?: string
  releasedAt?: string | null
  lockType: string
  reason?: string | null
  createdById?: string | null
  createdAt?: string | null
  updatedAt?: string | null
}

export interface AdminVehicleOperationRecord {
  id: string
  vehicleId?: string
  recordType: string
  title: string
  status: string
  occurredAt?: string
  cost: number
  mileage?: number | null
  handlerName?: string | null
  description?: string | null
  attachments: string[]
  createdById?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface AdminVehicleListQuery {
  businessForm?: string
  keyword?: string
  cityId?: string
  storeId?: string
  status?: string
  page?: number
  pageSize?: number
}

export interface AdminVehicleListPayload {
  vehicles: AdminVehicleRecord[]
  pagination: PaginationPayload
}

export interface AdminVehicleProfileRiskAlert {
  level: 'warning' | 'info' | (string & {})
  code: string
  message: string
  metric: string
  value?: number | string | null
  threshold?: number | string | null
}

export interface AdminVehicleTelematicsReadiness {
  provider?: string | null
  deviceId?: string | null
  bindingStatus: string
  activatedAt?: string | null
  lastEventAt?: string | null
  ready: boolean
  missing: Array<{
    code: string
    message: string
    metric: string
  }>
}

export interface AdminVehicleInventoryCalendarQuery {
  startDate: string
  endDate: string
  cityId?: string
  storeId?: string
}

export interface AdminVehicleInventoryCalendarSummary {
  vehicleCount: number
  dayCount: number
  totalVehicleDays: number
  availableDays: number
  occupiedDays: number
  inTransitDays?: number
  maintenanceDays: number
  lockedDays: number
  offlineDays: number
  inUseDays?: number
  utilizationRate: number
  utilizationBreakdown: AdminVehicleInventoryCalendarBreakdownItem[]
  transferFlowSummary: AdminVehicleInventoryCalendarTransferFlowSummary
  storeBreakdown: AdminVehicleInventoryCalendarStoreBreakdownItem[]
  storeRiskAlerts: AdminVehicleInventoryCalendarStoreRiskAlert[]
  vehicleUtilization: AdminVehicleInventoryCalendarVehicleUtilizationItem[]
}

export interface AdminVehicleInventoryCalendarBreakdownItem {
  status: string
  label: string
  days: number
  percentage: number
}

export interface AdminVehicleInventoryCalendarTransferFlowStatusItem {
  status: string
  label: string
  count: number
  percentage: number
}

export interface AdminVehicleInventoryCalendarTransferFlowRouteRecord {
  routeKey: string
  fromStoreId: string
  fromStoreName: string
  toStoreId: string
  toStoreName: string
  routeLabel: string
  transferCount: number
  vehicleCount: number
  inTransitVehicleDays: number
  plannedTransferCount: number
  missingScheduleCount: number
  sameDayCompletedCount: number
  earlyCompletedCount: number
  extendedTransferCount: number
  latestScheduledAt?: string | null
  latestTransferredAt?: string | null
  statusAfterTransferCounts: Record<string, number>
  reasons: string[]
  statusBreakdown: AdminVehicleInventoryCalendarTransferFlowStatusItem[]
}

export interface AdminVehicleInventoryCalendarTransferFlowSummary {
  transferCount: number
  vehicleCount: number
  routeCount: number
  inTransitVehicleDays: number
  plannedTransferCount: number
  missingScheduleCount: number
  sameDayCompletedCount: number
  earlyCompletedCount: number
  extendedTransferCount: number
  statusBreakdown: AdminVehicleInventoryCalendarTransferFlowStatusItem[]
  routeRecords: AdminVehicleInventoryCalendarTransferFlowRouteRecord[]
}

export interface AdminVehicleInventoryCalendarStoreBreakdownItem {
  storeId: string
  storeName: string
  cityId: string
  cityName?: string
  vehicleCount: number
  dayCount: number
  totalVehicleDays: number
  availableDays: number
  occupiedDays: number
  inTransitDays?: number
  maintenanceDays: number
  lockedDays: number
  offlineDays: number
  inUseDays?: number
  utilizationRate: number
  utilizationBreakdown: AdminVehicleInventoryCalendarBreakdownItem[]
}

export interface AdminVehicleInventoryCalendarStoreRiskAlert {
  storeId: string
  storeName: string
  level: string
  code: string
  message: string
  metric: string
  value: number
  threshold: number
}

export interface AdminVehicleInventoryCalendarVehicleUtilizationItem {
  vehicleId: string
  vehicleName: string
  licensePlate?: string | null
  storeId: string
  storeName: string
  cityId: string
  cityName?: string
  sourceType?: string | null
  totalVehicleDays: number
  availableDays: number
  occupiedDays: number
  inTransitDays?: number
  maintenanceDays: number
  lockedDays: number
  offlineDays: number
  inUseDays?: number
  nonOrderBlockedDays: number
  utilizationRate: number
  availableRate: number
  nonOrderBlockedRate: number
}

export interface AdminVehicleInventoryCalendarDay {
  date: string
  total: number
  available: number
  occupied: number
  inTransit?: number
  maintenance: number
  locked: number
  offline: number
  inUse?: number
}

export interface AdminVehicleInventoryCalendarVehicleDay {
  date: string
  status: string
  source: string
  orderNos: string[]
  orderStatuses: string[]
  lockIds: string[]
  lockTypes: string[]
  transferIds: string[]
  transferRouteLabels: string[]
  reasons: string[]
}

export interface AdminVehicleInventoryCalendarVehicle {
  id: string
  name: string
  licensePlate?: string | null
  status: string
  sourceType?: string | null
  storeId: string
  storeName: string
  cityId: string
  cityName?: string
  rentalBasePriceCents: number
  days: AdminVehicleInventoryCalendarVehicleDay[]
}

export interface AdminVehicleInventoryCalendarPayload {
  startDate: string
  endDate: string
  summary: AdminVehicleInventoryCalendarSummary
  days: AdminVehicleInventoryCalendarDay[]
  vehicles: AdminVehicleInventoryCalendarVehicle[]
}

export interface AdminUploadAssetPayload {
  url: string
  publicPath?: string
}

export interface UpdateAdminVehicleStatusParams {
  vehicleId: string
  status: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning' | 'retired'
  reason?: string
}

export interface UpdateAdminVehicleStatusResult {
  id: string
  status: string
  reason?: string | null
  updatedAt?: string
}

export interface UpdateAdminVehicleProfileParams {
  businessForms?: string[]
  vehicleId: string
  storeId?: string
  name?: string
  brand?: string
  model?: string
  vehicleType?: string
  rentalBasePriceCents?: number
  seats?: number
  beds?: number
  transmission?: string
  fuelType?: string
  description?: string
  image?: string
  images?: string[]
  features?: string[]
  tags?: string[]
  licensePlate?: string
  vin?: string
  sourceType?: 'self_operated' | 'hosting' | 'agency' | 'partner' | (string & {})
  operationCertificateNo?: string
  insuranceStatus?: string
  insuranceExpireAt?: string
  inspectionExpireAt?: string
  nextMaintenanceAt?: string
  assetOwner?: string
  adminNotes?: string
  telematicsProvider?: string
  telematicsDeviceId?: string
  telematicsBindingStatus?: 'unbound' | 'pending' | 'bound' | 'suspended' | (string & {})
  telematicsActivatedAt?: string
  telematicsLastEventAt?: string
  reason?: string
}

export interface CreateAdminVehicleLockParams {
  vehicleId: string
  lockType: 'manual_unavailable' | 'maintenance' | 'reserved' | string
  startDate: string
  endDate: string
  reason: string
}

export interface ReleaseAdminVehicleLockParams {
  vehicleId: string
  lockId: string
  reason: string
}

export interface CreateAdminVehicleOperationRecordParams {
  vehicleId: string
  recordType: 'maintenance' | 'cleaning' | 'accident' | 'inspection' | string
  title: string
  status?: string
  occurredAt?: string
  cost?: number
  mileage?: number
  handlerName?: string
  description?: string
  attachments?: string[]
}

export interface TransferAdminVehicleParams {
  vehicleId: string
  toStoreId: string
  scheduledAt?: string
  statusAfterTransfer?: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning' | string
  reason: string
}

export interface RetireAdminVehicleParams {
  vehicleId: string
  retireType: 'retired' | 'offline' | string
  occurredAt?: string
  reason: string
  description?: string
  attachments?: string[]
}

export interface RetireAdminVehicleResult {
  vehicle: AdminVehicleRecord
  operationRecord: AdminVehicleOperationRecord
}

export interface CreateAdminVehicleParams extends Omit<UpdateAdminVehicleProfileParams, 'vehicleId' | 'rentalBasePriceCents'> {
  name: string
  brand: string
  model: string
  vehicleType: string
  rentalBasePriceCents: number
  brandModelProfileId?: string
  storeId: string
  licensePlate: string
  vin: string
  status?: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning' | string
  reason: string
}

export interface AdminAftersaleOrderSummary {
  id: string
  orderNo: string
  status: string
  pickupTime?: string
  returnTime?: string
  actualAmount?: number
}

export interface AdminRenewalRecord {
  id: string
  extensionNo: string
  orderId: string
  orderNo: string
  requestedDays: number
  originalReturnTime: string
  newReturnTime: string
  dailyPrice: number
  totalAmount: number
  status: string
  customer: Record<string, unknown>
  vehicle: Record<string, unknown>
  pickupStore?: Record<string, unknown>
  returnStore?: Record<string, unknown>
  order?: AdminAftersaleOrderSummary
  createdAt: string
  updatedAt?: string
}

export interface AdminRenewalListPayload {
  renewals: AdminRenewalRecord[]
  pagination: PaginationPayload
}

export interface AdminRenewalListQuery {
  status?: string
  page?: number
  pageSize?: number
}

export interface ReviewAdminRenewalParams {
  renewalId: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface AdminIncidentHandlingTemplate {
  code: string
  label: string
  taskType: string
  vehicleStatus?: string | null
  remark?: string | null
  operationRecord?: Partial<AdminIncidentOperationRecord> | null
}

export interface AdminIncidentResolutionSummary {
  total: number
  statusCounts: Record<string, number>
  claimStatusCounts: Record<string, number>
  claimAmount: number
  approvedClaimAmount: number
  compensationAmount: number
  deductGuaranteeAmount: number
}

export interface AdminIncidentExpenseSummary {
  total: number
  statusCounts: Record<string, number>
  amount: number
  approvedAmount: number
  taxAmount: number
}

export interface AdminIncidentVendorSettlementSummary {
  total: number
  statusCounts: Record<string, number>
  payableAmount: number
  paidAmount: number
  taxAmount: number
}

export interface AdminIncidentRecord {
  id: string
  reportNo: string
  orderId: string
  orderNo: string
  reportType: string
  description: string
  imageUrls: unknown[]
  contactPhone: string
  location?: {
    address?: string
    latitude?: number | null
    longitude?: number | null
  }
  status: string
  customer: Record<string, unknown>
  vehicle: Record<string, unknown>
  pickupStore?: Record<string, unknown>
  returnStore?: Record<string, unknown>
  order?: AdminAftersaleOrderSummary
  followUpTask?: Record<string, unknown> | null
  operationRecord?: AdminIncidentOperationRecord | null
  handlingTemplates?: AdminIncidentHandlingTemplate[]
  resolutionSummary?: AdminIncidentResolutionSummary
  expenseSummary?: AdminIncidentExpenseSummary
  vendorSettlementSummary?: AdminIncidentVendorSettlementSummary
  createdAt: string
  updatedAt?: string
}

export type AdminIncidentReportType =
  | 'accident'
  | 'breakdown'
  | 'rescue'
  | 'violation'
  | 'dispute'
  | (string & {})

export interface CreateAdminIncidentReportParams {
  orderIdOrOrderNo: string
  reportType: AdminIncidentReportType | string
  description: string
  images?: string[]
  contactPhone?: string
  location?: {
    address?: string
    latitude?: number
    longitude?: number
  }
  status?: 'reported' | 'processing' | string
}

export type AdminIncidentResolutionResponsibility =
  | 'customer'
  | 'platform'
  | 'vehicle_owner'
  | 'third_party'
  | 'shared'
  | 'unknown'
  | (string & {})

export type AdminIncidentResolutionClaimStatus =
  | 'not_required'
  | 'pending'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'settled'
  | (string & {})

export type AdminIncidentResolutionCompensationType =
  | 'none'
  | 'refund'
  | 'coupon'
  | 'wallet_credit'
  | 'offline'
  | (string & {})

export type AdminIncidentResolutionStatus = 'draft' | 'confirmed' | 'settled' | 'cancelled' | (string & {})

export interface AdminIncidentResolutionRecord {
  id: string
  resolutionNo: string
  incidentId: string
  reportNo: string
  orderId: string
  orderNo: string
  accountId: string
  responsibility: AdminIncidentResolutionResponsibility
  claimStatus: AdminIncidentResolutionClaimStatus
  claimAmount: number
  approvedClaimAmount: number
  compensationType: AdminIncidentResolutionCompensationType
  compensationAmount: number
  deductGuaranteeAmount: number
  resolution: string
  negotiationSummary?: string | null
  attachments: string[]
  channelCallback?: AdminChannelCallbackStatus | null
  status: AdminIncidentResolutionStatus
  settledAt?: string | null
  operatedAt?: string | null
  operatedById?: string | null
  incident?: Record<string, unknown>
  customer?: Record<string, unknown>
  operator?: Record<string, unknown> | null
  order?: AdminAftersaleOrderSummary
  vehicle?: Record<string, unknown>
  pickupStore?: Record<string, unknown>
  returnStore?: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminIncidentResolutionListPayload {
  resolutions: AdminIncidentResolutionRecord[]
  pagination: PaginationPayload
}

export interface AdminIncidentResolutionListQuery {
  incidentId?: string
  status?: string
  responsibility?: string
  claimStatus?: string
  orderNo?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface CreateAdminIncidentResolutionParams {
  incidentId: string
  responsibility?: AdminIncidentResolutionResponsibility | string
  claimStatus?: AdminIncidentResolutionClaimStatus | string
  claimAmount?: number
  approvedClaimAmount?: number
  compensationType?: AdminIncidentResolutionCompensationType | string
  compensationAmount?: number
  deductGuaranteeAmount?: number
  resolution: string
  negotiationSummary?: string
  attachments?: string[]
  status?: 'draft' | 'confirmed' | string
}

export interface UpdateAdminIncidentResolutionStatusParams {
  resolutionId: string
  status: 'confirmed' | 'settled' | 'cancelled' | string
  remark?: string
}

export interface SubmitAdminIncidentResolutionClaimCallbackParams {
  resolutionId: string
  channel: string
  channelTransactionNo: string
  providerClaimNo?: string
  claimStatus: 'submitted' | 'approved' | 'rejected' | 'settled' | string
  approvedClaimAmount: number
  remark?: string
  timestamp?: string
  nonce?: string
  signature?: string
  callbackPayload?: Record<string, unknown>
}

export interface AdminProductionChannelSignatureFields {
  timestamp: string
  nonce: string
  signature: string
}

export type SubmitAdminIncidentProductionResolutionClaimCallbackParams = Omit<
  SubmitAdminIncidentResolutionClaimCallbackParams,
  keyof AdminProductionChannelSignatureFields
> & AdminProductionChannelSignatureFields

export type AdminIncidentExpenseType =
  | 'repair_invoice'
  | 'repair_quote'
  | 'cleaning_invoice'
  | 'inspection_report'
  | 'other'
  | (string & {})

export type AdminIncidentExpenseStatus = 'pending' | 'approved' | 'rejected' | (string & {})
export type AdminIncidentExpenseTaxValidationStatus = 'unchecked' | 'valid' | 'invalid' | 'not_applicable' | (string & {})

export interface AdminIncidentExpenseRecord {
  id: string
  expenseNo: string
  incidentId: string
  reportNo: string
  orderId: string
  orderNo: string
  accountId: string
  operationRecordId?: string | null
  expenseType: AdminIncidentExpenseType
  vendorName: string
  invoiceNo?: string | null
  amount: number
  taxAmount: number
  description?: string | null
  attachments: string[]
  status: AdminIncidentExpenseStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  taxValidationStatus: AdminIncidentExpenseTaxValidationStatus
  taxValidationRemark?: string | null
  taxValidationAttachments: string[]
  taxValidatedAt?: string | null
  taxValidatedById?: string | null
  incident?: Record<string, unknown>
  operationRecord?: AdminIncidentOperationRecord | null
  customer?: Record<string, unknown>
  reviewer?: Record<string, unknown> | null
  order?: AdminAftersaleOrderSummary
  vehicle?: Record<string, unknown>
  pickupStore?: Record<string, unknown>
  returnStore?: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminIncidentExpenseListPayload {
  expenses: AdminIncidentExpenseRecord[]
  pagination: PaginationPayload
}

export interface AdminIncidentExpenseListQuery {
  incidentId?: string
  status?: string
  expenseType?: string
  orderNo?: string
  vendorName?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface CreateAdminIncidentExpenseParams {
  incidentId: string
  operationRecordId?: string
  expenseType: AdminIncidentExpenseType | string
  vendorName: string
  invoiceNo?: string
  amount: number
  taxAmount?: number
  description?: string
  attachments?: string[]
}

export interface ReviewAdminIncidentExpenseParams {
  expenseId: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface UpdateAdminIncidentExpenseTaxValidationParams {
  expenseId: string
  status: 'unchecked' | 'valid' | 'invalid' | 'not_applicable' | string
  remark?: string
  attachments?: string[]
}

export type AdminIncidentVendorSettlementStatus = 'pending' | 'confirmed' | 'paid' | 'cancelled' | (string & {})

export interface AdminIncidentVendorSettlementRecord {
  id: string
  settlementNo: string
  expenseId: string
  expenseNo: string
  incidentId: string
  reportNo: string
  orderId: string
  orderNo: string
  accountId: string
  operationRecordId?: string | null
  expenseType: AdminIncidentExpenseType
  vendorName: string
  invoiceNo?: string | null
  payableAmount: number
  taxAmount: number
  payeeAccountName?: string | null
  payeeAccountNo?: string | null
  payeeBankName?: string | null
  plannedPayAt?: string | null
  settlementRemark?: string | null
  attachments: string[]
  paidAmount?: number | null
  paymentMethod?: string | null
  paymentReferenceNo?: string | null
  paymentProofAttachments: string[]
  paymentRemark?: string | null
  paidAt?: string | null
  paidById?: string | null
  channelCallback?: AdminChannelCallbackStatus | null
  status: AdminIncidentVendorSettlementStatus
  settledAt?: string | null
  operatedAt?: string | null
  operatedById?: string | null
  expense?: Record<string, unknown>
  incident?: Record<string, unknown>
  operationRecord?: AdminIncidentOperationRecord | null
  customer?: Record<string, unknown>
  operator?: Record<string, unknown> | null
  order?: AdminAftersaleOrderSummary
  vehicle?: Record<string, unknown>
  pickupStore?: Record<string, unknown>
  returnStore?: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminIncidentVendorSettlementListPayload {
  settlements: AdminIncidentVendorSettlementRecord[]
  pagination: PaginationPayload
}

export interface AdminIncidentVendorSettlementListQuery {
  expenseId?: string
  incidentId?: string
  status?: string
  expenseType?: string
  orderNo?: string
  vendorName?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface CreateAdminIncidentVendorSettlementParams {
  expenseId: string
  payableAmount: number
  taxAmount?: number
  payeeAccountName?: string
  payeeAccountNo?: string
  payeeBankName?: string
  plannedPayAt?: string
  settlementRemark?: string
  attachments?: string[]
  status?: 'pending' | 'confirmed' | string
}

export interface UpdateAdminIncidentVendorSettlementStatusParams {
  settlementId: string
  status: 'confirmed' | 'paid' | 'cancelled' | string
  remark?: string
}

export interface UpdateAdminIncidentVendorSettlementPaymentProofParams {
  settlementId: string
  paidAmount: number
  paymentMethod: string
  paymentReferenceNo: string
  paymentProofAttachments?: string[]
  paymentRemark?: string
}

export interface SubmitAdminIncidentVendorSettlementPaymentCallbackParams extends UpdateAdminIncidentVendorSettlementPaymentProofParams {
  channel: string
  channelTransactionNo: string
  timestamp?: string
  nonce?: string
  signature?: string
  callbackPayload?: Record<string, unknown>
}

export type SubmitAdminIncidentProductionVendorSettlementPaymentCallbackParams = Omit<
  SubmitAdminIncidentVendorSettlementPaymentCallbackParams,
  keyof AdminProductionChannelSignatureFields
> & AdminProductionChannelSignatureFields

export interface AdminChannelCallbackStatus {
  jobId: string
  processingStatus: string
  signatureStatus: string
  retryCount?: number
  maxRetryCount?: number
  nextRetryAt?: string | null
  errorMessage?: string | null
  channel?: string | null
  channelTransactionNo?: string | null
  idempotentReplay?: boolean
}

export interface AdminIncidentReconciliationExportQuery {
  from?: string
  to?: string
  status?: string
  expenseType?: string
  orderNo?: string
  vendorName?: string
}

export interface AdminIncidentReconciliationSummary {
  expenseCount: number
  expenseAmount: number
  settlementCount: number
  payableAmount: number
  taxAmount: number
}

export interface AdminIncidentReconciliationRow {
  category: string
  recordId: string
  recordNo?: string
  expenseNo?: string
  settlementNo?: string
  orderNo?: string
  accountId?: string
  incidentId?: string
  reportNo?: string
  expenseType?: string
  vendorName?: string
  invoiceNo?: string
  status?: string
  amount: number
  payableAmount: number
  taxAmount: number
  channel?: string
  signatureStatus?: string
  processingStatus?: string
  retryCount?: number
  debitAccountCode?: string
  creditAccountCode?: string
  occurredAt?: string
  description?: string
}

export interface AdminIncidentReconciliationExportPayload {
  exportBatchNo: string
  generatedAt: string
  range: {
    from?: string | null
    to?: string | null
  }
  summary: AdminIncidentReconciliationSummary
  rows: AdminIncidentReconciliationRow[]
  csvText: string
}

export interface AdminIncidentListPayload {
  incidents: AdminIncidentRecord[]
  pagination: PaginationPayload
}

export interface AdminIncidentListQuery {
  incidentId?: string
  status?: string
  reportType?: string
  reportNo?: string
  page?: number
  pageSize?: number
}

export type AdminIncidentTaskType = 'incident_followup' | 'repair' | 'cleaning' | 'maintenance' | 'inspection'
export type AdminIncidentVehicleStatus = 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning'
export type AdminIncidentOperationRecordType = 'maintenance' | 'cleaning' | 'accident' | 'inspection'

export interface AdminIncidentOperationRecord {
  id?: string
  vehicleId?: string
  recordType: AdminIncidentOperationRecordType | string
  title: string
  status?: string
  occurredAt?: string
  cost?: number
  mileage?: number | null
  handlerName?: string | null
  description?: string | null
  attachments?: string[]
  createdById?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface UpdateAdminIncidentStatusParams {
  incidentId: string
  status: 'reported' | 'processing' | 'resolved' | 'closed' | 'rejected'
  remark?: string
  createTask?: boolean
  taskType?: AdminIncidentTaskType | string
  assigneeId?: string
  dueAt?: string
  vehicleStatus?: AdminIncidentVehicleStatus | string
  operationRecord?: AdminIncidentOperationRecord
}

export interface AdminFinancePaymentRecord {
  id: string
  paymentNo: string
  orderId: string
  orderNo: string
  paymentMethod: string
  status: string
  amount: number
  paidAt?: string | null
  customer: Record<string, unknown>
  order: Record<string, unknown>
  vehicle?: Record<string, unknown>
  proofSummary?: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminFinancePaymentListPayload {
  payments: AdminFinancePaymentRecord[]
  pagination: PaginationPayload
}

export interface AdminFinancePaymentListQuery {
  status?: string
  paymentMethod?: string
  orderNo?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface AdminFinanceRefundRecord {
  id: string
  refundNo: string
  paymentId?: string
  paymentNo: string
  orderId?: string
  orderNo: string
  accountId?: string
  amount: number
  reason: string
  status: string
  reviewRemark?: string | null
  reviewedAt?: string | null
  createdAt: string
  updatedAt?: string
  payment?: Record<string, unknown>
  order?: Record<string, unknown>
  customer?: Record<string, unknown>
  reviewer?: Record<string, unknown> | null
  walletTransaction?: Record<string, unknown> | null
}

export interface AdminFinanceRefundListPayload {
  refunds: AdminFinanceRefundRecord[]
  pagination: PaginationPayload
}

export interface AdminFinanceRefundListQuery {
  status?: string
  orderNo?: string
  paymentNo?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface CreateAdminFinanceRefundParams {
  paymentNo: string
  amount: number
  reason: string
  feeItems?: Array<{ id: string; feeType: string; name: string; amountCents: number; excludeFromCommission: boolean }>
  secondConfirmText: string
}

export interface ReviewAdminFinanceRefundParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
  secondConfirmText: string
}

export type AdminFinanceGuaranteeType = 'rental_deposit' | 'violation_deposit'
export type AdminFinanceGuaranteeAction = 'release' | 'deduct'

export interface AdminFinanceGuaranteeRecord {
  id: string
  guaranteeNo: string
  orderId: string
  orderNo: string
  accountId: string
  guaranteeType: string
  status: string
  amount: number
  frozenAmount: number
  deductedAmount: number
  releasedAmount: number
  reason: string
  operationRemark?: string | null
  operatedAt?: string | null
  operatedById?: string | null
  createdAt: string
  updatedAt?: string
  order?: Record<string, unknown>
  customer?: Record<string, unknown>
  operator?: Record<string, unknown> | null
}

export interface AdminFinanceGuaranteeListPayload {
  guarantees: AdminFinanceGuaranteeRecord[]
  pagination: PaginationPayload
}

export interface AdminFinanceGuaranteeListQuery {
  guaranteeType?: string
  status?: string
  orderNo?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface CreateAdminFinanceGuaranteeParams {
  orderNo: string
  guaranteeType: AdminFinanceGuaranteeType
  amount: number
  reason: string
  secondConfirmText: string
}

export interface ActionAdminFinanceGuaranteeParams {
  id: string
  action: AdminFinanceGuaranteeAction
  amount: number
  remark?: string
  secondConfirmText: string
}

export interface AdminFinancePaymentDetailPayload {
  payment: AdminFinancePaymentRecord
  order: Record<string, unknown>
  customer: Record<string, unknown>
  vehicle?: Record<string, unknown>
  proofs: Array<Record<string, unknown>>
  refunds: AdminFinanceRefundRecord[]
  walletTransactions: AdminWalletTransactionRecord[]
}

export interface AdminFinanceOperatingReportQuery {
  from?: string
  to?: string
  cityId?: string
  storeId?: string
}

export interface AdminFinanceOperatingReportSummary {
  storeCount: number
  orderCount: number
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
  ownerIncome: number
  platformGrossMargin: number
  grossMarginRate: number
  channelCount?: number
  totalOrderCount?: number
  cancelledOrderCount?: number
  cancellationRate?: number
  incidentCount?: number
  incidentOrderCount?: number
  incidentRate?: number
  accidentIncidentCount?: number
  accidentOrderCount?: number
  accidentRate?: number
  taxReadiness?: AdminFinanceOperatingReportTaxReadiness
}

export interface AdminFinanceOperatingReportChannelSettlementRecord {
  channel: string
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
}

export interface AdminFinanceOperatingReportTaxReadiness {
  expenseCount: number
  approvedExpenseCount: number
  expenseAmount: number
  expenseTaxAmount: number
  validTaxExpenseCount: number
  invalidTaxExpenseCount: number
  uncheckedTaxExpenseCount: number
  notApplicableTaxExpenseCount: number
  invoiceMissingCount: number
  vendorSettlementCount: number
  pendingVendorSettlementCount: number
  vendorSettlementPayableAmount: number
  vendorSettlementTaxAmount: number
  requiredTaxExpenseCount: number
  readyExpenseCount: number
  missingTaxValidationCount: number
  ready: boolean
  missingItems: string[]
}

export interface AdminFinanceOperatingReportStore {
  storeId: string
  storeName: string
  cityId: string
  cityName: string
  orderCount: number
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
  ownerIncome: number
  platformGrossMargin: number
  grossMarginRate: number
  totalOrderCount?: number
  cancelledOrderCount?: number
  cancellationRate?: number
  incidentCount?: number
  incidentOrderCount?: number
  incidentRate?: number
  accidentIncidentCount?: number
  accidentOrderCount?: number
  accidentRate?: number
  channelSettlementRecords?: AdminFinanceOperatingReportChannelSettlementRecord[]
  taxReadiness?: AdminFinanceOperatingReportTaxReadiness
}

export interface AdminFinanceOperatingReportCityRecord {
  cityId: string
  cityName: string
  storeCount: number
  orderCount: number
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
  ownerIncome: number
  platformGrossMargin: number
  grossMarginRate: number
  totalOrderCount?: number
  cancelledOrderCount?: number
  cancellationRate?: number
  incidentCount?: number
  incidentOrderCount?: number
  incidentRate?: number
  accidentIncidentCount?: number
  accidentOrderCount?: number
  accidentRate?: number
  channelSettlementRecords?: AdminFinanceOperatingReportChannelSettlementRecord[]
  taxReadiness?: AdminFinanceOperatingReportTaxReadiness
}

export interface AdminFinanceOperatingReportIncidentTypeRecord {
  reportType: string
  incidentCount: number
  incidentOrderCount: number
}

export interface AdminFinanceOperatingReportOwnerIncomeRecord {
  id: string
  orderId?: string
  orderNo: string
  vehicleId: string
  vehicleName: string
  licensePlate?: string
  storeId: string
  storeName: string
  ownerAccountId: string
  ownerPhone: string
  ownerNickname?: string | null
  bindingId?: string
  revenueSharePercent: number
  orderAmount: number
  refundAmount: number
  netAmount: number
  ownerIncome: number
  platformIncome: number
  orderStatus: string
  settleDate: string
}

export interface AdminFinanceOperatingReportPayload {
  period: {
    from: string
    to: string
  }
  filters?: {
    cityId?: string | null
    storeId?: string | null
  }
  summary: AdminFinanceOperatingReportSummary
  cityRecords: AdminFinanceOperatingReportCityRecord[]
  stores: AdminFinanceOperatingReportStore[]
  channelSettlementRecords: AdminFinanceOperatingReportChannelSettlementRecord[]
  incidentTypeRecords: AdminFinanceOperatingReportIncidentTypeRecord[]
  taxReadiness: AdminFinanceOperatingReportTaxReadiness
  ownerIncomeRecords: AdminFinanceOperatingReportOwnerIncomeRecord[]
}

export interface AdminFinanceReconciliationSummary {
  paymentCount: number
  refundCount: number
  walletTransactionCount: number
  financialPostingCount?: number
  paymentAmount: number
  refundAmount: number
  postingAmount?: number
  walletIncomeAmount?: number
  walletExpenseAmount?: number
}

export interface AdminFinanceReconciliationRow {
  category: string
  paymentNo?: string
  refundId?: string
  refundNo?: string
  orderNo?: string
  accountId?: string
  source?: string
  status?: string
  amount: number
  postingNo?: string
  postingType?: string
  direction?: string
  debitAccountCode?: string
  debitAccountName?: string
  creditAccountCode?: string
  creditAccountName?: string
  occurredAt?: string
  description?: string
  relatedType?: string | null
  relatedId?: string | null
}

export interface AdminFinanceReconciliationFile {
  id: string
  fileNo: string
  fileName: string
  contentType: string
  byteSize: number
  rowCount: number
  downloadUrl: string
  createdAt: string
}

export interface AdminFinanceReconciliationExportPayload {
  generatedAt: string
  range: {
    from?: string | null
    to?: string | null
  }
  summary: AdminFinanceReconciliationSummary
  rows: AdminFinanceReconciliationRow[]
  csvText: string
  file?: AdminFinanceReconciliationFile | null
}

export interface AdminFinanceReconciliationFileDownloadPayload {
  csvText: string
  contentType: string
  fileName: string
}

export interface AdminFinanceReconciliationExportQuery {
  from?: string
  to?: string
  status?: string
  paymentMethod?: string
  orderNo?: string
  accountId?: string
}

export interface CreateAdminFinanceChannelReconciliationDiffParams {
  provider: string
  internalFileId?: string
  internalCsv?: string
  internalFileName?: string
  channelStatementCsv: string
  channelStatementFileName?: string
}

export interface AdminFinanceChannelReconciliationDiffBatch {
  id: string
  batchNo: string
  provider: string
  status: string
  internalFileId?: string | null
  internalFileName?: string | null
  channelStatementFileName: string
  differenceCount: number
  pendingDifferenceCount?: number
  createdAt: string
}

export interface AdminFinanceChannelReconciliationDiffSummary {
  internalCount: number
  channelCount: number
  matchedCount: number
  amountMismatchCount: number
  internalMissingCount: number
  channelMissingCount: number
  duplicateChannelTransactionCount: number
  totalDifferenceCount: number
}

export interface AdminFinanceChannelReconciliationDifference {
  id: string
  type: string
  transactionId: string
  internalAmount?: number | null
  channelAmount?: number | null
  internalStatus?: string | null
  channelStatus?: string | null
  channelRowCount?: number | null
  reviewAction: string
  reviewRemark?: string | null
  reviewedById?: string | null
  reviewedAt?: string | null
  adjustmentPostingId?: string | null
  adjustmentPostingNo?: string | null
  adjustmentRemark?: string | null
  adjustedById?: string | null
  adjustedAt?: string | null
  status: string
}

export interface AdminFinanceChannelReconciliationDiffPayload {
  batch: AdminFinanceChannelReconciliationDiffBatch
  summary: AdminFinanceChannelReconciliationDiffSummary
  differences: AdminFinanceChannelReconciliationDifference[]
}

export interface ReviewAdminFinanceChannelReconciliationDifferenceParams {
  id: string
  action: 'resolve' | 'ignore'
  remark: string
}

export interface AdminFinanceChannelReconciliationDifferenceReviewPayload {
  batch: AdminFinanceChannelReconciliationDiffBatch
  difference: AdminFinanceChannelReconciliationDifference
}

export interface CreateAdminFinanceChannelReconciliationAdjustmentParams {
  id: string
  remark: string
  secondConfirmText: string
}

export interface AdminFinanceFinancialPostingRecord {
  id: string
  postingNo: string
  postingType: string
  direction: string
  status: string
  amount: number
  relatedType: string
  relatedId: string
  channel?: string | null
  channelTransactionNo?: string | null
  debitAccountCode?: string | null
  debitAccountName?: string | null
  creditAccountCode?: string | null
  creditAccountName?: string | null
  description: string
  postedAt: string
}

export interface AdminFinanceChannelReconciliationAdjustmentPayload {
  difference: AdminFinanceChannelReconciliationDifference
  posting: AdminFinanceFinancialPostingRecord
}

export interface AdminWalletTransactionRecord {
  id: string
  accountId: string
  type: string
  source: string
  status: string
  amount: number
  balanceAfter: number
  description: string
  relatedType?: string | null
  relatedId?: string | null
  account: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminWalletTransactionListPayload {
  transactions: AdminWalletTransactionRecord[]
  pagination: PaginationPayload
}

export interface AdminWalletTransactionListQuery {
  type?: string
  status?: string
  source?: string
  accountId?: string
  page?: number
  pageSize?: number
}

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

export type AdminCommunityPostType = 'GUIDE' | 'EXPERIENCE' | 'ACTIVITY' | 'QA' | (string & {})
export type AdminCommunityPostStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED' | (string & {})
export type AdminCommunityCommentStatus = 'PUBLISHED' | 'HIDDEN' | (string & {})
export type AdminCommunityReportStatus = 'pending' | 'handled' | 'rejected' | (string & {})
export type AdminCommunityReportTargetType = 'post' | 'comment' | (string & {})

export interface AdminCommunityAuthor {
  id: string
  nickname: string
  avatar: string
  phone: string
}

export interface AdminCommunityCommentRecord {
  id: string
  postId: string
  authorId: string
  author: AdminCommunityAuthor
  content: string
  status?: AdminCommunityCommentStatus
  likeCount: number
  parentId?: string | null
  reviewedAt?: string | null
  reviewReason?: string
  createdAt: string
}

export interface AdminCommunityCommentPostSummary {
  id: string
  title: string
  type: AdminCommunityPostType
  status: AdminCommunityPostStatus
}

export interface AdminCommunityModeratedCommentRecord extends AdminCommunityCommentRecord {
  status: AdminCommunityCommentStatus
  post: AdminCommunityCommentPostSummary
}

export interface AdminCommunityPostRecord {
  id: string
  authorId: string
  author: AdminCommunityAuthor
  type: AdminCommunityPostType
  status: AdminCommunityPostStatus
  title: string
  content: string
  images: string[]
  tags: string[]
  location: string
  relatedProduct?: Record<string, unknown> | null
  viewCount: number
  likeCount: number
  commentCount: number
  favoriteCount: number
  isFeatured: boolean
  comments?: AdminCommunityCommentRecord[]
  createdAt: string
  updatedAt: string
}

export interface AdminCommunityPostListQuery {
  status?: string
  type?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityPostListPayload {
  posts: AdminCommunityPostRecord[]
  pagination: PaginationPayload
}

export interface ReviewAdminCommunityPostParams {
  postId: string
  action: 'approve' | 'reject'
  remark?: string
  isFeatured?: boolean
}

export interface ReviewAdminCommunityPostResult {
  post: AdminCommunityPostRecord
  action: 'approve' | 'reject'
  remark?: string | null
}

export interface AdminCommunityCommentListQuery {
  status?: string
  type?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityCommentListPayload {
  comments: AdminCommunityModeratedCommentRecord[]
  pagination: PaginationPayload
}

export interface ReviewAdminCommunityCommentParams {
  commentId: string
  action: 'hide' | 'restore'
  reason?: string
}

export interface ReviewAdminCommunityCommentResult {
  comment: AdminCommunityModeratedCommentRecord
  action: 'hide' | 'restore'
  reason?: string | null
}

export interface AdminCommunityReportTargetSummary {
  post?: AdminCommunityCommentPostSummary | null
  comment?: {
    id: string
    content: string
    status: AdminCommunityCommentStatus
  } | null
}

export interface AdminCommunityReportRecord {
  id: string
  reporterId: string
  targetType: AdminCommunityReportTargetType
  targetId: string
  reason: string
  description: string
  status: AdminCommunityReportStatus
  handledAction: string
  handledRemark: string
  handledAt?: string | null
  reporter: AdminCommunityAuthor
  handler?: AdminCommunityAuthor | null
  target: AdminCommunityReportTargetSummary
  createdAt: string
}

export interface AdminCommunityReportListQuery {
  status?: string
  targetType?: string
  reason?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityReportListPayload {
  reports: AdminCommunityReportRecord[]
  pagination: PaginationPayload
}

export interface HandleAdminCommunityReportParams {
  reportId: string
  action: 'resolve' | 'reject' | 'hide_comment' | 'take_down_post'
  remark?: string
}

export interface HandleAdminCommunityReportResult {
  report: AdminCommunityReportRecord
  target: AdminCommunityReportTargetSummary
  action: 'resolve' | 'reject' | 'hide_comment' | 'take_down_post'
}

export interface AdminCommunityTopicRecord {
  id: string
  name: string
  description: string
  sort: number
  active: boolean
  postCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminCommunityTopicListQuery {
  status?: string
  keyword?: string
}

export interface AdminCommunityTopicListPayload {
  topics: AdminCommunityTopicRecord[]
}

export interface CreateAdminCommunityTopicParams {
  name: string
  description?: string
  sort?: number
  active?: boolean
}

export interface UpdateAdminCommunityTopicParams {
  name?: string
  description?: string
  sort?: number
  active?: boolean
}

export interface AdminCommunityRecommendationPostSummary {
  id: string
  title: string
  type: AdminCommunityPostType
  status: AdminCommunityPostStatus
  images: string[]
  tags: string[]
  isFeatured: boolean
}

export interface AdminCommunityRecommendationRecord {
  id: string
  slot: string
  postId: string
  title: string
  reason: string
  sort: number
  active: boolean
  startsAt?: string | null
  endsAt?: string | null
  post?: AdminCommunityRecommendationPostSummary | null
  createdAt: string
  updatedAt: string
}

export interface AdminCommunityRecommendationListQuery {
  status?: string
  slot?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityRecommendationListPayload {
  recommendations: AdminCommunityRecommendationRecord[]
  pagination: PaginationPayload
}

export interface CreateAdminCommunityRecommendationParams {
  slot: string
  postId: string
  title?: string
  reason?: string
  sort?: number
  active?: boolean
  startsAt?: string | null
  endsAt?: string | null
}

export interface UpdateAdminCommunityRecommendationParams {
  slot?: string
  title?: string
  reason?: string
  sort?: number
  active?: boolean
  startsAt?: string | null
  endsAt?: string | null
}

export type AdminHelpArticleStatus = 'published' | 'hidden' | (string & {})

export interface AdminHelpCategoryRecord {
  id: string
  name: string
  icon: string
  articleCount: number
  sort: number
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface AdminHelpCategoryListQuery {
  keyword?: string
  status?: string
}

export interface AdminHelpCategoryListPayload {
  categories: AdminHelpCategoryRecord[]
}

export interface AdminHelpArticleRecord {
  id: string
  categoryId: string
  categoryName: string
  title: string
  summary: string
  content: string
  views: number
  helpful: number
  isHot: boolean
  status: AdminHelpArticleStatus
  sort: number
  createdAt: string
  updatedAt: string
}

export interface AdminHelpArticleListQuery {
  categoryId?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminHelpArticleListPayload {
  articles: AdminHelpArticleRecord[]
  pagination: PaginationPayload
}

export interface UpdateAdminHelpArticleParams {
  categoryId?: string
  title?: string
  summary?: string
  content?: string
  isHot?: boolean
  status?: 'published' | 'hidden'
  sort?: number
}

export interface CreateAdminHelpArticleParams {
  id?: string
  categoryId: string
  title: string
  summary: string
  content: string
  isHot?: boolean
  status?: 'published' | 'hidden'
  sort?: number
}

export interface DeleteAdminHelpArticleResult {
  id: string
  deleted: boolean
}

export interface UpdateAdminHelpCategoryParams {
  name?: string
  icon?: string
  sort?: number
  active?: boolean
}

export type AdminAgreementVersionStatus = 'draft' | 'published' | 'archived' | (string & {})

export interface AdminAgreementVersionRecord {
  id: string
  type: string
  version: string
  title: string
  summary: string
  content: string
  status: AdminAgreementVersionStatus
  effectiveAt?: string | null
  publishedAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminAgreementVersionListQuery {
  type?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminAgreementVersionListPayload {
  agreements: AdminAgreementVersionRecord[]
  pagination: PaginationPayload
}

export interface CreateAdminAgreementVersionParams {
  type: string
  version: string
  title: string
  summary?: string
  content: string
  status?: 'draft' | 'published' | 'archived'
  effectiveAt?: string
}

export interface UpdateAdminAgreementVersionParams {
  title?: string
  summary?: string
  content?: string
  status?: 'draft' | 'published' | 'archived'
  effectiveAt?: string | null
}

export type AdminFeedbackTicketStatus = 'pending' | 'processing' | 'waiting_user' | 'resolved' | 'closed' | (string & {})
export type AdminFeedbackTicketPriority = 'low' | 'normal' | 'high' | 'urgent' | (string & {})

export interface AdminFeedbackTicketAccountSummary {
  id: string
  phone: string
  nickname: string
  avatar?: string | null
}

export interface AdminFeedbackTicketLinkedOrder { id: string; orderNo: string; status?: string; contactPhone?: string }
export interface AdminFeedbackTicketLinkedVehicle { id: string; name: string; licensePlate?: string | null; storeId?: string }
export interface AdminFeedbackTicketLinkedAftersale { id: string; reportNo?: string; incidentNo?: string; reportType?: string; status?: string }
export interface AdminFeedbackTicketSla { firstResponseDueAt?: string | null; firstRespondedAt?: string | null; overdue: boolean }
export interface AdminFeedbackTicketRecordLog { id: string; action: string; actorId?: string | null; actorPhone?: string | null; remark: string; createdAt: string }
export interface AdminFeedbackQuickReply { id: string; title: string; content: string }

export interface AdminFeedbackTicketRecord {
  id: string
  accountId?: string | null
  account?: AdminFeedbackTicketAccountSummary | null
  category: string
  title: string
  content: string
  contactPhone: string
  images: string[]
  status: AdminFeedbackTicketStatus
  statusText?: string
  priority: AdminFeedbackTicketPriority
  assigneeId?: string | null
  tags: string[]
  linkedOrderId?: string | null
  linkedVehicleId?: string | null
  linkedAftersaleId?: string | null
  linkedOrder?: AdminFeedbackTicketLinkedOrder | null
  linkedVehicle?: AdminFeedbackTicketLinkedVehicle | null
  linkedAftersale?: AdminFeedbackTicketLinkedAftersale | null
  sla?: AdminFeedbackTicketSla
  records?: AdminFeedbackTicketRecordLog[]
  quickReplies?: AdminFeedbackQuickReply[]
  quickReplyId?: string | null
  handledById?: string | null
  handleRemark: string
  handledAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminFeedbackTicketListQuery {
  status?: string
  priority?: string
  category?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminFeedbackTicketListPayload {
  tickets: AdminFeedbackTicketRecord[]
  pagination: PaginationPayload
}

export interface UpdateAdminFeedbackTicketParams {
  status?: 'pending' | 'processing' | 'waiting_user' | 'resolved' | 'closed'
  priority?: 'low' | 'normal' | 'high' | 'urgent'
  assigneeId?: string | null
  tags?: string[]
  linkedOrderId?: string | null
  linkedVehicleId?: string | null
  linkedAftersaleId?: string | null
  quickReplyId?: string | null
  handleRemark?: string
}

export type AdminConversationStatus = 'open' | 'closed'

export interface AdminCustomerIdentitySummary {
  id: string
  channel: string
  externalId: string
  displayName?: string | null
  phone?: string | null
  account?: { id: string; phone: string; nickname: string; status?: string } | null
}

export interface AdminConversationOrderContext {
  id: string
  orderNo: string
  status: string
  contactName: string
  contactPhone: string
  createdAt: string
}

export interface AdminConversationInquiry {
  id: string
  conversationId: string
  type: string
  status: 'collecting' | 'confirmed' | 'cancelled' | (string & {})
  summary?: string | null
  details: Record<string, unknown>
  updatedById?: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminConversationMessage {
  id: string
  conversationId: string
  direction: 'inbound' | 'outbound' | (string & {})
  authorType: 'customer' | 'admin' | 'system' | (string & {})
  authorAccountId?: string | null
  authorAccount?: { id: string; phone: string; nickname: string } | null
  content: string
  externalMessageId?: string | null
  sendStatus?: 'pending' | 'sent' | 'failed' | null
  metadata: Record<string, unknown>
  createdAt: string
}

export interface AdminConversationRecord {
  id: string
  subject?: string | null
  status: AdminConversationStatus
  lastMessageAt?: string | null
  closedAt?: string | null
  createdAt: string
  updatedAt: string
  customerIdentity: AdminCustomerIdentitySummary
  linkedOrder?: AdminConversationOrderContext | null
  inquiry?: AdminConversationInquiry | null
  messages?: AdminConversationMessage[]
}

export interface AdminConversationListPayload {
  conversations: AdminConversationRecord[]
  pagination: PaginationPayload
}

export interface AdminConversationContextPayload {
  conversationId: string
  customerIdentity: AdminCustomerIdentitySummary
  linkedOrder?: AdminConversationOrderContext | null
  inquiry?: AdminConversationInquiry | null
}

export interface UpdateAdminConversationInquiryParams {
  type?: string
  status?: 'collecting' | 'confirmed' | 'cancelled'
  summary?: string | null
  details?: Record<string, unknown>
}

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

export interface AdminMembershipEntitlementConsumeParams {
  quantity: number
  reason: string
}

export interface AdminMembershipEntitlementActionParams {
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

export interface AdminFinanceInviteRewardListQuery extends AdminInviteRewardListQuery {}

export interface AdminFinanceInviteRewardListPayload extends AdminInviteRewardListPayload {}

export interface SettleAdminFinanceInviteRewardParams {
  id: string
  reason: string
}

export interface UpdateAdminInviteRewardStatusParams {
  rewardId: string
  status: 'pending' | 'approved' | 'granted' | 'revoked' | 'frozen'
  reason: string
}

export interface UpdateAdminInviteRewardStatusResult extends AdminInviteRewardRecord {
  previousStatus: string
}

export type AdminInviteRewardRuleTriggerEvent = 'register' | 'first_order_completed'
export type AdminInviteRewardRuleRewardType = 'cash' | 'coupon'

export interface AdminInviteRewardRuleRecord {
  id: string
  name: string
  triggerEvent: AdminInviteRewardRuleTriggerEvent
  rewardType: AdminInviteRewardRuleRewardType
  rewardAmount: number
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

export interface AdminNotificationTemplateRecord {
  id: string
  code: string
  name: string
  type: string
  channel: string
  title: string
  content: string
  active: boolean
  sort: number
  createdAt: string
  updatedAt: string
}

export interface AdminNotificationTemplateVariablePreview {
  key: string
  sampleValue: string
  required: boolean
  missing: boolean
}

export interface AdminNotificationTemplatePreviewPayload {
  templateId: string
  version: number
  variables: AdminNotificationTemplateVariablePreview[]
  rendered: {
    title: string
    content: string
  }
}

export interface PreviewAdminNotificationTemplateParams {
  variables?: Record<string, unknown>
}

export interface AdminNotificationTemplateListPayload {
  templates: AdminNotificationTemplateRecord[]
}

export interface CreateAdminNotificationTemplateParams {
  id?: string
  code: string
  name: string
  type: string
  channel?: string
  title: string
  content: string
  active?: boolean
  sort?: number
  reason: string
}

export interface UpdateAdminNotificationTemplateParams {
  code?: string
  name?: string
  type?: string
  channel?: string
  title?: string
  content?: string
  active?: boolean
  sort?: number
  reason: string
}

export interface UpdateAdminNotificationTemplateStatusParams {
  active: boolean
  reason: string
}

export interface AdminNotificationRecipientSummary {
  id: string
  phone: string
  nickname: string
  avatar?: string | null
}

export interface AdminNotificationStoreSummary {
  id: string
  name: string
  phone: string
}

export interface AdminNotificationTemplateSummary {
  id: string
  code: string
  name: string
}

export interface AdminNotificationMessageRecord {
  id: string
  templateId?: string | null
  recipientAccountId?: string | null
  storeId?: string | null
  type: string
  channel: string
  title: string
  content: string
  status: string
  failureReason?: string | null
  retryCount?: number
  readAt?: string | null
  sentAt?: string | null
  metadata?: Record<string, unknown>
  createdAt: string
  updatedAt: string
  template?: AdminNotificationTemplateSummary | null
  recipient?: AdminNotificationRecipientSummary | null
  store?: AdminNotificationStoreSummary | null
}

export interface AdminNotificationMessageListQuery {
  type?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminNotificationMessageListPayload {
  messages: AdminNotificationMessageRecord[]
  pagination: PaginationPayload
}

export interface SendAdminNotificationMessageParams {
  templateId?: string
  recipientAccountId?: string
  storeId?: string
  type?: string
  channel?: string
  title?: string
  content?: string
  metadata?: Record<string, unknown>
  reason: string
}

export interface TestSendAdminNotificationMessageParams {
  templateId: string
  recipientAccountId?: string
  storeId?: string
  variables?: Record<string, unknown>
  reason: string
}

export interface RetryAdminNotificationMessageParams {
  reason: string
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

export type HostingPurchaseApplicationStatus = 'pending' | 'approved' | 'rejected'
export type HostingPurchaseApplicationSource = 'new_car_apply' | 'model_booking' | (string & {})
export type HostingOwnerCarApplicationStatus = HostingPurchaseApplicationStatus | 'verify_pending' | 'verified'
export type HostingSelfUseRequestStatus = HostingPurchaseApplicationStatus
export type HostingVehicleBindingStatus = 'active' | 'paused' | 'terminated' | 'pending' | (string & {})
export type HostingVehicleContractStatus = 'active' | 'draft' | 'paused' | 'terminated' | 'expired' | (string & {})

export interface HostingPurchaseApplicationApplicant {
  id: string
  nickname: string
  phone: string
}

export interface HostingPurchaseApplicationModel {
  id: string
  name: string
  brand?: string | null
  image?: string | null
}

export interface HostingPurchaseApplicationRecord {
  id: string
  applicationNo: string
  source: HostingPurchaseApplicationSource
  modelId?: string | null
  modelName?: string | null
  contactName: string
  contactPhone: string
  city?: string | null
  purchaseMethod?: string | null
  budget?: number | null
  remark?: string | null
  status: HostingPurchaseApplicationStatus | (string & {})
  reviewRemark?: string | null
  reviewedAt?: string | null
  createdAt: string
  updatedAt?: string
  applicant?: HostingPurchaseApplicationApplicant | null
  model?: HostingPurchaseApplicationModel | null
}

export interface HostingPurchaseApplicationListQuery {
  status?: HostingPurchaseApplicationStatus
  page?: number
  pageSize?: number
}

export interface HostingPurchaseApplicationListPayload {
  applications: HostingPurchaseApplicationRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface ReviewHostingPurchaseApplicationParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface ReviewHostingPurchaseApplicationResult {
  id: string
  applicationNo: string
  action: 'approve' | 'reject'
  status: HostingPurchaseApplicationStatus | (string & {})
  reviewRemark?: string | null
  reviewedAt?: string | null
}

export interface HostingOwnerCarApplicationRecord {
  id: string
  applicationNo: string
  ownerName: string
  phone: string
  cityId: string
  cityName: string
  storeId: string
  storeName: string
  licenseImage?: string | null
  photos?: string[]
  status: HostingOwnerCarApplicationStatus | (string & {})
  reviewRemark?: string | null
  createdAt: string
  updatedAt?: string
  reviewedAt?: string | null
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
  fulfillmentTaskStatus?: string | null
  fulfillmentAssigneeId?: string | null
  fulfillmentAssigneeName?: string | null
  fulfillmentAssigneePhone?: string | null
  assetStatus?: string | null
  vin?: string | null
  vehicleId?: string | null
  bindingId?: string | null
  contractNo?: string | null
  contractFileUrl?: string | null
  signatureAssetUrl?: string | null
  onboardedAt?: string | null
}

export interface HostingOwnerCarApplicationListQuery {
  status?: HostingOwnerCarApplicationStatus
  page?: number
  pageSize?: number
}

export interface HostingOwnerCarApplicationListPayload {
  applications: HostingOwnerCarApplicationRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface ReviewHostingOwnerCarApplicationParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface ReviewHostingOwnerCarApplicationResult {
  id: string
  applicationNo: string
  action: 'approve' | 'reject'
  status: HostingOwnerCarApplicationStatus | (string & {})
  reviewRemark?: string | null
  reviewedAt?: string | null
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
  fulfillmentTaskStatus?: string | null
  fulfillmentAssigneeId?: string | null
  fulfillmentAssigneeName?: string | null
  fulfillmentAssigneePhone?: string | null
}

export interface HostingSelfUseRequestApplicant {
  id: string
  nickname: string
  phone: string
}

export interface HostingSelfUseRequestRecord {
  id: string
  applicationNo: string
  vehicleId: string
  vehicleName?: string | null
  plateNumber?: string | null
  pickupStoreId: string
  pickupStoreName?: string | null
  returnStoreId: string
  returnStoreName?: string | null
  pickupTime: string
  returnTime: string
  insurancePlan?: string | null
  differentLocation: boolean
  serviceFee: number
  insuranceFee: number
  crossCityFee: number
  totalFee: number
  status: HostingSelfUseRequestStatus | (string & {})
  reviewRemark?: string | null
  reviewedAt?: string | null
  orderId?: string | null
  orderNo?: string | null
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
  createdAt: string
  updatedAt?: string
  applicant?: HostingSelfUseRequestApplicant | null
}

export interface HostingSelfUseRequestListQuery {
  status?: HostingSelfUseRequestStatus
  page?: number
  pageSize?: number
}

export interface HostingSelfUseRequestListPayload {
  applications: HostingSelfUseRequestRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface ReviewHostingSelfUseRequestParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface ReviewHostingSelfUseRequestResult {
  id: string
  applicationNo: string
  action: 'approve' | 'reject'
  status: HostingSelfUseRequestStatus | (string & {})
  reviewRemark?: string | null
  reviewedAt?: string | null
  orderId?: string | null
  orderNo?: string | null
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
}

export interface HostingOperationsAccount {
  id: string
  nickname?: string | null
  phone?: string | null
  avatar?: string | null
}

export interface HostingOperationsVehicle {
  id: string
  name?: string | null
  brand?: string | null
  model?: string | null
  storeId?: string | null
  storeName?: string | null
  cityId?: string | null
  cityName?: string | null
  status?: string | null
  licensePlate?: string | null
  image?: string | null
}

export interface HostingIncomeSummary {
  totalIncome: number
  todayPending: number
  monthEstimate: number
}

export type HostingAssetRiskLevel = 'warning' | 'danger' | (string & {})

export interface HostingAssetRiskRecord {
  bindingId: string
  vehicleId: string
  vehicleName: string
  plateNumber: string
  riskType: string
  riskLevel: HostingAssetRiskLevel
  message: string
  dueAt?: string | null
}

export interface HostingAssetOperationSummary {
  totalBindingCount: number
  activeBindingCount: number
  pausedBindingCount: number
  terminatedBindingCount: number
  pendingBindingCount: number
  contractActiveCount: number
  contractExpiringSoonCount: number
  contractMissingCount: number
  assetReadyCount: number
  assetRiskCount: number
  totalIncome: number
  todayPending: number
  monthEstimate: number
  averageIncomePerActiveVehicle: number
  assetRiskRecords: HostingAssetRiskRecord[]
}

export interface HostingVehicleBindingRecord {
  id: string
  accountId: string
  vehicleId: string
  status: HostingVehicleBindingStatus
  sourceType: string
  plateNumber: string
  location?: string | null
  insuranceStatus?: string | null
  nextMaintenanceAt?: string | null
  contractNo?: string | null
  contractStatus?: HostingVehicleContractStatus | null
  contractSignedAt?: string | null
  contractStartDate?: string | null
  contractEndDate?: string | null
  contractFileUrl?: string | null
  signatureAssetUrl?: string | null
  revenueSharePercent?: number | null
  createdAt: string
  updatedAt?: string
  account?: HostingOperationsAccount | null
  vehicle?: HostingOperationsVehicle | null
  incomeSummary: HostingIncomeSummary
}

export interface HostingVehicleBindingListQuery {
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface HostingVehicleBindingListPayload {
  bindings: HostingVehicleBindingRecord[]
  assetOperationSummary: HostingAssetOperationSummary
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface SubmitHostingVehicleBindingParams {
  id?: string
  accountId?: string
  vehicleId?: string
  status?: string
  sourceType?: string
  plateNumber?: string
  location?: string
  insuranceStatus?: string
  nextMaintenanceAt?: string
  contractNo?: string
  contractStatus?: string
  contractSignedAt?: string
  contractStartDate?: string
  contractEndDate?: string
  contractFileUrl?: string
  signatureAssetUrl?: string
  revenueSharePercent?: number
  reason?: string
}

export interface HostingIncomeLedgerRecord {
  id: string
  orderNo: string
  accountId?: string
  account?: HostingOperationsAccount | null
  vehicleId: string
  vehicleName?: string | null
  plateNumber?: string | null
  orderAmount: number
  amount: number
  period?: string | null
  settleDate?: string | null
  status: string
  statusText?: string | null
}

export interface HostingWithdrawLedgerRecord {
  id: string
  withdrawalNo?: string | null
  amount: number
  status: string
  statusText?: string | null
  accountType?: string | null
  accountInfo?: string | null
  createdAt?: string | null
  date?: string | null
}

export interface HostingIncomeLedgerQuery {
  accountId?: string
  vehicleId?: string
  startDate?: string
  endDate?: string
  page?: number
  pageSize?: number
}

export interface HostingIncomeLedgerPayload {
  summary: HostingIncomeSummary
  incomeRecords: HostingIncomeLedgerRecord[]
  withdrawRecords: HostingWithdrawLedgerRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export type StaticParkingStatus = 'pending' | 'approved' | 'rejected' | 'active' | 'expired' | 'cancelled' | (string & {})
export interface StaticParkingApplicationRecord {
  id: string
  applicationNo?: string
  accountId: string
  vehicleId?: string | null
  planType: 'outdoor' | 'indoor' | (string & {})
  months: number
  amount: number
  status: StaticParkingStatus
  reviewRemark?: string | null
  contractNo?: string | null
  contractUrl?: string | null
  startDate?: string | null
  endDate?: string | null
  createdAt: string
  updatedAt?: string
}
export interface StaticParkingApplicationListPayload { applications: StaticParkingApplicationRecord[]; pagination?: { current:number; pageSize:number; total:number; pages:number } }
export interface StaticParkingLedgerPayload { records: StaticParkingApplicationRecord[]; pagination?: { current:number; pageSize:number; total:number; pages:number } }
export interface StaticParkingReviewParams { id:string; action:'approve'|'reject'; remark?:string }
export interface StaticParkingRenewParams { id:string; months:number }
export interface StaticParkingRefundParams { id:string; amount?:number; reason?:string }

export type CrowdfundingProjectStatus = 'pending' | 'funding' | 'success' | 'rejected'

export interface CrowdfundingProjectInitiator {
  id: string
  name: string
  avatar?: string | null
}

export interface CrowdfundingProjectModel {
  id: string
  name: string
  brand?: string | null
  thumbnail?: string | null
}

export interface CrowdfundingProjectRecord {
  id: string
  projectNo: string
  modelId?: string | null
  title: string
  description?: string | null
  images?: string[]
  totalShares: number
  pricePerShare: number
  targetAmount?: number | null
  soldShares: number
  remainingShares: number
  progress: number
  participantCount: number
  estimatedMonthlyIncome?: number | null
  estimatedAnnualReturn?: number | null
  status: CrowdfundingProjectStatus | (string & {})
  statusText?: string | null
  reviewRemark?: string | null
  reviewedAt?: string | null
  durationDays?: number | null
  startTime?: string | null
  endTime?: string | null
  createdAt: string
  updatedAt?: string
  initiator?: CrowdfundingProjectInitiator | null
  model?: CrowdfundingProjectModel | null
  myShares?: number
  isParticipated?: boolean
}

export interface CrowdfundingProjectListQuery {
  status?: CrowdfundingProjectStatus
  page?: number
  pageSize?: number
}

export interface CrowdfundingProjectListPayload {
  projects: CrowdfundingProjectRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface ReviewCrowdfundingProjectParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
}

export interface ReviewCrowdfundingProjectResult {
  id: string
  projectNo: string
  action: 'approve' | 'reject'
  status: CrowdfundingProjectStatus | (string & {})
  reviewRemark?: string | null
  reviewedAt?: string | null
}

export type CrowdfundingModelStatus = 'active' | 'inactive' | (string & {})

export interface CrowdfundingModelRecord {
  id: string
  name: string
  brand: string
  thumbnail?: string | null
  images?: string[]
  purchasePrice: number
  suggestedShares: number
  suggestedPricePerShare: number
  estimatedMonthlyIncome: number
  estimatedAnnualReturn: number
  description?: string | null
  specifications?: Record<string, unknown>
  isRecommended: boolean
  sort: number
  status: CrowdfundingModelStatus
  projectCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface CrowdfundingModelListQuery {
  status?: CrowdfundingModelStatus
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CrowdfundingModelListPayload {
  models: CrowdfundingModelRecord[]
  pagination: PaginationPayload
}

export interface SubmitCrowdfundingModelParams {
  id?: string
  name?: string
  brand?: string
  thumbnail?: string
  images?: string[]
  purchasePrice?: number
  suggestedShares?: number
  suggestedPricePerShare?: number
  estimatedMonthlyIncome?: number
  estimatedAnnualReturn?: number
  description?: string
  specifications?: Record<string, unknown>
  isRecommended?: boolean
  sort?: number
  status?: 'active' | 'inactive'
  reason?: string
}

export interface CrowdfundingSubscriptionRecord {
  id: string
  subscriptionNo: string
  projectId: string
  projectNo: string
  projectTitle: string
  projectStatus: CrowdfundingProjectStatus | (string & {})
  accountId: string
  account: {
    id: string
    phone?: string | null
    nickname?: string | null
    avatar?: string | null
  }
  model?: CrowdfundingProjectModel | null
  shareCount: number
  amount: number
  contactName?: string | null
  contactPhone?: string | null
  remark?: string | null
  createdAt: string
  updatedAt?: string
}

export interface CrowdfundingSubscriptionListQuery {
  projectId?: string
  accountId?: string
  status?: CrowdfundingProjectStatus
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CrowdfundingSubscriptionListPayload {
  subscriptions: CrowdfundingSubscriptionRecord[]
  pagination: PaginationPayload
}

export interface CrowdfundingShareLedgerRecord {
  id: string
  projectId: string
  projectNo: string
  projectTitle: string
  projectStatus: CrowdfundingProjectStatus | (string & {})
  account: {
    id: string
    phone?: string | null
    nickname?: string | null
    avatar?: string | null
  }
  model?: CrowdfundingProjectModel | null
  shareCount: number
  investmentAmount: number
  estimatedMonthlyIncome: number
  subscriptionCount: number
  latestSubscribedAt: string
}

export interface CrowdfundingShareLedgerListQuery {
  projectId?: string
  accountId?: string
  status?: CrowdfundingProjectStatus
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CrowdfundingShareLedgerListPayload {
  ledgers: CrowdfundingShareLedgerRecord[]
  pagination: PaginationPayload
}

export interface OrderListQuery {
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

export interface AdminBookingInsurancePlan {
  id: string
  name: string
  fee: number
}

export interface AdminBookingAdditionalService {
  id: string
  name: string
  quantity: number
  perPerson: boolean
  price: number
  totalPrice: number
}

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
}

export interface AdminTourListQuery {
  status?: string
  keyword?: string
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

export interface ContentBannerItem {
  id?: string
  title?: string
  image: string
  link?: string
  sort?: number
}

export interface ContentNoticeItem {
  id?: string
  content: string
  link?: string
  sort?: number
}

export type ContentPageStatus = 'draft' | 'published' | 'offline' | 'archived' | (string & {})
export type ContentPageBlockType =
  | 'banner'
  | 'notice'
  | 'visual_hero'
  | 'feature_card'
  | 'empty_state'
  | 'poster_template'
  | 'vehicle_recommendation'
  | 'activity_entry'
  | 'campsite_recommendation'
  | 'article_list'
  | 'customer_service'
  | (string & {})

export interface ContentPageBlockRecord {
  id: string
  type: ContentPageBlockType
  title: string
  sort: number
  enabled: boolean
  config: Record<string, unknown>
  createdAt?: string | null
  updatedAt?: string | null
}

export interface ContentPageVersionRecord {
  id: string
  pageKey: string
  versionNo: number
  status: string
  sourceVersionNo?: number | null
  remark: string
  createdById?: string | null
  createdAt: string
}

export interface ContentPageRecord {
  key: string
  title: string
  channel: string
  description: string
  status: ContentPageStatus
  publishedVersionNo: number | null
  publishedAt: string | null
  createdById?: string | null
  updatedById?: string | null
  createdAt: string
  updatedAt: string
  blocks: ContentPageBlockRecord[]
  versions: ContentPageVersionRecord[]
}

export interface ContentPageListQuery {
  channel?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface ContentPageListPayload {
  pages: ContentPageRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface CreateContentPageParams {
  key: string
  title: string
  channel?: string
  description?: string
}

export interface SaveContentPageDraftParams {
  blocks: ContentPageBlockRecord[]
  action?: 'save_draft' | 'publish'
  remark?: string
}

export interface PublishContentPageParams {
  remark?: string
}

export interface RollbackContentPageParams {
  versionNo: number
  remark?: string
}

export interface ContentPageValidationError {
  blockId: string
  field: string
  message: string
}

export interface ContentPagePreviewPayload {
  pageKey: string
  source: 'draft' | 'version' | string
  versionNo?: number
  validation: {
    ok: boolean
    errors: ContentPageValidationError[]
  }
  blocks: ContentPageBlockRecord[]
}

export type RentalRuleProductType = 'vehicle' | 'special-offer'

export interface RentalRuleSectionItem {
  title: string
  description: string
}

export interface RentalRuleSection {
  id: string
  title: string
  summary?: string
  highlight?: string
  items?: RentalRuleSectionItem[]
  paragraphs?: string[]
  images?: string[]
}

export interface RentalRuleDocument {
  productType: RentalRuleProductType
  version: string
  sections: RentalRuleSection[]
}

export type OrderFulfillmentTaskType = 'pickup' | 'return'
export type AftersaleFulfillmentTaskType = 'incident_followup' | 'repair' | 'cleaning' | 'maintenance' | 'inspection'
export type FulfillmentTaskType = OrderFulfillmentTaskType | 'hosting_verify' | AftersaleFulfillmentTaskType
export type FulfillmentTaskStatus = 'pending' | 'accepted' | 'in_progress' | 'completed' | 'cancelled'

export interface FulfillmentStatusItem {
  code: string
  name: string
}

export interface FulfillmentAssignee {
  id: string
  nickname: string
  phone: string
}

export interface FulfillmentTaskRecord {
  id: string
  taskNo: string
  taskType: FulfillmentTaskType
  taskTypeName?: string
  status: FulfillmentStatusItem
  orderId: string | null
  orderNo: string | null
  orderStatus?: FulfillmentStatusItem
  vehicleId?: string | null
  vehicleName?: string | null
  storeId?: string
  storeName?: string
  pickupTime?: string
  returnTime?: string
  dueAt?: string | null
  assigneeId?: string | null
  assigneeName?: string | null
  assigneePhone?: string | null
  applicationId?: string | null
  applicationNo?: string | null
  applicationType?: string | null
  sourceType?: string | null
  sourceId?: string | null
  incidentReportId?: string | null
  incidentReportNo?: string | null
  incidentStatus?: string | null
  incidentOperationRecordId?: string | null
  contactName?: string
  contactPhone?: string
  remarks?: string | null
  note?: string | null
  acceptedAt?: string | null
  startedAt?: string | null
  completedAt?: string | null
  cancelledAt?: string | null
  completionResult?: FulfillmentTaskCompletionResult | null
  createdAt: string
  updatedAt?: string
}

export interface FulfillmentTaskQuery {
  status?: string
  taskType?: string
  orderNo?: string
  domain?: 'all' | 'rental' | 'hosting'
  page?: number
  pageSize?: number
}

export interface FulfillmentTaskListPayload {
  tasks: FulfillmentTaskRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface CreateFulfillmentTaskParams {
  orderNo: string
  taskType: FulfillmentTaskType
  assigneeId?: string
  dueAt?: string
}

export interface AssignFulfillmentTaskParams {
  assigneeId: string
  dueAt?: string
}

export interface FulfillmentTaskCompletionChecklistItem {
  code: string
  label?: string
  passed?: boolean
  result?: string
  remark?: string
  attachments?: string[]
}

export interface FulfillmentTaskCompletionIssueReport {
  code: string
  severity?: string
  resolved?: boolean
  remark?: string
  attachments?: string[]
}

export interface FulfillmentTaskCompletionResultInput {
  resultType: string
  summary?: string
  mileage?: number
  costCents?: number
  attachments?: string[]
  checklist?: FulfillmentTaskCompletionChecklistItem[]
  metrics?: Record<string, unknown>
  issueReports?: FulfillmentTaskCompletionIssueReport[]
}

export interface FulfillmentTaskAssetIntakeInput {
  vin: string
  licensePlate: string
  vehicleStatus?: 'available' | 'maintenance' | 'offline'
  image?: string
  photos?: string[]
  signatureAssetUrl: string
  contractNo: string
  contractFileUrl: string
  contractSignedAt?: string
  contractStartDate?: string
  contractEndDate?: string
  revenueSharePercent?: number
  operationCertificateNo?: string
  insuranceStatus?: string
  insuranceExpireAt?: string
  inspectionExpireAt?: string
  nextMaintenanceAt?: string
}

export interface FulfillmentTaskCompletionResult extends FulfillmentTaskCompletionResultInput {
  id?: string
  taskId?: string
  taskType?: string
  status?: string
  metrics?: Record<string, unknown>
  issueReports?: FulfillmentTaskCompletionIssueReport[]
  assetIntake?: unknown
  createdById?: string
  createdAt?: string
  updatedAt?: string
}

export interface UpdateFulfillmentTaskStatusParams {
  status: Exclude<FulfillmentTaskStatus, 'pending'>
  note?: string
  completionResult?: FulfillmentTaskCompletionResultInput
  assetIntake?: FulfillmentTaskAssetIntakeInput
}

export interface AdminWorkbenchPayload {
  summary: {
    total: number
    pending: number
    accepted: number
    inProgress: number
    completed: number
    unassigned: number
    pendingPaymentReviews: number
    pendingWalletWithdrawals: number
  }
  recentTasks: FulfillmentTaskRecord[]
}

export type SystemAccountStatus = 'active' | 'disabled' | 'frozen' | (string & {})

export interface SystemAccountSessionSummary {
  activeSessionCount: number
  lastLoginAt?: string | null
}

export interface SystemAccountRecord {
  id: string
  phone: string
  nickname: string
  avatar?: string
  userType: string
  status: SystemAccountStatus
  roles: UserRole[]
  adminStoreId?: string | null
  adminOrganizationId?: string | null
  sessionSummary: SystemAccountSessionSummary
  createdAt: string
  updatedAt?: string
}

export interface SystemAccountPermissionSource {
  roleCode: string
  roleName: string
  roleType: string
  source: 'stored_role_permission' | 'default_role_definition' | (string & {})
}

export interface SystemAccountPermissionItem {
  actionCode: string
  moduleCode: string
  label: string
  dataScopeType: string
  riskLevel: 'normal' | 'high' | (string & {})
  requiresSecondConfirm: boolean
  sourceRoles: UserRole[]
  sources: SystemAccountPermissionSource[]
}

export interface SystemAccountMenuVisibilityItem extends SystemPermissionCatalogItem {
  visible: boolean
  sourceRoleCodes: string[]
}

export interface SystemAccountPermissionExplanationPayload {
  account: SystemAccountRecord
  roles: UserRole[]
  permissions: SystemAccountPermissionItem[]
  permissionCatalog: SystemPermissionCatalogItem[]
  menuVisibility: SystemAccountMenuVisibilityItem[]
  dataScope: {
    type: string
    storeId?: string | null
    organizationId?: string | null
  }
  highRiskMissingPermissions: SystemPermissionCatalogItem[]
}

export interface SystemAccountListPayload {
  accounts: SystemAccountRecord[]
  pagination: PaginationPayload
}

export interface SystemAccountListQuery {
  keyword?: string
  userType?: string
  status?: string
  page?: number
  pageSize?: number
}

export interface UpdateSystemAccountStatusParams {
  accountId: string
  status: 'active' | 'disabled' | 'frozen'
  reason: string
}

export interface UpdateSystemAccountStatusResult {
  id: string
  phone: string
  userType: string
  status: SystemAccountStatus
  reason?: string | null
  updatedAt?: string
}

export interface UpdateSystemAccountRolesParams {
  accountId: string
  roles: UserRole[]
  reason: string
}

export interface UpdateSystemAccountRolesResult {
  id: string
  phone: string
  userType: string
  roles: UserRole[]
  reason?: string | null
  updatedAt?: string
}

export type SystemAccountApplicationStatus = 'pending' | 'approved' | 'rejected' | (string & {})
export type SystemAccountApplicationReviewAction = 'approve' | 'reject'

export interface SystemAccountApplicationApplicant {
  id: string
  phone: string
  nickname: string
  avatar?: string
  userType: string
  status: string
  roles?: UserRole[]
  adminStoreId?: string | null
  adminOrganizationId?: string | null
}

export interface SystemAccountApplicationRecord {
  id: string
  applicationNo: string
  accountId: string
  targetUserType: string
  roleCode: string
  applicantName: string
  applicantPhone: string
  storeId?: string | null
  identityDocumentNo?: string | null
  identityDocumentFront?: string | null
  identityDocumentBack?: string | null
  businessLicenseImage?: string | null
  reason: string
  status: SystemAccountApplicationStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  applicant?: SystemAccountApplicationApplicant | null
  reviewer?: {
    id: string
    phone?: string | null
    nickname?: string | null
  } | null
  createdAt: string
  updatedAt?: string
}

export interface SystemAccountApplicationListQuery {
  keyword?: string
  status?: string
  targetUserType?: string
  roleCode?: string
  page?: number
  pageSize?: number
}

export interface SystemAccountApplicationListPayload {
  applications: SystemAccountApplicationRecord[]
  pagination: PaginationPayload
}

export interface ReviewSystemAccountApplicationParams {
  applicationId: string
  action: SystemAccountApplicationReviewAction
  remark: string
}

export interface ReviewSystemAccountApplicationResult extends SystemAccountApplicationRecord {
  account?: SystemAccountApplicationApplicant | null
}


export type SystemApprovalConsensusType = 'all' | 'any' | 'quorum' | (string & {})
export type SystemApprovalInstanceStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | (string & {})

export interface SystemApprovalFlowStep {
  id?: string | null
  stepCode: string
  stepName: string
  approverRoleCode: string
  approverRoleCodes?: string[]
  required: boolean
  requiredApprovals?: number
  consensusType?: SystemApprovalConsensusType
  slaHours?: number | null
  sequence?: number
}

export interface SystemApprovalFlowRecord {
  id?: string | null
  roleCode: string
  roleName: string
  targetUserType: string
  enabled: boolean
  version?: number
  consensusType?: SystemApprovalConsensusType
  slaHours?: number | null
  escalationRoleCode?: string | null
  steps: SystemApprovalFlowStep[]
  updatedAt?: string | null
}

export interface SystemApprovalFlowListPayload {
  flows: SystemApprovalFlowRecord[]
}

export interface UpdateSystemApprovalFlowParams {
  roleCode: string
  enabled: boolean
  consensusType?: SystemApprovalConsensusType
  slaHours?: number | string | null
  escalationRoleCode?: string | null
  steps: SystemApprovalFlowStep[]
  reason: string
}

export interface UpdateSystemApprovalFlowResult extends SystemApprovalFlowRecord {}

export interface SystemApprovalFlowInstanceApprovalRecord {
  id: string
  action: 'approve' | 'reject' | (string & {})
  actorId?: string | null
  actorPhone?: string | null
  actorName?: string | null
  remark?: string | null
  reviewedAt?: string | null
}

export interface SystemApprovalFlowInstanceNodeRecord {
  id: string
  flowNodeId?: string | null
  stepCode: string
  stepName: string
  sequence: number
  approverRoleCode: string
  approverRoleCodes: string[]
  required: boolean
  requiredApprovals: number
  consensusType: SystemApprovalConsensusType
  slaHours: number | null
  status: SystemApprovalInstanceStatus
  approvalCount: number
  rejectedCount: number
  dueAt?: string | null
  completedAt?: string | null
  approvals: SystemApprovalFlowInstanceApprovalRecord[]
}

export interface SystemApprovalFlowInstanceRecord {
  id: string
  flowId?: string | null
  roleCode: string
  roleName: string
  targetUserType: string
  flowVersion: number
  businessType: string
  businessId: string
  status: SystemApprovalInstanceStatus
  slaDueAt?: string | null
  completedAt?: string | null
  metadata?: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
  nodes: SystemApprovalFlowInstanceNodeRecord[]
}

export interface SystemApprovalFlowInstanceListQuery {
  status?: SystemApprovalInstanceStatus
  businessType?: string
  businessId?: string
  page?: number
  pageSize?: number
}

export interface SystemApprovalFlowInstanceListPayload {
  instances: SystemApprovalFlowInstanceRecord[]
  pagination: PaginationPayload
}

export interface CreateSystemApprovalFlowInstanceParams {
  roleCode: string
  businessType: string
  businessId: string
  reason: string
  metadata?: Record<string, unknown>
}

export interface ReviewSystemApprovalFlowInstanceNodeParams {
  instanceId: string
  nodeId: string
  action: 'approve' | 'reject'
  remark: string
}

export interface InviteSystemAccountParams {
  phone: string
  nickname: string
  targetUserType: string
  roleCode: string
  storeId?: string | null
  password: string
  reason: string
}

export interface InviteSystemAccountResult {
  account: SystemAccountRecord
  issuedPassword: string
}

export interface ResetSystemAccountPasswordParams {
  accountId: string
  password: string
  reason: string
}

export interface ResetSystemAccountPasswordResult {
  accountId: string
  phone: string
  issuedPassword: string
  sessionInvalidatedCount: number
  updatedAt?: string
}

export interface BulkReviewSystemAccountApplicationsParams {
  applicationIds: string[]
  action: SystemAccountApplicationReviewAction
  remark: string
}

export interface BulkReviewSystemAccountApplicationsResult {
  reviewed: SystemAccountApplicationRecord[]
  failed: Array<{ applicationId: string; message: string }>
}

export type SystemSettingsCategory = 'map' | 'payment' | 'store_fee' | 'wechat' | 'alipay' | 'contract' | 'notification' | 'telematics'

export interface SystemMapSettings {
  provider: 'amap' | 'tencent'
  geocodeEnabled: boolean
  webServiceKey: string
  javascriptApiKey: string
  securityJsCode: string
  regionHint: string
}

export interface SystemPaymentSettings {
  enabled: boolean
  channelMode: 'manual_review' | 'direct'
  merchantDisplayName: string
  servicePhone: string
  bankAccountName: string
  bankAccountNo: string
  bankName: string
  reviewNotice: string
}

export interface SystemStoreFeeSettings {
  enabled: boolean
  serviceFeeRules: AdminStoreServiceFeeRule[]
  crossStoreReturnRules: AdminStoreCrossStoreReturnRules
  description: string
}

export interface SystemWechatSettings {
  enabled: boolean
  appId: string
  mchId: string
  apiV3Key: string
  certSerialNo: string
  notifyUrl: string
}

export interface SystemAlipaySettings {
  enabled: boolean
  appId: string
  signType: 'RSA2' | 'RSA'
  merchantPrivateKey: string
  alipayPublicKey: string
  notifyUrl: string
}

export interface SystemContractSettings {
  enabled: boolean
  provider: string
  appId: string
  appSecret: string
  callbackUrl: string
  defaultTemplateId: string
  autoSign: boolean
}

export interface SystemNotificationSettings {
  smsEnabled: boolean
  smsProvider: string
  smsApiEndpoint: string
  smsSignName: string
  smsCallbackUrl: string
  smsTemplateOrderCreated: string
  smsTemplatePickupReminder: string
  wechatSubscribeEnabled: boolean
  wechatSubscribeAppId: string
  wechatSubscribeTemplateOrderStatus: string
  wechatSubscribeTemplateRefundProgress: string
  customerServiceEnabled: boolean
  customerServiceWebhookUrl: string
  customerServiceAccountId: string
}

export interface SystemTelematicsSettings {
  enabled: boolean
  provider: string
  apiBaseUrl: string
  apiAccessKey: string
  apiAccessSecret: string
  eventCallbackUrl: string
  eventCallbackSecret: string
  gpsTrackingEnabled: boolean
  geoFenceEnabled: boolean
  mileageSyncEnabled: boolean
  batteryAlertEnabled: boolean
  collisionAlertEnabled: boolean
  towAlertEnabled: boolean
  abnormalMovementAlertEnabled: boolean
}

export interface SystemSettingsConfigMap {
  map: SystemMapSettings
  payment: SystemPaymentSettings
  store_fee: SystemStoreFeeSettings
  wechat: SystemWechatSettings
  alipay: SystemAlipaySettings
  contract: SystemContractSettings
  notification: SystemNotificationSettings
  telematics: SystemTelematicsSettings
}

export interface SystemSettingRecord<C extends SystemSettingsCategory = SystemSettingsCategory> {
  category: C
  label: string
  description: string
  sensitiveFields: string[]
  config: SystemSettingsConfigMap[C]
  updatedAt?: string | null
  updatedById?: string | null
}

export interface SystemSettingsPayload {
  settings: Array<SystemSettingRecord>
}

export interface UpdateSystemSettingParams<C extends SystemSettingsCategory = SystemSettingsCategory> {
  category: C
  config: SystemSettingsConfigMap[C]
  reason: string
}

export interface SystemTestDataActionParams {
  reason: string
}

  export interface SystemTestDataDomainSummary {
    key: string
    label: string
    total: number
    ready: boolean
    checks: Record<string, number>
    required?: Record<string, number>
    missing?: Record<string, { actual: number; expected: number }>
  }

export interface SystemTestDataSeedResult {
  status: 'seeded' | (string & {})
  summary: {
    orders: number
    payments: number
    fulfillmentTasks: number
    accounts: number
    domainsReady?: number
    domainsTotal?: number
    totalRecords?: number
    domains?: SystemTestDataDomainSummary[]
  }
}

export interface SystemTestDataClearResult {
  status: 'cleared' | (string & {})
  summary: {
    totalDeleted: number
    modelCounts: Record<string, number>
  }
}

export interface SystemRoleRecord extends UserRole {
  description?: string
  permissions: string[]
  updatedAt?: string | null
}

export interface SystemPermissionCatalogItem {
  actionCode: string
  moduleCode: string
  label: string
  dataScopeType: string
  riskLevel?: 'normal' | 'high' | (string & {})
  requiresSecondConfirm?: boolean
}

export interface SystemRoleListPayload {
  roles: SystemRoleRecord[]
  permissionCatalog?: SystemPermissionCatalogItem[]
}

export interface UpdateSystemRolePermissionsParams {
  roleCode: string
  permissions: string[]
  reason?: string
}

export interface UpdateSystemRolePermissionsResult extends SystemRoleRecord {
  reason?: string | null
}

export interface SystemAuditLogRecord {
  id: string
  module: string
  action: string
  actorId?: string | null
  actorPhone?: string | null
  actorName?: string | null
  targetType: string
  targetId?: string | null
  reason?: string | null
  before?: unknown
  after?: unknown
  metadata?: unknown
  createdAt: string
}

export interface SystemAuditLogListPayload {
  logs: SystemAuditLogRecord[]
  pagination: PaginationPayload
}

export interface SystemAuditLogListQuery {
  module?: string
  action?: string
  actorId?: string
  targetType?: string
  targetId?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export interface SystemAuditLogExportRow {
  id: string
  module: string
  action: string
  actorId?: string | null
  actorPhone?: string | null
  targetType: string
  targetId?: string | null
  reason?: string | null
  createdAt: string
  beforeText: string
  afterText: string
  metadataText: string
}

export interface SystemAuditLogExportPayload {
  exportBatchNo: string
  generatedAt: string
  range: {
    from?: string | null
    to?: string | null
  }
  summary: {
    total: number
    modules: Record<string, number>
    actions: Record<string, number>
  }
  rows: SystemAuditLogExportRow[]
  csvText: string
}
