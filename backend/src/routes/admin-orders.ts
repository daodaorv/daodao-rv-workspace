import { lockRentalOrder, progressRentalPayment } from '../services/rental-payment-progression-service.js'
import type { FastifyInstance } from 'fastify'
import { buildRentalLifecycleStatusPayload, rentalLifecycleLabels, rentalLifecycleStatuses } from '../lib/rental-contract.js'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createOrReusePickupTaskForOrder } from '../services/order-fulfillment-service.js'
import { yuanToCents } from '../services/wallet-service.js'
import { centsToYuan, createHttpError, ensureAdminActionPermission, ensurePcAdminUser, getAdminDataScope } from './admin-helpers.js'
import type { AdminDataScopeContext } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { calculateOrderPricingReconciliation } from '../services/order-pricing-reconciliation.js'
import { normalizeHistoricalRentalFeeItems } from '../services/rental-value-fee-pricing.js'
import { maskLicenseNo } from '../services/driver-license-ocr.js'
import { resolvePendingRentalPayments } from '../services/online-payment-closure-service.js'
import { guaranteeAmountFromSnapshot, RENTAL_GUARANTEE_TYPES } from '../services/rental-guarantee-service.js'
import { cancelRentalOrder, cancelRentalOrderInTransaction, rejectRentalOrderCancellation } from '../services/rental-order-cancellation-service.js'
import { dispatchRentalCancellationRefunds } from './finance/refunds.js'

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

