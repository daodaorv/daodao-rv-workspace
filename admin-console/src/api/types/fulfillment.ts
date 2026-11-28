export interface ChangeOrderFulfillmentVehicleParams {
  orderIdOrOrderNo: string
  vehicleId: string
  reason?: string
  quoteVersion?: string
}

export interface FulfillmentVehicleQuote {
  quoteVersion: string
  oldAmount: number
  newAmount: number
  topUpAmount: number
  refundAmount: number
  originalRentalAmount: number
  newRentalAmount: number
  unchangedFeesAmount: number
  couponDiscount: number
}

export interface ChangeOrderFulfillmentVehicleResult {
  id: string
  orderNo: string
  status: string
  vehicleId: string
  vehicleName: string
  licensePlate?: string | null
  fulfillmentTaskId: string | null
  fulfillmentTaskNo: string | null
  fulfillmentTaskCreated?: boolean
  dueAt: string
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
  canOperate?: boolean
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
  assetIds?: string[]
}

export interface FulfillmentTaskCompletionIssueReport {
  code: string
  severity?: string
  resolved?: boolean
  remark?: string
  assetIds?: string[]
}

export interface FulfillmentTaskCompletionResultInput {
  resultType: string
  summary?: string
  mileage?: number
  costCents?: number
  assetIds?: string[]
  checklist?: FulfillmentTaskCompletionChecklistItem[]
  metrics?: Record<string, unknown>
  issueReports?: FulfillmentTaskCompletionIssueReport[]
}

export interface FulfillmentTaskEvidenceUploadPayload {
  id: string
  mimeType: string
}

export interface FulfillmentTaskAssetIntakeInput {
  vehicleId: string
  licensePlate: string
  vehicleStatus?: 'available' | 'maintenance' | 'offline'
  imageAssetId?: string
  photoAssetIds?: string[]
  signatureAssetId: string
  contractNo: string
  contractFileAssetId: string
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
