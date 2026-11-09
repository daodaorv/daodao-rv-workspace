import type { FastifyInstance } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { cancelOpenPickupTasksForOrder, createOrReusePickupTaskForOrder } from '../services/order-fulfillment-service.js'
import { yuanToCents } from '../services/wallet-service.js'
import { centsToYuan, createHttpError, ensurePcAdminUser, getAdminDataScope } from './admin-helpers.js'
import type { AdminDataScopeContext } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { calculateOrderPricingReconciliation } from '../services/order-pricing-reconciliation.js'
import { normalizeHistoricalRentalFeeItems } from '../services/rental-value-fee-pricing.js'
import { maskLicenseNo } from '../services/driver-license-ocr.js'
import { resolvePendingRentalPayments } from '../services/online-payment-closure-service.js'
import { buildRentalCancellationFeeItems, calculateRentalCancellationSettlement } from '../services/rental-order-rules.js'
import { releaseCouponForCancelledOrder } from '../services/coupon-service.js'
import { restoreMembershipEntitlementForRentalCancellation } from '../services/membership-service.js'

const adjustOrderAmountSchema = z.object({
  actualAmount: z.coerce.number().nonnegative().optional(),
  rentalFee: z.coerce.number().nonnegative().optional(),
  insuranceFee: z.coerce.number().nonnegative().optional(),
  serviceFee: z.coerce.number().nonnegative().optional(),
  couponDiscount: z.coerce.number().nonnegative().optional(),
  reason: z.string().trim().min(1).max(300)
}).refine((value) => value.actualAmount !== undefined || value.rentalFee !== undefined || value.insuranceFee !== undefined || value.serviceFee !== undefined, {
  message: '请提供新的应付金额或费用明细'
})

const orderDecisionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(1).max(300).optional()
})

const orderFulfillmentAssignmentSchema = z.object({
  vehicleId: z.string().trim().min(1),
  assigneeId: z.string().trim().min(1),
  dueAt: z.string().trim().min(1).optional(),
  reason: z.string().trim().min(1).max(300).optional()
})

const archiveOrderSchema = z.object({
  reason: z.string().trim().min(1).max(300)
})

const ADMIN_ARCHIVABLE_ORDER_STATUSES = ['cancelled', 'completed', 'refunded'] as const
const adminArchivableOrderStatusSet = new Set<string>(ADMIN_ARCHIVABLE_ORDER_STATUSES)

const orderArchiveSelect = {
  id: true,
  orderNo: true,
  status: true,
  archivedAt: true,
  archivedById: true,
  archiveReason: true
} satisfies Prisma.OrderSelect

type AdminOrderArchiveSnapshot = Prisma.OrderGetPayload<{
  select: typeof orderArchiveSelect
}>

const ORDER_STATUS_DEFINITIONS = [
  { code: 'pending', name: '待付款' },
  { code: 'paid', name: '已付款' },
  { code: 'confirmed', name: '待取车' },
  { code: 'ready', name: '待取车' },
  { code: 'in_use', name: '待还车' },
  { code: 'completed', name: '已完成' },
  { code: 'cancelled', name: '已取消' },
  { code: 'refunded', name: '已退款' }
]
const ADMIN_ORDER_SUMMARY_STATUSES = ORDER_STATUS_DEFINITIONS.map((item) => item.code)

const adminListOrdersSchema = z.object({
  status: z.string().trim().optional(),
  archiveStatus: z.enum(['active', 'archived', 'all']).default('active'),
  keyword: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20)
})

function parseArchiveOrderBody(value: unknown) {
  const parsed = archiveOrderSchema.safeParse(value)
  if (!parsed.success) {
    throw createHttpError(400, '归档原因长度必须为 1 到 300 个字符')
  }
  return parsed.data
}

function parseAdminListOrdersQuery(value: unknown) {
  const parsed = adminListOrdersSchema.safeParse(value)
  if (!parsed.success) {
    throw createHttpError(400, '订单列表查询参数不正确')
  }
  return parsed.data
}

const INSURANCE_FEE_CENTS_PER_DAY: Record<string, number> = {
  basic: 5000,
  standard: 8000,
  full: 12000,
  comprehensive: 12000,
  premium: 12000
}

const INSURANCE_PLAN_NAMES: Record<string, string> = {
  basic: '基础险',
  standard: '标准险',
  full: '全险',
  comprehensive: '全险',
  premium: '高级险'
}

const DEFAULT_DEPOSIT_CENTS = 200000
const refundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 8)

type RentalAdditionalService = {
  id: string
  name: string
  quantity: number
  perDay: boolean
  price: number
  totalPrice: number
}

type AdminOrderWithRelations = Prisma.OrderGetPayload<{
  include: {
    vehicle: true
    pickupStore: true
    returnStore: true
    payments: {
      include: {
        proofs: true
      }
      orderBy: {
        updatedAt: 'desc'
      }
    },
    refunds: {
      select: { amount: true, status: true }
    },
    fulfillmentTasks: {
      include: {
        assignee: true
      }
      orderBy: {
        createdAt: 'desc'
      }
    },
    incidentReports: true
  }
}>

function normalizeAdminOrderStatusFilter(value: string | undefined) {
  const normalized = value?.trim()
  if (!normalized || normalized === 'all') {
    return undefined
  }

  if (normalized === 'pickup') {
    return ['ready']
  }

  if (normalized === 'return') {
    return ['in_use']
  }

  return [normalized]
}

async function buildAdminOrderBaseWhere(app: FastifyInstance, query: ReturnType<typeof parseAdminListOrdersQuery>): Promise<Prisma.OrderWhereInput> {
  const filters: Prisma.OrderWhereInput[] = []

  if (query.archiveStatus === 'active') {
    filters.push({ archivedAt: null })
  } else if (query.archiveStatus === 'archived') {
    filters.push({ archivedAt: { not: null } })
  }

  if (query.keyword) {
    const [orders, vehicles, stores] = await Promise.all([
      insensitiveWhere(app.prisma, 'Order', ['orderNo', 'contactName', 'contactPhone'], query.keyword),
      insensitiveWhere(app.prisma, 'Vehicle', ['name', 'brand', 'model', 'licensePlate'], query.keyword),
      insensitiveWhere(app.prisma, 'Store', ['name'], query.keyword)
    ])
    filters.push({
      OR: [
        orders,
        { vehicle: vehicles },
        { pickupStore: stores },
        { returnStore: stores }
      ]
    })
  }

  return filters.length > 0 ? { AND: filters } : {}
}

function buildAdminOrderListWhere(
  baseWhere: Prisma.OrderWhereInput,
  status: string | undefined
): Prisma.OrderWhereInput {
  const normalizedStatus = status?.trim()
  if (!normalizedStatus || normalizedStatus === 'all') {
    return baseWhere
  }

  if (normalizedStatus === 'aftersale') {
    return {
      AND: [baseWhere, { incidentReports: { some: {} } }]
    }
  }

  const statuses = normalizeAdminOrderStatusFilter(normalizedStatus)
  return {
    AND: [baseWhere, { status: { in: statuses ?? [] } }]
  }
}

function extendAdminOrderWhere(
  baseWhere: Prisma.OrderWhereInput,
  filter: Prisma.OrderWhereInput
): Prisma.OrderWhereInput {
  return { AND: [baseWhere, filter] }
}

