import { freezeRentalShareReward } from '../../services/rental-share-reward.js'
import { resolveRentalCommissionAtBooking } from '../../services/rental-commission.js'
import { scheduleRentalReturnSms } from '../../services/rental-return-sms-service.js'
import { reschedulePlatformReturn } from '../../services/handoff-platform-plan.js'
import { hostingAllowsNewRental, requireListedHostingForRental } from '../../services/hosting-rental-admission.js'
import { queryOnlinePayment } from '../../services/online-payment-gateway.js'
import { toCustomerRentalPayment, toCustomerRentalRefund } from '../../services/customer-rental-transactions.js'
import { advanceRentalAfterIncidentTopUp } from '../../services/rental-incident-top-up.js'
import { isRentalVehicleChange } from '../../services/rental-payment-progression-service.js'
import { listRentalMembershipBenefits, rentalBenefitSelectionSchema, reserveRentalMembershipBenefits } from '../../services/rental-membership-benefit-service.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { loadVehicleRentalQuote } from '../../services/vehicle-rental-pricing-service.js'
import { isSpecialOfferOrder, specialOfferOrderSnapshot } from '../../services/special-offer-settlement.js'
import { hasUnfinishedSpecialOfferCleaning } from '../../services/special-offer-service.js'
import { snapshotVehicleCosts } from '../../services/vehicle-cost-service.js'
import { normalizeVehicleType, getVehicleTypeLabel } from '../../lib/vehicle-types.js'
import type { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { requireDriverLicenseOcr, maskLicenseNo } from '../../services/driver-license-ocr.js'
import { getCouponAvailability, reserveDailyRentalCoupon } from '../../services/coupon-service.js'
import { calculateDailyRentalRedemption } from '../../services/daily-rental-coupon.js'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import { createHttpError, getAdminAuthorizationContext } from '../admin-helpers.js'
import { resolveResourceAttribution } from '../../services/cooperation-attribution-service.js'
import { resolveDistributionChannel } from '../../services/distribution-channel-service.js'
import { findActiveValueFeeByCode } from '../../services/value-fee-service.js'
import { buildRentalValueFeeCharge, normalizeHistoricalRentalFeeItems, type RentalValueFeeCharge } from '../../services/rental-value-fee-pricing.js'
import { resolveRentalBaseFees } from '../../services/rental-base-fees.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { matchesMediaObjectKey } from '../../lib/media-key.js'
import { resolveOssConfig } from '../../services/oss-config-service.js'
import { isRentalInsuranceFee, listCustomerValueFeeOptions, quoteCustomerValueFees, type CustomerFeeSelection } from '../../services/customer-value-fee-service.js'
import { createWalletTransaction, getWalletAvailability } from '../../services/wallet-service.js'
import { consumeWalletFunds } from '../../services/wallet-funding-service.js'
import { verifyPaymentPassword } from '../../services/payment-password-service.js'
import { createUnifiedBusinessPayment, settleUnifiedBusinessPayment } from '../../services/unified-business-payment-service.js'
import { customAlphabet as guaranteeAlphabet } from 'nanoid'
import { buildRentalLifecycleStatusPayload, rentalLifecycleLabels, rentalLifecycleStatuses } from '../../lib/rental-contract.js'
import { buildRentalGuaranteeSnapshot, guaranteeAmountFromSnapshot, RENTAL_GUARANTEE_TYPES, resolveRentalGuaranteeConfig } from '../../services/rental-guarantee-service.js'
import { requestRentalOrderCancellation } from '../../services/rental-order-cancellation-service.js'

const guaranteeNo = guaranteeAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const ORDER_STATUS_DEFINITIONS = rentalLifecycleStatuses.map((code) => ({ code, name: rentalLifecycleLabels[code] }))

const ORDER_STATUS_NAMES = new Map(ORDER_STATUS_DEFINITIONS.map((item) => [item.code, item.name]))
const CUSTOMER_HIDEABLE_ORDER_STATUSES = new Set(['cancelled', 'completed', 'refunded'])

const TIMELINE_LIMIT_PER_ORDER = 30

const ORDER_STATUS_ALIASES: Record<string, (typeof ORDER_STATUS_DEFINITIONS)[number]['code']> = {
  pending: 'pending',
  pending_payment: 'pending',
  paid: 'paid',
  pending_confirmation: 'paid',
  pending_admin_confirm: 'paid',
  confirmed: 'confirmed',
  pending_pickup: 'ready',
  ready: 'ready',
  in_progress: 'in_use',
  renting: 'in_use',
  in_use: 'in_use',
  suspended: 'suspended',
  settled_pending_payment: 'settled_pending_payment',
  completed: 'completed',
  cancelled: 'cancelled',
  refunded: 'refunded'
}

const INSURANCE_FEE_CENTS_PER_DAY: Record<string, number> = {
  basic: 5000,
  standard: 8000,
  full: 12000,
  comprehensive: 12000,
  premium: 12000
}

const orderNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const INSURANCE_PLAN_NAMES: Record<string, string> = {
  basic: '基础险',
  standard: '标准险',
  full: '全险',
  comprehensive: '全险',
  premium: '高级险'
}

type RentalAdditionalService = {
  id: string
  name: string
  quantity: number
  perDay: boolean
  price: number
  totalPrice: number
  maxDays?: number | null
  billableDays?: number | null
  feeSnapshot?: RentalValueFeeCharge
}

const rentalAdditionalServiceSchema = z.object({
  id: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(80),
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  perDay: z.boolean().optional(),
  unit: z.string().trim().optional(),
  price: z.coerce.number().min(0).optional()
})

type PublicAftersaleTimelineItem = {
  id: string
  category: string
  title: string
  description: string
  status: string
  occurredAt: string
  amount?: number
  meta?: Record<string, string | number | null>
}

const calculatePriceSchema = z.object({
  benefitSelection: rentalBenefitSelectionSchema.optional(),
  vehicleId: z.string().min(1),
  isDifferentLocation: z.boolean().default(false),
  pickupStoreId: z.string().min(1).optional(),
  returnStoreId: z.string().min(1).optional(),
  pickupTime: z.string().min(1),
  returnTime: z.string().min(1),
  insuranceType: z.string().optional(),
  insurancePlanName: z.string().trim().optional(),
  additionalServices: z.array(rentalAdditionalServiceSchema).max(10).optional(),
  feeSelections: z.array(z.object({ feeId: z.string().min(1), version: z.coerce.number().int().min(1), quantity: z.coerce.number().int().min(1).max(100).optional() })).max(50).optional(),
  quoteVersion: z.string().trim().length(64).optional(),
  couponId: z.string().optional()
})

const createOrderSchema = z.object({
  shareTicket: z.string().regex(/^[A-Za-z0-9_-]{24}$/).optional(),
  benefitSelection: rentalBenefitSelectionSchema.optional(),
  vehicleId: z.string().min(1),
  isDifferentLocation: z.boolean().default(false),
  pickupStoreId: z.string().min(1),
  returnStoreId: z.string().min(1),
  pickupTime: z.string().min(1),
  returnTime: z.string().min(1),
  insuranceType: z.string().optional(),
  insurancePlanName: z.string().trim().optional(),
  additionalServices: z.array(rentalAdditionalServiceSchema).max(10).optional(),
  feeSelections: z.array(z.object({ feeId: z.string().min(1), version: z.coerce.number().int().min(1), quantity: z.coerce.number().int().min(1).max(100).optional() })).max(50).optional(),
  quoteVersion: z.string().trim().length(64).optional(),
  couponId: z.string().optional(),
  rentalNoticeVersion: z.string().trim().min(1).max(40),
  rentalNoticeAccepted: z.literal(true),
  remarks: z.string().optional(),
  contactInfo: z.object({
    name: z.string().min(1),
    phone: z.string().min(1),
    idCard: z.string().optional(),
    ocrToken: z.string().min(1)
  }),
  channelCode: z.string().trim().max(80).optional()
})

const listOrdersSchema = z.object({
  status: z.string().optional(),
  visibility: z.enum(['visible', 'hidden', 'all']).default('visible'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional()
})

const cancelOrderSchema = z.object({
  reason: z.string().trim().min(1).optional()
})

const renewalCalculateSchema = z.object({
  days: z.coerce.number().int().min(1).max(30)
})

const createRenewalSchema = z.object({
  days: z.coerce.number().int().min(1).max(30)
})

const incidentReportTypes = ['accident', 'breakdown', 'rescue', 'violation', 'dispute'] as const
type IncidentReportType = typeof incidentReportTypes[number]

const incidentReportTypeText: Record<IncidentReportType, string> = {
  accident: '事故',
  breakdown: '故障',
  rescue: '救援',
  violation: '违章',
  dispute: '争议'
}

function getIncidentReportTypeText(reportType: string) {
  return incidentReportTypeText[reportType as IncidentReportType] ?? '异常'
}

const createIncidentReportSchema = z.object({
  reportType: z.enum(incidentReportTypes),
  description: z.string().trim().min(1).max(200),
  assetIds: z.array(z.string().trim().min(1)).min(3).max(9),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  location: z.object({
    address: z.string().trim().min(1).max(120),
    latitude: z.number().optional(),
    longitude: z.number().optional()
  })
}).strict()

type OrderWithRelations = Prisma.OrderGetPayload<{
  include: {
    vehicle: {
      include: {
        brandModelProfile: true,
        store: {
          include: {
            city: true
          }
        }
      }
    }
    pickupStore: true
    returnStore: true

  }
}>

function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

function yuanToCents(value: number) {
  return Math.max(0, Math.round(value * 100))
}

function normalizeInsuranceType(value?: string | null) {
  const normalized = typeof value === 'string' ? value.trim() : ''
  if (normalized === 'comprehensive') {
    return 'full'
  }
  if (['basic', 'standard', 'full', 'premium'].includes(normalized)) {
    return normalized
  }
  return ''
}

function getInsurancePlanName(insuranceType?: string | null, fallbackName?: string | null) {
  const normalizedName = typeof fallbackName === 'string' ? fallbackName.trim() : ''
  if (normalizedName) {
    return normalizedName
  }

  const normalizedType = normalizeInsuranceType(insuranceType)
  return normalizedType ? INSURANCE_PLAN_NAMES[normalizedType] ?? normalizedType : ''
}

function normalizeRentalAdditionalServices(value: unknown, rentalDays: number): RentalAdditionalService[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const id = typeof item.id === 'string' ? item.id.trim() : ''
      const name = typeof item.name === 'string' ? item.name.trim() : ''
      const quantity = Math.max(1, Math.floor(Number(item.quantity ?? 1) || 1))
      const unit = typeof item.unit === 'string' ? item.unit.trim() : ''
      const perDay = typeof item.perDay === 'boolean' ? item.perDay : unit === '天'
      const price = Math.max(0, Number(item.price ?? 0) || 0)
      const billableQuantity = perDay ? quantity * rentalDays : quantity

      return {
        id,
        name,
        quantity,
        perDay,
        price,
        totalPrice: Number((price * billableQuantity).toFixed(2))
      }
    })
    .filter((item) => item.id && item.name && item.price > 0 && item.quantity > 0)
}

function calculateRentalAdditionalServicesFee(additionalServices: RentalAdditionalService[]) {
  return additionalServices.reduce((sum, item) => sum + yuanToCents(item.totalPrice), 0)
}

async function resolveRentalAdditionalServices(additionalServices: RentalAdditionalService[], rentalDays: number, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const resolved = await Promise.all(additionalServices.map(async (item) => {
    const fee = await findActiveValueFeeByCode(db, `rental-service-${item.id.replaceAll('_', '-')}`, 'rental')
    if (!fee) throw new Error(`附加服务未在增值费用中心配置：${item.id}`)
    const perDay = fee.pricingUnit === 'per_day'
    const feeSnapshot = buildRentalValueFeeCharge(fee, rentalDays, item.quantity)
    return { ...item, perDay, price: fee.priceCents / 100, totalPrice: feeSnapshot.amountCents / 100,
      maxDays: feeSnapshot.maxDays, billableDays: feeSnapshot.billableDays, feeSnapshot }
  }))
  return resolved
}

function normalizeStoredRentalAdditionalServices(value: unknown): RentalAdditionalService[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const id = typeof item.id === 'string' ? item.id.trim() : ''
      const name = typeof item.name === 'string' ? item.name.trim() : ''
      const quantity = Math.max(1, Math.floor(Number(item.quantity ?? 1) || 1))
      const perDay = Boolean(item.perDay)
      const price = Math.max(0, Number(item.price ?? 0) || 0)
      const totalPrice = Math.max(0, Number(item.totalPrice ?? 0) || 0)

      return {
        id,
        name,
        quantity,
        perDay,
        price,
        totalPrice,
        ...(typeof item.maxDays === 'number' || item.maxDays === null ? { maxDays: item.maxDays as number | null } : {}),
        ...(typeof item.billableDays === 'number' || item.billableDays === null ? { billableDays: item.billableDays as number | null } : {})
      }
    })
    .filter((item) => item.id && item.name && item.quantity > 0)
}

function toRentalAdditionalServicesJson(additionalServices: RentalAdditionalService[]): Prisma.InputJsonValue {
  return additionalServices.map((item) => ({
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    perDay: item.perDay,
    price: item.price,
    totalPrice: item.totalPrice,
    ...(item.maxDays !== undefined ? { maxDays: item.maxDays } : {}),
    ...(item.billableDays !== undefined ? { billableDays: item.billableDays } : {}),
    ...(item.feeSnapshot ? { feeSnapshot: item.feeSnapshot } : {})
  }))
}

function createEmptyAftersaleSummary() {
  return {
    hasAftersale: false,
    renewals: {
      total: 0,
      payable: null as { id: string; totalAmount: number; paymentDeadline: string } | null,
      pendingCount: 0,
      approvedCount: 0,
      rejectedCount: 0,
      latest: null as Record<string, unknown> | null
    },
    incidents: {
      total: 0,
      statusCounts: {},
      latest: null as Record<string, unknown> | null
    },
    resolutions: {
      total: 0,
      statusCounts: {},
      totalApprovedClaimAmount: 0,
      totalCompensationAmount: 0,
      totalDeductGuaranteeAmount: 0,
      latest: null as Record<string, unknown> | null
    },
    expenses: {
      total: 0,
      pendingCount: 0,
      approvedCount: 0,
      rejectedCount: 0,
      approvedAmount: 0,
      taxAmount: 0,
      statusCounts: {},
      latest: null as Record<string, unknown> | null
    },
    guarantees: {
      total: 0,
      frozenAmount: 0,
      deductedAmount: 0,
      releasedAmount: 0,
      statusCounts: {},
      latest: null as Record<string, unknown> | null
    },
    vendorSettlements: {
      total: 0,
      pendingCount: 0,
      confirmedCount: 0,
      paidCount: 0,
      cancelledCount: 0,
      payableAmount: 0,
      paidAmount: 0,
      statusCounts: {},
      latest: null as Record<string, unknown> | null
    }
  }
}

function groupByOrderId<T extends { orderId: string }>(items: T[]) {
  const grouped = new Map<string, T[]>()
  for (const item of items) {
    const current = grouped.get(item.orderId) ?? []
    current.push(item)
    grouped.set(item.orderId, current)
  }
  return grouped
}

function countByStatus<T extends { status: string }>(items: T[]) {
  return items.reduce<Record<string, number>>((counts, item) => {
    counts[item.status] = (counts[item.status] ?? 0) + 1
    return counts
  }, {})
}

function countWhere<T>(items: T[], predicate: (item: T) => boolean) {
  return items.reduce((count, item) => count + (predicate(item) ? 1 : 0), 0)
}

