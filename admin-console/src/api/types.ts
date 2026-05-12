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
  coverageCities: string[]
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
  cityWhitelist: string[]
  description?: string
}

export interface AdminStoreNotificationReceiver {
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
  id: string
  name: string
}

export interface CreateAdminStoreParams {
  id: string
  cityId: string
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

export interface UpdateAdminStoreProfileParams {
  storeId: string
  cityId?: string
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
  serviceFeeRules?: AdminStoreServiceFeeRule[]
  crossStoreReturnRules?: AdminStoreCrossStoreReturnRules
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
  paymentSummary?: PaymentSummary | null
  transferProofSubmitted?: boolean
  transferProofCount?: number
  latestTransferProofSubmittedAt?: string | null
  latestTransferProofReviewStatus?: string | null
  latestTransferProofReviewedAt?: string | null
  latestTransferProofReviewRemark?: string | null
  transferProofs?: TransferProofRecord[]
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

export interface AdminDriverLicenseRecord {
  id: string
  licenseNo?: string | null
  frontImage?: string | null
  backImage?: string | null
  status: string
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
  id: string
  modelCatalogId?: string | null
  storeId: string
  name: string
  brand: string
  model: string
  type: string
  status: string
  dailyPrice: number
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
  sourceType?: string | null
  operationCertificateNo?: string | null
  insuranceStatus?: string | null
  insuranceExpireAt?: string | null
  inspectionExpireAt?: string | null
  nextMaintenanceAt?: string | null
  assetOwner?: string | null
  adminNotes?: string | null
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
  modelCatalog?: AdminVehicleModelRecord | null
  summary: {
    activeLockCount: number
    orderCount: number
    hostingBindingCount: number
  }
  hostingBindings?: Array<Record<string, unknown>>
  lockCalendar?: AdminVehicleLockRecord[]
  operationRecords?: AdminVehicleOperationRecord[]
  transferRecords?: AdminVehicleTransferRecord[]
  recentOrders?: Array<Record<string, unknown>>
  createdAt: string
  updatedAt?: string
}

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

export interface AdminVehicleModelRecord {
  id: string
  code: string
  name: string
  brand: string
  model: string
  type: string
  defaultDailyPrice: number
  seats: number
  beds: number
  transmission: string
  fuelType: string
  description?: string
  image?: string
  images: string[]
  features: string[]
  tags: string[]
  status: string
  createdAt: string
  updatedAt?: string
}

export interface AdminVehicleModelListQuery {
  keyword?: string
  status?: string
  page?: number
  pageSize?: number
}

export interface AdminVehicleModelListPayload {
  models: AdminVehicleModelRecord[]
  pagination: PaginationPayload
}

export interface UpsertAdminVehicleModelParams {
  modelId?: string
  code?: string
  name?: string
  brand?: string
  model?: string
  type?: string
  defaultDailyPrice?: number
  seats?: number
  beds?: number
  transmission?: string
  fuelType?: string
  description?: string
  image?: string
  images?: string[]
  features?: string[]
  tags?: string[]
  status?: string
  reason?: string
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
  vehicleId: string
  storeId?: string
  name?: string
  brand?: string
  model?: string
  type?: string
  dailyPrice?: number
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
  sourceType?: string
  operationCertificateNo?: string
  insuranceStatus?: string
  insuranceExpireAt?: string
  inspectionExpireAt?: string
  nextMaintenanceAt?: string
  assetOwner?: string
  adminNotes?: string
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

export interface CreateAdminVehicleParams extends Omit<UpdateAdminVehicleProfileParams, 'vehicleId'> {
  id?: string
  modelCatalogId: string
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
  createdAt: string
  updatedAt?: string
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
  status?: string
  reportType?: string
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
}

export interface ReviewAdminFinanceRefundParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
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
}

export interface ActionAdminFinanceGuaranteeParams {
  id: string
  action: AdminFinanceGuaranteeAction
  amount: number
  remark?: string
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

export interface AdminFinanceReconciliationSummary {
  paymentCount: number
  refundCount: number
  walletTransactionCount: number
  paymentAmount: number
  refundAmount: number
  walletIncomeAmount?: number
  walletExpenseAmount?: number
}

export interface AdminFinanceLedgerRecord {
  id: string
  postingNo: string
  sourceType: string
  sourceId: string
  businessCategory: string
  glAccountCode: string
  glAccountName: string
  direction: string
  amount: number
  currency: string
  orderId?: string | null
  orderNo?: string | null
  paymentId?: string | null
  paymentNo?: string | null
  accountId?: string | null
  description: string
  metadata?: Record<string, unknown>
  postedAt: string
  operatedById?: string | null
  createdAt: string
  updatedAt?: string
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
  occurredAt?: string
  description?: string
  relatedType?: string | null
  relatedId?: string | null
  businessCategory?: string | null
  glAccountCode?: string | null
  glAccountName?: string | null
  ledgerDirection?: string | null
  postingNo?: string | null
  ledger?: AdminFinanceLedgerRecord | null
}


export interface AdminFinanceReconciliationFileRecord {
  id: string
  fileNo: string
  channel: string
  fileName: string
  fileType: string
  storageType: string
  storageKey: string
  downloadUrl?: string | null
  checksum: string
  sizeBytes: number
  rowCount: number
  status: string
  periodStart?: string | null
  periodEnd?: string | null
  generatedAt: string
  generatedById?: string | null
  generatedBy?: Record<string, unknown> | null
  metadata?: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminFinanceReconciliationFileListPayload {
  files: AdminFinanceReconciliationFileRecord[]
  pagination: PaginationPayload
}

export interface AdminFinanceReconciliationFileListQuery {
  channel?: string
  status?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export interface AdminFinanceReconciliationFileDownloadPayload {
  file: AdminFinanceReconciliationFileRecord
  content: string
}
export interface AdminFinanceReconciliationExportPayload {
  generatedAt: string
  range: {
    from?: string | null
    to?: string | null
  }
  summary: AdminFinanceReconciliationSummary
  rows: AdminFinanceReconciliationRow[]
  file?: AdminFinanceReconciliationFileRecord
  csvText: string
}

export interface AdminFinanceReconciliationExportQuery {
  from?: string
  to?: string
  status?: string
  paymentMethod?: string
  orderNo?: string
  accountId?: string
}


export interface AdminFinanceChannelCallbackJobRecord {
  id: string
  channel: 'payment' | 'insurance' | 'bank' | string
  businessType: string
  mode: 'mock' | 'local_mock' | 'production' | string
  externalEventId: string
  signatureStatus: string
  processingStatus: string
  failureReason?: string | null
  retryCount: number
  maxRetries: number
  nextRetryAt?: string | null
  finalFailedAt?: string | null
  requestHeaders?: Record<string, unknown>
  requestPayload?: Record<string, unknown>
  verifiedAt?: string | null
  processedAt?: string | null
  operatedById?: string | null
  operator?: Record<string, unknown> | null
  createdAt: string
  updatedAt?: string
}

export interface AdminFinanceChannelCallbackJobListPayload {
  jobs: AdminFinanceChannelCallbackJobRecord[]
  pagination: PaginationPayload
}

export interface AdminFinanceChannelCallbackJobListQuery {
  channel?: 'payment' | 'insurance' | 'bank' | string
  businessType?: string
  signatureStatus?: string
  processingStatus?: string
  page?: number
  pageSize?: number
}

export interface VerifyAdminFinanceChannelCallbackParams {
  channel: 'payment' | 'insurance' | 'bank'
  businessType: string
  mode?: 'mock' | 'local_mock' | 'production'
  externalEventId: string
  payload: Record<string, unknown>
  headers?: Record<string, string | string[]>
  maxRetries?: number
}

export interface AdminFinanceChannelCallbackVerificationPayload extends AdminFinanceChannelCallbackJobRecord {
  verification?: {
    ok: boolean
    mode: string
    reason?: string | null
    expectedSignatureConfigured?: boolean
  }
}

export interface RetryAdminFinanceChannelCallbackJobParams {
  id: string
  reason?: string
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

export interface UpdateAdminCouponStatusParams {
  couponId: string
  status: 'active' | 'inactive'
}

export interface UpdateAdminCouponStatusResult extends AdminCouponRecord {
  previousStatus: string
}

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

export interface UpdateAdminHelpCategoryParams {
  name?: string
  icon?: string
  sort?: number
  active?: boolean
}

export type AdminMembershipBenefitType = 'DISCOUNT' | 'SERVICE' | 'PRIVILEGE' | (string & {})

export interface AdminMembershipBenefitRecord {
  id: string
  name: string
  description: string
  icon: string
  type: AdminMembershipBenefitType
  value?: string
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
  type?: 'DISCOUNT' | 'SERVICE' | 'PRIVILEGE'
  value?: string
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

export interface AdminShareInviteSummaryPayload {
  totalShares: number
  totalViews: number
  totalConversions: number
  inviteRewardCount: number
  pendingRewardCount: number
  grantedRewardCount: number
  pendingRewardAmount: number
  grantedRewardAmount: number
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

export type AdminInviteRewardStatus = 'pending' | 'granted' | 'rejected' | 'frozen' | (string & {})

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
  riskStatus?: string | null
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
  status: 'pending' | 'granted' | 'rejected' | 'frozen'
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
  active?: boolean
  limitPerInviter?: number | null
  sort?: number
  reason: string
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
  failureReason?: string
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

export interface ValidateAdminNotificationTemplateVariablesParams {
  title?: string
  content?: string
  metadata?: Record<string, unknown>
}

export interface AdminNotificationTemplateValidationPayload {
  status: 'valid' | 'invalid' | string
  variables: string[]
  missingVariables: string[]
  unusedMetadataKeys: string[]
  preview: {
    title: string
    content: string
  }
}

export interface RetryAdminNotificationMessageParams {
  metadata?: Record<string, unknown>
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
  type: string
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
  page?: number
  pageSize?: number
}

export interface OrderListPayload {
  orders: OrderRecord[]
  list?: OrderRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export type AdminCampsiteType = 'lake' | 'forest' | 'desert' | 'grassland' | (string & {})
export type AdminCampsiteBookingStatus = 'pending_payment' | 'paid' | 'cancelled' | (string & {})
export type AdminCampsitePaymentStatus = 'pending' | 'success' | 'unpaid' | (string & {})

export interface AdminCampsiteRecord {
  id: string
  cityId: string
  cityName: string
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
export type AdminTourBookingStatus = 'pending_payment' | 'paid' | 'cancelled' | (string & {})
export type AdminTourPaymentStatus = 'pending' | 'success' | 'unpaid' | (string & {})

export interface AdminTourRecord {
  id: string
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

export interface UpdateAdminTourProfileParams {
  tourId: string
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

export interface AdminHomeContentDraft {
  banners: ContentBannerItem[]
  notices: ContentNoticeItem[]
}

export interface AdminHomeContentDifference {
  targetType: 'banner' | 'notice' | string
  changeType: 'added' | 'updated' | 'removed' | string
  targetId: string
  label: string
  before?: ContentBannerItem | ContentNoticeItem | null
  after?: ContentBannerItem | ContentNoticeItem | null
}

export interface AdminHomeContentValidationIssue {
  targetType: 'banner' | 'notice' | string
  targetId: string
  field: string
  message: string
}

export interface AdminHomeContentDiffSummary {
  bannerAdded?: number
  bannerUpdated?: number
  bannerRemoved?: number
  noticeAdded?: number
  noticeUpdated?: number
  noticeRemoved?: number
  totalChanges?: number
}

export interface AdminHomeContentImpactScope {
  channel: string
  affectedUserLabel: string
  estimatedAffectedUsers?: number
  apiPaths: string[]
  adminPath?: string
}

export interface AdminHomeContentPreviewPayload {
  status: 'valid' | 'invalid' | string
  current: AdminHomeContentDraft
  draft: AdminHomeContentDraft
  validationIssues: AdminHomeContentValidationIssue[]
  differences: AdminHomeContentDifference[]
  diffSummary: AdminHomeContentDiffSummary
  impactScope: AdminHomeContentImpactScope
}

export interface PublishAdminHomeContentParams extends AdminHomeContentDraft {
  reason: string
}

export interface PublishAdminHomeContentPayload extends AdminHomeContentDraft {
  status: 'published' | string
  snapshotId: string
  diffSummary: AdminHomeContentDiffSummary
  impactScope: AdminHomeContentImpactScope
}

export interface RollbackAdminHomeContentParams {
  snapshotId: string
  reason: string
}

export interface RollbackAdminHomeContentPayload extends AdminHomeContentDraft {
  status: 'rolled_back' | string
  snapshotId: string
  impactScope: AdminHomeContentImpactScope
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
  contactName?: string
  contactPhone?: string
  remarks?: string | null
  note?: string | null
  acceptedAt?: string | null
  startedAt?: string | null
  completedAt?: string | null
  createdAt: string
  updatedAt?: string
}

export interface FulfillmentTaskQuery {
  status?: string
  taskType?: string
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
  taskType: OrderFulfillmentTaskType
  assigneeId?: string
  dueAt?: string
}

export interface AssignFulfillmentTaskParams {
  assigneeId: string
  dueAt?: string
}

export interface AdminWorkbenchPayload {
  summary: {
    total: number
    pending: number
    accepted: number
    inProgress: number
    completed: number
    unassigned: number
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
  sessionSummary: SystemAccountSessionSummary
  createdAt: string
  updatedAt?: string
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

export interface SystemRoleRecord extends UserRole {
  description?: string
  permissions: string[]
  updatedAt?: string | null
}

export interface SystemRoleListPayload {
  roles: SystemRoleRecord[]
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