function applyAdminOrderDataScope(
  where: Prisma.OrderWhereInput,
  scope: AdminDataScopeContext
): Prisma.OrderWhereInput {
  if (scope.type === 'platform') {
    return where
  }

  const storeId = scope.storeId ?? '__admin_scope_denied__'
  return extendAdminOrderWhere(where, {
    OR: [
      { pickupStoreId: storeId },
      { returnStoreId: storeId }
    ]
  })
}

type AdminOrderRiskKind = 'return_overdue' | 'pickup_overdue' | 'payment_review' | 'aftersale'

type AdminOrderRiskCandidate = {
  kind: AdminOrderRiskKind
  orderNo: string
  vehicleName: string
  dueAt: Date
  severityRank: number
  priority: number
}

function buildAdminOrderRiskQueue(candidates: AdminOrderRiskCandidate[]) {
  return candidates
    .sort((left, right) => {
      if (left.severityRank !== right.severityRank) {
        return left.severityRank - right.severityRank
      }
      if (left.priority !== right.priority) {
        return left.priority - right.priority
      }
      return left.dueAt.getTime() - right.dueAt.getTime()
    })
    .slice(0, 6)
    .map((item) => ({
      kind: item.kind,
      orderNo: item.orderNo,
      vehicleName: item.vehicleName,
      dueAt: item.dueAt.toISOString()
    }))
}

async function findAdminPaymentRiskOrders(
  app: FastifyInstance,
  baseWhere: Prisma.OrderWhereInput
) {
  const proofGroups = await app.prisma.transferProof.groupBy({
    by: ['orderNo'],
    where: {
      reviewStatus: 'pending',
      payment: {
        is: {
          paymentMethod: 'bank_transfer',
          status: 'pending',
          order: {
            is: extendAdminOrderWhere(baseWhere, { status: 'pending' })
          }
        }
      }
    },
    _max: { createdAt: true },
    orderBy: [
      { _max: { createdAt: 'asc' } },
      { orderNo: 'asc' }
    ],
    take: 6
  })
  const orderNos = proofGroups.map((group) => group.orderNo)
  if (orderNos.length === 0) {
    return []
  }

  const orders = await app.prisma.order.findMany({
    where: extendAdminOrderWhere(baseWhere, {
      status: 'pending',
      orderNo: { in: orderNos }
    }),
    select: {
      orderNo: true,
      vehicle: { select: { name: true } }
    },
    orderBy: { orderNo: 'asc' },
    take: orderNos.length
  })
  const ordersByOrderNo = new Map(orders.map((order) => [order.orderNo, order]))

  return proofGroups.flatMap((group) => {
    const order = ordersByOrderNo.get(group.orderNo)
    const dueAt = group._max.createdAt
    return order && dueAt
      ? [{ orderNo: order.orderNo, vehicle: order.vehicle, dueAt }]
      : []
  })
}

function buildAdminArchiveTargetWhere(
  identifier: string,
  scope: AdminDataScopeContext
): Prisma.OrderWhereInput {
  const identityWhere: Prisma.OrderWhereInput = {
    OR: [{ id: identifier }, { orderNo: identifier }]
  }

  if (scope.type === 'platform') {
    return identityWhere
  }

  const storeId = scope.storeId ?? '__admin_scope_denied__'
  return {
    AND: [
      identityWhere,
      {
        OR: [
          {
            status: 'cancelled',
            pickupStoreId: storeId
          },
          {
            status: { in: ['completed', 'refunded'] },
            returnStoreId: storeId
          }
        ]
      }
    ]
  }
}

function toOrderArchiveAuditSnapshot(order: AdminOrderArchiveSnapshot): Prisma.InputJsonObject {
  return {
    orderNo: order.orderNo,
    status: order.status,
    archivedAt: order.archivedAt?.toISOString() ?? null,
    archivedById: order.archivedById,
    archiveReason: order.archiveReason
  }
}

function toOrderArchiveActionPayload(order: AdminOrderArchiveSnapshot) {
  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    archivedAt: order.archivedAt?.toISOString() ?? null,
    archivedById: order.archivedById,
    archiveReason: order.archiveReason
  }
}

function safeJsonArray(value: Prisma.JsonValue | null | undefined): unknown[] {
  return Array.isArray(value) ? value : []
}

function getRentalDays(pickupTime: Date, returnTime: Date) {
  const diffMs = returnTime.getTime() - pickupTime.getTime()
  return Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)))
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

function normalizeStoredRentalAdditionalServices(value: Prisma.JsonValue | null | undefined): RentalAdditionalService[] {
  return safeJsonArray(value)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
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
        totalPrice
      }
    })
    .filter((item) => item.id && item.name && item.quantity > 0)
}

function calculateRentalAdditionalServicesFee(additionalServices: RentalAdditionalService[]) {
  return additionalServices.reduce((sum, item) => sum + yuanToCents(item.totalPrice), 0)
}

function calculateAdminOrderPrice(order: AdminOrderWithRelations) {
  const rentalDays = getRentalDays(order.pickupTime, order.returnTime)
  const insuranceType = normalizeInsuranceType(order.insuranceType)
  const frozenPricing = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot)
    ? order.pricingSnapshot as { valueFees?: { insurance?: { amountCents: number } | null } }
    : null
  const insuranceFee = frozenPricing?.valueFees?.insurance?.amountCents
    ?? (insuranceType ? (INSURANCE_FEE_CENTS_PER_DAY[insuranceType] ?? 0) : 0) * rentalDays
  const additionalServices = normalizeStoredRentalAdditionalServices(order.additionalServices)
  const serviceFee = order.serviceFee > 0 ? order.serviceFee : calculateRentalAdditionalServicesFee(additionalServices)
  const rentalFee = Math.max(0, order.totalAmount - insuranceFee - serviceFee)

  return {
    rentalFee,
    insuranceFee,
    serviceFee,
    depositAmount: DEFAULT_DEPOSIT_CENTS
  }
}