function sumBy<T>(items: T[], selector: (item: T) => number | null | undefined) {
  return items.reduce((sum, item) => sum + (selector(item) ?? 0), 0)
}

function compareTimelineItems(left: PublicAftersaleTimelineItem, right: PublicAftersaleTimelineItem) {
  const occurredCompare = right.occurredAt.localeCompare(left.occurredAt)
  return occurredCompare !== 0 ? occurredCompare : right.id.localeCompare(left.id)
}

function getRenewalTimelineTitle(status: string) {
  if (['approved', 'paid'].includes(status)) {
    return '续租申请已通过'
  }
  if (['rejected', 'cancelled'].includes(status)) {
    return '续租申请未通过'
  }
  return '续租申请已提交'
}

function getIncidentTimelineTitle(reportType: string, status: string) {
  const typeText = getIncidentReportTypeText(reportType)
  if (['resolved', 'closed'].includes(status)) {
    return `${typeText}申报已处理`
  }
  return `${typeText}申报已提交`
}

function getFulfillmentTimelineTitle(taskType: string, status: string) {
  const taskTypeText: Record<string, string> = {
    pickup: '取车交付记录',
    return: '还车回收记录',
    repair: '维修处理记录',
    cleaning: '整备清洁',
    maintenance: '维修保养',
    inspection: '巡检记录',
    incident_followup: '异常跟进记录',
    hosting_verify: '现场核验记录'
  }
  const statusText = status === 'completed'
    ? '已完成'
    : status === 'in_progress'
      ? '处理中'
      : status === 'cancelled'
        ? '已取消'
        : '已创建'
  return `${taskTypeText[taskType] ?? '移动端任务'}${statusText}`
}

function getResolutionTimelineTitle(status: string) {
  if (status === 'settled') {
    return '理赔/赔付方案已结清'
  }
  if (status === 'cancelled') {
    return '理赔/赔付方案已取消'
  }
  return '理赔/赔付方案已确认'
}

function getExpenseTimelineTitle(status: string) {
  if (status === 'approved') {
    return '费用凭证已审核'
  }
  if (status === 'rejected') {
    return '费用凭证未通过'
  }
  return '费用凭证待审核'
}

function getVendorSettlementTimelineTitle(status: string) {
  if (status === 'paid') {
    return '售后费用已处理'
  }
  if (status === 'confirmed') {
    return '售后费用已确认'
  }
  if (status === 'cancelled') {
    return '售后费用已取消'
  }
  return '售后费用处理中'
}

function getTaskTimelineOccurredAt(task: {
  completedAt: Date | null
  startedAt: Date | null
  acceptedAt: Date | null
  updatedAt: Date
  createdAt: Date
}) {
  return task.completedAt ?? task.startedAt ?? task.acceptedAt ?? task.updatedAt ?? task.createdAt
}

function getVendorSettlementOccurredAt(settlement: {
  paidAt: Date | null
  settledAt: Date | null
  operatedAt: Date | null
  updatedAt: Date
  createdAt: Date
}) {
  return settlement.paidAt ?? settlement.settledAt ?? settlement.operatedAt ?? settlement.updatedAt ?? settlement.createdAt
}

