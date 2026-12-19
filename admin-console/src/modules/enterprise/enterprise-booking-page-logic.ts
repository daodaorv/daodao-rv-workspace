import type { CreateEnterpriseBookingParams, EnterpriseBookingListPayload, EnterpriseBookingListSummary, EnterpriseBookingReadinessStatus, EnterpriseBookingRecord, EnterpriseBookingScenario, EnterpriseBookingSettlementMethod, EnterpriseBookingStatus, UpdateEnterpriseBookingParams } from '@/api/types/enterprise'

export const ENTERPRISE_BOOKING_STATUS_OPTIONS: Array<{ value: EnterpriseBookingStatus | ''; label: string }> = [
  { value: '', label: '全部状态' },
  { value: 'pending', label: '待运营评估' },
  { value: 'reviewing', label: '评估中' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已拒绝' },
  { value: 'converted', label: '已转为订单跟进' },
  { value: 'cancelled', label: '已取消' }
]

export const ENTERPRISE_BOOKING_SCENARIO_OPTIONS: Array<{ value: EnterpriseBookingScenario | ''; label: string }> = [
  { value: '', label: '全部场景' },
  { value: 'enterprise_rental', label: '企业租车' },
  { value: 'team_building', label: '团建活动' },
  { value: 'event_support', label: '活动保障' },
  { value: 'long_term_contract', label: '长期用车' }
]

export const ENTERPRISE_READINESS_OPTIONS: Array<{ value: EnterpriseBookingReadinessStatus; label: string }> = [
  { value: 'not_required', label: '无需处理' },
  { value: 'pending', label: '待补齐' },
  { value: 'ready', label: '已就绪' },
  { value: 'blocked', label: '受阻' }
]

export const ENTERPRISE_SETTLEMENT_OPTIONS: Array<{ value: EnterpriseBookingSettlementMethod; label: string }> = [
  { value: 'offline_bank_transfer', label: '对公转账' },
  { value: 'platform_balance', label: '平台余额' },
  { value: 'monthly_settlement', label: '月结授信' }
]

export interface EnterpriseBookingReviewDraft {
  status: EnterpriseBookingStatus
  contractStatus: EnterpriseBookingReadinessStatus
  invoiceStatus: EnterpriseBookingReadinessStatus
  creditStatus: EnterpriseBookingReadinessStatus
  settlementStatus: EnterpriseBookingReadinessStatus
  riskNotes: string
  reviewRemark: string
}

export interface EnterpriseBookingCreateDraft {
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
  returnStoreId: string
  itinerary: string
  budgetAmount: number
  contractRequired: boolean
  invoiceRequired: boolean
  creditRequired: boolean
  settlementMethod: EnterpriseBookingSettlementMethod
  riskNotes: string
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizePositiveInteger(value: unknown, fallback = 1) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function normalizePositiveNumber(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export function normalizeEnterpriseBookingPayload(payload: EnterpriseBookingListPayload | null | undefined): EnterpriseBookingListPayload {
  return {
    requests: Array.isArray(payload?.requests) ? payload.requests : [],
    summary: {
      total: Number(payload?.summary?.total ?? 0),
      pendingCount: Number(payload?.summary?.pendingCount ?? 0),
      reviewingCount: Number(payload?.summary?.reviewingCount ?? 0),
      approvedCount: Number(payload?.summary?.approvedCount ?? 0),
      convertedCount: Number(payload?.summary?.convertedCount ?? 0),
      blockedReadinessCount: Number(payload?.summary?.blockedReadinessCount ?? 0),
      budgetAmount: Number(payload?.summary?.budgetAmount ?? 0)
    },
    pagination: {
      current: Number(payload?.pagination?.current ?? 1),
      pageSize: Number(payload?.pagination?.pageSize ?? 20),
      total: Number(payload?.pagination?.total ?? 0),
      pages: Number(payload?.pagination?.pages ?? 0)
    }
  }
}

export function createEmptyEnterpriseBookingSummary(): EnterpriseBookingListSummary {
  return {
    total: 0,
    pendingCount: 0,
    reviewingCount: 0,
    approvedCount: 0,
    convertedCount: 0,
    blockedReadinessCount: 0,
    budgetAmount: 0
  }
}

export function createDefaultEnterpriseBookingDraft(): EnterpriseBookingCreateDraft {
  return {
    accountId: '',
    companyName: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    businessScenario: 'team_building',
    vehicleCount: 1,
    attendeeCount: 1,
    startTime: '',
    endTime: '',
    pickupCity: '',
    pickupStoreId: '',
    returnStoreId: '',
    itinerary: '',
    budgetAmount: 0,
    contractRequired: true,
    invoiceRequired: true,
    creditRequired: false,
    settlementMethod: 'offline_bank_transfer',
    riskNotes: ''
  }
}

export function createEnterpriseBookingReviewDraft(request: EnterpriseBookingRecord): EnterpriseBookingReviewDraft {
  return {
    status: request.status === 'pending' ? 'reviewing' : request.status,
    contractStatus: request.contractStatus,
    invoiceStatus: request.invoiceStatus,
    creditStatus: request.creditStatus,
    settlementStatus: request.settlementStatus,
    riskNotes: request.riskNotes ?? '',
    reviewRemark: request.reviewRemark ?? ''
  }
}

export function buildCreateEnterpriseBookingPayload(draft: EnterpriseBookingCreateDraft): CreateEnterpriseBookingParams {
  const companyName = normalizeString(draft.companyName)
  const contactName = normalizeString(draft.contactName)
  const contactPhone = normalizeString(draft.contactPhone)
  const startTime = normalizeString(draft.startTime)
  const endTime = normalizeString(draft.endTime)

  if (!companyName || !contactName || !contactPhone || !startTime || !endTime) {
    throw new Error('请补齐企业名称、联系人、手机号和用车时间')
  }

  if (!/^1[3-9]\d{9}$/.test(contactPhone)) throw new Error('请输入正确的联系人手机号')

  return {
    companyName,
    contactName,
    contactPhone,
    businessScenario: draft.businessScenario,
    vehicleCount: normalizePositiveInteger(draft.vehicleCount),
    attendeeCount: normalizePositiveInteger(draft.attendeeCount),
    startTime,
    endTime,
    contractRequired: draft.contractRequired,
    invoiceRequired: draft.invoiceRequired,
    creditRequired: draft.creditRequired,
    settlementMethod: draft.settlementMethod,
    ...(normalizeString(draft.accountId) ? { accountId: normalizeString(draft.accountId) } : {}),
    ...(normalizeString(draft.contactEmail) ? { contactEmail: normalizeString(draft.contactEmail) } : {}),
    ...(normalizeString(draft.pickupCity) ? { pickupCity: normalizeString(draft.pickupCity) } : {}),
    ...(normalizeString(draft.pickupStoreId) ? { pickupStoreId: normalizeString(draft.pickupStoreId) } : {}),
    ...(normalizeString(draft.returnStoreId) ? { returnStoreId: normalizeString(draft.returnStoreId) } : {}),
    ...(normalizeString(draft.itinerary) ? { itinerary: normalizeString(draft.itinerary) } : {}),
    ...(normalizePositiveNumber(draft.budgetAmount) > 0 ? { budgetAmount: normalizePositiveNumber(draft.budgetAmount) } : {}),
    ...(normalizeString(draft.riskNotes) ? { riskNotes: normalizeString(draft.riskNotes) } : {})
  }
}

export function buildEnterpriseBookingReviewPayload(
  request: EnterpriseBookingRecord,
  draft: EnterpriseBookingReviewDraft
): UpdateEnterpriseBookingParams {
  return {
    id: request.requestNo || request.id,
    status: draft.status,
    contractStatus: draft.contractStatus,
    invoiceStatus: draft.invoiceStatus,
    creditStatus: draft.creditStatus,
    settlementStatus: draft.settlementStatus,
    riskNotes: normalizeString(draft.riskNotes) || null,
    reviewRemark: normalizeString(draft.reviewRemark) || null
  }
}

export function getEnterpriseBookingScenarioLabel(value: string) {
  return ENTERPRISE_BOOKING_SCENARIO_OPTIONS.find((item) => item.value === value)?.label ?? value
}

export function getEnterpriseSettlementLabel(value: string) {
  return ENTERPRISE_SETTLEMENT_OPTIONS.find((item) => item.value === value)?.label ?? value
}

export function getEnterpriseReadinessTagType(value: string) {
  if (value === 'ready' || value === 'not_required') {
    return 'success'
  }
  if (value === 'blocked') {
    return 'danger'
  }
  return 'warning'
}

export function getEnterpriseStatusTagType(value: string) {
  if (value === 'approved' || value === 'converted') {
    return 'success'
  }
  if (value === 'rejected' || value === 'cancelled') {
    return 'danger'
  }
  if (value === 'reviewing') {
    return 'warning'
  }
  return 'info'
}
