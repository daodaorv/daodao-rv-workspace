import type { AdminChannelCallbackStatus, AdminProductionChannelSignatureFields, PaginationPayload } from './shared'

export interface AdminAftersaleAssetUploadPayload {
  id: string
  assetId?: string
  mimeType: string
  url?: string
  publicPath?: string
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
  imageAssetIds: string[]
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
  imageAssetIds?: string[]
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
  assetIds: string[]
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
  orderId?: string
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
  assetIds?: string[]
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
  assetIds: string[]
  status: AdminIncidentExpenseStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  taxValidationStatus: AdminIncidentExpenseTaxValidationStatus
  taxValidationRemark?: string | null
  taxValidationAssetIds: string[]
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
  orderId?: string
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
  assetIds?: string[]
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
  assetIds?: string[]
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
  assetIds: string[]
  paidAmount?: number | null
  paymentMethod?: string | null
  paymentReferenceNo?: string | null
  paymentProofAssetIds: string[]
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
  orderId?: string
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
  assetIds?: string[]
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
  paymentProofAssetIds?: string[]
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

export interface AdminIncidentReconciliationExportQuery {
  from?: string
  to?: string
  status?: string
  expenseType?: string
  orderId?: string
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
  orderId?: string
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
