import type { PaginationPayload } from './shared'

export type VehicleCooperationTerms = { startsAt: string; endsAt: string } & (
  { mode: 'points'; platformBasisPoints: number } | { mode: 'floor'; dailyCents: number }
)

export interface AdminVehicleRecord {
  brandModelProfileId?: string | null
  cooperationTerms?: VehicleCooperationTerms | null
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
  richContent?: unknown
  image?: string
  images?: unknown[]
  features?: unknown[]
  parameters?: Record<string, unknown>
  
  dimensions?: { lengthMm?: number; widthMm?: number; heightMm?: number }
  tags?: unknown[]
  licensePlate?: string | null
  sourceType?: 'self_operated' | 'hosting' | 'agency' | 'partner' | (string & {}) | null
  sourceOwnerId?: string | null
  intakeAt?: string | null
  operationCertificateNo?: string | null
  insuranceStatus?: string | null
  insuranceExpireAt?: string | null
  inspectionExpireAt?: string | null
  nextMaintenanceAt?: string | null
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
  assetIds: string[]
  createdById?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface AdminVehicleListQuery {
  sourceType?: string
  sourceOwnerId?: string
  cooperationMode?: VehicleCooperationTerms['mode']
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
  cooperationTerms?: VehicleCooperationTerms | null
  businessForms?: string[]
  mileage?: number
  vehicleId: string
  storeId?: string
  name?: string
  seats?: number
  beds?: number
  transmission?: string
  fuelType?: string
  description?: string
  richContent?: unknown
  mediaUploadSessionIds?: string[]
  image?: string
  images?: string[]
  features?: string[]
  parameters?: Record<string, unknown>
  
  dimensions?: { lengthMm?: number; widthMm?: number; heightMm?: number }
  tags?: string[]
  licensePlate?: string
  sourceType?: 'self_operated' | 'hosting' | 'agency' | 'partner' | (string & {})
  sourceOwnerId?: string
  intakeAt?: string
  operationCertificateNo?: string
  insuranceStatus?: string
  insuranceExpireAt?: string
  inspectionExpireAt?: string
  nextMaintenanceAt?: string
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
  assetIds?: string[]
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
  assetIds?: string[]
}

export interface RetireAdminVehicleResult {
  vehicle: AdminVehicleRecord
  operationRecord: AdminVehicleOperationRecord
}

export interface CreateAdminVehicleParams extends Omit<UpdateAdminVehicleProfileParams, 'vehicleId'> {
  mediaUploadSessionIds?: string[]
  name: string
  brand: string
  model: string
  vehicleType: string
  brandModelProfileId: string
  storeId: string
  licensePlate: string
  status?: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning' | string
  reason: string
}