function parseDateInput(value: string, fallbackTime: '00:00:00' | '23:59:59' = '00:00:00') {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T${fallbackTime}`
    : value.replace(' ', 'T')
  const parsed = new Date(normalized)

  if (Number.isNaN(parsed.getTime())) {
    return null
  }

  return parsed
}

function getRentalDays(pickupTime: Date, returnTime: Date) {
  const diffMs = returnTime.getTime() - pickupTime.getTime()
  return Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)))
}

function normalizeOrderStatus(status: string) {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_ALIASES, status) ? ORDER_STATUS_ALIASES[status] : undefined
}

function buildStatusPayload(status: string) {
  const normalized = normalizeOrderStatus(status)
  return buildRentalLifecycleStatusPayload(normalized ?? status)
}

async function sharedOrderReadScope(
  app: FastifyInstance,
  request: FastifyRequest,
  actionCode: string
): Promise<Prisma.OrderWhereInput> {
  if (request.user.userType !== 'staff') return { accountId: request.user.sub }
  const { dataScope } = await getAdminAuthorizationContext(app, request, actionCode)
  if (dataScope.type === 'platform') return {}
  if (!dataScope.storeId) throw createHttpError(403, '请选择已获授权的工作门店')
  return { OR: [{ pickupStoreId: dataScope.storeId }, { returnStoreId: dataScope.storeId }] }
}

function getOrderListPageSize(query: z.infer<typeof listOrdersSchema>) {
  return query.pageSize ?? query.limit ?? 20
}

function buildOrderWhere(
  request: { user: { sub: string; userType: string } },
  query: z.infer<typeof listOrdersSchema>
): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {}

  const normalizedStatus = query.status ? normalizeOrderStatus(query.status) : undefined
  if (query.status && !normalizedStatus) {
    where.id = '__not_exists__'
    return where
  }

  if (normalizedStatus) {
    where.status = normalizedStatus
  }

  if (request.user.userType !== 'staff') {
    where.accountId = request.user.sub
    if (query.visibility === 'visible') {
      where.customerHiddenAt = null
    } else if (query.visibility === 'hidden') {
      where.customerHiddenAt = { not: null }
    }
  }

  return where
}

function toVehiclePayload(vehicle: OrderWithRelations['vehicle'], frozenBasePriceCents?: number, frozenDailyPriceCents?: number) {
  const images = Array.isArray(vehicle.images) ? vehicle.images : []
  const features = Array.isArray(vehicle.features) ? vehicle.features : []
  const basePrice = centsToYuan(frozenBasePriceCents ?? vehicle.brandModelProfile?.rentalBasePriceCents ?? 0)

  return {
    id: vehicle.id,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    type: getVehicleTypeLabel(vehicle.vehicleType),
    typeCode: normalizeVehicleType(vehicle.vehicleType),
    image: vehicle.image,
    images,
    features,
    price: centsToYuan(frozenDailyPriceCents ?? frozenBasePriceCents ?? vehicle.brandModelProfile?.rentalBasePriceCents ?? 0),
    rentalPricing: {
      basePrice,
      cityAdjustment: 0,
      seasonAdjustment: 0,
      customAdjustment: 0,
      finalDailyPrice: centsToYuan(frozenDailyPriceCents ?? frozenBasePriceCents ?? vehicle.brandModelProfile?.rentalBasePriceCents ?? 0)
    },
    specifications: {
      seats: vehicle.seats,
      fuelType: vehicle.fuelType,
      transmission: vehicle.transmission
    },
    storeId: vehicle.storeId,
    storeName: vehicle.store.name
  }
}


function toStorePayload(store: OrderWithRelations['pickupStore']) {
  return {
    id: store.id,
    name: store.name,
    address: store.address,
    phone: store.phone,
    cityId: store.cityId
  }
}

function toOrderPayload(order: OrderWithRelations) {
  const status = buildStatusPayload(order.status)
  const storedAdditionalServices = normalizeStoredRentalAdditionalServices(order.additionalServices)
  const rentalInsuranceType = normalizeInsuranceType(order.insuranceType)
  const insurancePlanName = getInsurancePlanName(order.insuranceType, order.insurancePlanName)
  const frozenValueFees = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot)
    ? (order.pricingSnapshot as { valueFees?: unknown }).valueFees
    : undefined
  const selectedFeeItems = normalizeHistoricalRentalFeeItems(frozenValueFees)
  const pricingSnapshot = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot)
    ? order.pricingSnapshot as Record<string, unknown>
    : {}
  const baseFees = pricingSnapshot.baseFees && typeof pricingSnapshot.baseFees === 'object' && !Array.isArray(pricingSnapshot.baseFees)
    ? pricingSnapshot.baseFees as Record<string, unknown>
    : {}
  const storeServiceFee = baseFees.storeServiceFee && typeof baseFees.storeServiceFee === 'object'
    ? Number((baseFees.storeServiceFee as Record<string, unknown>).amountCents ?? 0)
    : 0
  const crossStoreReturnFee = baseFees.crossStoreReturn && typeof baseFees.crossStoreReturn === 'object'
    ? Number((baseFees.crossStoreReturn as Record<string, unknown>).amountCents ?? 0)
    : 0
  const feeItems = [
    ...(storeServiceFee > 0 ? [{ feeId: 'store_service_fee', name: '门店服务费', feeType: '门店服务', amountCents: storeServiceFee, excludeFromCommission: true }] : []),
    ...(crossStoreReturnFee > 0 ? [{ feeId: 'cross_store_return_fee', name: '异地还车费', feeType: '门店服务', amountCents: crossStoreReturnFee, excludeFromCommission: true }] : []),
    ...selectedFeeItems
  ]
  const frozenInsurance = frozenValueFees && typeof frozenValueFees === 'object' && !Array.isArray(frozenValueFees)
    ? (frozenValueFees as { insurance?: RentalValueFeeCharge }).insurance
    : selectedFeeItems.find(item => item.feeType === '保障服务') as RentalValueFeeCharge | undefined
  const feeGroups = feeItems.reduce<Record<string, Array<Record<string, unknown>>>>((groups, item) => {
    const group = typeof item.feeType === 'string' && item.feeType.trim() ? item.feeType : 'unclassified'
    ;(groups[group] ||= []).push(item)
    return groups
  }, {})
  const vehicleDepositCents = guaranteeAmountFromSnapshot(order.pricingSnapshot, 'rental_deposit') ?? 0
  const violationDepositCents = guaranteeAmountFromSnapshot(order.pricingSnapshot, 'violation_deposit') ?? 0
  const guaranteeSnapshotMissing = guaranteeAmountFromSnapshot(order.pricingSnapshot, 'rental_deposit') === null || guaranteeAmountFromSnapshot(order.pricingSnapshot, 'violation_deposit') === null
  const price = calculateOrderPrice({
        rentalFeeCents: 0,
        pickupTime: order.pickupTime,
        returnTime: order.returnTime,
        insuranceType: rentalInsuranceType || undefined,
        additionalServices: storedAdditionalServices,
        insuranceCharge: frozenInsurance,
        vehicleDepositCents
      })
  const rentalServiceFee = order.serviceFee > 0 ? order.serviceFee : calculateRentalAdditionalServicesFee(storedAdditionalServices)
  const frozenPricing = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot)
    ? order.pricingSnapshot as { rentalFeeCents?: number; rentalFee?: number; rentalPricing?: unknown }
    : null
  const frozenRentalFee = typeof frozenPricing?.rentalFeeCents === 'number'
    ? frozenPricing.rentalFeeCents
    : typeof frozenPricing?.rentalFee === 'number'
      ? frozenPricing.rentalFee
      : null
  const rentalFee = frozenRentalFee !== null
      ? frozenRentalFee
      : Math.max(0, order.totalAmount - price.insuranceFee - rentalServiceFee)
  const insurancePlanId = rentalInsuranceType || order.insuranceType || null
  const insurancePlan = insurancePlanId || insurancePlanName || price.insuranceFee > 0
    ? {
        id: insurancePlanId ?? insurancePlanName ?? '',
        name: insurancePlanName,
        fee: centsToYuan(price.insuranceFee)
      }
    : null

  return {
    id: order.id,
    orderNo: order.orderNo,
    customerHiddenAt: order.customerHiddenAt?.toISOString() ?? null,
    status,
    statusText: status.name,
    cancellationRequestStatus: order.cancellationRequestStatus,
    cancellationRequestedAt: order.cancellationRequestedAt?.toISOString() ?? null,
    cancellationRequestReason: order.cancellationRequestReason,
    cancellationReviewReason: order.cancellationReviewReason,
    inventoryDecisionStatus: order.inventoryDecisionStatus,
    inventoryDecisionReason: order.inventoryDecisionReason,
    inventoryDecisionAt: order.inventoryDecisionAt?.toISOString() ?? null,
    paymentDeadline: order.paymentDeadline?.toISOString() ?? null,
    isSpecialOffer: isSpecialOfferOrder(order),
    specialOfferId: order.specialOfferId,
    specialOfferReturnSettlement: specialOfferOrderSnapshot(order.pricingSnapshot).specialOfferReturnSettlement ?? null,
    pricingVersion: order.pricingVersion,
    vehicleId: order.vehicleId,
    vehicleName: order.vehicle.name,
    vehicleBrand: order.vehicle.brand,
    vehicle: toVehiclePayload(order.vehicle,
      Array.isArray((pricingSnapshot as { days?: unknown }).days) ? (pricingSnapshot.days as Array<{ basePriceCents?: number }>)[0]?.basePriceCents : undefined,
      Array.isArray((pricingSnapshot as { days?: unknown }).days) ? (pricingSnapshot.days as Array<{ finalDailyPriceCents?: number }>)[0]?.finalDailyPriceCents : undefined),
    pickupStoreId: order.pickupStoreId,
    pickupStoreName: order.pickupStore.name,
    pickupStore: toStorePayload(order.pickupStore),
    returnStoreId: order.returnStoreId,
    returnStoreName: order.returnStore.name,
    returnStore: toStorePayload(order.returnStore),
    pickupTime: order.pickupTime.toISOString(),
    returnTime: order.returnTime.toISOString(),
    insuranceType: order.insuranceType,
    insurancePlanId,
    insurancePlanName: insurancePlanName || null,
    insurancePlan,
    additionalServices: storedAdditionalServices,
    feeItems,
    feeGroups,
    couponId: order.couponId,
    remarks: order.remarks,
    rentalFee: centsToYuan(rentalFee),
    insuranceFee: centsToYuan(price.insuranceFee),
    serviceFee: centsToYuan(rentalServiceFee),
    storeServiceFee: centsToYuan(storeServiceFee),
    crossStoreReturnFee: centsToYuan(crossStoreReturnFee),
    membershipBenefits: [],
    depositAmount: centsToYuan(vehicleDepositCents),
    vehicleDepositAmount: centsToYuan(vehicleDepositCents),
    violationDepositAmount: centsToYuan(violationDepositCents),
    guaranteeSnapshotStatus: guaranteeSnapshotMissing ? '待核查' : '已锁定',
    totalAmount: centsToYuan(order.totalAmount),
    actualAmount: centsToYuan(order.actualAmount),
    contactName: order.contactName,
    contactPhone: order.contactPhone,
    contactIdCard: order.contactIdCard,
    contactDriverLicense: order.contactDriverLicense ? maskLicenseNo(order.contactDriverLicense) : null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString()
  }
}

function toTransferProofPayload(proof: {
  id: string
  paymentId: string | null
  orderNo: string
  assetIds: unknown
  remark: string | null
  reviewStatus: string
  reviewRemark: string | null
  reviewedAt: Date | null
  reviewedById: string | null
  createdAt: Date
}) {
  return {
    id: proof.id,
    paymentId: proof.paymentId,
    orderNo: proof.orderNo,
    assetIds: Array.isArray(proof.assetIds) ? proof.assetIds : [],
    remark: proof.remark,
    reviewStatus: proof.reviewStatus,
    reviewRemark: proof.reviewRemark,
    reviewedAt: proof.reviewedAt?.toISOString() ?? null,
    reviewedById: proof.reviewedById,
    createdAt: proof.createdAt.toISOString()
  }
}

async function enrichOrderPayloads(
  orders: OrderWithRelations[],
  options: {
    includeProofs?: boolean
    includeAftersale?: boolean
    includeAftersaleTimeline?: boolean
    includeTransactions?: boolean
  } = {}
) {
  if (orders.length === 0) {
    return []
  }

  const orderIds = orders.map((order) => order.id)
  const orderNos = orders.map((order) => order.orderNo)

  const [payments, refunds, settlements, proofs, aftersaleSummaries, aftersaleTimelines] = await Promise.all([
    prisma.payment.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.paymentRefund.findMany({
      where: { orderId: { in: orderIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { payment: { select: { paymentMethod: true } } }
    }),
    prisma.orderCancellationSettlement.findMany({ where: { orderId: { in: orderIds } } }),
    prisma.transferProof.findMany({
      where: {
        orderNo: {
          in: orderNos
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    options.includeAftersale ? buildAftersaleSummaryByOrderId(orderIds) : Promise.resolve(new Map<string, ReturnType<typeof createEmptyAftersaleSummary>>()),
    options.includeAftersaleTimeline ? buildAftersaleTimelineByOrderId(orderIds) : Promise.resolve(new Map<string, PublicAftersaleTimelineItem[]>())
  ])

  const latestPaymentByOrderId = new Map<string, (typeof payments)[number]>()
  const successfulPaymentsByOrderId = new Map<string, (typeof payments)>()
  for (const payment of payments) {
    if (!latestPaymentByOrderId.has(payment.orderId)) {
      latestPaymentByOrderId.set(payment.orderId, payment)
    }
    if (payment.status === 'success') {
      const current = successfulPaymentsByOrderId.get(payment.orderId) ?? []
      current.push(payment)
      successfulPaymentsByOrderId.set(payment.orderId, current)
    }
  }

  const refundsByOrderId = new Map<string, (typeof refunds)>()
  for (const refund of refunds) {
    const current = refundsByOrderId.get(refund.orderId) ?? []
    current.push(refund)
    refundsByOrderId.set(refund.orderId, current)
  }

  const proofsByOrderNo = new Map<string, typeof proofs>()
  for (const proof of proofs) {
    const current = proofsByOrderNo.get(proof.orderNo) ?? []
    current.push(proof)
    proofsByOrderNo.set(proof.orderNo, current)
  }
  const settlementByOrderId = new Map(settlements.map(settlement => [settlement.orderId, settlement]))

  return orders.map((order) => {
    const basePayload = toOrderPayload(order)
    const latestPayment = latestPaymentByOrderId.get(order.id)
    const orderRefunds = refundsByOrderId.get(order.id) ?? []
    const transferProofs = proofsByOrderNo.get(order.orderNo) ?? []
    const latestProof = transferProofs[0]
    const settlement = settlementByOrderId.get(order.id)
    const successfulPayments = successfulPaymentsByOrderId.get(order.id) ?? []
    const netPaid = successfulPayments.reduce((sum, payment) => sum + payment.amount, 0) -
      orderRefunds.filter(refund => refund.status === 'succeeded').reduce((sum, refund) => sum + refund.amount, 0)
    const hasVehicleChange = isRentalVehicleChange(order.pricingSnapshot)

    return {
      ...basePayload,
      ...(hasVehicleChange ? { paymentReconciliation: {
        netPaidAmount: centsToYuan(netPaid),
        topUpAmount: centsToYuan(Math.max(0, order.actualAmount - netPaid)),
        refundAmount: centsToYuan(Math.max(0, netPaid - order.actualAmount))
      } } : {}),
      ...(options.includeTransactions ? {
        paymentItems: successfulPayments.map(toCustomerRentalPayment),
        refundItems: orderRefunds.map(toCustomerRentalRefund)
      } : {}),
      paymentSummary: latestPayment
        ? {
            paymentNo: latestPayment.paymentNo,
            paymentMethod: latestPayment.paymentMethod,
            paymentStatus: latestPayment.status,
            amount: centsToYuan(latestPayment.amount),
            paidAt: latestPayment.paidAt?.toISOString() ?? null,
            proofCount: transferProofs.length,
            latestProofAt: latestProof?.createdAt.toISOString() ?? null,
            reviewStatus: latestPayment.paymentMethod === 'bank_transfer' ? (latestProof?.reviewStatus ?? null) : null,
            reviewedAt: latestPayment.paymentMethod === 'bank_transfer'
              ? (latestProof?.reviewedAt?.toISOString() ?? null)
              : null,
            reviewRemark: latestPayment.paymentMethod === 'bank_transfer' ? (latestProof?.reviewRemark ?? null) : null
          }
        : null,
      refundSummary: {
        totalAmount: centsToYuan(orderRefunds.reduce((sum, refund) => sum + refund.amount, 0)),
        succeededAmount: centsToYuan(orderRefunds.filter(refund => refund.status === 'succeeded').reduce((sum, refund) => sum + refund.amount, 0)),
        processingAmount: centsToYuan(orderRefunds.filter(refund => ['pending', 'approved', 'processing'].includes(refund.status)).reduce((sum, refund) => sum + refund.amount, 0)),
        latestStatus: orderRefunds[0]?.status ?? null,
        items: orderRefunds.map(refund => ({ refundNo: refund.refundNo, paymentNo: refund.paymentNo, method: refund.payment.paymentMethod, amount: centsToYuan(refund.amount), status: refund.status, reason: refund.reason, createdAt: refund.createdAt.toISOString(), succeededAt: refund.succeededAt?.toISOString() ?? null })),
        settlement: settlement ? {
          depositAmount: centsToYuan(settlement.depositAmount),
          rateRefundableFeeAmount: centsToYuan(settlement.rateRefundableFeeAmount),
          cashRefundAmount: centsToYuan(settlement.cashRefundAmount),
          benefitRefundAmount: centsToYuan(settlement.benefitRefundAmount),
          benefitRefundStatus: settlement.benefitRefundStatus,
          cashRefundStatus: settlement.cashRefundStatus,
          settlementStatus: settlement.settlementStatus
        } : null
      },
      transferProofSubmitted: transferProofs.length > 0,
      transferProofCount: transferProofs.length,
      latestTransferProofSubmittedAt: latestProof?.createdAt.toISOString() ?? null,
      latestTransferProofReviewStatus: latestProof?.reviewStatus ?? null,
      latestTransferProofReviewedAt: latestProof?.reviewedAt?.toISOString() ?? null,
      latestTransferProofReviewRemark: latestProof?.reviewRemark ?? null,
      ...(options.includeProofs
        ? {
            transferProofs: transferProofs.map(toTransferProofPayload)
          }
        : {}),
      ...(options.includeAftersale
        ? {
            aftersaleSummary: aftersaleSummaries.get(order.id) ?? createEmptyAftersaleSummary()
          }
        : {}),
      ...(options.includeAftersaleTimeline
        ? {
            aftersaleTimeline: aftersaleTimelines.get(order.id) ?? []
          }
        : {})
    }
  })
}

async function buildAftersaleTimelineByOrderId(orderIds: string[]) {
  const [
    statusLogs,
    renewals,
    incidents,
    tasks,
    operationRecords,
    resolutions,
    expenses,
    guarantees,
    vendorSettlements
  ] = await Promise.all([
    prisma.orderStatusLog.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.orderExtensionRequest.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.orderIncidentReport.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.fulfillmentTask.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      include: {
        logs: {
          orderBy: {
            createdAt: 'desc'
          },
          take: 1
        }
      },
      orderBy: {
        updatedAt: 'desc'
      }
    }),
    prisma.vehicleOperationRecord.findMany({
      where: {
        incidentReport: {
          orderId: {
            in: orderIds
          }
        }
      },
      include: {
        incidentReport: {
          select: {
            orderId: true,
            reportNo: true
          }
        }
      },
      orderBy: {
        occurredAt: 'desc'
      }
    }),
    prisma.orderIncidentResolutionLedger.findMany({
      where: {
        orderId: {
          in: orderIds
        },
        status: {
          not: 'draft'
        }
      },
      orderBy: {
        updatedAt: 'desc'
      }
    }),
    prisma.orderIncidentExpenseReview.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        updatedAt: 'desc'
      }
    }),
    prisma.orderGuaranteeLedger.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        updatedAt: 'desc'
      }
    }),
    prisma.orderIncidentVendorSettlementLedger.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        updatedAt: 'desc'
      }
    })
  ])

  const timelineByOrderId = new Map<string, PublicAftersaleTimelineItem[]>()
  const append = (orderId: string, item: PublicAftersaleTimelineItem) => {
    const current = timelineByOrderId.get(orderId) ?? []
    current.push(item)
    timelineByOrderId.set(orderId, current)
  }

  for (const log of statusLogs) {
    if (log.status === 'pending') {
      continue
    }

    const normalizedStatus = normalizeOrderStatus(log.status)
    const statusName = (normalizedStatus ? ORDER_STATUS_NAMES.get(normalizedStatus) : undefined) ?? '未知状态'

    append(log.orderId, {
      id: `order-status:${log.id}`,
      category: 'order_status',
      title: '订单状态更新',
      description: log.message ?? `订单状态更新为${statusName}`,
      status: log.status,
      occurredAt: log.createdAt.toISOString(),
      meta: {
        statusName
      }
    })
  }

  for (const renewal of renewals) {
    append(renewal.orderId, {
      id: `renewal:${renewal.id}`,
      category: 'renewal',
      title: getRenewalTimelineTitle(renewal.status),
      description: `申请续租 ${renewal.requestedDays} 天`,
      status: renewal.status,
      occurredAt: renewal.createdAt.toISOString(),
      amount: centsToYuan(renewal.totalAmount),
      meta: {
        extensionNo: renewal.extensionNo,
        requestedDays: renewal.requestedDays
      }
    })
  }

  for (const incident of incidents) {
    append(incident.orderId, {
      id: `incident:${incident.id}`,
      category: 'incident_reported',
      title: getIncidentTimelineTitle(incident.reportType, incident.status),
      description: incident.description,
      status: incident.status,
      occurredAt: incident.createdAt.toISOString(),
      meta: {
        reportNo: incident.reportNo,
        reportType: incident.reportType
      }
    })
  }

  for (const task of tasks) {
    const latestLog = task.logs[0]
    append(task.orderId ?? '', {
      id: `fulfillment-task:${task.id}`,
      category: 'fulfillment_task',
      title: getFulfillmentTimelineTitle(task.taskType, task.status),
      description: latestLog?.note ?? '售后跟进任务已更新',
      status: task.status,
      occurredAt: (latestLog?.createdAt ?? getTaskTimelineOccurredAt(task)).toISOString(),
      meta: {
        taskNo: task.taskNo,
        taskType: task.taskType
      }
    })
  }

  for (const operationRecord of operationRecords) {
    const orderId = operationRecord.incidentReport?.orderId
    if (!orderId) {
      continue
    }

    append(orderId, {
      id: `vehicle-operation:${operationRecord.id}`,
      category: 'vehicle_operation',
      title: '车辆处理记录',
      description: operationRecord.description ?? operationRecord.title,
      status: operationRecord.status,
      occurredAt: operationRecord.occurredAt.toISOString(),
      amount: operationRecord.costCents > 0 ? centsToYuan(operationRecord.costCents) : undefined,
      meta: {
        recordType: operationRecord.recordType,
        reportNo: operationRecord.incidentReport?.reportNo ?? null
      }
    })
  }

  for (const resolution of resolutions) {
    append(resolution.orderId, {
      id: `resolution:${resolution.id}`,
      category: 'resolution',
      title: getResolutionTimelineTitle(resolution.status),
      description: resolution.resolution,
      status: resolution.status,
      occurredAt: (resolution.settledAt ?? resolution.operatedAt ?? resolution.updatedAt).toISOString(),
      amount: resolution.compensationAmount > 0
        ? centsToYuan(resolution.compensationAmount)
        : centsToYuan(resolution.approvedClaimAmount),
      meta: {
        resolutionNo: resolution.resolutionNo,
        reportNo: resolution.reportNo,
        responsibility: resolution.responsibility,
        claimStatus: resolution.claimStatus,
        compensationType: resolution.compensationType
      }
    })
  }

  for (const expense of expenses) {
    append(expense.orderId, {
      id: `expense:${expense.id}`,
      category: 'expense_review',
      title: getExpenseTimelineTitle(expense.status),
      description: expense.status === 'approved'
        ? '售后费用凭证已完成审核。'
        : expense.status === 'rejected'
          ? '售后费用凭证未通过审核。'
          : '售后费用凭证待审核。',
      status: expense.status,
      occurredAt: (expense.reviewedAt ?? expense.updatedAt ?? expense.createdAt).toISOString(),
      amount: centsToYuan(expense.amount),
      meta: {
        expenseNo: expense.expenseNo,
        expenseType: expense.expenseType,
        taxValidationStatus: expense.taxValidationStatus
      }
    })
  }

  for (const guarantee of guarantees) {
    append(guarantee.orderId, {
      id: `guarantee:${guarantee.id}`,
      category: 'guarantee',
      title: '保证金处理',
      description: guarantee.reason,
      status: guarantee.status,
      occurredAt: (guarantee.operatedAt ?? guarantee.createdAt ?? guarantee.updatedAt).toISOString(),
      amount: centsToYuan(guarantee.amount),
      meta: {
        guaranteeNo: guarantee.guaranteeNo,
        guaranteeType: guarantee.guaranteeType,
        frozenAmount: centsToYuan(guarantee.frozenAmount),
        deductedAmount: centsToYuan(guarantee.deductedAmount),
        releasedAmount: centsToYuan(guarantee.releasedAmount)
      }
    })
  }

  for (const settlement of vendorSettlements) {
    append(settlement.orderId, {
      id: `vendor-settlement:${settlement.id}`,
      category: 'vendor_settlement',
      title: getVendorSettlementTimelineTitle(settlement.status),
      description: settlement.status === 'paid'
        ? '售后费用已完成处理。'
        : '售后费用正在处理中。',
      status: settlement.status,
      occurredAt: getVendorSettlementOccurredAt(settlement).toISOString(),
      amount: centsToYuan(settlement.paidAmount ?? settlement.payableAmount),
      meta: {
        settlementNo: settlement.settlementNo,
        expenseType: settlement.expenseType
      }
    })
  }

  for (const orderId of orderIds) {
    const timeline = (timelineByOrderId.get(orderId) ?? [])
      .filter((item) => item.id && item.occurredAt)
      .sort(compareTimelineItems)
      .slice(0, TIMELINE_LIMIT_PER_ORDER)
    timelineByOrderId.set(orderId, timeline)
  }

  return timelineByOrderId
}

async function buildAftersaleSummaryByOrderId(orderIds: string[]) {
  const [
    renewals,
    incidents,
    resolutions,
    expenses,
    guarantees,
    vendorSettlements
  ] = await Promise.all([
    prisma.orderExtensionRequest.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.orderIncidentReport.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.orderIncidentResolutionLedger.findMany({
      where: {
        orderId: {
          in: orderIds
        },
        status: {
          not: 'draft'
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.orderIncidentExpenseReview.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.orderGuaranteeLedger.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.orderIncidentVendorSettlementLedger.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
  ])

  const renewalsByOrderId = groupByOrderId(renewals)
  const incidentsByOrderId = groupByOrderId(incidents)
  const resolutionsByOrderId = groupByOrderId(resolutions)
  const expensesByOrderId = groupByOrderId(expenses)
  const guaranteesByOrderId = groupByOrderId(guarantees)
  const vendorSettlementsByOrderId = groupByOrderId(vendorSettlements)
  const summaryByOrderId = new Map<string, ReturnType<typeof createEmptyAftersaleSummary>>()

  for (const orderId of orderIds) {
    const orderRenewals = renewalsByOrderId.get(orderId) ?? []
    const orderIncidents = incidentsByOrderId.get(orderId) ?? []
    const orderResolutions = resolutionsByOrderId.get(orderId) ?? []
    const orderExpenses = expensesByOrderId.get(orderId) ?? []
    const orderGuarantees = guaranteesByOrderId.get(orderId) ?? []
    const orderVendorSettlements = vendorSettlementsByOrderId.get(orderId) ?? []
    const latestRenewal = orderRenewals[0]
    const payableRenewal = orderRenewals.find(renewal => renewal.status === 'pending_payment' && renewal.updatedAt.getTime() + 30 * 60 * 1000 > Date.now())
    const latestIncident = orderIncidents[0]
    const latestResolution = orderResolutions[0]
    const latestExpense = orderExpenses[0]
    const latestGuarantee = orderGuarantees[0]
    const latestVendorSettlement = orderVendorSettlements[0]
    const approvedExpenses = orderExpenses.filter((expense) => expense.status === 'approved')

    summaryByOrderId.set(orderId, {
      hasAftersale: (
        orderRenewals.length
        + orderIncidents.length
        + orderResolutions.length
        + orderExpenses.length
        + orderGuarantees.length
        + orderVendorSettlements.length
      ) > 0,
      renewals: {
        total: orderRenewals.length,
        payable: payableRenewal ? {
          id: payableRenewal.id,
          totalAmount: centsToYuan(payableRenewal.totalAmount),
          paymentDeadline: new Date(payableRenewal.updatedAt.getTime() + 30 * 60 * 1000).toISOString()
        } : null,
        pendingCount: countWhere(orderRenewals, (renewal) => ['pending', 'pending_payment', 'pending_review'].includes(renewal.status)),
        approvedCount: countWhere(orderRenewals, (renewal) => ['approved', 'paid'].includes(renewal.status)),
        rejectedCount: countWhere(orderRenewals, (renewal) => ['rejected', 'cancelled'].includes(renewal.status)),
        latest: latestRenewal
          ? {
              extensionNo: latestRenewal.extensionNo,
              requestedDays: latestRenewal.requestedDays,
              originalReturnTime: latestRenewal.originalReturnTime.toISOString(),
              newReturnTime: latestRenewal.newReturnTime.toISOString(),
              dailyPrice: centsToYuan(latestRenewal.dailyPrice),
              totalAmount: centsToYuan(latestRenewal.totalAmount),
              status: latestRenewal.status,
              createdAt: latestRenewal.createdAt.toISOString(),
              updatedAt: latestRenewal.updatedAt.toISOString()
            }
          : null
      },
      incidents: {
        total: orderIncidents.length,
        statusCounts: countByStatus(orderIncidents),
        latest: latestIncident
          ? {
              reportNo: latestIncident.reportNo,
              reportType: latestIncident.reportType,
              status: latestIncident.status,
              description: latestIncident.description,
              createdAt: latestIncident.createdAt.toISOString(),
              updatedAt: latestIncident.updatedAt.toISOString()
            }
          : null
      },
      resolutions: {
        total: orderResolutions.length,
        statusCounts: countByStatus(orderResolutions),
        totalApprovedClaimAmount: centsToYuan(sumBy(orderResolutions, (resolution) => resolution.approvedClaimAmount)),
        totalCompensationAmount: centsToYuan(sumBy(orderResolutions, (resolution) => resolution.compensationAmount)),
        totalDeductGuaranteeAmount: centsToYuan(sumBy(orderResolutions, (resolution) => resolution.deductGuaranteeAmount)),
        latest: latestResolution
          ? {
              resolutionNo: latestResolution.resolutionNo,
              responsibility: latestResolution.responsibility,
              claimStatus: latestResolution.claimStatus,
              approvedClaimAmount: centsToYuan(latestResolution.approvedClaimAmount),
              compensationType: latestResolution.compensationType,
              compensationAmount: centsToYuan(latestResolution.compensationAmount),
              deductGuaranteeAmount: centsToYuan(latestResolution.deductGuaranteeAmount),
              resolution: latestResolution.resolution,
              status: latestResolution.status,
              settledAt: latestResolution.settledAt?.toISOString() ?? null,
              updatedAt: latestResolution.updatedAt.toISOString()
            }
          : null
      },
      expenses: {
        total: orderExpenses.length,
        pendingCount: countWhere(orderExpenses, (expense) => expense.status === 'pending'),
        approvedCount: approvedExpenses.length,
        rejectedCount: countWhere(orderExpenses, (expense) => expense.status === 'rejected'),
        approvedAmount: centsToYuan(sumBy(approvedExpenses, (expense) => expense.amount)),
        taxAmount: centsToYuan(sumBy(approvedExpenses, (expense) => expense.taxAmount)),
        statusCounts: countByStatus(orderExpenses),
        latest: latestExpense
          ? {
              expenseType: latestExpense.expenseType,
              status: latestExpense.status,
              amount: centsToYuan(latestExpense.amount),
              taxValidationStatus: latestExpense.taxValidationStatus,
              reviewedAt: latestExpense.reviewedAt?.toISOString() ?? null,
              updatedAt: latestExpense.updatedAt.toISOString()
            }
          : null
      },
      guarantees: {
        total: orderGuarantees.length,
        frozenAmount: centsToYuan(sumBy(orderGuarantees, (guarantee) => guarantee.frozenAmount)),
        deductedAmount: centsToYuan(sumBy(orderGuarantees, (guarantee) => guarantee.deductedAmount)),
        releasedAmount: centsToYuan(sumBy(orderGuarantees, (guarantee) => guarantee.releasedAmount)),
        statusCounts: countByStatus(orderGuarantees),
        latest: latestGuarantee
          ? {
              guaranteeType: latestGuarantee.guaranteeType,
              status: latestGuarantee.status,
              amount: centsToYuan(latestGuarantee.amount),
              frozenAmount: centsToYuan(latestGuarantee.frozenAmount),
              deductedAmount: centsToYuan(latestGuarantee.deductedAmount),
              releasedAmount: centsToYuan(latestGuarantee.releasedAmount),
              updatedAt: latestGuarantee.updatedAt.toISOString()
            }
          : null
      },
      vendorSettlements: {
        total: orderVendorSettlements.length,
        pendingCount: countWhere(orderVendorSettlements, (settlement) => settlement.status === 'pending'),
        confirmedCount: countWhere(orderVendorSettlements, (settlement) => settlement.status === 'confirmed'),
        paidCount: countWhere(orderVendorSettlements, (settlement) => settlement.status === 'paid'),
        cancelledCount: countWhere(orderVendorSettlements, (settlement) => settlement.status === 'cancelled'),
        payableAmount: centsToYuan(sumBy(orderVendorSettlements, (settlement) => settlement.payableAmount)),
        paidAmount: centsToYuan(sumBy(orderVendorSettlements, (settlement) => settlement.paidAmount)),
        statusCounts: countByStatus(orderVendorSettlements),
        latest: latestVendorSettlement
          ? {
              settlementNo: latestVendorSettlement.settlementNo,
              expenseType: latestVendorSettlement.expenseType,
              status: latestVendorSettlement.status,
              payableAmount: centsToYuan(latestVendorSettlement.payableAmount),
              paidAmount: latestVendorSettlement.paidAmount === null ? null : centsToYuan(latestVendorSettlement.paidAmount),
              paidAt: latestVendorSettlement.paidAt?.toISOString() ?? null,
              updatedAt: latestVendorSettlement.updatedAt.toISOString()
            }
          : null
      }
    })
  }

  return summaryByOrderId
}

async function findVehicleOrThrow(vehicleId: string) {
  return prisma.vehicle.findFirst({ where: { id: vehicleId, ...hostingAllowsNewRental, businessForms: { array_contains: ['rental'] } },
    include: {
      brandModelProfile: true,
      store: {
        include: {
          city: true
        }
      }
    }
  })
}

async function assertVehicleAvailableForWindow(vehicleId: string, pickupTime: Date, returnTime: Date, db: Pick<Prisma.TransactionClient, 'vehicleLock'> = prisma) {
  const activeLock = await db.vehicleLock.findFirst({
    where: {
      vehicleId,
      releasedAt: null,
      expiresAt: {
        gt: new Date()
      },
      startDate: {
        lte: returnTime
      },
      endDate: {
        gte: pickupTime
      }
    }
  })

  if (activeLock) {
    return {
      ok: false as const,
      statusCode: 409,
      message: '车辆库存已锁定'
    }
  }

  return {
    ok: true as const
  }
}

async function assertRenewalWindowAvailable(
  db: Pick<Prisma.TransactionClient, 'vehicleLock' | 'order'>,
  order: { id: string; orderNo: string; vehicleId: string; returnTime: Date },
  newReturnTime: Date
) {
  const conflictingLock = await db.vehicleLock.findFirst({
    where: {
      vehicleId: order.vehicleId, releasedAt: null, expiresAt: { gt: new Date() },
      OR: [{ orderNo: null }, { orderNo: { not: order.orderNo } }],
      startDate: { lt: newReturnTime }, endDate: { gt: order.returnTime }
    }, select: { id: true }
  })
  if (conflictingLock) throw createBusinessHttpError(409, '续租档期已被占用')
  const conflictingOrder = await db.order.findFirst({
    where: {
      vehicleId: order.vehicleId,
      id: { not: order.id },
      status: { notIn: ['cancelled', 'refunded', 'completed'] },
      pickupTime: { lt: newReturnTime },
      returnTime: { gt: order.returnTime }
    },
    select: { id: true }
  })
  if (conflictingOrder) throw createBusinessHttpError(409, '续租区间与后续订单冲突')
}

async function assertOrderAccess(
  request: { user: { sub: string; userType: string } },
  orderIdOrOrderNo: string,
  scope: Prisma.OrderWhereInput = { accountId: request.user.sub }
) {
  const order = await prisma.order.findFirst({
    where: {
      AND: [scope],
      OR: [
        { id: orderIdOrOrderNo },
        { orderNo: orderIdOrOrderNo }
      ]
    },
    include: {
      vehicle: {
        include: {
          brandModelProfile: true,
          store: {
            include: {
              city: true
            }
          }
        }
      },
      pickupStore: true,
      returnStore: true,
      payments: {
        where: { status: 'success' },
        orderBy: { createdAt: 'asc' }
      },

    }
  })

  if (!order) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '订单不存在'
    }
  }

  return {
    ok: true as const,
    order
  }
}

async function assertCustomerOrderOwner(
  request: { user: { sub: string; userType: string } },
  orderId: string
) {
  if (request.user.userType !== 'customer') {
    return {
      ok: false as const,
      statusCode: 403,
      message: '仅客户可以管理订单可见性'
    }
  }

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      accountId: request.user.sub
    },
    select: {
      id: true,
      status: true,
      customerHiddenAt: true
    }
  })

  if (!order) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '订单不存在'
    }
  }

  return {
    ok: true as const,
    order
  }
}

function calculateOrderPrice(input: {
  rentalFeeCents: number
  pickupTime: Date
  returnTime: Date
  insuranceType?: string
  additionalServices?: RentalAdditionalService[]
  couponDiscountCents?: number
  insuranceFeePerDayCents?: number
  insuranceCharge?: RentalValueFeeCharge
  vehicleDepositCents?: number
}) {
  const rentalDays = getRentalDays(input.pickupTime, input.returnTime)
  const rentalFee = input.rentalFeeCents
  const insuranceType = normalizeInsuranceType(input.insuranceType)
  const insuranceFee = input.insuranceCharge?.amountCents ?? (insuranceType ? (input.insuranceFeePerDayCents ?? INSURANCE_FEE_CENTS_PER_DAY[insuranceType] ?? 0) : 0) * rentalDays
  const serviceFee = calculateRentalAdditionalServicesFee(input.additionalServices ?? [])
  const totalAmount = rentalFee + insuranceFee + serviceFee
  const couponDiscount = Math.max(0, input.couponDiscountCents ?? 0)
  const actualAmount = Math.max(0, totalAmount - couponDiscount)

  return {
    rentalDays,
    rentalFee,
    insuranceFee,
    serviceFee,
    couponDiscount,
    depositAmount: input.vehicleDepositCents ?? 1_000_000,
    totalAmount,
    actualAmount
  }
}

async function resolveRentalInsuranceRate(insuranceType: string | undefined, rentalDays: number, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const normalized = normalizeInsuranceType(insuranceType)
  if (!normalized) return undefined
  const fee = await findActiveValueFeeByCode(db, `rental-insurance-${normalized}`, 'rental')
  if (!fee) throw new Error(`保险费用未在增值费用中心配置：${normalized}`)
  return buildRentalValueFeeCharge(fee, rentalDays)
}

async function resolveCustomerRentalFees(
  db: Prisma.TransactionClient | typeof prisma,
  input: { feeSelections: CustomerFeeSelection[]; rentalDays: number; pickupStoreId?: string; returnStoreId?: string; vehicleId: string }
) {
  const fees = await listCustomerValueFeeOptions(db, {
    businessLine: 'rental', scene: 'rental', storeId: input.pickupStoreId,
    resourceType: 'vehicle', resourceId: input.vehicleId
  })
  const quote = quoteCustomerValueFees({
    businessLine: 'rental', scene: 'rental', storeId: input.pickupStoreId,
    resourceType: 'vehicle', resourceId: input.vehicleId, fees,
    measures: { days: input.rentalDays }, selections: input.feeSelections
  })
  const insurance = quote.items.filter(item => isRentalInsuranceFee(item))
  const services = quote.items.filter(item => !isRentalInsuranceFee(item))
  return { quote, insurance, services }
}

function generateOrderNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `DD${y}${m}${d}${orderNoAlphabet()}`
}

function generateExtensionNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `RN${y}${m}${d}${orderNoAlphabet()}`
}

function generateIncidentReportNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `IR${y}${m}${d}${orderNoAlphabet()}`
}

function canRequestRenewal(order: Pick<OrderWithRelations, 'status'> & { pricingSnapshot?: unknown; commissionFeeSnapshot?: unknown }) {
  return !isSpecialOfferOrder(order) && ['ready', 'in_use'].includes(order.status)
}

function canReportIncident(order: Pick<OrderWithRelations, 'status'>) {
  return ['ready', 'in_use'].includes(order.status)
}


export async function registerOrderRoutes(app: FastifyInstance) {
  app.post('/v1/orders/:id/guarantees/pay-online', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ guaranteeType: z.enum(RENTAL_GUARANTEE_TYPES), provider: z.enum(['wechat', 'alipay']), authCode: z.string().trim().min(1) }).strict().parse(request.body)
    const ledger = await prisma.$transaction(async tx => {
      const [lockedOrder] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM \`Order\` WHERE accountId = ${request.user.sub} AND (id = ${id} OR orderNo = ${id})
        ORDER BY (id = ${id}) DESC LIMIT 1 FOR UPDATE`
      const order = lockedOrder && await tx.order.findUnique({ where: { id: lockedOrder.id }, select: { id: true, orderNo: true, accountId: true, status: true, pricingSnapshot: true } })
      if (!order) throw createHttpError(404, '订单不存在')
      if (!['confirmed', 'ready'].includes(order.status)) throw createHttpError(409, '订单尚未确认，暂不能支付保证金')
      const amount = guaranteeAmountFromSnapshot(order.pricingSnapshot, body.guaranteeType)
      if (amount === null || amount <= 0) throw createHttpError(409, '订单缺少有效的保证金快照，请联系管理员')
      const existing = await tx.orderGuaranteeLedger.findFirst({ where: { orderId: order.id, guaranteeType: body.guaranteeType, status: { in: ['pending', 'frozen', 'partially_deducted'] } }, orderBy: { createdAt: 'desc' } })
      if (existing) {
        if (existing.amount !== amount) throw createHttpError(409, '订单保证金金额已变化，请刷新订单')
        if (existing.status !== 'pending') throw createHttpError(409, '该保证金已支付或正在处理')
        return existing
      }
      return tx.orderGuaranteeLedger.create({ data: { guaranteeNo: `G${Date.now()}${guaranteeNo()}`, orderId: order.id, orderNo: order.orderNo, accountId: order.accountId, guaranteeType: body.guaranteeType, status: 'pending', amount, frozenAmount: 0, reason: `${body.guaranteeType === 'rental_deposit' ? '车辆' : '违章'}保证金在线支付`, operatedAt: new Date(), operatedById: request.user.sub } })
    })
    const payment = await createUnifiedBusinessPayment({ businessType: 'order_guarantee', businessId: ledger.id, accountId: request.user.sub, provider: body.provider, amount: ledger.amount, authCode: body.authCode })
    return success({ guaranteeNo: ledger.guaranteeNo, paymentNo: payment.paymentNo, guaranteeType: body.guaranteeType, amount: centsToYuan(ledger.amount), paymentParams: payment.paymentParams })
  })
  app.get('/v1/orders/:id/guarantees/payments/:paymentNo/status', { preHandler: [app.authenticate] }, async request => {
    const { id, paymentNo } = z.object({ id: z.string().trim().min(1), paymentNo: z.string().trim().min(1) }).parse(request.params)
    const payment = await prisma.businessOnlinePayment.findFirst({ where: { paymentNo, accountId: request.user.sub, businessType: 'order_guarantee' } })
    const ledger = payment && await prisma.orderGuaranteeLedger.findFirst({
      where: { id: payment.businessId, accountId: request.user.sub, order: { OR: [{ id }, { orderNo: id }] } }
    })
    if (!payment || !ledger) throw createHttpError(404, '保证金支付单不存在')
    if (payment.status === 'pending' && (payment.provider === 'wechat' || payment.provider === 'alipay')) {
      const notice = await queryOnlinePayment(payment.provider, paymentNo)
      if (notice) await settleUnifiedBusinessPayment(notice)
    }
    const current = await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { id: payment.id } })
    return success({ status: current.status })
  })
  app.get('/v1/orders/:id/guarantees', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const order = await prisma.order.findFirst({ where: { OR: [{ id }, { orderNo: id }], accountId: request.user.sub } })
    if (!order) throw createHttpError(404, '订单不存在')
    const ledgers = await prisma.orderGuaranteeLedger.findMany({ where: { orderId: order.id, accountId: order.accountId }, orderBy: { createdAt: 'desc' } })
    const payments = await prisma.businessOnlinePayment.findMany({
      where: { businessType: 'order_guarantee', accountId: order.accountId, businessId: { in: ledgers.map(row => row.id) } }, orderBy: { createdAt: 'desc' }
    })
    const items = RENTAL_GUARANTEE_TYPES.map(guaranteeType => {
      const ledger = ledgers.find(row => row.guaranteeType === guaranteeType)
      const payment = payments.find(row => row.businessId === ledger?.id)
      const paid = payments.find(row => row.businessId === ledger?.id && row.status === 'success')?.amount ?? 0
      const required = guaranteeAmountFromSnapshot(order.pricingSnapshot, guaranteeType)
      const payable = required !== null && ['confirmed', 'ready'].includes(order.status) && (!ledger || ledger.status === 'pending')
      const awaitingGuarantee = ['pending', 'paid', 'confirmed', 'ready'].includes(order.status)
      const outstanding = required !== null && awaitingGuarantee ? Math.max(0, required - paid) : 0
      return { guaranteeType, status: required === null ? 'manual_refund_review' : ledger?.status ?? 'unpaid',
        requiredAmount: required === null ? null : centsToYuan(required), paidAmount: centsToYuan(paid),
        amount: centsToYuan(ledger?.amount ?? required ?? 0), frozenAmount: centsToYuan(ledger?.frozenAmount ?? 0),
        deductedAmount: centsToYuan(ledger?.deductedAmount ?? 0), releasedAmount: centsToYuan(ledger?.releasedAmount ?? 0),
        outstandingAmount: centsToYuan(outstanding), canPay: payable && outstanding > 0, paymentNo: payment?.paymentNo ?? null, guaranteeNo: ledger?.guaranteeNo ?? null }
    })
    return success({ orderId: order.id, orderNo: order.orderNo, items })
  })
  app.get('/v1/orders/:id/incident-top-ups', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const order = await prisma.order.findFirst({ where: { OR: [{ id }, { orderNo: id }], accountId: request.user.sub }, select: { id: true } })
    if (!order) throw createHttpError(404, '订单不存在')
    const items = await prisma.orderIncidentTopUp.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'desc' } })
    const pending = await prisma.businessOnlinePayment.findMany({ where: { businessType: 'incident_top_up', businessId: { in: items.map(item => item.id) }, accountId: request.user.sub, status: 'pending' }, select: { businessId: true, paymentNo: true } })
    const paymentNos = new Map(pending.map(payment => [payment.businessId, payment.paymentNo]))
    return success({ items: items.map(item => ({ id: item.id, topUpNo: item.topUpNo, resolutionId: item.resolutionId, amount: centsToYuan(item.amount), reason: item.reason, status: item.status, expiresAt: item.expiresAt?.toISOString() ?? null, paidAt: item.paidAt?.toISOString() ?? null, pendingPaymentNo: paymentNos.get(item.id) ?? null })) })
  })
  app.get('/v1/orders/incident-top-ups/:id/payment-status', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const where = { id, accountId: request.user.sub }
    const topUp = await prisma.orderIncidentTopUp.findFirst({ where })
    if (!topUp) throw createHttpError(404, '补款单不存在')
    const payment = await prisma.businessOnlinePayment.findFirst({ where: { businessType: 'incident_top_up', businessId: id, accountId: request.user.sub, status: 'pending' } })
    if (payment && (payment.provider === 'wechat' || payment.provider === 'alipay')) {
      const notice = await queryOnlinePayment(payment.provider, payment.paymentNo)
      if (notice) await settleUnifiedBusinessPayment(notice)
    }
    return success({ status: (await prisma.orderIncidentTopUp.findFirstOrThrow({ where })).status })
  })
  app.get('/v1/orders/:id/additional-charges', { preHandler: [app.authenticate] }, async request => {
    const { id } = request.params as { id: string }
    const order = await prisma.order.findFirst({ where: { id, accountId: request.user.sub }, select: { id: true } })
    if (!order) throw createHttpError(404, '租赁订单不存在')
    return success(await prisma.rentalAdditionalCharge.findMany({
      where: { orderId: order.id }, orderBy: { createdAt: 'desc' },
      select: { id: true, amount: true, reason: true, status: true, createdAt: true, expiresAt: true }
    }).then(rows => rows.map(row => ({
      ...row, status: row.expiresAt && row.expiresAt <= new Date() && ['pending_confirmation', 'pending_payment'].includes(row.status) ? 'cancelled' : row.status
    }))))
  })
  app.post('/v1/orders/additional-charges/:id/confirm', { preHandler: [app.authenticate] }, async request => {
    const { id } = request.params as { id: string }
    const charge = await prisma.rentalAdditionalCharge.findFirst({ where: { id, order: { accountId: request.user.sub } } })
    if (!charge) throw createHttpError(404, '附加费用单不存在')
    await prisma.rentalAdditionalCharge.updateMany({
      where: { id, status: 'pending_confirmation', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      data: { status: 'pending_payment', confirmedAt: new Date(), confirmedById: request.user.sub }
    })
    const current = await prisma.rentalAdditionalCharge.findUniqueOrThrow({ where: { id }, select: { status: true, expiresAt: true } })
    if (current.expiresAt && current.expiresAt <= new Date() && ['pending_confirmation', 'pending_payment'].includes(current.status)) throw createHttpError(409, '交车附加费用已超时')
    return success({ id, status: current.status })
  })
  app.post('/v1/orders/additional-charges/:id/pay-wallet', { preHandler: [app.authenticate] }, async request => {
    const { id } = request.params as { id: string }
    const { paymentPassword } = z.object({ paymentPassword: z.string() }).strict().parse(request.body)
    const charge = await prisma.rentalAdditionalCharge.findFirst({ where: { id, order: { accountId: request.user.sub } } })
    if (!charge) throw createHttpError(404, '附加费用单不存在')
    if (charge.status === 'paid') return success({ id, status: 'paid' })
    if (charge.status !== 'pending_payment') throw createHttpError(409, '请先确认附加费用')
    await verifyPaymentPassword(prisma, request.user.sub, paymentPassword)
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${charge.orderId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM \`RentalAdditionalCharge\` WHERE id = ${id} FOR UPDATE`
      const current = await tx.rentalAdditionalCharge.findUniqueOrThrow({ where: { id } })
      if (current.status === 'paid') return current
      if (current.status !== 'pending_payment') throw createHttpError(409, '请先确认附加费用')
      if (current.expiresAt && current.expiresAt <= new Date()) throw createHttpError(409, '交车附加费用已超时')
      const scope = { accountId: request.user.sub, amount: current.amount, relatedType: 'rental_additional_charge', relatedId: id, description: '租赁附加费用支付' }
      const consumed = await consumeWalletFunds(tx, scope)
      await createWalletTransaction(tx, { ...scope, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', balanceAfter: consumed.balanceAfter })
      const paid = await tx.rentalAdditionalCharge.update({ where: { id }, data: { status: 'paid', paidAt: new Date() } })
      const order = await tx.order.findUniqueOrThrow({ where: { id: paid.orderId } })
      if (order.status === 'settled_pending_payment') await advanceRentalAfterIncidentTopUp(tx, order.id)
      return paid
    })
    return success({ id, status: result.status })
  })

  app.post('/v1/orders/incident-top-ups/:id/pay-wallet', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ paymentPassword: z.string() }).strict().parse(request.body)
    await verifyPaymentPassword(prisma, request.user.sub, body.paymentPassword)
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT o.id FROM \`Order\` o JOIN \`OrderIncidentTopUp\` t ON t.orderId = o.id WHERE t.id = ${id} FOR UPDATE`
      const topUp = await tx.orderIncidentTopUp.findUnique({ where: { id }, include: { order: { select: { id: true, orderNo: true, accountId: true, status: true } } } })
      if (!topUp || topUp.order.accountId !== request.user.sub) throw createHttpError(404, '补款单不存在')
      if (topUp.status === 'paid') return topUp
      if (topUp.order.status !== 'settled_pending_payment') throw createHttpError(409, '当前订单状态不能支付异常补款')
      if (topUp.status !== 'pending' || (topUp.expiresAt && topUp.expiresAt.getTime() <= Date.now())) throw createHttpError(409, '补款单已失效')
      if (await tx.businessOnlinePayment.count({ where: { businessType: 'incident_top_up', businessId: id, status: { in: ['pending', 'success'] } } })) {
        throw createHttpError(409, '已有在线补款待核对，请确认原支付结果后再试')
      }
      const availability = await getWalletAvailability(tx, request.user.sub)
      if (!availability || availability.availableBalance < topUp.amount) throw createHttpError(409, '余额不足')
      const paid = await tx.orderIncidentTopUp.update({ where: { id }, data: { status: 'paid', paidAt: new Date() } })
      const consumed = await consumeWalletFunds(tx, { accountId: request.user.sub, amount: topUp.amount, relatedType: 'order_incident_top_up', relatedId: topUp.id, description: `异常补款 ${topUp.topUpNo}` })
      await createWalletTransaction(tx, { accountId: request.user.sub, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount: topUp.amount, balanceAfter: consumed.balanceAfter, description: `异常补款 ${topUp.topUpNo}`, relatedType: 'order_incident_top_up', relatedId: topUp.id })
      const pending = await tx.orderIncidentTopUp.count({ where: { resolutionId: topUp.resolutionId, status: { in: ['pending', 'expired'] } } })
      if (pending === 0) {
        const resolution = await tx.orderIncidentResolutionLedger.update({ where: { id: topUp.resolutionId }, data: { status: 'settled', settledAt: new Date() }, select: { orderId: true } })
        await advanceRentalAfterIncidentTopUp(tx, resolution.orderId)
      }
      return paid
    })
    return success({ topUpNo: result.topUpNo, status: result.status, amount: centsToYuan(result.amount), paidAt: result.paidAt?.toISOString() ?? null })
  })
  app.post('/v1/orders/incident-top-ups/:id/pay-online', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ provider: z.enum(['wechat', 'alipay']), authCode: z.string().trim().min(1) }).strict().parse(request.body)
    const topUp = await prisma.orderIncidentTopUp.findUnique({ where: { id }, select: { id: true, accountId: true, amount: true, status: true, expiresAt: true, order: { select: { status: true, accountId: true } } } })
    if (!topUp || topUp.accountId !== request.user.sub || topUp.order.accountId !== request.user.sub) throw createHttpError(404, '补款单不存在')
    if (topUp.order.status !== 'settled_pending_payment') throw createHttpError(409, '当前订单状态不能支付异常补款')
    if (topUp.status !== 'pending' || (topUp.expiresAt && topUp.expiresAt.getTime() <= Date.now())) throw createHttpError(409, '补款单已失效')
    const payment = await createUnifiedBusinessPayment({ businessType: 'incident_top_up', businessId: topUp.id, accountId: request.user.sub, provider: body.provider, amount: topUp.amount, authCode: body.authCode })
    return success({ paymentNo: payment.paymentNo, provider: payment.provider, amount: centsToYuan(payment.amount), paymentParams: payment.paymentParams })
  })
  app.post('/v1/orders/calculate-price', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = calculatePriceSchema.parse(request.body)
    const guaranteeConfig = await resolveRentalGuaranteeConfig(prisma)
    const pickupTime = parseDateInput(body.pickupTime, '00:00:00')
    const returnTime = parseDateInput(body.returnTime, '23:59:59')

    if (!pickupTime || !returnTime || returnTime <= pickupTime) {
      return reply.status(400).send({ code: 400, message: '订单时间范围无效', data: null })
    }

    const vehicle = await prisma.vehicle.findFirst({
      where: { id: body.vehicleId, ...hostingAllowsNewRental }
    })

    if (!vehicle) {
      return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    }

    let baseFees: Awaited<ReturnType<typeof resolveRentalBaseFees>> | undefined
    let crossStoreReturnCharge: Awaited<ReturnType<typeof resolveRentalBaseFees>>['crossStoreReturnCharge'] = null
    if (body.pickupStoreId && body.returnStoreId) {
      const [pickupStore, returnStore] = await Promise.all([
        prisma.store.findUnique({ where: { id: body.pickupStoreId } }),
        prisma.store.findUnique({ where: { id: body.returnStoreId } })
      ])
      if (!pickupStore || !returnStore) return reply.status(404).send({ code: 404, message: '门店不存在', data: null })
      try {
        if (pickupStore.cityId !== returnStore.cityId && !body.isDifferentLocation) throw new Error('跨城市还车必须开启异地还车')
        baseFees = await resolveRentalBaseFees(prisma, { pickupStore, returnStore, isDifferentLocation: body.isDifferentLocation })
        crossStoreReturnCharge = baseFees.crossStoreReturnCharge
      } catch (error) {
        return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '异地还车费用计算失败', data: null })
      }
    }

    let couponDiscountCents = 0
    const rentalDays = getRentalDays(pickupTime, returnTime)
    let additionalServices: RentalAdditionalService[] = []
    let dynamicFeeQuote: Awaited<ReturnType<typeof resolveCustomerRentalFees>> | undefined
    if (body.feeSelections) {
      try {
        dynamicFeeQuote = await resolveCustomerRentalFees(prisma, { feeSelections: body.feeSelections, rentalDays, pickupStoreId: body.pickupStoreId, returnStoreId: body.returnStoreId, vehicleId: vehicle.id })
        additionalServices = dynamicFeeQuote.services.map(item => ({ id: item.feeId, name: item.name, quantity: item.quantity, perDay: item.pricingUnit === 'per_day', price: item.priceCents / 100, totalPrice: item.amountCents / 100, maxDays: item.maxDays, billableDays: item.pricingUnit === 'per_day' ? Math.min(rentalDays, item.maxDays ?? rentalDays) : undefined }))
      } catch (error) {
        return reply.status(error instanceof Error && 'statusCode' in error ? Number((error as { statusCode?: number }).statusCode) || 400 : 400).send({ code: 400, message: error instanceof Error ? error.message : '增值费用计算失败', data: null })
      }
      if (body.quoteVersion && body.quoteVersion !== dynamicFeeQuote?.quote.quoteVersion) {
        return reply.status(409).send({ code: 409, message: '费用配置已变化，请重新确认报价', data: null })
      }
    }
    try {
      if (!dynamicFeeQuote) additionalServices = await resolveRentalAdditionalServices(normalizeRentalAdditionalServices(body.additionalServices, rentalDays), rentalDays)
    } catch (error) {
      return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '附加服务未配置', data: null })
    }
    let insuranceCharge: RentalValueFeeCharge | undefined
    try {
      insuranceCharge = dynamicFeeQuote?.insurance[0] ? { feeId: dynamicFeeQuote.insurance[0].feeId, code: dynamicFeeQuote.insurance[0].code, version: dynamicFeeQuote.insurance[0].version, pricingUnit: dynamicFeeQuote.insurance[0].pricingUnit, priceCents: dynamicFeeQuote.insurance[0].priceCents, maxDays: dynamicFeeQuote.insurance[0].maxDays, rentalDays, billableDays: dynamicFeeQuote.insurance[0].pricingUnit === 'per_day' ? Math.min(rentalDays, dynamicFeeQuote.insurance[0].maxDays ?? rentalDays) : null, quantity: dynamicFeeQuote.insurance[0].quantity, amountCents: dynamicFeeQuote.insurance[0].amountCents } : dynamicFeeQuote ? undefined : await resolveRentalInsuranceRate(body.insuranceType, rentalDays)
    } catch (error) {
      return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '保险费用未配置', data: null })
    }

    const rentalQuote = await loadVehicleRentalQuote(prisma, { vehicleId: vehicle.id, pickupTime, returnTime })
    const basePrice = calculateOrderPrice({
      rentalFeeCents: rentalQuote.rentalFeeCents,
      pickupTime,
      returnTime,
      insuranceType: dynamicFeeQuote ? undefined : body.insuranceType,
      additionalServices,
      insuranceCharge,
      vehicleDepositCents: guaranteeConfig.vehicleDepositCents
    })
    basePrice.totalAmount += baseFees?.storeServiceFeeCents ?? 0
    basePrice.actualAmount += baseFees?.storeServiceFeeCents ?? 0
    if (crossStoreReturnCharge) {
      basePrice.totalAmount += crossStoreReturnCharge.amountCents
      basePrice.actualAmount += crossStoreReturnCharge.amountCents
    }

    if (body.couponId) {
      const availability = await getCouponAvailability(prisma, {
        accountId: request.user.sub,
        couponId: body.couponId,
        orderAmount: centsToYuan(basePrice.totalAmount),
        productType: 'vehicle'
      })

      if (!availability.available) {
        return reply.status(400).send({ code: 400, message: availability.reason || '优惠券不可用', data: null })
      }

      const coupon = await prisma.coupon.findUnique({ where: { id: body.couponId } })
      if (coupon?.couponKind === 'daily_rental_day' && coupon.unit === 'day') {
        const userCoupon = await prisma.userCoupon.findUnique({ where: { accountId_couponId: { accountId: request.user.sub, couponId: body.couponId } } })
        const redemption = calculateDailyRentalRedemption(rentalQuote.days.map(day => day.finalDailyPriceCents), userCoupon?.remainingUnits ?? 0)
        couponDiscountCents = redemption.discountCents
      } else {
        couponDiscountCents = coupon?.amount ?? 0
      }
    }

    const price = calculateOrderPrice({
      rentalFeeCents: rentalQuote.rentalFeeCents,
      pickupTime,
      returnTime,
      insuranceType: dynamicFeeQuote ? undefined : body.insuranceType,
      additionalServices,
      couponDiscountCents,
      insuranceCharge,
      vehicleDepositCents: guaranteeConfig.vehicleDepositCents
    })
    price.totalAmount += baseFees?.storeServiceFeeCents ?? 0
    price.actualAmount += baseFees?.storeServiceFeeCents ?? 0
    if (crossStoreReturnCharge) {
      price.totalAmount += crossStoreReturnCharge.amountCents
      price.actualAmount += crossStoreReturnCharge.amountCents
    }

    const availableMembershipBenefits = await listRentalMembershipBenefits()
    if ((body.benefitSelection ?? []).length > 0) throw createBusinessHttpError(409, '租赁订单不支持会员减免保证金')
    const selectedMembershipBenefits = rentalBenefitSelectionSchema.parse(body.benefitSelection ?? [])
    return success({
      availableMembershipBenefits, selectedMembershipBenefits,
      rentalPricing: rentalQuote,
      rentalFee: centsToYuan(price.rentalFee),
      insuranceFee: centsToYuan(price.insuranceFee),
      serviceFee: centsToYuan(price.serviceFee),
      crossStoreReturnFee: crossStoreReturnCharge ? centsToYuan(crossStoreReturnCharge.amountCents) : 0,
      storeServiceFee: centsToYuan(baseFees?.storeServiceFeeCents ?? 0),
      insurancePlan: {
        id: normalizeInsuranceType(body.insuranceType) || body.insuranceType || '',
        name: getInsurancePlanName(body.insuranceType, body.insurancePlanName),
        fee: centsToYuan(price.insuranceFee)
      },
      additionalServices,
      couponDiscount: centsToYuan(price.couponDiscount),
      depositAmount: centsToYuan(price.depositAmount),
      vehicleDepositAmount: centsToYuan(guaranteeConfig.vehicleDepositCents),
      violationDepositAmount: centsToYuan(guaranteeConfig.violationDepositCents),
      totalAmount: centsToYuan(price.totalAmount),
      actualAmount: centsToYuan(price.actualAmount)
      ,valueFees: dynamicFeeQuote?.quote.items ?? [], quoteVersion: dynamicFeeQuote?.quote.quoteVersion ?? null
    })
  })

  app.post('/v1/orders', { preHandler: [app.authenticate], config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = createOrderSchema.parse(request.body)
    const rentalNotice = await prisma.rentalRuleDocument.findUnique({ where: { productType: 'vehicle' }, select: { version: true, sections: true } })
    if (!rentalNotice?.version.trim() || !Array.isArray(rentalNotice.sections) || rentalNotice.sections.length === 0) {
      return reply.status(409).send({ code: 409, message: '租车须知暂不可用，请稍后重试', data: null })
    }
    if (body.rentalNoticeVersion !== rentalNotice.version) {
      return reply.status(409).send({ code: 409, message: '租车须知版本已更新，请重新阅读并确认', data: null })
    }
    const pickupTime = parseDateInput(body.pickupTime)
    const returnTime = parseDateInput(body.returnTime)

    if (!pickupTime || !returnTime || returnTime <= pickupTime) {
      return reply.status(400).send({ code: 400, message: '订单时间范围无效', data: null })
    }


    const [vehicle, pickupStore, returnStore] = await Promise.all([
      findVehicleOrThrow(body.vehicleId),
      prisma.store.findUnique({ where: { id: body.pickupStoreId } }),
      prisma.store.findUnique({ where: { id: body.returnStoreId } })
    ])

    if (!vehicle) {
      return reply.status(404).send({ code: 404, message: '车辆不存在', data: null })
    }

    if (!pickupStore || !returnStore) {
      return reply.status(404).send({ code: 404, message: '门店不存在', data: null })
    }

    if (vehicle.storeId !== body.pickupStoreId) {
      return reply.status(400).send({ code: 400, message: '取车门店与车辆所属门店不一致', data: null })
    }

    const guaranteeConfig = await resolveRentalGuaranteeConfig(prisma)

    let baseFees: Awaited<ReturnType<typeof resolveRentalBaseFees>> | undefined
    let crossStoreReturnCharge: Awaited<ReturnType<typeof resolveRentalBaseFees>>['crossStoreReturnCharge'] = null
    try {
      if (pickupStore.cityId !== returnStore.cityId && !body.isDifferentLocation) throw new Error('跨城市还车必须开启异地还车')
        baseFees = await resolveRentalBaseFees(prisma, { pickupStore, returnStore, isDifferentLocation: body.isDifferentLocation })
        crossStoreReturnCharge = baseFees.crossStoreReturnCharge
    } catch (error) {
      return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '异地还车费用计算失败', data: null })
    }

    const lockable = await assertVehicleAvailableForWindow(body.vehicleId, pickupTime, returnTime)
    if (!lockable.ok) {
      return reply.status(lockable.statusCode).send({ code: lockable.statusCode, message: lockable.message, data: null })
    }

    const contact = body.contactInfo
    const contactName = contact.name
    const contactPhone = contact.phone
    const license = await requireDriverLicenseOcr(prisma, { accountId: request.user.sub, ocrToken: contact.ocrToken, renterName: contactName, returnTime, parameters: vehicle.parameters ?? vehicle.brandModelProfile?.parameters })

    const rentalDays = getRentalDays(pickupTime, returnTime)
    let additionalServices: RentalAdditionalService[] = []
    let dynamicFeeQuote: Awaited<ReturnType<typeof resolveCustomerRentalFees>> | undefined
    if (body.feeSelections) {
      try {
        dynamicFeeQuote = await resolveCustomerRentalFees(prisma, { feeSelections: body.feeSelections, rentalDays, pickupStoreId: body.pickupStoreId, returnStoreId: body.returnStoreId, vehicleId: vehicle.id })
        additionalServices = dynamicFeeQuote.services.map(item => ({ id: item.feeId, name: item.name, quantity: item.quantity, perDay: item.pricingUnit === 'per_day', price: item.priceCents / 100, totalPrice: item.amountCents / 100, maxDays: item.maxDays, billableDays: item.pricingUnit === 'per_day' ? Math.min(rentalDays, item.maxDays ?? rentalDays) : undefined }))
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error ? Number((error as { statusCode?: number }).statusCode) || 400 : 400
        return reply.status(statusCode).send({ code: statusCode, message: error instanceof Error ? error.message : '增值费用计算失败', data: null })
      }
      if (body.quoteVersion && body.quoteVersion !== dynamicFeeQuote?.quote.quoteVersion) {
        return reply.status(409).send({ code: 409, message: '费用配置已变化，请重新确认报价', data: null })
      }
    }
    try {
      if (!dynamicFeeQuote) additionalServices = await resolveRentalAdditionalServices(normalizeRentalAdditionalServices(body.additionalServices, rentalDays), rentalDays)
    } catch (error) {
      return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '附加服务未配置', data: null })
    }
    let insuranceCharge: RentalValueFeeCharge | undefined
    try {
      insuranceCharge = dynamicFeeQuote?.insurance[0] ? { feeId: dynamicFeeQuote.insurance[0].feeId, code: dynamicFeeQuote.insurance[0].code, version: dynamicFeeQuote.insurance[0].version, pricingUnit: dynamicFeeQuote.insurance[0].pricingUnit, priceCents: dynamicFeeQuote.insurance[0].priceCents, maxDays: dynamicFeeQuote.insurance[0].maxDays, rentalDays, billableDays: dynamicFeeQuote.insurance[0].pricingUnit === 'per_day' ? Math.min(rentalDays, dynamicFeeQuote.insurance[0].maxDays ?? rentalDays) : null, quantity: dynamicFeeQuote.insurance[0].quantity, amountCents: dynamicFeeQuote.insurance[0].amountCents } : dynamicFeeQuote ? undefined : await resolveRentalInsuranceRate(body.insuranceType, rentalDays)
    } catch (error) {
      return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '保险费用未配置', data: null })
    }

    const rentalQuote = await loadVehicleRentalQuote(prisma, { vehicleId: vehicle.id, pickupTime, returnTime })
    const basePrice = calculateOrderPrice({
      rentalFeeCents: rentalQuote.rentalFeeCents,
      pickupTime,
      returnTime,
      insuranceType: dynamicFeeQuote ? undefined : body.insuranceType,
      additionalServices,
      insuranceCharge,
      vehicleDepositCents: guaranteeConfig.vehicleDepositCents
    })
    basePrice.totalAmount += baseFees?.storeServiceFeeCents ?? 0
    basePrice.actualAmount += baseFees?.storeServiceFeeCents ?? 0
    if (crossStoreReturnCharge) {
      basePrice.totalAmount += crossStoreReturnCharge.amountCents
      basePrice.actualAmount += crossStoreReturnCharge.amountCents
    }

    let couponDiscountCents = 0
    let dailyRentalRedeemedDays = 0
    if (body.couponId) {
      const availability = await getCouponAvailability(prisma, {
        accountId: request.user.sub,
        couponId: body.couponId,
        orderAmount: centsToYuan(basePrice.totalAmount),
        productType: 'vehicle'
      })

      if (!availability.available) {
        return reply.status(400).send({ code: 400, message: availability.reason || '优惠券不可用', data: null })
      }

      const coupon = await prisma.coupon.findUnique({ where: { id: body.couponId } })
      if (coupon?.couponKind === 'daily_rental_day' && coupon.unit === 'day') {
        const userCoupon = await prisma.userCoupon.findUnique({ where: { accountId_couponId: { accountId: request.user.sub, couponId: body.couponId } } })
        const redemption = calculateDailyRentalRedemption(rentalQuote.days.map(day => day.finalDailyPriceCents), userCoupon?.remainingUnits ?? 0)
        couponDiscountCents = redemption.discountCents
        dailyRentalRedeemedDays = redemption.redeemedDays
      } else {
        couponDiscountCents = coupon?.amount ?? 0
      }
    }

    const price = calculateOrderPrice({
      rentalFeeCents: rentalQuote.rentalFeeCents,
      pickupTime,
      returnTime,
      insuranceType: dynamicFeeQuote ? undefined : body.insuranceType,
      additionalServices,
      couponDiscountCents,
      insuranceCharge,
      vehicleDepositCents: guaranteeConfig.vehicleDepositCents
    })
    price.totalAmount += baseFees?.storeServiceFeeCents ?? 0
    price.actualAmount += baseFees?.storeServiceFeeCents ?? 0
    if (crossStoreReturnCharge) {
      price.totalAmount += crossStoreReturnCharge.amountCents
      price.actualAmount += crossStoreReturnCharge.amountCents
    }
    const insuranceType = normalizeInsuranceType(body.insuranceType) || body.insuranceType?.trim() || ''
    const insurancePlanName = getInsurancePlanName(insuranceType, body.insurancePlanName)

    const createdOrder = await prisma.$transaction(async (tx) => {
      const [lockedVehicle] = await tx.$queryRaw<Array<{ storeId: string; status: string }>>`SELECT storeId, status FROM \`Vehicle\` WHERE id = ${vehicle.id} FOR UPDATE`
      if (!lockedVehicle || lockedVehicle.storeId !== body.pickupStoreId) throw createBusinessHttpError(409, '车辆取车门店已变化，请重新选车')
      await requireListedHostingForRental(tx, vehicle.id)
      const bookableVehicle = await tx.vehicle.findFirst({
        where: { id: vehicle.id, businessForms: { array_contains: ['rental'] }, brandModelProfile: { is: { status: 'active' } } },
        select: { id: true }
      })
      if (['offline', 'retired'].includes(lockedVehicle.status) || !bookableVehicle) {
        throw createBusinessHttpError(409, '车辆当前不可预订')
      }
      const currentLock = await assertVehicleAvailableForWindow(vehicle.id, pickupTime, returnTime, tx)
      if (!currentLock.ok) throw createBusinessHttpError(currentLock.statusCode, currentLock.message)
      const currentNotice = await tx.rentalRuleDocument.findUnique({
        where: { productType: 'vehicle' }, select: { version: true, sections: true }
      })
      if (currentNotice?.version !== rentalNotice.version || JSON.stringify(currentNotice.sections) !== JSON.stringify(rentalNotice.sections)) {
        throw createBusinessHttpError(409, '租车须知已变化，请重新确认')
      }
      if (await hasUnfinishedSpecialOfferCleaning(tx, vehicle.id)) throw createBusinessHttpError(409, '车辆尚未完成整备入库，暂不能预订')
      const specialOfferConflict = await tx.order.findFirst({
        where: {
          vehicleId: vehicle.id,
          specialOfferId: { not: null },
          status: { notIn: ['cancelled', 'refunded', 'completed'] },
          pickupTime: { lt: returnTime },
          OR: [
            { returnTime: { gt: pickupTime } },
            ...(lockedVehicle.status === 'maintenance' ? [{ status: { in: ['in_use', 'suspended', 'settled_pending_payment'] } }] : []),
            { status: { in: ['in_use', 'suspended', 'settled_pending_payment'] }, returnTime: { lte: new Date() },
              fulfillmentTasks: { none: { taskType: 'return', status: 'completed' } } }
          ]
        },
        select: { id: true }
      })
      if (specialOfferConflict) throw createBusinessHttpError(409, '车辆在所选租期内已被特惠订单占用')
      const frozenDynamic = body.feeSelections ? await resolveCustomerRentalFees(tx, { feeSelections: body.feeSelections, rentalDays, pickupStoreId: body.pickupStoreId, returnStoreId: body.returnStoreId, vehicleId: vehicle.id }) : undefined
      const frozenInsurance = frozenDynamic?.insurance[0] ? { ...frozenDynamic.insurance[0] } : frozenDynamic ? undefined : await resolveRentalInsuranceRate(body.insuranceType, rentalDays, tx)
      const frozenServices = frozenDynamic ? frozenDynamic.services.map(item => ({ id: item.feeId, name: item.name, quantity: item.quantity, perDay: item.pricingUnit === 'per_day', price: item.priceCents / 100, totalPrice: item.amountCents / 100, maxDays: item.maxDays, billableDays: item.pricingUnit === 'per_day' ? Math.min(rentalDays, item.maxDays ?? rentalDays) : undefined })) : await resolveRentalAdditionalServices(additionalServices, rentalDays, tx)
      if (body.feeSelections ? frozenDynamic?.quote.quoteVersion !== dynamicFeeQuote?.quote.quoteVersion : JSON.stringify(frozenInsurance) !== JSON.stringify(insuranceCharge) || JSON.stringify(frozenServices) !== JSON.stringify(additionalServices)) {
        throw createBusinessHttpError(409, '增值费用规则已变化，请重新确认报价')
      }
      const frozenQuote = await loadVehicleRentalQuote(tx, { vehicleId: vehicle.id, pickupTime, returnTime })
      if (JSON.stringify(frozenQuote) !== JSON.stringify(rentalQuote)) {
        throw createBusinessHttpError(409, '车辆价格已变化，请重新确认报价')
      }
      const vehicleCostSnapshot = await snapshotVehicleCosts(tx, vehicle.id, new Date())
      const frozenBaseFees = await resolveRentalBaseFees(tx as unknown as typeof prisma, { pickupStore, returnStore, isDifferentLocation: body.isDifferentLocation })
      const frozenGuaranteeConfig = await resolveRentalGuaranteeConfig(tx)
      if (frozenGuaranteeConfig.vehicleDepositCents !== guaranteeConfig.vehicleDepositCents || frozenGuaranteeConfig.violationDepositCents !== guaranteeConfig.violationDepositCents) {
        throw createBusinessHttpError(409, '保证金配置已变化，请重新确认报价')
      }
      const frozenCrossStoreReturnCharge = frozenBaseFees.crossStoreReturnCharge
      if (JSON.stringify(frozenCrossStoreReturnCharge) !== JSON.stringify(crossStoreReturnCharge)) {
        throw createBusinessHttpError(409, '异地还车费用规则已变化，请重新确认报价')
      }
      const orderNo = generateOrderNo()
      const commissionFeeItems = [
        { id: 'store_service_fee', feeType: 'basic_service', name: '门店服务费', amountCents: frozenBaseFees.storeServiceFeeCents, excludeFromCommission: true },
        { id: 'rental_fee', feeType: 'rental_fee', name: '车辆租赁费', amountCents: price.rentalFee },
        { id: 'insurance_fee', feeType: 'insurance_fee', name: '保险费', amountCents: price.insuranceFee, excludeFromCommission: true },
        ...(frozenCrossStoreReturnCharge ? [{ id: 'cross_store_return_fee', feeType: 'cross_store_return_fee', name: '异地还车费', amountCents: frozenCrossStoreReturnCharge.amountCents, excludeFromCommission: true }] : []),
        ...additionalServices.map((service) => ({
          id: `service_fee:${service.id}`,
          feeType: 'service_fee',
          name: service.name,
          amountCents: yuanToCents(service.totalPrice),
          excludeFromCommission: frozenDynamic?.services.find(item => item.feeId === service.id)?.excludeFromCommission === true
        }))
      ]
      const attributionSnapshot = await resolveResourceAttribution(tx, 'vehicle', body.vehicleId)
      // Attribute the created order only to a current ticket for this exact public vehicle.
      const share = body.shareTicket ? await tx.shareRecord.findFirst({
        where: { id: body.shareTicket, scene: 'vehicle', businessId: body.vehicleId,
          accountId: { not: request.user.sub }, shareTime: { gt: new Date(Date.now() - 30 * 86400_000) } },
        select: { id: true, accountId: true }
      }) : null
      if (share) await tx.shareRecord.update({ where: { id: share.id }, data: { conversionCount: { increment: 1 } } })
      const channel = share ? null : await resolveDistributionChannel(tx, body.channelCode)
      if (channel) attributionSnapshot.partners.push({ partnerId: channel.partnerId, relationRole: 'distributor', basisPoints: channel.basisPoints, config: { channelCode: channel.code, channelId: channel.id } })
      const { rentalSource, feeItems: rentalCommissionFeeItems, ...rentalCommission } = await resolveRentalCommissionAtBooking(tx, body.vehicleId, pickupTime, commissionFeeItems)
      const order = await tx.order.create({
        data: {
          orderNo,
          ...rentalCommission,
          accountId: request.user.sub,
          vehicleId: body.vehicleId,
          pickupStoreId: body.pickupStoreId,
          returnStoreId: body.returnStoreId,
          pickupTime,
          returnTime,
          status: 'pending',
          paymentDeadline: new Date(Date.now() + 30 * 60 * 1000),
          totalAmount: price.totalAmount,
          pricingSnapshot: { ...frozenQuote, couponDiscountCents: price.couponDiscount, dailyRentalRedeemedDays, membershipBenefits: [], guarantees: buildRentalGuaranteeSnapshot(frozenGuaranteeConfig), valueFees: frozenDynamic?.quote.items ?? { insurance: insuranceCharge ?? null, services: frozenServices }, quoteVersion: frozenDynamic?.quote.quoteVersion ?? body.quoteVersion ?? null, baseFees: frozenBaseFees.baseFees, crossStoreReturn: frozenCrossStoreReturnCharge },
          vehicleCostSnapshot,
          actualAmount: price.actualAmount,
          insuranceType: insuranceType || null,
          insurancePlanName: insurancePlanName || null,
          additionalServices: toRentalAdditionalServicesJson(additionalServices),
          serviceFee: price.serviceFee,
          couponId: body.couponId || null,
          remarks: body.remarks || null,
          rentalNoticeVersion: body.rentalNoticeVersion,
          rentalNoticeAcceptedAt: new Date(),
          rentalNoticeAcceptedById: request.user.sub,
          contactName,
          contactPhone,
          contactIdCard: contact.idCard || null,
          contactDriverLicense: license.licenseNo,
          driverLicenseSnapshot: { name: license.name, licenseNo: license.licenseNo, carClass: license.carClass, validTo: license.validTo.toISOString(), frontAssetId: license.frontAssetId, backAssetId: license.backAssetId, verifiedAt: license.createdAt.toISOString() },
          // Keep the fee-item audit snapshot as part of the order pricing record.
          commissionFeeSnapshot: rentalCommissionFeeItems,
          attributionSnapshot: { ...attributionSnapshot, ...(rentalSource ? { rentalSource } : {}),  ...(share ? { shareTicket: share.id, sharerAccountId: share.accountId, ...(rentalSource ? { rentalShareReward: await freezeRentalShareReward(tx, share.accountId) } : {}) } : {}) } as unknown as Prisma.InputJsonValue
        }
      })
      const membershipBenefits = await reserveRentalMembershipBenefits(tx, { benefitSelection: body.benefitSelection ?? [] })
      if (membershipBenefits.length) await tx.order.update({ where: { id: order.id }, data: { pricingSnapshot: {
        ...(order.pricingSnapshot as Prisma.JsonObject), membershipBenefits: membershipBenefits as unknown as Prisma.InputJsonArray
      } } })
      const consumed = await tx.driverLicenseOcrSession.deleteMany({ where: { id: license.id, accountId: request.user.sub } })
      if (consumed.count !== 1) throw createBusinessHttpError(409, '驾驶证识别结果已用于其他订单，请重新识别')
      await tx.fileAssetReference.createMany({ data: [
        { assetId: license.frontAssetId, ownerType: 'order', ownerId: order.id, field: 'driverLicenseFront', purpose: 'driver-license', visibility: 'private' },
        { assetId: license.backAssetId, ownerType: 'order', ownerId: order.id, field: 'driverLicenseBack', purpose: 'driver-license', visibility: 'private' }
      ] })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: 'pending',
          message: '订单已创建'
        }
      })

      if (body.couponId) {
        const couponForReservation = await tx.coupon.findUnique({ where: { id: body.couponId } })
        if (couponForReservation?.couponKind === 'daily_rental_day' && couponForReservation.unit === 'day') {
          await reserveDailyRentalCoupon(tx, { accountId: request.user.sub, couponId: body.couponId, days: dailyRentalRedeemedDays, orderId: order.id, orderNo })
        } else {
          const availability = await getCouponAvailability(tx, {
            accountId: request.user.sub, couponId: body.couponId,
            orderAmount: centsToYuan(basePrice.totalAmount), productType: 'vehicle'
          })
          if (!availability.available || couponForReservation?.amount !== couponDiscountCents) {
            throw createBusinessHttpError(409, '优惠券已变化，请重新确认')
          }
          const reserved = await tx.userCoupon.updateMany({
            where: { accountId: request.user.sub, couponId: body.couponId, status: 'available' },
            data: { status: 'used', usedAt: new Date(), orderId: order.id, orderNo }
          })
          if (reserved.count !== 1) throw createBusinessHttpError(409, '优惠券已被使用，请重新选择')
        }
      }

      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: {
          vehicle: {
            include: {
              brandModelProfile: true,
              store: {
                include: {
                  city: true
                }
              }
            }
          },
          pickupStore: true,
          returnStore: true,

        }
      })
    })

    return success(toOrderPayload(createdOrder))
  })

  app.get('/v1/orders', { preHandler: [app.authenticate] }, async (request, reply) => {
    const scope = await sharedOrderReadScope(app, request, 'orders.view')
    const queryResult = listOrdersSchema.safeParse(request.query)
    if (!queryResult.success) {
      return reply.status(400).send({ code: 400, message: '订单列表参数错误', data: null })
    }
    const query = queryResult.data
    const pageSize = getOrderListPageSize(query)
    const skip = (query.page - 1) * pageSize
    const where = { AND: [scope, buildOrderWhere(request, query)] }

    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        include: {
          vehicle: {
            include: {
              brandModelProfile: true,
              store: {
                include: {
                  city: true
                }
              }
            }
          },
          pickupStore: true,
          returnStore: true,

        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize
      })
    ])

    const mappedOrders = await enrichOrderPayloads(orders)

    return success({
      orders: mappedOrders,
      list: mappedOrders,
      pagination: {
        current: query.page,
        pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / pageSize)
      }
    })
  })

  app.get('/v1/orders/statuses', { preHandler: [app.authenticate] }, async (request) => {
    await sharedOrderReadScope(app, request, 'orders.view')
    return success(ORDER_STATUS_DEFINITIONS.map((item) => ({
      code: item.code,
      name: item.name
    })))
  })

  app.get('/v1/orders/:orderIdOrOrderNo', { preHandler: [app.authenticate] }, async (request, reply) => {
    const scope = await sharedOrderReadScope(app, request, 'orders.detail')
    const params = request.params as { orderIdOrOrderNo: string }
    const result = await assertOrderAccess(request, params.orderIdOrOrderNo, scope)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    const [payload] = await enrichOrderPayloads([result.order], {
      includeProofs: true,
      includeAftersale: true,
      includeAftersaleTimeline: true,
      includeTransactions: true
    })
    return success(payload)
  })

  app.post('/v1/orders/:id/hide', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const result = await assertCustomerOrderOwner(request, params.id)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    if (!CUSTOMER_HIDEABLE_ORDER_STATUSES.has(result.order.status)) {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可隐藏', data: null })
    }

    let customerHiddenAt = result.order.customerHiddenAt
    if (!customerHiddenAt) {
      const requestedHiddenAt = new Date()
      const updateResult = await prisma.order.updateMany({
        where: {
          id: result.order.id,
          accountId: request.user.sub,
          status: { in: [...CUSTOMER_HIDEABLE_ORDER_STATUSES] },
          customerHiddenAt: null
        },
        data: { customerHiddenAt: requestedHiddenAt }
      })

      if (updateResult.count > 0) {
        customerHiddenAt = requestedHiddenAt
      } else {
        const currentOrder = await prisma.order.findFirst({
          where: {
            id: result.order.id,
            accountId: request.user.sub
          },
          select: {
            status: true,
            customerHiddenAt: true
          }
        })

        if (!currentOrder) {
          return reply.status(404).send({ code: 404, message: '订单不存在', data: null })
        }
        if (!CUSTOMER_HIDEABLE_ORDER_STATUSES.has(currentOrder.status)) {
          return reply.status(409).send({ code: 409, message: '当前订单状态不可隐藏', data: null })
        }
        if (!currentOrder.customerHiddenAt) {
          return reply.status(409).send({ code: 409, message: '订单可见性已变化，请重试', data: null })
        }
        customerHiddenAt = currentOrder.customerHiddenAt
      }
    }

    if (!customerHiddenAt) {
      return reply.status(409).send({ code: 409, message: '订单可见性已变化，请重试', data: null })
    }

    return success({
      id: result.order.id,
      hidden: true,
      customerHiddenAt: customerHiddenAt.toISOString()
    })
  })

  app.post('/v1/orders/:id/unhide', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const result = await assertCustomerOrderOwner(request, params.id)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    if (result.order.customerHiddenAt) {
      await prisma.order.updateMany({
        where: {
          id: result.order.id,
          accountId: request.user.sub,
          customerHiddenAt: { not: null }
        },
        data: { customerHiddenAt: null }
      })
    }

    return success({
      id: result.order.id,
      hidden: false,
      customerHiddenAt: null
    })
  })

  app.post('/v1/orders/:id/cancel', { preHandler: [app.authenticate] }, async (request, reply) => {
    await sharedOrderReadScope(app, request, 'orders.detail')
    const params = request.params as { id: string }
    const body = cancelOrderSchema.parse(request.body)
    const result = await assertOrderAccess(request, params.id)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    const order = await requestRentalOrderCancellation(prisma, {
      orderId: result.order.id, actorId: request.user.sub, reason: body.reason || '用户取消租赁订单'
    })
    return success({ success: true, orderNo: order.orderNo, status: order.status, cancellationRequestStatus: order.cancellationRequestStatus })
  })

  app.delete('/v1/orders/:id', { preHandler: [app.authenticate] }, async (_request, reply) => {
    return reply.status(410).send({
      code: 410,
      message: 'order deletion is disabled; use visibility or archive actions',
      data: {
        reasonCode: 'ORDER_DELETE_DISABLED'
      }
    })
  })

  app.post('/v1/orders/:id/renewal/calculate', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = renewalCalculateSchema.parse(request.body)
    const result = await assertOrderAccess(request, params.id)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    if (request.user.userType !== 'customer' || result.order.accountId !== request.user.sub) {
      throw createBusinessHttpError(404, '订单不存在')
    }
    if (!canRequestRenewal(result.order)) {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可续租', data: null })
    }

    const originalReturnTime = result.order.returnTime
    const newReturnTime = new Date(originalReturnTime.getTime() + body.days * 24 * 60 * 60 * 1000)
    await assertRenewalWindowAvailable(prisma, result.order, newReturnTime)
    const rentalQuote = await loadVehicleRentalQuote(prisma, { vehicleId: result.order.vehicleId, pickupTime: originalReturnTime, returnTime: newReturnTime })
    const dailyPrice = Math.round(rentalQuote.rentalFeeCents / body.days)
    const totalAmount = rentalQuote.rentalFeeCents

    return success({
      orderId: result.order.id,
      orderNo: result.order.orderNo,
      rentalPricing: rentalQuote,
      requestedDays: body.days,
      originalReturnTime: originalReturnTime.toISOString(),
      newReturnTime: newReturnTime.toISOString(),
      dailyPrice: centsToYuan(dailyPrice),
      totalAmount: centsToYuan(totalAmount)
    })
  })

  app.post('/v1/orders/:id/renewal', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = createRenewalSchema.parse(request.body)
    const result = await assertOrderAccess(request, params.id)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    if (request.user.userType !== 'customer' || result.order.accountId !== request.user.sub) {
      throw createBusinessHttpError(404, '订单不存在')
    }
    if (!canRequestRenewal(result.order)) {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可续租', data: null })
    }

    const originalReturnTime = result.order.returnTime
    const newReturnTime = new Date(originalReturnTime.getTime() + body.days * 24 * 60 * 60 * 1000)
    const rentalQuote = await loadVehicleRentalQuote(prisma, { vehicleId: result.order.vehicleId, pickupTime: originalReturnTime, returnTime: newReturnTime })
    const dailyPrice = Math.round(rentalQuote.rentalFeeCents / body.days)
    const totalAmount = rentalQuote.rentalFeeCents

    const renewal = await prisma.$transaction(async (tx) => {
      const [lockedOrder] = await tx.$queryRaw<Array<Pick<OrderWithRelations, 'status' | 'returnTime' | 'vehicleId' | 'specialOfferId' | 'pricingSnapshot' | 'commissionFeeSnapshot'>>>`
        SELECT status, returnTime, vehicleId, specialOfferId, pricingSnapshot, commissionFeeSnapshot FROM \`Order\` WHERE id = ${result.order.id} AND accountId = ${result.order.accountId} FOR UPDATE`
      if (!lockedOrder) throw createBusinessHttpError(404, '订单不存在')
      if (!canRequestRenewal(lockedOrder)) throw createBusinessHttpError(409, '当前订单状态不可续租')
      if (lockedOrder.returnTime.getTime() !== originalReturnTime.getTime() || lockedOrder.vehicleId !== result.order.vehicleId) {
        throw createBusinessHttpError(409, '续租车辆或原还车时间已变化，请重新确认')
      }
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${lockedOrder.vehicleId} FOR UPDATE`
      await assertRenewalWindowAvailable(tx, result.order, newReturnTime)
      const frozenQuote = await loadVehicleRentalQuote(tx, { vehicleId: result.order.vehicleId, pickupTime: originalReturnTime, returnTime: newReturnTime })
      if (JSON.stringify(frozenQuote) !== JSON.stringify(rentalQuote)) throw createBusinessHttpError(409, '续租价格已变化，请重新确认')
      const vehicleCostSnapshot = await snapshotVehicleCosts(tx, result.order.vehicleId, new Date())
      const created = await tx.orderExtensionRequest.create({
        data: {
          orderId: result.order.id,
          extensionNo: generateExtensionNo(),
          pricingSnapshot: frozenQuote,
          vehicleCostSnapshot,
          requestedDays: body.days,
          originalReturnTime,
          newReturnTime,
          dailyPrice,
          totalAmount,
          // 续租必须先经过管理端人工确认；确认前不能开放支付。
          status: 'pending'
        }
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: result.order.id,
          status: lockedOrder.status,
          message: `提交续租申请 ${body.days} 天，待支付确认`
        }
      })

      return created
    })

    return success({
      extensionId: renewal.id,
      rentalPricing: renewal.pricingSnapshot,
      extensionNo: renewal.extensionNo,
      orderId: result.order.id,
      orderNo: result.order.orderNo,
      requestedDays: renewal.requestedDays,
      originalReturnTime: renewal.originalReturnTime.toISOString(),
      newReturnTime: renewal.newReturnTime.toISOString(),
      dailyPrice: centsToYuan(renewal.dailyPrice),
      totalAmount: centsToYuan(renewal.totalAmount),
      status: renewal.status
    })
  })

  app.post('/v1/orders/:id/renewal/pay-wallet', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = z.object({ paymentPassword: z.string() }).strict().parse(request.body)
    const renewal = await prisma.orderExtensionRequest.findUnique({
      where: { id: params.id },
      include: { order: { select: { id: true, orderNo: true, accountId: true, status: true, returnTime: true, pricingSnapshot: true, commissionFeeSnapshot: true } } }
    })
    if (!renewal || renewal.order.accountId !== request.user.sub) return reply.status(404).send({ code: 404, message: '续租申请不存在', data: null })
    if (renewal.status === 'paid') return success({ extensionId: renewal.id, status: 'paid', returnTime: renewal.newReturnTime.toISOString() })
    if (isSpecialOfferOrder(renewal.order)) throw createBusinessHttpError(409, '特惠租车订单不支持续租')
    if (renewal.status !== 'pending_payment') throw createBusinessHttpError(409, '续租尚未得到管理端确认')
    if (Date.now() >= renewal.updatedAt.getTime() + 30 * 60 * 1000) throw createBusinessHttpError(409, '续租支付已超时')
    await verifyPaymentPassword(prisma, request.user.sub, body.paymentPassword)
    const result = await prisma.$transaction(async tx => {
      const [orderRow] = await tx.$queryRaw<Array<{ vehicleId: string }>>`SELECT vehicleId FROM \`Order\` WHERE id = ${renewal.orderId} FOR UPDATE`
      if (!orderRow) throw createBusinessHttpError(409, '原租赁订单已变更')
      await tx.$queryRaw`SELECT id FROM \`Vehicle\` WHERE id = ${orderRow.vehicleId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM \`OrderExtensionRequest\` WHERE id = ${renewal.id} FOR UPDATE`
      const locked = await tx.orderExtensionRequest.findUniqueOrThrow({ where: { id: renewal.id }, include: { order: { select: { id: true, orderNo: true, accountId: true, status: true, returnTime: true, specialOfferId: true, pricingSnapshot: true, commissionFeeSnapshot: true } } } })
      if (locked.status === 'paid') return locked
      if (isSpecialOfferOrder(locked.order)) throw createBusinessHttpError(409, '特惠租车订单不支持续租')
      if (locked.status !== 'pending_payment' || Date.now() >= locked.updatedAt.getTime() + 30 * 60 * 1000) throw createBusinessHttpError(409, '续租支付已超时')
      if (locked.order.status !== 'in_use' || locked.order.returnTime.getTime() !== locked.originalReturnTime.getTime()) {
        throw createBusinessHttpError(409, '原订单状态或还车时间已变化，请重新申请续租')
      }
      await assertRenewalWindowAvailable(tx, { ...locked.order, vehicleId: orderRow.vehicleId }, locked.newReturnTime)
      const availability = await getWalletAvailability(tx, locked.order.accountId)
      if (!availability || availability.availableBalance < locked.totalAmount) throw createBusinessHttpError(409, '余额不足')
      const updated = await tx.orderExtensionRequest.update({ where: { id: locked.id }, data: { status: 'paid' }, include: { order: { select: { id: true, orderNo: true, accountId: true, returnTime: true } } } })
      const consumed = await consumeWalletFunds(tx, { accountId: locked.order.accountId, amount: locked.totalAmount, relatedType: 'order_extension_request', relatedId: locked.id, description: `订单 ${locked.order.orderNo} 续租支付` })
      await createWalletTransaction(tx, { accountId: locked.order.accountId, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount: locked.totalAmount, balanceAfter: consumed.balanceAfter, description: `订单 ${locked.order.orderNo} 续租支付`, relatedType: 'order_extension_request', relatedId: locked.id })
      await tx.order.update({ where: { id: locked.order.id }, data: { returnTime: locked.newReturnTime } })
      await reschedulePlatformReturn(tx, locked.order.id, locked.newReturnTime)
      await scheduleRentalReturnSms(tx, { ...locked.order, returnTime: locked.newReturnTime })
      await tx.vehicleLock.updateMany({
        where: { orderNo: locked.order.orderNo, releasedAt: null },
        data: { endDate: locked.newReturnTime, expiresAt: locked.newReturnTime }
      })
      await tx.fulfillmentTask.updateMany({
        where: { orderId: locked.order.id, taskType: 'return', status: { in: ['pending', 'accepted', 'in_progress'] } },
        data: { dueAt: locked.newReturnTime }
      })
      await tx.orderStatusLog.create({ data: { orderId: locked.order.id, status: locked.order.status, message: `续租支付成功，还车时间更新为 ${locked.newReturnTime.toISOString()}` } })
      return updated
    })
    return success({ extensionId: result.id, status: result.status, returnTime: renewal.newReturnTime.toISOString(), amount: centsToYuan(renewal.totalAmount) })
  })

  app.post('/v1/orders/:id/incidents/assets', { preHandler: [app.authenticate], config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const params = request.params as { id: string }
    const result = await assertOrderAccess(request, params.id)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    if (request.user.userType !== 'customer' || result.order.accountId !== request.user.sub) {
      throw createBusinessHttpError(404, '订单不存在')
    }
    if (!canReportIncident(result.order)) {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可提交异常申报', data: null })
    }

    const uploaded = await persistMultipartUpload(app, request, `order-incident-${result.order.id}`, {
      mediaOnly: true,
      imageOnly: true,
      maxBytes: 20 * 1024 * 1024,
      mediaDescriptor: {
        domain: 'aftersale',
        entityId: result.order.id,
        purpose: 'evidence',
        visibility: 'private'
      },
      persistMediaAsset: data => prisma.$transaction(async tx => {
        const [lockedOrder] = await tx.$queryRaw<Array<Pick<OrderWithRelations, 'status'>>>`
          SELECT status FROM \`Order\` WHERE id = ${result.order.id} AND accountId = ${result.order.accountId} FOR UPDATE`
        if (!lockedOrder) throw createBusinessHttpError(404, '订单不存在')
        if (!canReportIncident(lockedOrder)) throw createBusinessHttpError(409, '当前订单状态不可提交异常申报')
        const asset = await tx.fileAsset.create({ data })
        return { ...data, id: asset.id }
      })
    })

    return success({
      assetId: uploaded.id,
      url: uploaded.url
    })
  })

  app.post('/v1/orders/:id/incidents', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = createIncidentReportSchema.parse(request.body)
    const result = await assertOrderAccess(request, params.id)

    if (!result.ok) {
      return reply.status(result.statusCode).send({ code: result.statusCode, message: result.message, data: null })
    }

    if (request.user.userType !== 'customer' || result.order.accountId !== request.user.sub) {
      throw createBusinessHttpError(404, '订单不存在')
    }
    if (!canReportIncident(result.order)) {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可提交异常申报', data: null })
    }

    const assetIds = [...new Set(body.assetIds)]
    if (assetIds.length < 3) {
      throw createBusinessHttpError(400, '异常申报至少需要3个不同的现场照片资产')
    }

    const report = await prisma.$transaction(async (tx) => {
      const [lockedOrder] = await tx.$queryRaw<Array<Pick<OrderWithRelations, 'status'>>>`
        SELECT status FROM \`Order\` WHERE id = ${result.order.id} AND accountId = ${result.order.accountId} FOR UPDATE`
      if (!lockedOrder) throw createBusinessHttpError(404, '订单不存在')
      if (!canReportIncident(lockedOrder)) throw createBusinessHttpError(409, '当前订单状态不可提交异常申报')
      const assets = await tx.fileAsset.findMany({
        where: {
          id: { in: assetIds },
          uploadedBy: request.user.sub,
          storageProvider: 'oss',
          objectKey: { not: null },
          mimeType: { startsWith: 'image/' }
        },
        select: { id: true, objectKey: true }
      })
      const ossConfig = await resolveOssConfig(tx)
      if (assets.length !== assetIds.length || assets.some(asset => !matchesMediaObjectKey(asset.objectKey, { domain: 'aftersale', entityId: result.order.id, purpose: 'evidence', visibility: 'private' }, ossConfig.pathPrefix))) {
        throw createBusinessHttpError(400, '异常申报媒体必须使用当前订单上传的私有 OSS 资产')
      }

      const created = await tx.orderIncidentReport.create({
        data: {
          orderId: result.order.id,
          reportNo: generateIncidentReportNo(),
          reportType: body.reportType,
          description: body.description,
          imageUrls: assetIds,
          contactPhone: body.contactPhone,
          address: body.location.address,
          latitude: body.location.latitude ?? null,
          longitude: body.location.longitude ?? null,
          status: 'reported'
        }
      })

      await tx.fileAssetReference.createMany({
        data: assetIds.map((assetId, sort) => ({
          assetId,
          ownerType: 'order_incident_report',
          ownerId: created.id,
          field: 'assetIds',
          purpose: 'evidence',
          sort,
          visibility: 'private'
        }))
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: result.order.id,
          status: lockedOrder.status,
          message: `提交${getIncidentReportTypeText(body.reportType)}申报 ${created.reportNo}`
        }
      })

      return created
    })

    return success({
      reportId: report.id,
      reportNo: report.reportNo,
      orderId: result.order.id,
      orderNo: result.order.orderNo,
      reportType: report.reportType,
      status: report.status,
      assetIds: Array.isArray(report.imageUrls) ? report.imageUrls : [],
      contactPhone: report.contactPhone,
      location: {
        address: report.address,
        latitude: report.latitude,
        longitude: report.longitude
      },
      createdAt: report.createdAt.toISOString()
    })
  })

}

