import type { UserRole } from './auth'
import type { PaginationPayload } from './shared'

export type SystemAccountStatus = 'active' | 'disabled' | 'frozen' | (string & {})

export interface SystemAccountSessionSummary {
  activeSessionCount: number
  lastLoginAt?: string | null
}

export interface StaffAssignment {
  staffScope: 'headquarters' | 'store'
  storeIds: string[]
}

export interface ScopedStaffAssignments {
  headquartersRoleCodes: string[]
  stores: { storeId: string; roleCodes: string[] }[]
}

export interface SystemAccountRecord {
  assignments?: ScopedStaffAssignments
  staffScope?: StaffAssignment['staffScope']
  stores?: { id: string; name: string }[]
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

export interface UpdateSystemAccountRolesParams extends StaffAssignment {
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

export interface InviteSystemAccountParams extends StaffAssignment {
  phone: string
  nickname: string
  roleCode: string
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

export type SystemSettingsCategory = 'map' | 'payment' | 'store_fee' | 'wechat' | 'alipay' | 'contract' | 'oss' | 'notification' | 'telematics'

export interface SystemMapSettings {
  keys: Array<{ id?: string; name: string; key: string; enabled: boolean }>
}

export interface MapKeyHealth {
  id: string
  name: string
  maskedKey: string
  enabled: boolean
  status: 'healthy' | 'unhealthy'
  consecutiveFailures: number
  lastCheckedAt: string | null
  errorType: 'invalid' | 'rate_limit' | 'permission' | 'network' | 'upstream' | null
}

export interface MapKeyHealthPayload {
  keys: MapKeyHealth[]
  availableCount: number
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
  perKmFeeCents: number
  vehicleDepositCents: number
  violationDepositCents: number
}

export interface SystemWechatSettings {
  enabled: boolean
  appId: string
  appSecret: string
  mchId: string
  apiV3Key: string
  callbackOrigin: string
  publicKeyId: string
  merchantCert: { fileName: string; uploadedAt: string; serialNo: string } | null
  merchantKey: { fileName: string; uploadedAt: string } | null
  wechatPublicKey: { fileName: string; uploadedAt: string } | null
}

export interface SystemAlipaySettings {
  enabled: boolean
  appId: string
  signType: 'RSA2' | 'RSA'
  merchantPrivateKey: string
  alipayPublicKey: string
  notifyUrl: string
  refundNotifyUrl: string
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

export interface SystemOssSettings {
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  accessKeySecret: string
  mediaBaseUrl: string
  pathPrefix: string
}

export interface SystemNotificationSettings {
  smsEnabled: boolean
  smsProvider: string
  smsApiEndpoint: string
  smsSignName: string
  smsCallbackUrl: string
  smsTemplateOrderCreated: string
  smsTemplatePickupReminder: string
  smsTemplatePaymentSuccess: string
  smsTemplateRefundProgress: string
  smsTemplateReturnReminder: string
  smsTemplateReturnNoticeReminder: string
  smsTemplateRefundSuccess: string
  smsTemplateRefundFailed: string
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
  oss: SystemOssSettings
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
  assignmentScopes?: string[]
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
