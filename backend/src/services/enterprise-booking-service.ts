import { customAlphabet } from 'nanoid'
import type { EnterpriseBookingRequest, Store } from '@prisma/client'
import { centsToYuan } from '../routes/admin-helpers.js'

const requestNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

export type EnterpriseBookingRequestWithRelations = EnterpriseBookingRequest & {
  pickupStore?: Pick<Store, 'id' | 'name' | 'cityId'> | null
  returnStore?: Pick<Store, 'id' | 'name' | 'cityId'> | null
}

export const ENTERPRISE_BOOKING_STATUS_TEXT: Record<string, string> = {
  pending: '待运营评估',
  reviewing: '评估中',
  approved: '已通过',
  rejected: '已拒绝',
  converted: '已转为订单跟进',
  cancelled: '已取消'
}

export const ENTERPRISE_BOOKING_READINESS_TEXT: Record<string, string> = {
  not_required: '无需处理',
  pending: '待补齐',
  ready: '已就绪',
  signed: '线下已签约',
  approved: '授信已通过',
  blocked: '受阻'
}

export function yuanToCents(value: number) {
  return Math.round(value * 100)
}

export function generateEnterpriseBookingRequestNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `EB${y}${m}${d}${requestNoAlphabet()}`
}

function getReadinessStatus(input: { required: boolean; status: string }) {
  return input.required ? input.status : 'not_required'
}

function getReadinessSummary(request: EnterpriseBookingRequest) {
  const items = [
    {
      code: 'contract',
      label: '合同',
      required: request.contractRequired,
      status: getReadinessStatus({ required: request.contractRequired, status: request.contractStatus })
    },
    {
      code: 'invoice',
      label: '发票',
      required: request.invoiceRequired,
      status: getReadinessStatus({ required: request.invoiceRequired, status: request.invoiceStatus })
    },
    {
      code: 'credit',
      label: '授信',
      required: request.creditRequired,
      status: getReadinessStatus({ required: request.creditRequired, status: request.creditStatus })
    },
    {
      code: 'settlement',
      label: '对公结算',
      required: true,
      status: request.settlementStatus
    }
  ].map((item) => ({
    ...item,
    statusText: Object.hasOwn(ENTERPRISE_BOOKING_READINESS_TEXT, item.status)
      ? ENTERPRISE_BOOKING_READINESS_TEXT[item.status]
      : '状态待核查'
  }))

  const requiredItems = items.filter((item) => item.required)
  const readyItems = requiredItems.filter((item) => ['ready', 'signed', 'approved'].includes(item.status))
  const blockedItems = requiredItems.filter((item) => item.status === 'blocked')

  return {
    items,
    requiredTotal: requiredItems.length,
    readyTotal: readyItems.length,
    blockedTotal: blockedItems.length,
    allRequiredReady: requiredItems.length > 0 && readyItems.length === requiredItems.length
  }
}

export function toEnterpriseBookingRequestPayload(request: EnterpriseBookingRequestWithRelations) {
  return {
    id: request.id,
    requestNo: request.requestNo,
    accountId: request.accountId,
    companyName: request.companyName,
    contactName: request.contactName,
    contactPhone: request.contactPhone,
    contactEmail: request.contactEmail ?? '',
    businessScenario: request.businessScenario,
    vehicleCount: request.vehicleCount,
    attendeeCount: request.attendeeCount,
    startTime: request.startTime.toISOString(),
    endTime: request.endTime.toISOString(),
    pickupCity: request.pickupCity ?? '',
    pickupStoreId: request.pickupStoreId ?? '',
    pickupStoreName: request.pickupStore?.name ?? '',
    returnStoreId: request.returnStoreId ?? '',
    returnStoreName: request.returnStore?.name ?? '',
    itinerary: request.itinerary ?? '',
    budgetAmount: request.budgetAmount === null ? null : centsToYuan(request.budgetAmount),
    contractRequired: request.contractRequired,
    invoiceRequired: request.invoiceRequired,
    creditRequired: request.creditRequired,
    settlementMethod: request.settlementMethod,
    contractStatus: request.contractStatus,
    invoiceStatus: request.invoiceStatus,
    creditStatus: request.creditStatus,
    settlementStatus: request.settlementStatus,
    readinessSummary: getReadinessSummary(request),
    status: request.status,
    statusText: Object.hasOwn(ENTERPRISE_BOOKING_STATUS_TEXT, request.status)
      ? ENTERPRISE_BOOKING_STATUS_TEXT[request.status]
      : '状态待核查',
    riskNotes: request.riskNotes ?? '',
    reviewRemark: request.reviewRemark ?? '',
    reviewedAt: request.reviewedAt?.toISOString() ?? null,
    reviewedById: request.reviewedById ?? null,
    approvedAt: request.approvedAt?.toISOString() ?? null,
    rejectedAt: request.rejectedAt?.toISOString() ?? null,
    metadata: request.metadata,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString()
  }
}