function toAdminOrderPayload(order: AdminOrderWithRelations, includeProofs = false) {
  const latestPayment = order.payments[0] ?? null
  const successfulPaymentCents = order.payments
    .filter((payment) => payment.status === 'success')
    .reduce((sum, payment) => sum + payment.amount, 0)
  const successfulRefundCents = order.refunds
    .filter((refund) => ['pending', 'approved', 'succeeded'].includes(refund.status))
    .reduce((sum, refund) => sum + refund.amount, 0)
  const reconciliation = calculateOrderPricingReconciliation({
    currentPayableCents: order.actualAmount,
    successfulPaymentCents,
    successfulRefundCents,
    depositCents: DEFAULT_DEPOSIT_CENTS
  })
  const latestTask = order.fulfillmentTasks[0] ?? null
  const latestPickupTask = order.fulfillmentTasks.find((task) => task.taskType === 'pickup') ?? null
  const latestReturnTask = order.fulfillmentTasks.find((task) => task.taskType === 'return') ?? null
  const statusName = ORDER_STATUS_DEFINITIONS.find((item) => item.code === order.status)?.name ?? order.status
  const additionalServices = normalizeStoredRentalAdditionalServices(order.additionalServices)
  const snapshotValueFees = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot)
    ? (order.pricingSnapshot as { valueFees?: unknown }).valueFees
    : undefined
  const feeItems = normalizeHistoricalRentalFeeItems(snapshotValueFees)
  const feeGroups = feeItems.reduce<Record<string, Array<Record<string, unknown>>>>((groups, item) => {
    const group = typeof item.feeType === 'string' && item.feeType.trim() ? item.feeType : 'unclassified'
    ;(groups[group] ||= []).push(item)
    return groups
  }, {})
  const price = calculateAdminOrderPrice(order)
  const insurancePlanId = normalizeInsuranceType(order.insuranceType) || order.insuranceType || null
  const insurancePlanName = getInsurancePlanName(order.insuranceType, order.insurancePlanName)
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
    status: {
      code: order.status,
      name: statusName
    },
    statusText: statusName,
    inventoryDecisionStatus: order.inventoryDecisionStatus,
    inventoryDecisionReason: order.inventoryDecisionReason,
    inventoryDecisionAt: order.inventoryDecisionAt?.toISOString() ?? null,
    paymentDeadline: order.paymentDeadline?.toISOString() ?? null,
    pricingVersion: order.pricingVersion,
    vehicleId: order.vehicleId,
    vehicleName: order.vehicle.name,
    vehicleBrand: order.vehicle.brand,
    vehicle: {
      id: order.vehicle.id,
      name: order.vehicle.name,
      brand: order.vehicle.brand,
      model: order.vehicle.model,
      image: order.vehicle.image
    },
    pickupStoreId: order.pickupStoreId,
    pickupStoreName: order.pickupStore.name,
    pickupStore: {
      id: order.pickupStore.id,
      name: order.pickupStore.name,
      address: order.pickupStore.address,
      phone: order.pickupStore.phone
    },
    returnStoreId: order.returnStoreId,
    returnStoreName: order.returnStore.name,
    returnStore: {
      id: order.returnStore.id,
      name: order.returnStore.name,
      address: order.returnStore.address,
      phone: order.returnStore.phone
    },
    pickupTime: order.pickupTime.toISOString(),
    returnTime: order.returnTime.toISOString(),
    insuranceType: order.insuranceType ?? '',
    insurancePlanId,
    insurancePlanName: insurancePlanName || null,
    insurancePlan,
    additionalServices,
    feeItems,
    feeGroups,
    couponId: order.couponId ?? '',
    remarks: order.remarks ?? '',
    rentalFee: centsToYuan(price.rentalFee),
    insuranceFee: centsToYuan(price.insuranceFee),
    serviceFee: centsToYuan(price.serviceFee),
    depositAmount: centsToYuan(price.depositAmount),
    totalAmount: centsToYuan(order.totalAmount),
    actualAmount: centsToYuan(order.actualAmount),
    paymentReconciliation: {
      successfulPaymentAmount: centsToYuan(successfulPaymentCents),
      successfulRefundAmount: centsToYuan(successfulRefundCents),
      netPaidAmount: centsToYuan(reconciliation.netPaidCents),
      topUpAmount: centsToYuan(reconciliation.topUpCents),
      refundAmount: centsToYuan(reconciliation.refundCents),
      depositAmount: centsToYuan(reconciliation.depositCents),
      violationDepositAmount: centsToYuan(reconciliation.violationDepositCents)
    },
    contactName: order.contactName,
    contactPhone: order.contactPhone,
    ...(includeProofs && order.driverLicenseSnapshot && typeof order.driverLicenseSnapshot === 'object' && !Array.isArray(order.driverLicenseSnapshot) ? { driverLicenseSnapshot: (() => {
      const snapshot = order.driverLicenseSnapshot as Record<string, unknown>
      return { name: snapshot.name, licenseNo: typeof snapshot.licenseNo === 'string' ? maskLicenseNo(snapshot.licenseNo) : '', carClass: snapshot.carClass, validTo: snapshot.validTo, verifiedAt: snapshot.verifiedAt, frontAssetId: snapshot.frontAssetId, backAssetId: snapshot.backAssetId }
    })() } : {}),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    archivedAt: order.archivedAt?.toISOString() ?? null,
    archivedById: order.archivedById,
    archiveReason: order.archiveReason,
    paymentSummary: latestPayment
      ? {
          paymentNo: latestPayment.paymentNo,
          paymentMethod: latestPayment.paymentMethod,
          paymentStatus: latestPayment.status,
          amount: centsToYuan(latestPayment.amount),
          paidAt: latestPayment.paidAt?.toISOString() ?? null,
          proofCount: latestPayment.proofs.length,
          latestProofAt: latestPayment.proofs[0]?.createdAt.toISOString() ?? null,
          reviewStatus: latestPayment.proofs[0]?.reviewStatus ?? null,
          reviewedAt: latestPayment.proofs[0]?.reviewedAt?.toISOString() ?? null,
          reviewRemark: latestPayment.proofs[0]?.reviewRemark ?? null
        }
      : null,
    ...(includeProofs ? { transferProofs: order.payments.flatMap((payment) => payment.proofs.map((proof) => ({
      id: proof.id,
      paymentId: payment.id,
      orderNo: proof.orderNo,
      assetIds: Array.isArray(proof.assetIds) ? proof.assetIds.filter((id): id is string => typeof id === 'string') : [],
      remark: proof.remark,
      reviewStatus: proof.reviewStatus,
      reviewRemark: proof.reviewRemark,
      reviewedAt: proof.reviewedAt?.toISOString() ?? null,
      reviewedById: proof.reviewedById,
      createdAt: proof.createdAt.toISOString()
    }))) } : {}),
    fulfillmentSummary: {
      latestTaskId: latestTask?.id ?? null,
      latestTaskNo: latestTask?.taskNo ?? null,
      latestTaskType: latestTask?.taskType ?? null,
      latestTaskStatus: latestTask?.status ?? null,
      latestAssigneeName: latestTask?.assignee?.nickname ?? null,
      pickupTaskStatus: latestPickupTask?.status ?? null,
      returnTaskStatus: latestReturnTask?.status ?? null
    },
    aftersaleSummary: {
      hasAftersale: order.incidentReports.length > 0,
      incidents: {
        total: order.incidentReports.length,
        statusCounts: order.incidentReports.reduce<Record<string, number>>((acc, item) => {
          acc[item.status] = (acc[item.status] ?? 0) + 1
          return acc
        }, {}),
        latest: order.incidentReports[0] ?? null
      }
    },
  }
}

function parseAssignmentDueAt(value: string | undefined, fallback: Date) {
  if (!value) {
    return fallback
  }

  const parsed = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(parsed.getTime())) {
    throw createHttpError(400, '指派交车时间格式不正确')
  }

  return parsed
}

