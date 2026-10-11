export type HostingPurchaseApplicationStatus = 'pending' | 'approved' | 'rejected'

export type HostingPurchaseApplicationSource = 'new_car_apply' | 'model_booking' | (string & {})

export type HostingOwnerCarApplicationStatus = HostingPurchaseApplicationStatus | 'verify_pending' | 'verified'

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
  licenseAssetId?: string | null
  photoAssetIds?: string[]
  status: HostingOwnerCarApplicationStatus | (string & {})
  mediaStatus?: 'pending' | 'ready' | 'failed' | (string & {}) | null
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
  contractFileAssetId?: string | null
  signatureAssetId?: string | null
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
