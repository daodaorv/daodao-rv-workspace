import type { AdminCampsiteBookingRecord, AdminCampsiteBookingStatus, AdminCampsitePaymentStatus, AdminCampsiteRecord, CreateAdminCampsiteBookingRefundParams, ReviewAdminCampsiteRefundParams, UpdateAdminCampsiteBookingStatusParams } from '@/api/types/campsites'

export type CampsiteBookingPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeCampsiteRecord = Partial<Record<keyof AdminCampsiteRecord, unknown>>
type UnsafeCampsiteBookingRecord = Partial<Record<keyof AdminCampsiteBookingRecord, unknown>>
type PermissionSet = ReadonlySet<string>

const CAMPSITE_BOOKING_ACTION_CODE = 'campsite.bookings.operate'

export function evaluateCampsiteBookingsLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function buildForbiddenAction(actionCode: string, message: string) {
  return {
    status: 'forbidden',
    actionCode,
    message
  } as const
}

function checkActionPermission(permissionSet: PermissionSet | undefined, actionCode: string, message: string) {
  return permissionSet && !permissionSet.has(actionCode) ? buildForbiddenAction(actionCode, message) : null
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value : undefined
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBookingInsurancePlan(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const record = value as Record<string, unknown>
  return {
    id: normalizeString(record.id),
    name: normalizeString(record.name),
    fee: normalizeNumber(record.fee)
  }
}

function normalizeAdditionalServices(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item) => ({
      id: normalizeString(item.id),
      name: normalizeString(item.name),
      quantity: normalizeNumber(item.quantity),
      perPerson: normalizeBoolean(item.perPerson),
      price: normalizeNumber(item.price),
      totalPrice: normalizeNumber(item.totalPrice)
    }))
    .filter((item) => item.id && item.name)
}

function normalizePositiveNumber(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(normalizeString(value))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : fallback
}

export function normalizeCampsiteBookingFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeCampsitePayload(item: UnsafeCampsiteRecord): AdminCampsiteRecord {
  return {
    id: normalizeString(item.id),
    cityId: normalizeString(item.cityId),
    cityName: normalizeString(item.cityName),
    name: normalizeString(item.name),
    type: normalizeString(item.type),
    minPrice: normalizeNumber(item.minPrice),
    isHot: normalizeBoolean(item.isHot),
    address: normalizeString(item.address),
    rating: normalizeNumber(item.rating),
    reviewCount: normalizeNumber(item.reviewCount),
    siteTypeCount: normalizeNumber(item.siteTypeCount),
    totalStock: normalizeNumber(item.totalStock),
    bookingCount: normalizeNumber(item.bookingCount)
  }
}

export function normalizeCampsiteBookingPayload(
  item: UnsafeCampsiteBookingRecord
): AdminCampsiteBookingRecord {
  return {
    ...(typeof item.canOperate === 'boolean' ? { canOperate: item.canOperate } : {}),
    ...(Array.isArray(item.refunds) ? { refunds: item.refunds.filter(refund => refund && typeof refund === 'object').map(refund => ({ refundNo: normalizeString(refund.refundNo), status: normalizeString(refund.status), statusText: normalizeString(refund.statusText), amount: normalizeNumber(refund.amount) })) } : {}),
    id: normalizeString(item.id),
    orderNo: normalizeString(item.orderNo),
    status: normalizeString(item.status) as AdminCampsiteBookingStatus,
    statusText: normalizeOptionalString(item.statusText),
    campsiteId: normalizeString(item.campsiteId),
    campsiteName: normalizeString(item.campsiteName),
    siteTypeId: normalizeString(item.siteTypeId),
    siteTypeName: normalizeString(item.siteTypeName),
    checkInDate: normalizeString(item.checkInDate),
    checkOutDate: normalizeString(item.checkOutDate),
    guests: normalizeNumber(item.guests),
    contactName: normalizeString(item.contactName),
    contactPhone: normalizeString(item.contactPhone),
    insurancePlan: normalizeBookingInsurancePlan(item.insurancePlan),
    insurancePlanId: normalizeOptionalString(item.insurancePlanId) ?? null,
    insurancePlanName: normalizeOptionalString(item.insurancePlanName) ?? null,
    additionalServices: normalizeAdditionalServices(item.additionalServices),
    siteFee: normalizeNumber(item.siteFee),
    cleaningFee: normalizeNumber(item.cleaningFee),
    insuranceFee: normalizeNumber(item.insuranceFee),
    servicesFee: normalizeNumber(item.servicesFee),
    couponDiscount: normalizeNumber(item.couponDiscount),
    totalAmount: normalizeNumber(item.totalAmount),
    actualAmount: normalizeNumber(item.actualAmount),
    paymentStatus: normalizeString(item.paymentStatus) as AdminCampsitePaymentStatus,
    paymentMethod: normalizeOptionalString(item.paymentMethod),
    createdAt: normalizeString(item.createdAt)
  }
}

export function formatCampsiteBookingExtras(booking: AdminCampsiteBookingRecord | null | undefined) {
  if (!booking) {
    return {
      insuranceLabel: '未选择保险',
      servicesLabel: '未选择附加服务',
      servicesCount: 0
    }
  }

  const insuranceName = normalizeString(booking.insurancePlan?.name) || normalizeString(booking.insurancePlanName)
  const insuranceFee = normalizeNumber(booking.insurancePlan?.fee ?? booking.insuranceFee)
  const additionalServices = Array.isArray(booking.additionalServices) ? booking.additionalServices : []
  const servicesLabel = additionalServices.length > 0
    ? additionalServices
        .map((item) => `${item.name} x${item.quantity}`)
        .join('、')
    : '未选择附加服务'

  return {
    insuranceLabel: insuranceName ? `${insuranceName} ${insuranceFee > 0 ? `¥${insuranceFee.toFixed(2)}` : ''}`.trim() : '未选择保险',
    servicesLabel,
    servicesCount: additionalServices.length
  }
}