export async function registerAdminOrderRoutes(app: FastifyInstance) {
  app.get('/v1/orders/statuses', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    return success(ORDER_STATUS_DEFINITIONS.map((item) => ({
      code: item.code,
      name: item.name
    })))
  })

  app.get('/v1/orders', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = parseAdminListOrdersQuery(request.query)
    const scope = await getAdminDataScope(app, request)
    const baseWhere = applyAdminOrderDataScope(await buildAdminOrderBaseWhere(app, query), scope)
    const where = buildAdminOrderListWhere(baseWhere, query.status)
    const skip = (query.page - 1) * query.pageSize
    const evaluatedAt = new Date()
    const pendingProofWhere: Prisma.OrderWhereInput = {
      status: 'pending',
      payments: {
        some: {
          paymentMethod: 'bank_transfer',
          status: 'pending',
          proofs: { some: { reviewStatus: 'pending' } }
        }
      }
    }
    const overdueWhere: Prisma.OrderWhereInput = {
      OR: [
        { status: 'ready', pickupTime: { lt: evaluatedAt } },
        { status: 'in_use', returnTime: { lt: evaluatedAt } }
      ]
    }

    const include = {
      vehicle: true,
      pickupStore: true,
      returnStore: true,
      payments: {
        include: {
          proofs: true
        },
        orderBy: {
          updatedAt: 'desc'
        },
      },
      refunds: {
        select: { amount: true, status: true }
      },
      fulfillmentTasks: {
        include: {
          assignee: true
        },
        orderBy: {
          createdAt: 'desc'
        }
      },
      incidentReports: true,

    } satisfies Prisma.OrderInclude

    const [
      total,
      summaryTotal,
      orders,
      groupedStatuses,
      aftersaleCount,
      paymentReviewCount,
      overdueCount,
      returnRiskOrders,
      pickupRiskOrders,
      paymentRiskOrders,
      aftersaleRiskOrders
    ] = await Promise.all([
      app.prisma.order.count({ where }),
      app.prisma.order.count({ where: baseWhere }),
      app.prisma.order.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      }),
      app.prisma.order.groupBy({
        by: ['status'],
        where: extendAdminOrderWhere(baseWhere, {
          status: { in: ADMIN_ORDER_SUMMARY_STATUSES }
        }),
        _count: { _all: true }
      }),
      app.prisma.order.count({
        where: extendAdminOrderWhere(baseWhere, { incidentReports: { some: {} } })
      }),
      app.prisma.order.count({
        where: extendAdminOrderWhere(baseWhere, pendingProofWhere)
      }),
      app.prisma.order.count({
        where: extendAdminOrderWhere(baseWhere, overdueWhere)
      }),
      app.prisma.order.findMany({
        where: extendAdminOrderWhere(baseWhere, {
          status: 'in_use',
          returnTime: { lt: evaluatedAt }
        }),
        select: {
          orderNo: true,
          returnTime: true,
          vehicle: { select: { name: true } }
        },
        orderBy: { returnTime: 'asc' },
        take: 6
      }),
      app.prisma.order.findMany({
        where: extendAdminOrderWhere(baseWhere, {
          status: 'ready',
          pickupTime: { lt: evaluatedAt }
        }),
        select: {
          orderNo: true,
          pickupTime: true,
          vehicle: { select: { name: true } }
        },
        orderBy: { pickupTime: 'asc' },
        take: 6
      }),
      findAdminPaymentRiskOrders(app, baseWhere),
      app.prisma.order.findMany({
        where: extendAdminOrderWhere(baseWhere, { incidentReports: { some: {} } }),
        select: {
          orderNo: true,
          updatedAt: true,
          vehicle: { select: { name: true } }
        },
        orderBy: { updatedAt: 'asc' },
        take: 6
      })
    ])

    const mappedOrders = orders.map((order) => toAdminOrderPayload(order as AdminOrderWithRelations))
    const rawStatusCounts = groupedStatuses.reduce<Record<string, number>>((counts, item) => {
      counts[item.status] = item._count._all
      return counts
    }, {})
    const statusCounts = {
      all: summaryTotal,
      pending: rawStatusCounts.pending ?? 0,
      paid: rawStatusCounts.paid ?? 0,
      pickup: (rawStatusCounts.confirmed ?? 0) + (rawStatusCounts.ready ?? 0),
      return: rawStatusCounts.in_use ?? 0,
      completed: rawStatusCounts.completed ?? 0,
      aftersale: aftersaleCount
    }
    const riskQueue = buildAdminOrderRiskQueue([
      ...returnRiskOrders.map((order) => ({
        kind: 'return_overdue' as const,
        orderNo: order.orderNo,
        vehicleName: order.vehicle.name,
        dueAt: order.returnTime,
        severityRank: 0,
        priority: 10
      })),
      ...pickupRiskOrders.map((order) => ({
        kind: 'pickup_overdue' as const,
        orderNo: order.orderNo,
        vehicleName: order.vehicle.name,
        dueAt: order.pickupTime,
        severityRank: 0,
        priority: 20
      })),
      ...paymentRiskOrders.map((order) => ({
        kind: 'payment_review' as const,
        orderNo: order.orderNo,
        vehicleName: order.vehicle.name,
        dueAt: order.dueAt,
        severityRank: 1,
        priority: 30
      })),
      ...aftersaleRiskOrders.map((order) => ({
        kind: 'aftersale' as const,
        orderNo: order.orderNo,
        vehicleName: order.vehicle.name,
        dueAt: order.updatedAt,
        severityRank: 1,
        priority: 40
      }))
    ])

    return success({
      orders: mappedOrders,
      list: mappedOrders,
      summary: {
        evaluatedAt: evaluatedAt.toISOString(),
        statusCounts,
        operationCounts: {
          payment_review: paymentReviewCount,
          order_confirm: statusCounts.paid,
          pickup_handover: statusCounts.pickup,
          return_handover: statusCounts.return,
          aftersale: aftersaleCount,
          overdue: overdueCount
        },
        riskQueue
      },
      pagination: {
        current: query.page,
        pageSize: query.pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
      }
    })
  })

  app.get('/v1/orders/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const order = await app.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNo: id }]
      },
      include: {
        vehicle: true,
        pickupStore: true,
        returnStore: true,
        payments: {
          include: {
            proofs: true
          },
          orderBy: {
            updatedAt: 'desc'
          },
        },
        refunds: {
          select: { amount: true, status: true }
        },
        fulfillmentTasks: {
          include: {
            assignee: true
          },
          orderBy: {
            createdAt: 'desc'
          }
        },
        incidentReports: true,

      }
    })

    if (!order) {
      throw createHttpError(404, '订单不存在')
    }

    return success(toAdminOrderPayload(order as AdminOrderWithRelations, true))
  })

  app.post('/v1/orders/:id/archive', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = parseArchiveOrderBody(request.body ?? {})
    const scope = await getAdminDataScope(app, request)
    const targetWhere = buildAdminArchiveTargetWhere(id, scope)

    const archivedOrder = await app.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: targetWhere,
        select: orderArchiveSelect
      })
      if (!order) {
        throw createHttpError(404, '订单不存在')
      }
      if (!adminArchivableOrderStatusSet.has(order.status)) {
        throw createHttpError(409, '当前订单状态不可归档')
      }
      if (order.archivedAt) {
        return order
      }

      const archivedAt = new Date()
      const updateResult = await tx.order.updateMany({
        where: {
          AND: [
            targetWhere,
            {
              id: order.id,
              status: order.status,
              archivedAt: null
            }
          ]
        },
        data: {
          archivedAt,
          archivedById: request.user.sub,
          archiveReason: body.reason
        }
      })

      if (updateResult.count === 0) {
        const currentOrder = await tx.order.findFirst({
          where: targetWhere,
          select: orderArchiveSelect
        })
        if (!currentOrder) {
          throw createHttpError(404, '订单不存在')
        }
        if (!adminArchivableOrderStatusSet.has(currentOrder.status)) {
          throw createHttpError(409, '当前订单状态不可归档')
        }
        if (!currentOrder.archivedAt) {
          throw createHttpError(409, '订单归档状态已变化，请重试')
        }
        return currentOrder
      }

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        select: orderArchiveSelect
      })
      await tx.adminAuditLog.create({
        data: {
          module: 'orders',
          action: 'orders.archive',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'order',
          targetId: order.id,
          reason: body.reason,
          before: toOrderArchiveAuditSnapshot(order),
          after: toOrderArchiveAuditSnapshot(updatedOrder)
        }
      })

      return updatedOrder
    })

    return success(toOrderArchiveActionPayload(archivedOrder))
  })

  app.post('/v1/orders/:id/unarchive', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const scope = await getAdminDataScope(app, request)
    const targetWhere = buildAdminArchiveTargetWhere(id, scope)

    const unarchivedOrder = await app.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: targetWhere,
        select: orderArchiveSelect
      })
      if (!order) {
        throw createHttpError(404, '订单不存在')
      }
      if (!order.archivedAt) {
        return order
      }

      const updateResult = await tx.order.updateMany({
        where: {
          AND: [
            targetWhere,
            {
              id: order.id,
              status: order.status,
              archivedAt: order.archivedAt
            }
          ]
        },
        data: {
          archivedAt: null,
          archivedById: null,
          archiveReason: null
        }
      })

      if (updateResult.count === 0) {
        const currentOrder = await tx.order.findFirst({
          where: targetWhere,
          select: orderArchiveSelect
        })
        if (!currentOrder) {
          throw createHttpError(404, '订单不存在')
        }
        if (currentOrder.archivedAt) {
          throw createHttpError(409, '订单归档状态已变化，请重试')
        }
        return currentOrder
      }

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        select: orderArchiveSelect
      })
      await tx.adminAuditLog.create({
        data: {
          module: 'orders',
          action: 'orders.unarchive',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'order',
          targetId: order.id,
          reason: order.archiveReason ?? undefined,
          before: toOrderArchiveAuditSnapshot(order),
          after: toOrderArchiveAuditSnapshot(updatedOrder)
        }
      })

      return updatedOrder
    })

    return success(toOrderArchiveActionPayload(unarchivedOrder))
  })

  app.post('/v1/orders/:id/cancel', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ reason: z.string().trim().max(300).optional() }).parse(request.body ?? {})

    const order = await app.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNo: id }]
      },
      include: { payments: { where: { status: 'success' }, orderBy: { createdAt: 'asc' } } }
    })
    if (!order) {
      throw createHttpError(404, '订单不存在')
    }
    const existingSettlement = await app.prisma.orderCancellationSettlement.findUnique({ where: { orderId: order.id }, include: { benefitRefunds: true, paymentRefunds: true } })
    if (existingSettlement) return { order: { id: order.id, status: 'cancelled' }, settlement: existingSettlement }
    if (!['pending', 'paid', 'confirmed', 'ready'].includes(order.status)) {
      throw createHttpError(409, '当前订单状态不可取消')
    }

    await app.prisma.$transaction(async (tx) => {
      const snapshot = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot)
        ? order.pricingSnapshot as { couponDiscount?: number; couponDiscountCents?: number }
        : null
      const paymentRefundableAmounts = await Promise.all(order.payments.map(async payment => {
        const reserved = await tx.paymentRefund.aggregate({
          where: { paymentId: payment.id, status: { in: ['pending', 'approved', 'processing', 'succeeded'] } },
          _sum: { amount: true }
        })
        return { payment, amount: Math.max(0, payment.amount - (reserved._sum.amount ?? 0)) }
      }))
      const paidAmountCents = paymentRefundableAmounts.reduce((sum, item) => sum + item.amount, 0)
      const cancellation = paidAmountCents > 0 || Boolean(order.couponId) || Boolean(snapshot && Array.isArray((order.pricingSnapshot as { membershipBenefits?: unknown[] }).membershipBenefits) && (order.pricingSnapshot as { membershipBenefits: unknown[] }).membershipBenefits.length)
        ? calculateRentalCancellationSettlement({
            pickupTime: order.pickupTime,
            now: new Date(),
            feeItems: buildRentalCancellationFeeItems({
              commissionFeeSnapshot: order.commissionFeeSnapshot,
              depositAmountCents: DEFAULT_DEPOSIT_CENTS,
              couponDiscountCents: snapshot?.couponDiscountCents ?? snapshot?.couponDiscount
            }),
            paidAmountCents
          })
        : null
      const settlement = cancellation
        ? await tx.orderCancellationSettlement.create({
            data: {
              orderId: order.id,
              cancelledAt: new Date(),
              actorId: request.user.sub,
              reason: body.reason || '管理端取消租赁订单',
              depositAmount: cancellation.depositAmountCents,
              rateRefundableFeeAmount: cancellation.rateRefundableFeeAmountCents,
              discountAmount: snapshot?.couponDiscountCents ?? snapshot?.couponDiscount ?? 0,
              cashPaidAmount: paidAmountCents,
              lossBasisPoints: Math.round(cancellation.lossRate * 10000),
              lossAmount: cancellation.lossAmountCents,
              netPaidAmount: paidAmountCents,
              reservedRefundAmount: cancellation.cashRefundAmountCents,
              initialRefundAmount: cancellation.cashRefundAmountCents,
              cashRefundAmount: cancellation.cashRefundAmountCents,
              benefitRefundAmount: cancellation.benefitRefundAmountCents,
              benefitRefundStatus: order.couponId ? 'completed' : 'none',
              cashRefundStatus: cancellation.cashRefundAmountCents > 0 ? 'pending' : 'completed',
              settlementStatus: cancellation.cashRefundAmountCents > 0 ? 'pending' : 'completed',
              idempotencyKey: `rental-cancel:${order.id}`
            }
          })
        : null
      await tx.order.update({
        where: { id: order.id },
        data: { status: 'cancelled' }
      })
      await tx.vehicleLock.updateMany({
        where: {
          orderNo: order.orderNo,
          releasedAt: null
        },
        data: {
          releasedAt: new Date()
        }
      })
      await cancelOpenPickupTasksForOrder(tx, {
        orderId: order.id,
        operatorId: request.user.sub,
        note: body.reason || 'admin cancel order'
      })
      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: 'cancelled',
          message: body.reason ? `订单已取消：${body.reason}` : '订单已取消'
        }
      })
      if (order.couponId) {
        const frozenPricing = order.pricingSnapshot as { dailyRentalRedeemedDays?: number } | null
        await releaseCouponForCancelledOrder(tx, { orderId: order.id, couponId: order.couponId, days: frozenPricing?.dailyRentalRedeemedDays ?? 0 })
        if (settlement) await tx.rentalBenefitRefund.create({ data: { settlementId: settlement.id, orderId: order.id, accountId: order.accountId, benefitType: 'coupon', sourceId: order.couponId, amount: cancellation?.benefitRefundAmountCents ?? 0, quantity: frozenPricing?.dailyRentalRedeemedDays ?? 0, status: 'completed', idempotencyKey: `rental-benefit-refund:${order.id}:coupon`, completedAt: new Date() } })
      }
      const membershipBenefits = order.pricingSnapshot && typeof order.pricingSnapshot === 'object' && !Array.isArray(order.pricingSnapshot) && Array.isArray((order.pricingSnapshot as { membershipBenefits?: unknown[] }).membershipBenefits)
        ? (order.pricingSnapshot as { membershipBenefits: Array<{ entitlementId?: string; quantity?: number; amountCents?: number; state?: 'reserved' | 'consumed' | 'released' }> }).membershipBenefits
        : []
      let benefitRefundNeedsReview = false
      for (const benefit of membershipBenefits) {
        if (!benefit.entitlementId || !benefit.quantity) continue
        if (benefit.state === 'released') continue
        if (!settlement) continue
        const idempotencyKey = `rental-benefit-refund:${order.id}:membership:${benefit.entitlementId}`
        try {
          await restoreMembershipEntitlementForRentalCancellation(tx, { entitlementId: benefit.entitlementId, quantity: benefit.quantity, state: benefit.state, reason: '租赁订单取消返还会员权益', operatorId: request.user.sub, orderId: order.id })
          benefit.state = 'released'
          await tx.rentalBenefitRefund.create({ data: { settlementId: settlement.id, orderId: order.id, accountId: order.accountId, benefitType: 'membership_entitlement', sourceId: benefit.entitlementId, amount: benefit.amountCents ?? 0, quantity: benefit.quantity, status: 'completed', idempotencyKey, completedAt: new Date() } })
        } catch (error) {
          benefitRefundNeedsReview = true
          await tx.rentalBenefitRefund.create({ data: { settlementId: settlement.id, orderId: order.id, accountId: order.accountId, benefitType: 'membership_entitlement', sourceId: benefit.entitlementId, amount: benefit.amountCents ?? 0, quantity: benefit.quantity, status: 'needs_manual_review', errorMessage: error instanceof Error ? error.message : String(error), idempotencyKey } })
          await tx.orderCancellationSettlement.update({ where: { id: settlement.id }, data: { benefitRefundStatus: 'needs_manual_review', settlementStatus: 'needs_manual_review' } })
        }
      }
      if (membershipBenefits.length) await tx.order.update({ where: { id: order.id }, data: { pricingSnapshot: { ...(order.pricingSnapshot as object), membershipBenefits } } })
      if (benefitRefundNeedsReview && settlement) await tx.orderCancellationSettlement.update({ where: { id: settlement.id }, data: { cashRefundStatus: 'needs_manual_review' } })
      if (cancellation && cancellation.cashRefundAmountCents > 0 && !benefitRefundNeedsReview) {
        let remainingRefund = cancellation.cashRefundAmountCents
        for (const item of paymentRefundableAmounts) {
          if (remainingRefund <= 0) break
          const payment = item.payment
          const amount = Math.min(item.amount, remainingRefund)
          await tx.paymentRefund.create({
            data: {
              refundNo: `RF${Date.now()}${refundNoAlphabet()}`,
              paymentId: payment.id,
              paymentNo: payment.paymentNo,
              orderId: order.id,
              orderNo: order.orderNo,
              accountId: order.accountId,
              amount,
              settlementId: settlement?.id,
              reason: body.reason || '管理端取消租赁订单退款',
              status: 'pending'
            }
          })
          remainingRefund -= amount
        }
      }
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.cancel',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'order',
      targetId: order.id,
      reason: body.reason ?? null,
      before: {
        orderNo: order.orderNo,
        status: order.status
      },
      after: {
        orderNo: order.orderNo,
        status: 'cancelled'
      }
    })

    return success({
      success: true,
      orderNo: order.orderNo,
      status: 'cancelled'
    })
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

  app.patch('/v1/orders/:id/amount', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = adjustOrderAmountSchema.parse(request.body)
    const order = await app.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNo: id }]
      }
    })
    if (!order) {
      throw createHttpError(404, 'order not found')
    }
    const hasBreakdown = body.rentalFee !== undefined || body.insuranceFee !== undefined || body.serviceFee !== undefined
    const nextTotalAmount = hasBreakdown
      ? yuanToCents(body.rentalFee ?? 0) + yuanToCents(body.insuranceFee ?? 0) + yuanToCents(body.serviceFee ?? 0)
      : order.totalAmount
    const nextActualAmount = body.actualAmount !== undefined
      ? yuanToCents(body.actualAmount)
      : Math.max(nextTotalAmount - yuanToCents(body.couponDiscount ?? 0), 0)
    if (!['pending', 'ready'].includes(order.status)) {
      throw createHttpError(409, '当前订单状态不可改价')
    }
    if (order.actualAmount === nextActualAmount && order.totalAmount === nextTotalAmount) {
      throw createHttpError(409, 'order amount is unchanged')
    }

    await resolvePendingRentalPayments(app.prisma, order.id)

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${order.id} FOR UPDATE`
      const currentOrder = await tx.order.findUniqueOrThrow({ where: { id: order.id } })
      if (currentOrder.status !== order.status || currentOrder.pricingVersion !== order.pricingVersion ||
          currentOrder.actualAmount !== order.actualAmount || currentOrder.totalAmount !== order.totalAmount) {
        throw createHttpError(409, '订单状态或金额已变化，请刷新后重新改价')
      }
      if (await tx.payment.count({ where: { orderId: order.id, status: 'pending', paymentMethod: { in: ['wechat', 'alipay'] } } })) {
        throw createHttpError(409, '在线支付仍待确认，不能改价')
      }
      const [payments, refunds] = await Promise.all([
        tx.payment.findMany({ where: { orderId: order.id, status: 'success' }, select: { amount: true } }),
        tx.paymentRefund.findMany({ where: { orderId: order.id, status: { in: ['pending', 'approved', 'processing', 'succeeded'] } }, select: { amount: true } })
      ])
      const reconciliation = calculateOrderPricingReconciliation({
        currentPayableCents: nextActualAmount,
        successfulPaymentCents: payments.reduce((sum, payment) => sum + payment.amount, 0),
        successfulRefundCents: refunds.reduce((sum, refund) => sum + refund.amount, 0),
        depositCents: DEFAULT_DEPOSIT_CENTS
      })
      const result = await tx.order.update({
        where: { id: order.id },
        data: { totalAmount: nextTotalAmount, actualAmount: nextActualAmount, pricingVersion: { increment: 1 } }
      })
      await tx.payment.updateMany({
        where: { orderId: order.id, status: 'pending', paymentMethod: { notIn: ['wechat', 'alipay'] } },
        data: { status: 'failed' }
      })
      const successfulPayment = await tx.payment.findFirst({
        where: { orderId: order.id, status: 'success' },
        orderBy: { updatedAt: 'desc' }
      })
      if (reconciliation.refundCents > 0 && successfulPayment) {
        await tx.paymentRefund.create({
          data: {
            refundNo: `RF${Date.now()}${refundNoAlphabet()}`,
            paymentId: successfulPayment.id,
            paymentNo: successfulPayment.paymentNo,
            orderId: order.id,
            orderNo: order.orderNo,
            accountId: order.accountId,
            amount: reconciliation.refundCents,
            reason: `订单改价退款：${body.reason}`,
            status: 'pending'
          }
        })
      }
      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: result.status,
          message: `订单金额调整：${body.reason}`
        }
      })
      return { result, reconciliation }
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.amount.adjust',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'order',
      targetId: order.id,
      reason: body.reason,
      before: {
        orderNo: order.orderNo,
        totalAmount: centsToYuan(order.totalAmount),
        actualAmount: centsToYuan(order.actualAmount)
      },
      after: {
        orderNo: updated.result.orderNo,
        totalAmount: centsToYuan(updated.result.totalAmount),
        actualAmount: centsToYuan(updated.result.actualAmount),
        topUpAmount: centsToYuan(updated.reconciliation.topUpCents),
        refundAmount: centsToYuan(updated.reconciliation.refundCents)
      }
    })

    return success({
      id: updated.result.id,
      orderNo: updated.result.orderNo,
      status: updated.result.status,
      totalAmount: centsToYuan(updated.result.totalAmount),
      actualAmount: centsToYuan(updated.result.actualAmount),
      topUpAmount: centsToYuan(updated.reconciliation.topUpCents),
      refundAmount: centsToYuan(updated.reconciliation.refundCents),
      pricingVersion: updated.result.pricingVersion,
      reason: body.reason,
      updatedAt: updated.result.updatedAt.toISOString()
    })
  })

  app.post('/v1/orders/:id/decision', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = orderDecisionSchema.parse(request.body)

    const order = await app.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNo: id }]
      }
    })

    if (!order) {
      throw createHttpError(404, 'order not found')
    }

    if (order.inventoryDecisionStatus !== 'pending' || ['cancelled', 'completed'].includes(order.status)) {
      throw createHttpError(409, '订单库存确认状态已结束，不可重复处理')
    }

    if (body.action === 'reject' && !body.reason) {
      throw createHttpError(400, 'reject reason is required')
    }

    const successfulPayment = await app.prisma.payment.findFirst({
      where: {
        orderId: order.id,
        status: 'success'
      },
      orderBy: {
        updatedAt: 'desc'
      }
    })

    const nextStatus = body.action === 'approve' ? (successfulPayment ? 'ready' : 'pending') : 'cancelled'
    const decisionResult = await app.prisma.$transaction(async (tx) => {
      if (body.action === 'approve') {
        if (successfulPayment) {
        await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${order.vehicleId} FOR UPDATE`
        const conflictingLock = await tx.vehicleLock.findFirst({
          where: {
            vehicleId: order.vehicleId,
            releasedAt: null,
            expiresAt: { gt: new Date() },
            startDate: { lte: order.returnTime },
            endDate: { gte: order.pickupTime },
            NOT: { orderNo: order.orderNo }
          }
        })
        if (conflictingLock) throw createHttpError(409, '车辆库存已被其他订单锁定')
        const ownLock = await tx.vehicleLock.findFirst({ where: { orderNo: order.orderNo, vehicleId: order.vehicleId, releasedAt: null } })
        if (!ownLock) {
          await tx.vehicleLock.create({
            data: {
              vehicleId: order.vehicleId,
              accountId: order.accountId,
              orderNo: order.orderNo,
              startDate: order.pickupTime,
              endDate: order.returnTime,
              expiresAt: order.returnTime,
              lockType: 'customer_order',
              reason: '库存确认锁定'
            }
          })
        }
        }
      }
      const result = await tx.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          inventoryDecisionStatus: body.action === 'approve' ? 'confirmed' : 'rejected',
          inventoryDecisionReason: body.reason ?? null,
          inventoryDecisionAt: new Date(),
          inventoryDecisionById: request.user.sub
        }
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: nextStatus,
          message:
            body.action === 'approve'
              ? '订单已确认，系统已生成或衔接取车交付记录'
              : `订单已拒绝${body.reason ? `：${body.reason}` : ''}`
        }
      })

      let pickupTask: { id: string; taskNo: string } | null = null
      let pickupTaskCreated = false
      let cancelledPickupTaskCount = 0

      if (nextStatus === 'ready' && successfulPayment) {
        const pickupTaskResult = await createOrReusePickupTaskForOrder(tx, {
          orderId: order.id,
          pickupTime: order.pickupTime,
          operatorId: request.user.sub,
          note: 'pickup handoff record auto-created after order confirmation'
        })
        pickupTask = {
          id: pickupTaskResult.task.id,
          taskNo: pickupTaskResult.task.taskNo
        }
        pickupTaskCreated = pickupTaskResult.created
      }

      if (nextStatus === 'cancelled') {
        await tx.vehicleLock.updateMany({ where: { orderNo: order.orderNo, releasedAt: null }, data: { releasedAt: new Date() } })
        if (successfulPayment) {
          const existingRefund = await tx.paymentRefund.aggregate({
            where: { paymentId: successfulPayment.id, status: { in: ['pending', 'approved', 'succeeded'] } },
            _sum: { amount: true }
          })
          const refundableCents = Math.max(0, successfulPayment.amount - (existingRefund._sum.amount ?? 0))
          if (refundableCents > 0) {
            await tx.paymentRefund.create({
              data: {
                refundNo: `RF${Date.now()}${refundNoAlphabet()}`,
                paymentId: successfulPayment.id,
                paymentNo: successfulPayment.paymentNo,
                orderId: order.id,
                orderNo: order.orderNo,
                accountId: order.accountId,
                amount: refundableCents,
                reason: `订单库存拒绝退款：${body.reason ?? '无库存'}`,
                status: 'pending'
              }
            })
          }
        }
        await tx.vehicleLock.updateMany({
          where: {
            orderNo: order.orderNo,
            releasedAt: null
          },
          data: {
            releasedAt: new Date()
          }
        })

        const cancelledPickupTasks = await cancelOpenPickupTasksForOrder(tx, {
          orderId: order.id,
          operatorId: request.user.sub,
          note: body.reason ?? 'order rejected by operations'
        })
        cancelledPickupTaskCount = cancelledPickupTasks.count
      }

      return {
        order: result,
        pickupTask,
        pickupTaskCreated,
        cancelledPickupTaskCount
      }
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.decision.review',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'order',
      targetId: order.id,
      reason: body.reason ?? null,
      before: {
        orderNo: order.orderNo,
        status: order.status
      },
      after: {
        orderNo: decisionResult.order.orderNo,
        status: decisionResult.order.status,
        action: body.action,
        fulfillmentTaskId: decisionResult.pickupTask?.id ?? null,
        fulfillmentTaskCreated: decisionResult.pickupTaskCreated,
        cancelledFulfillmentTaskCount: decisionResult.cancelledPickupTaskCount
      }
    })

    return success({
      id: decisionResult.order.id,
      orderNo: decisionResult.order.orderNo,
      action: body.action,
      status: decisionResult.order.status,
      reason: body.reason ?? null,
      updatedAt: decisionResult.order.updatedAt.toISOString(),
      fulfillmentTaskCreated: decisionResult.pickupTaskCreated,
      fulfillmentTaskId: decisionResult.pickupTask?.id ?? null,
      fulfillmentTaskNo: decisionResult.pickupTask?.taskNo ?? null,
      cancelledFulfillmentTaskCount: decisionResult.cancelledPickupTaskCount
    })
  })

  app.post('/v1/orders/:id/restore-pending-payment', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ reason: z.string().trim().min(1).max(300) }).parse(request.body)
    const restored = await app.prisma.$transaction(async tx => {
      const order = await tx.order.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '订单不存在')
      if (order.inventoryDecisionStatus !== 'rejected' || order.status !== 'cancelled') throw createHttpError(409, '仅可恢复被拒绝且未进入退款流程的订单')
      const paid = await tx.payment.findFirst({ where: { orderId: order.id, status: 'success' } })
      const refunds = await tx.paymentRefund.findFirst({ where: { orderId: order.id, status: { in: ['pending', 'approved', 'processing', 'succeeded'] } } })
      if (paid || refunds) throw createHttpError(409, '已支付或已进入退款流程的拒绝订单不可恢复')
      const saved = await tx.order.update({ where: { id: order.id }, data: { status: 'pending', inventoryDecisionStatus: 'pending', inventoryDecisionReason: body.reason, inventoryDecisionAt: null, inventoryDecisionById: null, paymentDeadline: new Date(Date.now() + 30 * 60 * 1000) } })
      await tx.orderStatusLog.create({ data: { orderId: order.id, status: 'pending', message: `订单经审核恢复为待支付：${body.reason}` } })
      return saved
    })
    await createAdminAuditLog(app, { module: 'orders', action: 'orders.decision.restore', actorId: request.user.sub, actorPhone: request.user.phone, actorName: request.user.phone, targetType: 'order', targetId: restored.id, reason: body.reason, before: { status: 'cancelled' }, after: { status: restored.status, inventoryDecisionStatus: restored.inventoryDecisionStatus } })
    return success({ id: restored.id, orderNo: restored.orderNo, status: restored.status, inventoryDecisionStatus: restored.inventoryDecisionStatus, paymentDeadline: restored.paymentDeadline?.toISOString() ?? null })
  })

  app.put('/v1/orders/:id/fulfillment-assignment', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = orderFulfillmentAssignmentSchema.parse(request.body)

    const assignmentResult = await app.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: {
          OR: [{ id }, { orderNo: id }]
        },
        include: {
          vehicle: true
        }
      })

      if (!order) {
        throw createHttpError(404, '订单不存在')
      }

      if (order.status !== 'ready') {
        throw createHttpError(409, '只有已确认或待取车订单可以指派执行车辆和人员')
      }

      const [vehicle, assignee] = await Promise.all([
        tx.vehicle.findUnique({
          where: {
            id: body.vehicleId
          }
        }),
        tx.account.findUnique({
          where: {
            id: body.assigneeId
          }
        })
      ])

      if (!vehicle) {
        throw createHttpError(404, '执行车辆不存在')
      }

      if (vehicle.storeId !== order.pickupStoreId) {
        throw createHttpError(409, '执行车辆必须属于订单取车门店')
      }

      if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) {
        throw createHttpError(409, '执行车辆未启用租赁业务形态')
      }

      if (vehicle.id !== order.vehicleId && vehicle.status !== 'available') {
        throw createHttpError(409, '执行车辆当前不可用，不能指派到订单')
      }

      if (!assignee || assignee.userType !== 'mobile_admin') {
        throw createHttpError(404, '现场执行人员不存在')
      }

      const overlappingLock = await tx.vehicleLock.findFirst({
        where: {
          vehicleId: vehicle.id,
          orderNo: {
            not: order.orderNo
          },
          releasedAt: null,
          startDate: {
            lt: order.returnTime
          },
          endDate: {
            gt: order.pickupTime
          }
        }
      })

      if (overlappingLock) {
        throw createHttpError(409, '执行车辆在订单时间内已有占用')
      }

      const dueAt = parseAssignmentDueAt(body.dueAt, order.pickupTime)
      const previousVehicleId = order.vehicleId

      if (previousVehicleId !== vehicle.id) {
        await tx.vehicleLock.updateMany({
          where: {
            orderNo: order.orderNo,
            releasedAt: null
          },
          data: {
            releasedAt: new Date()
          }
        })

        await tx.vehicle.updateMany({
          where: {
            id: previousVehicleId,
            status: 'rented'
          },
          data: {
            status: 'available'
          }
        })
      }

      const updatedOrder = await tx.order.update({
        where: {
          id: order.id
        },
        data: {
          vehicleId: vehicle.id
        }
      })

      const existingOrderLock = await tx.vehicleLock.findFirst({
        where: {
          vehicleId: vehicle.id,
          orderNo: order.orderNo,
          releasedAt: null
        },
        orderBy: {
          createdAt: 'desc'
        }
      })

      if (existingOrderLock) {
        await tx.vehicleLock.update({
          where: {
            id: existingOrderLock.id
          },
          data: {
            startDate: order.pickupTime,
            endDate: order.returnTime,
            expiresAt: order.returnTime,
            reason: body.reason ?? '订单已确认后指派执行车辆'
          }
        })
      } else {
        await tx.vehicleLock.create({
          data: {
            vehicleId: vehicle.id,
            accountId: order.accountId,
            orderNo: order.orderNo,
            startDate: order.pickupTime,
            endDate: order.returnTime,
            expiresAt: order.returnTime,
            lockType: 'customer_order',
            reason: body.reason ?? '订单已确认后指派执行车辆',
            createdById: request.user.sub
          }
        })
      }

      await tx.vehicle.update({
        where: {
          id: vehicle.id
        },
        data: {
          status: 'rented'
        }
      })

      const pickupTaskResult = await createOrReusePickupTaskForOrder(tx, {
        orderId: order.id,
        pickupTime: dueAt,
        operatorId: request.user.sub,
        note: '订单指派执行车辆和现场人员后衔接取车交付记录'
      })

      const pickupTask = await tx.fulfillmentTask.update({
        where: {
          id: pickupTaskResult.task.id
        },
        data: {
          assigneeId: assignee.id,
          dueAt,
          lastNote: body.reason ?? '订单已指派执行车辆和现场人员'
        }
      })

      await tx.fulfillmentTaskLog.create({
        data: {
          taskId: pickupTask.id,
          action: 'assigned',
          status: pickupTask.status,
          note: body.reason ?? '订单已指派执行车辆和现场人员',
          operatorId: request.user.sub,
          operatorSource: 'admin_console',
          metadata: {
            orderNo: order.orderNo,
            vehicleId: vehicle.id,
            assigneeId: assignee.id
          } satisfies Prisma.InputJsonObject
        }
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: updatedOrder.status,
          message: `订单已指派执行车辆 ${vehicle.licensePlate ?? vehicle.name} 和现场人员 ${assignee.nickname ?? assignee.phone ?? assignee.id}`
        }
      })

      return {
        order,
        updatedOrder,
        vehicle,
        assignee,
        pickupTask,
        pickupTaskCreated: pickupTaskResult.created,
        dueAt
      }
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.fulfillment.assign',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'order',
      targetId: assignmentResult.updatedOrder.id,
      reason: body.reason ?? null,
      before: {
        orderNo: assignmentResult.order.orderNo,
        status: assignmentResult.order.status,
        vehicleId: assignmentResult.order.vehicleId
      },
      after: {
        orderNo: assignmentResult.updatedOrder.orderNo,
        status: assignmentResult.updatedOrder.status,
        vehicleId: assignmentResult.vehicle.id,
        vehicleName: assignmentResult.vehicle.name,
        assigneeId: assignmentResult.assignee.id,
        assigneeName: assignmentResult.assignee.nickname ?? null,
        fulfillmentTaskId: assignmentResult.pickupTask.id,
        fulfillmentTaskCreated: assignmentResult.pickupTaskCreated
      }
    })

    return success({
      id: assignmentResult.updatedOrder.id,
      orderNo: assignmentResult.updatedOrder.orderNo,
      status: assignmentResult.updatedOrder.status,
      vehicleId: assignmentResult.vehicle.id,
      vehicleName: assignmentResult.vehicle.name,
      licensePlate: assignmentResult.vehicle.licensePlate,
      assigneeId: assignmentResult.assignee.id,
      assigneeName: assignmentResult.assignee.nickname,
      assigneePhone: assignmentResult.assignee.phone,
      fulfillmentTaskId: assignmentResult.pickupTask.id,
      fulfillmentTaskNo: assignmentResult.pickupTask.taskNo,
      fulfillmentTaskCreated: assignmentResult.pickupTaskCreated,
      dueAt: assignmentResult.dueAt.toISOString()
    })
  })
}