const ORDER_STATUS_DEFINITIONS = rentalLifecycleStatuses.map((code) => ({ code, name: rentalLifecycleLabels[code] }))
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
    return ['confirmed', 'ready']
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
    depositAmount: guaranteeAmountFromSnapshot(order.pricingSnapshot, 'rental_deposit') ?? 0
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
    depositCents: guaranteeAmountFromSnapshot(order.pricingSnapshot, 'rental_deposit') ?? 0,
    violationDepositCents: guaranteeAmountFromSnapshot(order.pricingSnapshot, 'violation_deposit') ?? 0
  })
  const latestTask = order.fulfillmentTasks[0] ?? null
  const latestPickupTask = order.fulfillmentTasks.find((task) => task.taskType === 'pickup') ?? null
  const latestReturnTask = order.fulfillmentTasks.find((task) => task.taskType === 'return') ?? null
  const statusName = buildRentalLifecycleStatusPayload(order.status).name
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
    cancellationRequestStatus: order.cancellationRequestStatus,
    cancellationRequestedAt: order.cancellationRequestedAt?.toISOString() ?? null,
    cancellationRequestReason: order.cancellationRequestReason,
    cancellationReviewReason: order.cancellationReviewReason,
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
    vehicleDepositAmount: centsToYuan(guaranteeAmountFromSnapshot(order.pricingSnapshot, 'rental_deposit') ?? 0),
    violationDepositAmount: centsToYuan(guaranteeAmountFromSnapshot(order.pricingSnapshot, 'violation_deposit') ?? 0),
    guaranteeSnapshotStatus: guaranteeAmountFromSnapshot(order.pricingSnapshot, 'rental_deposit') === null || guaranteeAmountFromSnapshot(order.pricingSnapshot, 'violation_deposit') === null ? '待核查' : '已锁定',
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
    const scope = await getAdminDataScope(app, request)
    const order = await app.prisma.order.findFirst({
      where: applyAdminOrderDataScope({
        OR: [{ id }, { orderNo: id }]
      }, scope),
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
          select: { id: true, refundNo: true, amount: true, status: true, reason: true, createdAt: true, succeededAt: true, settlementId: true, provider: true, payment: { select: { paymentMethod: true } } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
        },
        cancellationSettlement: { select: { depositAmount: true, rateRefundableFeeAmount: true, cashRefundAmount: true, benefitRefundAmount: true, benefitRefundStatus: true, cashRefundStatus: true, settlementStatus: true } },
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

    const canViewLedger = scope.type === 'platform' || scope.storeId === order.pickupStoreId
    const additionalCharges = canViewLedger
      ? await app.prisma.rentalAdditionalCharge.findMany({
        where: { orderId: order.id }, orderBy: { createdAt: 'desc' },
        select: { id: true, amount: true, reason: true, status: true, confirmedAt: true, paidAt: true }
      })
      : []
    const ledgers = canViewLedger ? await app.prisma.orderGuaranteeLedger.findMany({
      where: { orderId: order.id, accountId: order.accountId }
    }) : []
    const [guaranteePayments, outstandingTopUps] = canViewLedger ? await Promise.all([
      app.prisma.businessOnlinePayment.findMany({
        where: { accountId: order.accountId, businessType: 'order_guarantee', businessId: { in: ledgers.map(row => row.id) }, status: 'success' },
        select: { businessId: true, amount: true }
      }),
      app.prisma.orderIncidentTopUp.aggregate({
        where: { orderId: order.id, status: { in: ['pending', 'expired'] } }, _sum: { amount: true }
      })
    ]) : [[], null] as const
    const guaranteeDetails = canViewLedger ? RENTAL_GUARANTEE_TYPES.map(guaranteeType => {
      const rows = ledgers.filter(row => row.guaranteeType === guaranteeType)
      const ledgerIds = new Set(rows.map(row => row.id))
      const required = guaranteeAmountFromSnapshot(order.pricingSnapshot, guaranteeType)
      const paid = guaranteePayments.reduce((sum, payment) => sum + (ledgerIds.has(payment.businessId) ? payment.amount : 0), 0)
      return {
        guaranteeType,
        requiredAmount: required === null ? null : centsToYuan(required),
        paidAmount: centsToYuan(paid),
        frozenAmount: centsToYuan(rows.reduce((sum, row) => sum + row.frozenAmount, 0)),
        releasedAmount: centsToYuan(rows.reduce((sum, row) => sum + row.releasedAmount, 0)),
        deductedAmount: centsToYuan(rows.reduce((sum, row) => sum + row.deductedAmount, 0)),
        outstandingAmount: required === null ? null : centsToYuan(['pending', 'paid', 'confirmed', 'ready'].includes(order.status) ? Math.max(0, required - paid) : 0)
      }
    }) : []
    const refundSummary = canViewLedger ? {
      totalAmount: centsToYuan(order.refunds.reduce((sum, refund) => sum + refund.amount, 0)),
      succeededAmount: centsToYuan(order.refunds.reduce((sum, refund) => sum + (refund.status === 'succeeded' ? refund.amount : 0), 0)),
      processingAmount: centsToYuan(order.refunds.reduce((sum, refund) => sum + (['pending', 'approved', 'processing'].includes(refund.status) ? refund.amount : 0), 0)),
      latestStatus: order.refunds[0]?.status ?? null,
      items: order.refunds.map(refund => ({ ...refund, amount: centsToYuan(refund.amount), createdAt: refund.createdAt.toISOString(), succeededAt: refund.succeededAt?.toISOString() ?? null })),
      settlement: order.cancellationSettlement ? {
        ...order.cancellationSettlement,
        depositAmount: centsToYuan(order.cancellationSettlement.depositAmount),
        rateRefundableFeeAmount: centsToYuan(order.cancellationSettlement.rateRefundableFeeAmount),
        cashRefundAmount: centsToYuan(order.cancellationSettlement.cashRefundAmount),
        benefitRefundAmount: centsToYuan(order.cancellationSettlement.benefitRefundAmount)
      } : null
    } : undefined
    return success({ ...toAdminOrderPayload(order as AdminOrderWithRelations, true), additionalCharges, guaranteeDetails, refundSummary,
      outstandingIncidentTopUpAmount: outstandingTopUps ? centsToYuan(outstandingTopUps._sum.amount ?? 0) : null })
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
      const pendingIncidentTopUps = await tx.orderIncidentTopUp.count({ where: { orderId: order.id, status: { in: ['pending', 'expired'] } } })
      if (pendingIncidentTopUps > 0) {
        throw createHttpError(409, '异常补款尚未付清，订单不能归档')
      }
      const openAdditionalCharges = await tx.rentalAdditionalCharge.count({
        where: { orderId: order.id, status: { in: ['pending_confirmation', 'pending_payment'] } }
      })
      if (openAdditionalCharges > 0) {
        throw createHttpError(409, '附加费用尚未结清，订单不能归档')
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
              archivedAt: null,
              incidentTopUps: { none: { status: { in: ['pending', 'expired'] } } },
              rentalAdditionalCharges: { none: { status: { in: ['pending_confirmation', 'pending_payment'] } } }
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
    const scope = await getAdminDataScope(app, request)

    const order = await app.prisma.order.findFirst({
      where: applyAdminOrderDataScope({
        OR: [{ id }, { orderNo: id }]
      }, scope),
      select: { id: true, orderNo: true }
    })
    if (!order) {
      throw createHttpError(404, '订单不存在')
    }
    const unifiedCancellation = await cancelRentalOrder(app.prisma, {
      orderId: order.id, actorId: request.user.sub, reason: body.reason || '管理端取消租赁订单', source: 'admin',
      authorizeRefund: () => ensureAdminActionPermission(app, request, 'finance.refunds.review'),
      ...(scope.type === 'platform' ? {} : { adminStoreId: scope.storeId ?? null })
    })
    const settlement = unifiedCancellation.settlement
    const dispatch = settlement && settlement.cashRefundAmount > 0
      ? await dispatchRentalCancellationRefunds(app, settlement.id, { id: request.user.sub, phone: request.user.phone })
      : { refunds: [] }
    const currentSettlement = settlement && await app.prisma.orderCancellationSettlement.findUniqueOrThrow({
      where: { id: settlement.id }, select: { cashRefundStatus: true }
    })
    return success({
      success: true, orderNo: order.orderNo, status: unifiedCancellation.order.status,
      cancellationRequestStatus: unifiedCancellation.order.cancellationRequestStatus,
      cashRefundStatus: currentSettlement?.cashRefundStatus ?? null,
      refunds: dispatch.refunds
    })
  })

  app.post('/v1/orders/:id/cancellation/reject', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const { reason } = z.object({ reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const scope = await getAdminDataScope(app, request)
    const order = await app.prisma.order.findFirst({
      where: applyAdminOrderDataScope({ OR: [{ id }, { orderNo: id }] }, scope),
      select: { id: true }
    })
    if (!order) throw createHttpError(404, '订单不存在')
    const updated = await rejectRentalOrderCancellation(app.prisma, {
      orderId: order.id, actorId: request.user.sub, reason,
      ...(scope.type === 'platform' ? {} : { adminStoreId: scope.storeId ?? null })
    })
    return success({ status: updated.status, cancellationRequestStatus: updated.cancellationRequestStatus })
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

  app.post('/v1/orders/:id/additional-charges', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = z.object({ amountCents: z.number().int().positive().max(2147483647), reason: z.string().trim().min(5).max(500) }).strict().parse(request.body)
    const scope = await getAdminDataScope(app, request)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const order = await tx.order.findUnique({ where: { id } })
      if (!order || (scope.type !== 'platform' && (!scope.storeId || order.pickupStoreId !== scope.storeId))) {
        throw createHttpError(404, '租赁订单不存在')
      }
      if (order.status !== 'in_use') throw createHttpError(409, '仅使用中的订单可新增实际附加费用')
      return tx.rentalAdditionalCharge.create({ data: {
        orderId: order.id, amount: body.amountCents, reason: body.reason, createdById: request.user.sub
      } })
    }))
  })

  app.patch('/v1/orders/:id/amount', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = adjustOrderAmountSchema.parse(request.body)
    const scope = await getAdminDataScope(app, request)
    const order = await app.prisma.order.findFirst({
      where: applyAdminOrderDataScope({
        OR: [{ id }, { orderNo: id }]
      }, scope)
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
    if (!['pending', 'paid'].includes(order.status) || order.inventoryDecisionStatus === 'rejected') {
      throw createHttpError(409, '当前订单状态不可改价')
    }
    if (order.actualAmount === nextActualAmount && order.totalAmount === nextTotalAmount) {
      throw createHttpError(409, 'order amount is unchanged')
    }

    await resolvePendingRentalPayments(app.prisma, order.id)

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${order.id} FOR UPDATE`
      const currentOrder = await tx.order.findFirst({ where: applyAdminOrderDataScope({ id: order.id }, scope) })
      if (!currentOrder) throw createHttpError(404, '订单不存在')
      if (currentOrder.status !== order.status || currentOrder.inventoryDecisionStatus !== order.inventoryDecisionStatus ||
          currentOrder.pricingVersion !== order.pricingVersion ||
          currentOrder.actualAmount !== order.actualAmount || currentOrder.totalAmount !== order.totalAmount) {
        throw createHttpError(409, '订单状态或金额已变化，请刷新后重新改价')
      }
      if (await tx.payment.count({ where: { orderId: order.id, status: 'pending', paymentMethod: { in: ['wechat', 'alipay'] } } })) {
        throw createHttpError(409, '在线支付仍待确认，不能改价')
      }
      const [payments, refunds] = await Promise.all([
        tx.payment.findMany({ where: { orderId: order.id, status: 'success' }, select: { id: true, paymentNo: true, amount: true }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] }),
        tx.paymentRefund.findMany({ where: { orderId: order.id, status: { in: ['pending', 'approved', 'processing', 'succeeded'] } }, select: { paymentId: true, amount: true, status: true } })
      ])
      if (refunds.some(refund => refund.status !== 'succeeded')) throw createHttpError(409, '订单退款尚未处理完成，暂不能改价')
      const reconciliation = calculateOrderPricingReconciliation({
        currentPayableCents: nextActualAmount,
        successfulPaymentCents: payments.reduce((sum, payment) => sum + payment.amount, 0),
        successfulRefundCents: refunds.reduce((sum, refund) => sum + refund.amount, 0),
        depositCents: guaranteeAmountFromSnapshot(currentOrder.pricingSnapshot, 'rental_deposit') ?? 0,
        violationDepositCents: guaranteeAmountFromSnapshot(currentOrder.pricingSnapshot, 'violation_deposit') ?? 0
      })
      const result = await tx.order.update({
        where: { id: order.id },
        data: { totalAmount: nextTotalAmount, actualAmount: nextActualAmount, pricingVersion: { increment: 1 } }
      })
      await tx.payment.updateMany({
        where: { orderId: order.id, status: 'pending', paymentMethod: { notIn: ['wechat', 'alipay'] } },
        data: { status: 'failed' }
      })
      let remainingRefund = reconciliation.refundCents
      for (const payment of payments) {
        if (!remainingRefund) break
        const alreadyRefunded = refunds.reduce((sum, refund) => sum + (refund.paymentId === payment.id ? refund.amount : 0), 0)
        const amount = Math.min(remainingRefund, Math.max(0, payment.amount - alreadyRefunded))
        if (!amount) continue
        await tx.paymentRefund.create({
          data: {
            refundNo: `RF${Date.now()}${refundNoAlphabet()}`,
            paymentId: payment.id,
            paymentNo: payment.paymentNo,
            orderId: order.id,
            orderNo: order.orderNo,
            accountId: order.accountId,
            amount,
            reason: `订单改价退款：${body.reason}`,
            status: 'pending'
          }
        })
        remainingRefund -= amount
      }
      if (remainingRefund) throw createHttpError(409, '原支付记录的可退金额不足，改价未保存')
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
    const scope = await getAdminDataScope(app, request)

    const order = await app.prisma.order.findFirst({
      where: applyAdminOrderDataScope({
        OR: [{ id }, { orderNo: id }]
      }, scope)
    })

    if (!order) {
      throw createHttpError(404, 'order not found')
    }

    if (order.inventoryDecisionStatus !== 'pending' || !['pending', 'paid', 'confirmed'].includes(order.status)) {
      throw createHttpError(409, '订单库存确认状态已结束，不可重复处理')
    }

    if (body.action === 'reject' && !body.reason) {
      throw createHttpError(400, 'reject reason is required')
    }

    const orderId = order.id
    const decisionResult = await app.prisma.$transaction(async (tx) => {
      const order = await lockRentalOrder(tx, orderId)
      if (scope.type !== 'platform' && (!scope.storeId || ![order.pickupStoreId, order.returnStoreId].includes(scope.storeId))) {
        throw createHttpError(404, '订单不存在')
      }
      if (order.inventoryDecisionStatus !== 'pending' || !['pending', 'paid', 'confirmed'].includes(order.status)) throw createHttpError(409, '订单库存确认状态已结束，不可重复处理')
      if (body.action === 'reject') {
        const cancelled = await cancelRentalOrderInTransaction(tx, {
          orderId: order.id, actorId: request.user.sub, reason: body.reason ?? '无库存', source: 'inventory_refusal'
        })
        return { order: cancelled.order, pickupTask: null, pickupTaskCreated: false, cancelledPickupTaskCount: cancelled.cancelledPickupTaskCount ?? 0 }
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          inventoryDecisionStatus: 'confirmed',
          inventoryDecisionReason: body.reason ?? null,
          inventoryDecisionAt: new Date(),
          inventoryDecisionById: request.user.sub
        }
      })
      await tx.orderStatusLog.create({ data: { orderId: order.id, status: order.status, message: '库存审核已通过，资金确认完成后进入待取车' } })
      const progression = await progressRentalPayment(tx, order.id, request.user.sub)
      if (progression.fullyPaid && !progression.eligible) throw createHttpError(409, progression.reason ?? '订单暂不可进入待取车')
      return {
        order: progression.order,
        pickupTask: progression.pickupTask,
        pickupTaskCreated: progression.pickupTaskCreated,
        cancelledPickupTaskCount: 0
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

  app.put('/v1/orders/:id/fulfillment-assignment', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = orderFulfillmentAssignmentSchema.parse(request.body)
    const scope = await getAdminDataScope(app, request)

    const assignmentResult = await app.prisma.$transaction(async (tx) => {
      const [lockedOrder] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM \`Order\` WHERE id = ${id} OR orderNo = ${id} ORDER BY (id = ${id}) DESC LIMIT 1 FOR UPDATE`
      const order = lockedOrder && await tx.order.findFirst({ where: applyAdminOrderDataScope({ id: lockedOrder.id }, scope), include: { vehicle: true } })

      if (!order) {
        throw createHttpError(404, '订单不存在')
      }

      if (order.cancellationRequestStatus === 'pending') throw createHttpError(409, '取消申请待审核，暂不能指派取车任务')
      if (order.status !== 'ready') {
        throw createHttpError(409, '只有待取车订单可以指派执行车辆和人员')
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