export function normalizeCampsiteBookingPagination(
  value: Partial<Record<keyof CampsiteBookingPaginationState, unknown>> | null | undefined,
  fallback: CampsiteBookingPaginationState,
  bookingCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, bookingCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeCampsiteBookingsPagePayload(
  payload: {
    campsites: unknown
    bookings: unknown
    pagination?: Partial<Record<keyof CampsiteBookingPaginationState, unknown>> | null
  },
  fallbackPagination: CampsiteBookingPaginationState
) {
  const campsites = Array.isArray(payload.campsites)
    ? payload.campsites.map((item) => normalizeCampsitePayload(item as UnsafeCampsiteRecord))
    : []
  const bookings = Array.isArray(payload.bookings)
    ? payload.bookings.map((item) => normalizeCampsiteBookingPayload(item as UnsafeCampsiteBookingRecord))
    : []

  return {
    campsites,
    bookings,
    pagination: normalizeCampsiteBookingPagination(payload.pagination, fallbackPagination, bookings.length)
  }
}

export function buildCampsiteRefundCreatePlan(options: {
  activeOrderNo: string
  booking: AdminCampsiteBookingRecord | null | undefined
  amount: unknown
  reason: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeOrderNo) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, 'campsite.resources.manage', '暂无营地退款发起权限')
  if (forbidden) {
    return forbidden
  }

  const orderNo = normalizeString(options.booking?.orderNo)
  if (!orderNo) {
    return { status: 'invalid', message: 'missing order no' } as const
  }
  if (options.booking?.status !== 'paid' || options.booking.paymentStatus !== 'success') {
    return { status: 'invalid', message: '仅已支付营地订单可发起退款' } as const
  }

  const amount = normalizePositiveNumber(options.amount)
  if (amount <= 0) {
    return { status: 'invalid', message: '请输入退款金额' } as const
  }
  if (amount > normalizeNumber(options.booking.actualAmount)) {
    return { status: 'invalid', message: '退款金额不能超过订单实付金额' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: '请输入退款原因' } as const
  }

  const payload: CreateAdminCampsiteBookingRefundParams = { orderNo, amount, reason }
  return { status: 'ready', orderNo, payload } as const
}

export function buildCampsiteRefundReviewPlan(options: {
  activeRefundNo: string
  refundNo: unknown
  action: unknown
  remark?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeRefundNo) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, 'campsite.resources.manage', '暂无营地退款审核权限')
  if (forbidden) {
    return forbidden
  }

  const refundNo = normalizeString(options.refundNo)
  if (!refundNo) {
    return { status: 'invalid', message: 'missing refund no' } as const
  }
  const action = normalizeString(options.action)
  if (action !== 'approve' && action !== 'reject') {
    return { status: 'invalid', message: '请选择审核动作' } as const
  }

  const remark = normalizeString(options.remark)
  const payload: ReviewAdminCampsiteRefundParams = {
    refundNo,
    action,
    ...(remark ? { remark } : {})
  }
  return { status: 'ready', refundNo, payload } as const
}

const CAMPSITE_BOOKING_PROGRESS_FLOW = {
  paid: 'confirmed',
  confirmed: 'checked_in',
  checked_in: 'checked_out',
  checked_out: 'completed'
} as const

const CAMPSITE_BOOKING_PROGRESS_LABELS: Record<string, string> = {
  confirmed: '确认预订',
  checked_in: '办理入住',
  checked_out: '办理离营',
  completed: '完成归档'
}

export function getNextCampsiteBookingStatus(booking: AdminCampsiteBookingRecord | null | undefined) {
  if (!booking) {
    return ''
  }

  const normalizedStatus = normalizeString(booking.status)
  if (normalizedStatus === 'paid' && normalizeString(booking.paymentStatus) !== 'success') {
    return ''
  }

  return CAMPSITE_BOOKING_PROGRESS_FLOW[normalizedStatus as keyof typeof CAMPSITE_BOOKING_PROGRESS_FLOW] ?? ''
}

export function getCampsiteBookingProgressLabel(status: string) {
  return CAMPSITE_BOOKING_PROGRESS_LABELS[status] ?? '推进状态'
}

export function buildCampsiteBookingStatusUpdatePlan(options: {
  booking: AdminCampsiteBookingRecord | null | undefined
  activeOrderNo?: string
  remark?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeOrderNo) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_BOOKING_ACTION_CODE, '暂无营地预订业务节点处理权限')
  if (forbidden) {
    return forbidden
  }

  const booking = options.booking
  const orderNo = normalizeString(booking?.orderNo)
  const nextStatus = getNextCampsiteBookingStatus(booking)

  if (!orderNo || !nextStatus) {
    return {
      status: 'invalid',
      message: '当前预订没有待处理业务节点'
    } as const
  }

  const remark = normalizeString(options.remark)
  const payload: UpdateAdminCampsiteBookingStatusParams = {
    orderNo,
    status: nextStatus as UpdateAdminCampsiteBookingStatusParams['status'],
    ...(remark ? { remark } : {})
  }

  return {
    status: 'ready',
    orderNo,
    nextStatus,
    payload
  } as const
}
