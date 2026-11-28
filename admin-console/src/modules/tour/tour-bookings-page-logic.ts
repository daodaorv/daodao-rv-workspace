import type { AdminTourBatchStatus, AdminTourBookingRecord, AdminTourBookingStatus, AdminTourPaymentStatus, AdminTourRecord, CreateAdminTourBookingRefundParams, ReviewAdminTourRefundParams, UpdateAdminTourBookingStatusParams } from '@/api/types/tours'

export type TourBookingPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeTourRecord = Partial<Record<keyof AdminTourRecord, unknown>>
type UnsafeTourBookingRecord = Partial<Record<keyof AdminTourBookingRecord, unknown>>
type PermissionSet = ReadonlySet<string>

const TOUR_BOOKING_ACTION_CODE = 'tour.resources.manage'

export function evaluateTourBookingsLoad(state: { loading: boolean }) {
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
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

export function normalizeTourBookingFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeTourPayload(item: UnsafeTourRecord): AdminTourRecord {
  return {
    id: normalizeString(item.id),
    title: normalizeString(item.title),
    destination: normalizeString(item.destination),
    days: normalizeNumber(item.days),
    minPeople: normalizeNumber(item.minPeople),
    maxPeople: normalizeNumber(item.maxPeople),
    minPrice: normalizeNumber(item.minPrice),
    childPrice: normalizeNumber(item.childPrice),
    isHot: normalizeBoolean(item.isHot),
    status: normalizeString(item.status),
    batchCount: normalizeNumber(item.batchCount),
    activeBatchCount: normalizeNumber(item.activeBatchCount),
    bookingCount: normalizeNumber(item.bookingCount),
    createdAt: normalizeString(item.createdAt),
    updatedAt: normalizeString(item.updatedAt)
  }
}

export function normalizeTourBookingPayload(item: UnsafeTourBookingRecord): AdminTourBookingRecord {
  return {
    id: normalizeString(item.id),
    orderNo: normalizeString(item.orderNo),
    ...(Array.isArray(item.refunds) ? { refunds: item.refunds.filter(refund => refund && typeof refund === 'object').map(refund => ({ refundNo: normalizeString(refund.refundNo), status: normalizeString(refund.status), statusText: normalizeString(refund.statusText), amount: normalizeNumber(refund.amount) })) } : {}),
    status: normalizeString(item.status) as AdminTourBookingStatus,
    statusText: normalizeOptionalString(item.statusText),
    batchStatus: normalizeString(item.batchStatus) as AdminTourBatchStatus,
    batchStatusText: normalizeOptionalString(item.batchStatusText),
    tourId: normalizeString(item.tourId),
    tourTitle: normalizeString(item.tourTitle),
    destination: normalizeString(item.destination),
    batchId: normalizeString(item.batchId),
    batchDate: normalizeString(item.batchDate),
    adults: normalizeNumber(item.adults),
    children: normalizeNumber(item.children),
    guests: normalizeNumber(item.guests),
    contactName: normalizeString(item.contactName),
    contactPhone: normalizeString(item.contactPhone),
    insurancePlan: normalizeBookingInsurancePlan(item.insurancePlan),
    insurancePlanId: normalizeOptionalString(item.insurancePlanId) ?? null,
    insurancePlanName: normalizeOptionalString(item.insurancePlanName) ?? null,
    additionalServices: normalizeAdditionalServices(item.additionalServices),
    adultFee: normalizeNumber(item.adultFee),
    childFee: normalizeNumber(item.childFee),
    insuranceFee: normalizeNumber(item.insuranceFee),
    servicesFee: normalizeNumber(item.servicesFee),
    couponDiscount: normalizeNumber(item.couponDiscount),
    totalAmount: normalizeNumber(item.totalAmount),
    actualAmount: normalizeNumber(item.actualAmount),
    paymentStatus: normalizeString(item.paymentStatus) as AdminTourPaymentStatus,
    paymentMethod: normalizeOptionalString(item.paymentMethod),
    createdAt: normalizeString(item.createdAt)
  }
}

export function formatTourBookingExtras(booking: AdminTourBookingRecord | null | undefined) {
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

export function normalizeTourBookingPagination(
  value: Partial<Record<keyof TourBookingPaginationState, unknown>> | null | undefined,
  fallback: TourBookingPaginationState,
  bookingCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, bookingCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeTourBookingsPagePayload(
  payload: {
    tours: unknown
    bookings: unknown
    pagination?: Partial<Record<keyof TourBookingPaginationState, unknown>> | null
  },
  fallbackPagination: TourBookingPaginationState
) {
  const tours = Array.isArray(payload.tours)
    ? payload.tours.map((item) => normalizeTourPayload(item as UnsafeTourRecord))
    : []
  const bookings = Array.isArray(payload.bookings)
    ? payload.bookings.map((item) => normalizeTourBookingPayload(item as UnsafeTourBookingRecord))
    : []

  return {
    tours,
    bookings,
    pagination: normalizeTourBookingPagination(payload.pagination, fallbackPagination, bookings.length)
  }
}

export function buildTourRefundCreatePlan(options: {
  activeOrderNo: string
  booking: AdminTourBookingRecord | null | undefined
  amount: unknown
  reason: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeOrderNo) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_BOOKING_ACTION_CODE, '暂无旅游退款发起权限')
  if (forbidden) {
    return forbidden
  }

  const orderNo = normalizeString(options.booking?.orderNo)
  if (!orderNo) {
    return { status: 'invalid', message: 'missing order no' } as const
  }
  if (options.booking?.status !== 'paid' || options.booking.paymentStatus !== 'success') {
    return { status: 'invalid', message: '仅已支付旅游订单可发起退款' } as const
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

  const payload: CreateAdminTourBookingRefundParams = { orderNo, amount, reason }
  return { status: 'ready', orderNo, payload } as const
}

export function buildTourRefundReviewPlan(options: {
  activeRefundNo: string
  refundNo: unknown
  action: unknown
  remark?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeRefundNo) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_BOOKING_ACTION_CODE, '暂无旅游退款审核权限')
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
  const payload: ReviewAdminTourRefundParams = {
    refundNo,
    action,
    ...(remark ? { remark } : {})
  }
  return { status: 'ready', refundNo, payload } as const
}

const TOUR_BOOKING_PROGRESS_FLOW = {
  paid: 'confirmed',
  confirmed: 'departed',
  departed: 'completed'
} as const

const TOUR_BOOKING_PROGRESS_LABELS: Record<string, string> = {
  confirmed: '确认成团订单',
  departed: '标记出发',
  completed: '完成行程'
}

export function getNextTourBookingStatus(booking: AdminTourBookingRecord | null | undefined) {
  if (!booking) {
    return ''
  }

  const normalizedStatus = normalizeString(booking.status)
  if (normalizedStatus === 'paid' && normalizeString(booking.paymentStatus) !== 'success') {
    return ''
  }

  return TOUR_BOOKING_PROGRESS_FLOW[normalizedStatus as keyof typeof TOUR_BOOKING_PROGRESS_FLOW] ?? ''
}

export function getTourBookingProgressLabel(status: string) {
  return TOUR_BOOKING_PROGRESS_LABELS[status] ?? '推进状态'
}

export function buildTourBookingStatusUpdatePlan(options: {
  booking: AdminTourBookingRecord | null | undefined
  activeOrderNo?: string
  remark?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeOrderNo) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_BOOKING_ACTION_CODE, '暂无旅游订单业务节点处理权限')
  if (forbidden) {
    return forbidden
  }

  const booking = options.booking
  const orderNo = normalizeString(booking?.orderNo)
  const nextStatus = getNextTourBookingStatus(booking)

  if (!orderNo || !nextStatus) {
    return {
      status: 'invalid',
      message: '当前旅游订单没有待处理业务节点'
    } as const
  }

  const remark = normalizeString(options.remark)
  const payload: UpdateAdminTourBookingStatusParams = {
    orderNo,
    status: nextStatus as UpdateAdminTourBookingStatusParams['status'],
    ...(remark ? { remark } : {})
  }

  return {
    status: 'ready',
    orderNo,
    nextStatus,
    payload
  } as const
}
