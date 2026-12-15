import { checkRentalInventory } from '../services/rental-inventory.js'
import { rentalStaffStore } from '../services/rental-handoff-scope.js'
import { replaceInUseVehicle } from '../services/rental-in-use-vehicle.js'
import { rebindChangedRentalCommission } from '../services/rental-vehicle-change-commission.js'
import { advanceRentalAfterIncidentTopUp } from '../services/rental-incident-top-up.js'
import { scheduleRentalReturnSms } from '../services/rental-return-sms-service.js'
import { hostingAllowsNewRental, requireListedHostingForRental } from '../services/hosting-rental-admission.js'
import { rentalSourceSchema, rentalSourceWhere } from '../services/rental-order-source.js'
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
import { resolveRolePermissions } from '../services/system-role-service.js'
import { staffScopeRoles } from '../services/staff-scope-roles.js'
import { createAdminAuditLog } from './admin-system.js'
import { listCustomerValueFeeOptions, quoteCustomerValueFees } from '../services/customer-value-fee-service.js'
import { calculateOrderPricingReconciliation } from '../services/order-pricing-reconciliation.js'
import { normalizeHistoricalRentalFeeItems } from '../services/rental-value-fee-pricing.js'
import { maskLicenseNo } from '../services/driver-license-ocr.js'
import { resolvePendingRentalPayments } from '../services/online-payment-closure-service.js'
import { guaranteeAmountFromSnapshot, RENTAL_GUARANTEE_TYPES } from '../services/rental-guarantee-service.js'
import { cancelRentalOrder, cancelRentalOrderInTransaction, rejectRentalOrderCancellation } from '../services/rental-order-cancellation-service.js'
import { dispatchRentalCancellationRefunds } from './finance/refunds.js'
import { priceRentalVehicleChange } from '../services/rental-vehicle-change-pricing.js'
import { isSpecialOfferOrder, specialOfferOrderSnapshot } from '../services/special-offer-settlement.js'
import { resolveRentalBaseFees } from '../services/rental-base-fees.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { resolveOssConfig } from '../services/oss-config-service.js'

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

const orderFulfillmentVehicleSchema = z.object({
  vehicleId: z.string().trim().min(1),
  quoteVersion: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  reason: z.string().trim().min(1).max(300).optional()
}).strict()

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
  rentalSource: rentalSourceSchema.optional(),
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
  if (query.rentalSource) filters.push(rentalSourceWhere(query.rentalSource))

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
    specialOfferId: order.specialOfferId,
    isSpecialOffer: isSpecialOfferOrder(order),
    specialOfferWrongReturn: specialOfferOrderSnapshot(order.pricingSnapshot).specialOfferWrongReturn ?? null,
    specialOfferReturnSettlement: specialOfferOrderSnapshot(order.pricingSnapshot).specialOfferReturnSettlement ?? null,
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
      licensePlate: order.vehicle.licensePlate,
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

export async function registerAdminOrderRoutes(app: FastifyInstance) {
  app.get('/v1/orders/statuses', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    return success(ORDER_STATUS_DEFINITIONS.map((item) => ({
      code: item.code,
      name: item.name
    })))
  })

  app.get('/v1/orders', { preHandler: [app.authenticate] }, async (request) => {
    await ensureAdminActionPermission(app, request, 'orders.view')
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
    await ensureAdminActionPermission(app, request, 'orders.detail')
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
      canReviewInventory: canViewLedger,
      canChangeDeliveryVehicle: canViewLedger,
      outstandingIncidentTopUpAmount: outstandingTopUps ? centsToYuan(outstandingTopUps._sum.amount ?? 0) : null })
  })

  app.post('/v1/orders/:id/archive', { preHandler: [app.authenticate] }, async (request) => {
    await ensureAdminActionPermission(app, request, 'orders.archive')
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
      const openAdditionalCharge = {
        status: { in: ['pending_review', 'pending_confirmation', 'pending_payment'] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
      }
      const openAdditionalCharges = await tx.rentalAdditionalCharge.count({ where: { orderId: order.id, ...openAdditionalCharge } })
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
              rentalAdditionalCharges: { none: openAdditionalCharge }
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
    await ensureAdminActionPermission(app, request, 'orders.archive')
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
    await ensureAdminActionPermission(app, request, 'orders.detail')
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

  app.post('/v1/orders/:id/special-offer/wrong-return', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'orders.amount.adjust')
    const { id } = request.params as { id: string }
    const body = z.object({
      actualReturnStoreId: z.string().trim().min(1), actualReturnedAt: z.string().datetime({ offset: true }),
      transportCents: z.number().int().min(0).max(2147483647),
      transportEvidenceAssetIds: z.array(z.string().trim().min(1)).max(10), note: z.string().trim().min(1).max(300)
    }).strict().parse(request.body)
    const scope = await getAdminDataScope(app, request)
    const order = await app.prisma.order.findFirst({ where: applyAdminOrderDataScope({ id }, scope), include: { returnStore: true } })
    if (!order || !isSpecialOfferOrder(order)) throw createHttpError(404, '特惠订单不存在')
    const actualReturnedAt = new Date(body.actualReturnedAt)
    if (actualReturnedAt <= order.pickupTime || actualReturnedAt > new Date()) throw createHttpError(400, '错还时间必须在取车后且不晚于当前时间')
    if (!order.returnStore || body.actualReturnStoreId === order.returnStoreId) throw createHttpError(400, '实际错还门店必须与指定还车门店不同')
    const assetIds = [...new Set(body.transportEvidenceAssetIds)]
    const readRecordedReturn = (pricingSnapshot: unknown) => {
      const recorded = specialOfferOrderSnapshot(pricingSnapshot).specialOfferWrongReturn
      if (!recorded) return
      if (recorded.actualReturnStoreId === body.actualReturnStoreId &&
          recorded.actualReturnedAt === actualReturnedAt.toISOString() &&
          recorded.transportCents === body.transportCents && recorded.note === body.note &&
          JSON.stringify(recorded.transportEvidenceAssetIds) === JSON.stringify(assetIds)) return recorded
      throw createHttpError(409, '当前订单无法重复登记错还')
    }
    const recorded = readRecordedReturn(order.pricingSnapshot)
    if (recorded) return success(recorded)
    const store = await app.prisma.store.findUnique({ where: { id: body.actualReturnStoreId } })
    if (!store) throw createHttpError(404, '实际错还门店不存在')
    if (body.transportCents > 0 && !assetIds.length) throw createHttpError(400, '请提供调拨运输费用凭证')
    if (assetIds.length) {
      const [returnTasks, assets, mediaConfig] = await Promise.all([
        app.prisma.fulfillmentTask.findMany({ where: { orderId: id, taskType: 'return' }, select: { id: true } }),
        app.prisma.fileAsset.findMany({ where: { id: { in: assetIds }, uploadedBy: request.user.sub, kind: 'fulfillment-evidence' }, select: { objectKey: true } }),
        resolveOssConfig(app.prisma)
      ])
      if (assets.length !== assetIds.length || assets.some(asset => !returnTasks.some(task => matchesMediaObjectKey(asset.objectKey,
        { domain: 'fulfillment', entityId: task.id, purpose: 'evidence', visibility: 'private' }, mediaConfig.pathPrefix)))) {
        throw createHttpError(400, '调拨运输凭证无效')
      }
    }
    const route = await resolveRentalBaseFees(app.prisma, { pickupStore: store, returnStore: order.returnStore, isDifferentLocation: true, operationalTransfer: true })
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const current = await tx.order.findFirstOrThrow({ where: applyAdminOrderDataScope({ id }, scope) })
      const snapshot = specialOfferOrderSnapshot(current.pricingSnapshot)
      const recorded = readRecordedReturn(current.pricingSnapshot)
      if (recorded) return recorded
      if (!['in_use', 'suspended'].includes(current.status) || snapshot.specialOfferReturnSettlement) throw createHttpError(409, '当前订单无法重复登记错还')
      const pickup = await tx.fulfillmentTask.findFirst({ where: { orderId: id, taskType: 'pickup', status: 'completed' }, select: { completedAt: true } })
      if (pickup?.completedAt && actualReturnedAt <= pickup.completedAt) throw createHttpError(400, '错还时间必须晚于实际取车时间')
      const wrongReturn = { ...body, actualReturnStoreName: store.name, actualReturnedAt: actualReturnedAt.toISOString(), transportEvidenceAssetIds: assetIds,
        wrongRouteCents: route.crossStoreReturnFeeCents, wrongRoutePricing: route.crossStoreReturnCharge, recordedById: request.user.sub }
      await tx.order.update({ where: { id }, data: { status: 'suspended', pricingSnapshot: { ...snapshot, specialOfferWrongReturn: wrongReturn } as unknown as Prisma.InputJsonValue } })
      await tx.vehicle.update({ where: { id: current.vehicleId }, data: { storeId: store.id, status: 'maintenance' } })
      await tx.fileAssetReference.createMany({ data: assetIds.map((assetId, sort) => ({ assetId, ownerType: 'order', ownerId: id, field: 'wrongReturnTransport', purpose: 'evidence', visibility: 'private', sort })) })
      await tx.orderStatusLog.create({ data: { orderId: id, status: 'suspended', message: `车辆错还至${store.name}，等待调回指定还车门店` } })
      await tx.adminAuditLog.create({ data: { module: 'orders', action: 'special_offer.wrong_return.record', actorId: request.user.sub, targetType: 'order', targetId: id, after: wrongReturn } })
      return wrongReturn
    }))
  })

  app.post('/v1/orders/:id/special-offer/transfer-complete', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'orders.amount.adjust')
    const { id } = request.params as { id: string }
    const { note } = z.object({ note: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const scope = await getAdminDataScope(app, request)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const order = await tx.order.findFirst({ where: applyAdminOrderDataScope({ id }, scope) })
      if (!order || !isSpecialOfferOrder(order)) throw createHttpError(404, '特惠订单不存在')
      const snapshot = specialOfferOrderSnapshot(order.pricingSnapshot)
      if (snapshot.specialOfferWrongReturn?.transferCompletedAt) return snapshot.specialOfferWrongReturn
      if (!snapshot.specialOfferWrongReturn || order.status !== 'suspended') throw createHttpError(409, '当前订单无待处理错还记录')
      const wrongReturn = { ...snapshot.specialOfferWrongReturn, transferCompletedAt: new Date().toISOString(), transferCompletedById: request.user.sub, transferNote: note }
      await tx.order.update({ where: { id }, data: { status: 'in_use', pricingSnapshot: { ...snapshot, specialOfferWrongReturn: wrongReturn } as unknown as Prisma.InputJsonValue } })
      await scheduleRentalReturnSms(tx, order)
      await tx.vehicle.update({ where: { id: order.vehicleId }, data: { storeId: order.returnStoreId } })
      await tx.orderStatusLog.create({ data: { orderId: id, status: 'in_use', message: '错还车辆已调回指定还车门店，等待验收' } })
      await tx.adminAuditLog.create({ data: { module: 'orders', action: 'special_offer.wrong_return.transfer', actorId: request.user.sub, targetType: 'order', targetId: id, after: wrongReturn } })
      return wrongReturn
    }))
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
    await ensureAdminActionPermission(app, request, 'orders.amount.adjust')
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
    if (isSpecialOfferOrder(order)) throw createHttpError(409, '特惠订单的成交金额已冻结')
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

  registerInventoryDecisionRoute(app, false)
  registerReturnChargeRoutes(app, false)
  registerAdditionalChargeCancellationRoute(app, false)

  registerVehicleChangeRoutes(app, false)
}

export async function getMobileInventoryScope(db: Pick<Prisma.TransactionClient, 'account' | 'adminRolePermission' | 'session' | 'staffStoreRoleGrant' | 'staffHeadquartersRoleGrant'>, actorId: string, userType: string, sessionId: string | undefined, actionCode = 'orders.decision.review'): Promise<AdminDataScopeContext> {
  if (userType !== 'staff') throw createHttpError(403, '请使用员工账号')
  const storeId = await rentalStaffStore(db, actorId, sessionId)
  const account = await db.account.findFirst({
    where: { id: actorId, userType: 'staff', status: 'active' },
    select: { usesScopedRoleGrants: true, roles: true }
  })
  if (!account || !storeId) throw createHttpError(403, '当前账号未绑定门店')
  const roles = await staffScopeRoles(db, actorId, account, 'store', storeId)
  const permissions = await resolveRolePermissions(db, roles, 'store')
  if (!permissions.includes(actionCode)) throw createHttpError(403, '当前账号没有对应订单操作权限')
  return { type: 'store', storeId, organizationId: null }
}

export function registerOpsInventoryDecisionRoute(app: FastifyInstance) {
  registerInventoryDecisionRoute(app, true)
  registerReturnChargeRoutes(app, true)
  registerAdditionalChargeCancellationRoute(app, true)
}

const returnChargeFields = {
  taskId: z.string().trim().min(1), differenceKey: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(2).max(500), quantity: z.number().int().min(1).max(100)
}
const returnChargeSchema = z.union([
  z.object({ ...returnChargeFields, feeId: z.string().min(1), version: z.number().int().positive() }).strict(),
  z.object({ ...returnChargeFields, unitPriceCents: z.number().int().positive().max(2147483647) }).strict()
])

function registerReturnChargeRoutes(app: FastifyInstance, mobile: boolean) {
  const action = 'orders.amount.adjust'
  const scopeFor = async (request: import('fastify').FastifyRequest, permission = action) => {
    if (mobile) return getMobileInventoryScope(app.prisma, request.user.sub, request.user.userType, request.user.sessionId, permission)
    await ensureAdminActionPermission(app, request, permission)
    return getAdminDataScope(app, request)
  }
  async function returnOrder(db: Prisma.TransactionClient, id: string, scope: AdminDataScopeContext) {
    const order = await db.order.findFirst({ where: { id, ...(scope.type === 'platform' ? {} : { returnStoreId: scope.storeId ?? '__denied__' }) } })
    if (!order) throw createHttpError(404, '未找到本门店的还车订单')
    return order
  }
  async function catalog(db: Prisma.TransactionClient, order: Awaited<ReturnType<typeof returnOrder>>) {
    const context = { businessLine: 'rental', scene: isSpecialOfferOrder(order) ? 'special-offer' : 'rental', storeId: order.returnStoreId, resourceType: 'vehicle', resourceId: order.vehicleId }
    const fees = (await listCustomerValueFeeOptions(db, context)).filter(fee => !fee.required && fee.priceCents > 0 && ['fixed', 'per_order'].includes(fee.pricingUnit) && fee.feeType !== '保障服务')
    return { context, fees }
  }
  const custodyFields = { taskId: z.string().min(1), vehicleId: z.string().min(1), note: z.string().trim().min(2).max(500) }
  app.get('/v1/orders/:id/return-receipt', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(request, 'orders.decision.review')
    const { id } = request.params as { id: string }
    await returnOrder(app.prisma, id, scope)
    return success(await app.prisma.fulfillmentTaskLog.findFirst({ where: { action: 'return_vehicle_received', task: { orderId: id, taskType: 'return' } }, orderBy: { createdAt: 'desc' }, select: { taskId: true, createdAt: true, operatorId: true, note: true, metadata: true } }))
  })
  app.post('/v1/orders/:id/return-receipt', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(request, 'orders.decision.review')
    const { id } = request.params as { id: string }
    const body = z.object(custodyFields).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const order = await returnOrder(tx, id, scope)
      const task = await tx.fulfillmentTask.findFirst({ where: { id: body.taskId, orderId: id, taskType: 'return' } })
      if (!task || order.vehicleId !== body.vehicleId) throw createHttpError(409, '车辆或还车记录已经变更')
      const where = { taskId: task.id, action: 'return_vehicle_received' }
      const previous = await tx.fulfillmentTaskLog.findFirst({ where })
      if (previous) return previous
      if (!['in_use', 'suspended', 'settled_pending_payment'].includes(order.status) || ['completed', 'cancelled'].includes(task.status)) throw createHttpError(409, '当前还车节点不可登记接收')
      return tx.fulfillmentTaskLog.create({ data: { ...where, status: task.status, note: body.note, operatorId: request.user.sub, operatorSource: mobile ? 'mobile_admin' : 'admin_console', metadata: { vehicleId: order.vehicleId, storeId: order.returnStoreId } } })
    }))
  })
  app.get('/v1/orders/:id/return-charge-options', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(request)
    const { id } = request.params as { id: string }
    const order = await returnOrder(app.prisma, id, scope)
    const { context, fees } = await catalog(app.prisma, order)
    return success(fees.map(fee => quoteCustomerValueFees({ ...context, fees: [fee], measures: {}, selections: [{ feeId: fee.id, version: fee.version, quantity: 1 }] }).items[0]))
  })
  app.post('/v1/orders/:id/return-charges', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(request)
    const { id } = request.params as { id: string }
    const body = returnChargeSchema.parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const order = await returnOrder(tx, id, scope)
      if (!['in_use','suspended'].includes(order.status)) throw createHttpError(409, '当前订单不可登记还车费用')
      const task = await tx.fulfillmentTask.findFirst({ where: { id: body.taskId, orderId: id, taskType: 'return', status: { notIn: ['cancelled','completed'] } }, select: { id: true } })
      if (!task) throw createHttpError(409, '还车节点已变更')
      const existing = await tx.rentalAdditionalCharge.findFirst({ where: { orderId: id, status: { not: 'cancelled' }, AND: [{ feeSnapshot: { path: '$.differenceKey', equals: body.differenceKey } }, { feeSnapshot: { path: '$.taskId', equals: task.id } }] } })
      if (existing) {
        const saved = existing.feeSnapshot
        const same = saved && typeof saved === 'object' && !Array.isArray(saved) && saved.quantity === body.quantity && existing.reason === body.reason &&
          ('feeId' in body ? saved.feeId === body.feeId && saved.version === body.version : saved.unitPriceCents === body.unitPriceCents)
        if (!same) throw createHttpError(409, '这项差异已有费用记录，请核对原单')
        return existing
      }
      const acceptance = await tx.vehicleAcceptance.findUnique({ where: { taskId: task.id }, select: { status: true } })
      if (acceptance && acceptance.status !== 'draft') throw createHttpError(409, '验收单已冻结，请先办理更正再调整费用')
      const evidence = { stage: 'return', taskId: task.id, differenceKey: body.differenceKey, quantity: body.quantity }
      if ('feeId' in body) {
        const { context, fees } = await catalog(tx, order)
        const fee = fees.find(item => item.id === body.feeId)
        if (!fee) throw createHttpError(409, '无法使用该还车收费项目')
        const [item] = quoteCustomerValueFees({ ...context, fees: [fee], measures: {}, selections: [body] }).items
        if (!item || item.amountCents <= 0 || item.amountCents > 2147483647) throw createHttpError(400, '费用金额无效')
        return tx.rentalAdditionalCharge.create({ data: { orderId: id, amount: item.amountCents, reason: body.reason, createdById: request.user.sub, feeSnapshot: { ...item, ...evidence } } })
      }
      const amount = body.quantity * body.unitPriceCents
      if (amount > 2147483647) throw createHttpError(400, '费用金额超出范围')
      return tx.rentalAdditionalCharge.create({ data: { orderId: id, amount, reason: body.reason, status: 'pending_review', createdById: request.user.sub, feeSnapshot: { ...evidence, unitPriceCents: body.unitPriceCents } } })
    }))
  })
  app.post('/v1/orders/:id/return-charges/:chargeId/review', { preHandler: [app.authenticate] }, async request => {
    const scope = await scopeFor(request, 'orders.aftersale.expenses.review')
    const { id, chargeId } = request.params as { id: string; chargeId: string }
    const body = z.object({ approve: z.boolean(), reason: z.string().trim().min(2).max(500) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const order = await returnOrder(tx, id, scope)
      const charge = await tx.rentalAdditionalCharge.findFirst({ where: { id: chargeId, orderId: id, status: 'pending_review', feeSnapshot: { path: '$.stage', equals: 'return' } } })
      if (!charge) throw createHttpError(409, '费用不在待审核状态')
      if (charge.createdById === request.user.sub) throw createHttpError(403, '请由其他有权限的人员审核')
      const reviewed = await tx.rentalAdditionalCharge.update({ where: { id: chargeId }, data: { status: body.approve ? 'pending_confirmation' : 'cancelled' } })
      await tx.orderStatusLog.create({ data: { orderId: id, status: order.status, message: `还车费用 ${chargeId} ${body.approve ? '审核通过' : '已驳回'}，审核人 ${request.user.sub}：${body.reason}` } })
      if (!body.approve && order.status === 'settled_pending_payment') await advanceRentalAfterIncidentTopUp(tx, id)
      return reviewed
    }))
  })
}
function registerAdditionalChargeCancellationRoute(app: FastifyInstance, mobile: boolean) {
  const action = 'orders.amount.adjust'
  app.get('/v1/orders/:id/additional-charge-options', { preHandler: [app.authenticate] }, async request => {
    if (!mobile) await ensureAdminActionPermission(app, request, action)
    const scope = mobile ? await getMobileInventoryScope(app.prisma, request.user.sub, request.user.userType, request.user.sessionId, action) : await getAdminDataScope(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const order = await app.prisma.order.findFirst({ where: applyAdminOrderDataScope({ id }, scope) })
    if (!order || (scope.type !== 'platform' && scope.storeId !== order.pickupStoreId)) throw createHttpError(404, '租赁订单不存在')
    if (order.status !== 'ready' || order.cancellationRequestStatus === 'pending') throw createHttpError(409, '当前订单不可追加交车费用')
    const context = { businessLine: 'rental', scene: isSpecialOfferOrder(order) ? 'special-offer' : 'rental', storeId: order.pickupStoreId, resourceType: 'vehicle', resourceId: order.vehicleId }
    const fees = await listCustomerValueFeeOptions(app.prisma, context)
    const selectable = fees.filter(fee => !fee.required && fee.priceCents > 0 &&
      ['增值服务', '附属产品包'].includes(fee.feeType) && ['fixed', 'per_order', 'per_day'].includes(fee.pricingUnit))
    return success(selectable.map(fee => quoteCustomerValueFees({
      ...context, fees: [fee], measures: { days: getRentalDays(order.pickupTime, order.returnTime) },
      selections: [{ feeId: fee.id, version: fee.version, quantity: 1 }]
    }).items[0]))
  })
  app.post('/v1/orders/:id/delivery-additional-charges', { preHandler: [app.authenticate] }, async request => {
    if (!mobile) await ensureAdminActionPermission(app, request, action)
    const scope = mobile ? null : await getAdminDataScope(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const selection = z.object({ feeId: z.string().min(1), version: z.number().int().positive(), quantity: z.number().int().positive() }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      const currentScope = scope ?? await getMobileInventoryScope(tx, request.user.sub, request.user.userType, request.user.sessionId, action)
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const order = await tx.order.findFirst({ where: applyAdminOrderDataScope({ id }, currentScope) })
      if (!order || (currentScope.type !== 'platform' && currentScope.storeId !== order.pickupStoreId)) throw createHttpError(404, '租赁订单不存在')
      if (order.status !== 'ready' || order.cancellationRequestStatus === 'pending') throw createHttpError(409, '当前订单不可追加交车费用')
      const context = { businessLine: 'rental', scene: isSpecialOfferOrder(order) ? 'special-offer' : 'rental', storeId: order.pickupStoreId, resourceType: 'vehicle', resourceId: order.vehicleId }
      const fees = await listCustomerValueFeeOptions(tx, context)
      const fee = fees.find(item => item.id === selection.feeId && !item.required && item.priceCents > 0 &&
        ['增值服务', '附属产品包'].includes(item.feeType) && ['fixed', 'per_order', 'per_day'].includes(item.pricingUnit))
      if (!fee) throw createHttpError(409, '该收费项目不可用于交车追加')
      const [snapshot] = quoteCustomerValueFees({ ...context, fees: [fee], measures: { days: getRentalDays(order.pickupTime, order.returnTime) }, selections: [selection] }).items
      if (!snapshot || snapshot.amountCents <= 0 || snapshot.amountCents > 2147483647) throw createHttpError(400, '附加费用金额无效')
      const existing = await tx.rentalAdditionalCharge.findFirst({ where: { orderId: id, status: { not: 'cancelled' }, feeSnapshot: { path: '$.feeId', equals: fee.id },
        OR: [{ status: 'paid' }, { expiresAt: { gt: new Date() } }] }, select: { id: true } })
      if (existing) throw createHttpError(409, '订单已有该附加费用，请查看现有记录')
      return tx.rentalAdditionalCharge.create({ data: {
        orderId: id, amount: snapshot.amountCents, reason: snapshot.name.slice(0, 500), createdById: request.user.sub,
        feeSnapshot: snapshot, expiresAt: new Date(Date.now() + 30 * 60 * 1000)
      }, select: { id: true, status: true, amount: true, expiresAt: true } })
    }))
  })
  app.post('/v1/orders/:id/additional-charges/:chargeId/cancel', { preHandler: [app.authenticate] }, async request => {
    const { id, chargeId } = z.object({ id: z.string().min(1), chargeId: z.string().min(1) }).parse(request.params)
    const scope = mobile ? null : await getAdminDataScope(app, request)
    return success(await app.prisma.$transaction(async tx => {
      const currentScope = scope ?? await getMobileInventoryScope(tx, request.user.sub, request.user.userType, request.user.sessionId, action)
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`
      const order = await tx.order.findFirst({ where: applyAdminOrderDataScope({ id }, currentScope) })
      if (!order) throw createHttpError(404, '租赁订单不存在')
      await tx.$queryRaw`SELECT id FROM \`RentalAdditionalCharge\` WHERE id = ${chargeId} AND orderId = ${id} FOR UPDATE`
      const charge = await tx.rentalAdditionalCharge.findFirst({ where: { id: chargeId, orderId: id } })
      if (!charge) throw createHttpError(404, '附加费用单不存在')
      const snapshot = charge.feeSnapshot
      const isReturnCharge = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && snapshot.stage === 'return'
      const chargingStoreId = isReturnCharge ? order.returnStoreId : order.pickupStoreId
      if (currentScope.type !== 'platform' && currentScope.storeId !== chargingStoreId) throw createHttpError(404, '附加费用单不存在')
      if (specialOfferOrderSnapshot(order.pricingSnapshot).specialOfferReturnSettlement?.additionalChargeId === charge.id) {
        throw createHttpError(409, '特惠还车结算费用不能从此入口撤销')
      }
      if (charge.status === 'cancelled') return { id: charge.id, status: charge.status }
      if (!['pending_confirmation', 'pending_payment'].includes(charge.status)) throw createHttpError(409, '只有未付款的附加费用可以撤销')
      await tx.rentalAdditionalCharge.update({ where: { id: charge.id }, data: { status: 'cancelled' } })
      await tx.orderStatusLog.create({ data: { orderId: id, status: order.status, message: `附加费用 ${charge.id} 已由员工 ${request.user.sub} 撤销` } })
      if (order.status === 'settled_pending_payment') await advanceRentalAfterIncidentTopUp(tx, id)
      return { id: charge.id, status: 'cancelled' }
    }))
  })
}

function registerInventoryDecisionRoute(app: FastifyInstance, mobile: boolean) {
  app.post('/v1/orders/:id/decision', { preHandler: [app.authenticate] }, async (request) => {
    if (!mobile) await ensureAdminActionPermission(app, request, 'orders.decision.review')
    const scope = mobile ? await getMobileInventoryScope(app.prisma, request.user.sub, request.user.userType, request.user.sessionId) : await getAdminDataScope(app, request)
    const { id } = request.params as { id: string }
    const body = orderDecisionSchema.parse(request.body)


    const order = await app.prisma.order.findFirst({
      where: applyAdminOrderDataScope({
        OR: [{ id }, { orderNo: id }]
      }, scope)
    })

    if (!order || (scope.type !== 'platform' && scope.storeId !== order.pickupStoreId)) {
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
      if (mobile) {
        const currentScope = await getMobileInventoryScope(tx, request.user.sub, request.user.userType, request.user.sessionId)
        if (currentScope.storeId !== order.pickupStoreId) throw createHttpError(404, '订单不存在')
      }
      if (scope.type !== 'platform' && scope.storeId !== order.pickupStoreId) {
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
}

export function registerOpsVehicleChangeRoutes(app: FastifyInstance) {
  registerVehicleChangeRoutes(app, true)
}

function registerVehicleChangeRoutes(app: FastifyInstance, mobile: boolean) {
  if (mobile) {
    app.get('/v1/orders/:id/fulfillment-vehicle/candidates', { preHandler: [app.authenticate] }, async request => {
      const scope = await getMobileInventoryScope(app.prisma, request.user.sub, request.user.userType, request.user.sessionId)
      const { id } = request.params as { id: string }
      const order = await app.prisma.order.findFirst({ where: { id, pickupStoreId: scope.storeId!, status: { in: ['paid', 'ready', 'in_use'] } } })
      if (!order) throw createHttpError(404, '订单不存在或当前不能换车')
      const vehicles = await app.prisma.vehicle.findMany({
        where: { ...hostingAllowsNewRental, id: { not: order.vehicleId }, storeId: order.pickupStoreId, status: 'available', businessForms: { array_contains: ['rental'] } },
        select: { id: true, name: true, licensePlate: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }]
      })
      return success(vehicles)
    })
  }

  app.put('/v1/orders/:id/in-use-vehicle', { preHandler: [app.authenticate] }, async request => {
    if (!mobile) await ensureAdminActionPermission(app, request, 'orders.decision.review')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const input = z.object({ vehicleId: z.string().min(1), previousVehicleId: z.string().min(1), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const scope = mobile ? await getMobileInventoryScope(app.prisma, request.user.sub, request.user.userType, request.user.sessionId) : await getAdminDataScope(app, request)
    const result = await app.prisma.$transaction(async tx => {
      const [locked] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM \`Order\` WHERE id = ${id} OR orderNo = ${id} ORDER BY (id = ${id}) DESC LIMIT 1 FOR UPDATE`
      const order = locked && await tx.order.findFirst({ where: applyAdminOrderDataScope({ id: locked.id }, scope) })
      if (!order || (scope.type !== 'platform' && scope.storeId !== order.pickupStoreId)) throw createHttpError(404, '订单不存在')
      return replaceInUseVehicle(tx, order, input, request.user.sub)
    }, { isolationLevel:'ReadCommitted' })
    return success(result)
  })

  function vehicleChangeAmounts(order: { actualAmount: number }, quote: Awaited<ReturnType<typeof priceRentalVehicleChange>>) {
    return {
      vehicleId: quote.rental.vehicleId,
      quoteVersion: quote.quoteVersion,
      oldAmount: centsToYuan(order.actualAmount),
      newAmount: centsToYuan(quote.actualAmount),
      topUpAmount: centsToYuan(quote.topUpAmount),
      refundAmount: centsToYuan(quote.refundAmount),
      originalRentalAmount: centsToYuan(quote.snapshot.rentalFeeCents as number),
      newRentalAmount: centsToYuan(quote.rental.rentalFeeCents),
      unchangedFeesAmount: centsToYuan(quote.otherFeesCents),
      couponDiscount: centsToYuan(quote.couponDiscountCents)
    }
  }

  async function assertVehicleChangeAllowed(tx: Prisma.TransactionClient, order: Prisma.OrderGetPayload<object>, vehicleId: string) {
    if (isSpecialOfferOrder(order)) throw createHttpError(409, '特惠订单不能更换指定车辆')
    if (order.cancellationRequestStatus === 'pending') throw createHttpError(409, '取消申请待审核，暂不能更换交付车辆')
    if (!['paid', 'ready'].includes(order.status) || order.inventoryDecisionStatus === 'rejected') {
      throw createHttpError(409, '只有已付款待取车订单可以更换交付车辆')
    }
    const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId } })
    if (!vehicle) throw createHttpError(404, '执行车辆不存在')
    if (vehicle.id === order.vehicleId) throw createHttpError(409, '请选择其他交付车辆')
    if (vehicle.storeId !== order.pickupStoreId) throw createHttpError(409, '执行车辆必须属于订单取车门店')
    if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) throw createHttpError(409, '执行车辆未启用租赁业务形态')
    if (vehicle.status !== 'available') throw createHttpError(409, '执行车辆当前不可用，不能用于该订单')
    const inventory = await checkRentalInventory(tx, {
      vehicleId, pickupStoreId: order.pickupStoreId, returnStoreId: order.returnStoreId,
      pickupTime: order.pickupTime, returnTime: order.returnTime
    })
    if (!inventory.available) throw createHttpError(409, inventory.reason === 'locked' ? '执行车辆在订单时间内已有占用' : inventory.message)
    const acceptance = await tx.vehicleAcceptance.findFirst({ where: { task: { orderId: order.id, taskType: 'pickup' } }, select: { id: true } })
    if (acceptance) throw createHttpError(409, '订单已录入交车验收资料，请先处理验收记录')
    return vehicle
  }

  app.post('/v1/orders/:id/fulfillment-vehicle/quote', { preHandler: [app.authenticate] }, async (request) => {
    if (!mobile) await ensureAdminActionPermission(app, request, 'orders.decision.review')
    const { id } = request.params as { id: string }
    const { vehicleId } = orderFulfillmentVehicleSchema.pick({ vehicleId: true }).parse(request.body)
    const scope = mobile ? await getMobileInventoryScope(app.prisma, request.user.sub, request.user.userType, request.user.sessionId) : await getAdminDataScope(app, request)
    const order = await app.prisma.order.findFirst({ where: applyAdminOrderDataScope({ OR: [{ id }, { orderNo: id }] }, scope) })
    if (!order || (scope.type !== 'platform' && scope.storeId !== order.pickupStoreId)) throw createHttpError(404, '订单不存在')
    await assertVehicleChangeAllowed(app.prisma, order, vehicleId)
    if (!await app.prisma.vehicle.findFirst({ where: { id: vehicleId, ...hostingAllowsNewRental }, select: { id: true } })) {
      throw createHttpError(409, '该托管车辆已下架，不接新租赁')
    }
    return success(vehicleChangeAmounts(order, await priceRentalVehicleChange(app.prisma, order, vehicleId)))
  })

  app.put('/v1/orders/:id/fulfillment-vehicle', { preHandler: [app.authenticate] }, async (request) => {
    if (!mobile) await ensureAdminActionPermission(app, request, 'orders.decision.review')
    const { id } = request.params as { id: string }
    const body = orderFulfillmentVehicleSchema.parse(request.body)
    const scope = mobile ? await getMobileInventoryScope(app.prisma, request.user.sub, request.user.userType, request.user.sessionId) : await getAdminDataScope(app, request)

    const vehicleChange = await app.prisma.$transaction(async (tx) => {
      const [lockedOrder] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM \`Order\` WHERE id = ${id} OR orderNo = ${id} ORDER BY (id = ${id}) DESC LIMIT 1 FOR UPDATE`
      const order = lockedOrder && await tx.order.findFirst({ where: applyAdminOrderDataScope({ id: lockedOrder.id }, scope), include: { vehicle: true } })

      if (!order || (scope.type !== 'platform' && scope.storeId !== order.pickupStoreId)) {
        throw createHttpError(404, '订单不存在')
      }

      if (mobile && (await getMobileInventoryScope(tx, request.user.sub, request.user.userType, request.user.sessionId)).storeId !== order.pickupStoreId) throw createHttpError(404, '订单不存在')

      await tx.$queryRaw`SELECT id FROM \`Vehicle\` WHERE id IN (${order.vehicleId}, ${body.vehicleId}) ORDER BY id FOR UPDATE`
      await requireListedHostingForRental(tx, body.vehicleId)
      const vehicle = await assertVehicleChangeAllowed(tx, order, body.vehicleId)
      if (!body.quoteVersion) throw createHttpError(409, '请先预览换车差价')
      if (await tx.payment.count({ where: { orderId: order.id, status: 'pending' } })) throw createHttpError(409, '订单付款仍待确认，暂不能换车')
      const quote = await priceRentalVehicleChange(tx, order, vehicle.id)
      if (body.quoteVersion !== quote.quoteVersion) throw createHttpError(409, '换车报价已变化，请重新计算差价')

      const contracts = await tx.electronicContract.findMany({ where: { businessType: 'rental', businessId: order.id },
        orderBy: [{ createdAt: 'desc' }, { version: 'desc' }], select: { id: true, status: true } })
      if (contracts[0]?.status === 'refused' || contracts.some(contract => ['sending', 'uncertain', 'pending'].includes(contract.status))) {
        throw createHttpError(409, '原租赁合同仍有签署或拒签事项待处理，请先核对合同状态')
      }
      for (const contract of contracts) {
        if (!['draft', 'signed', 'preserved'].includes(contract.status)) continue
        const result = await tx.electronicContract.updateMany({ where: { id: contract.id, status: contract.status }, data: { status: 'superseded' } })
        if (!result.count) throw createHttpError(409, '租赁合同状态已变化，请核对后重试换车')
        await tx.electronicContractEvent.create({ data: { contractId: contract.id, eventKey: `vehicle_swap:${order.pricingVersion + 1}:${contract.id}`,
          kind: `vehicle_swap_superseded:${contract.status}`, processed: true } })
      }

      const dueAt = order.pickupTime
      const previousVehicleId = order.vehicleId

      if (previousVehicleId !== vehicle.id) {
        // Parking entry takes the same lock. Use current reads even under repeatable read.
        const [service] = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM HandoffServiceOrder WHERE platformOrderId = ${order.id} AND source = 'platform' FOR UPDATE`
        if (service) {
          const parked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM HandoffParkingInterval WHERE serviceOrderId = ${service.id} AND openPlate IS NOT NULL FOR UPDATE`
          if (parked.length) throw createHttpError(409, '原车辆仍在场，请先办理停车出场再换车')
          const started = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM HandoffServiceLine WHERE serviceOrderId = ${service.id} AND status NOT IN ('scheduled','pending','cancelled') FOR UPDATE`
          if (started.length) throw createHttpError(409, '原车辆已有执行记录，请先处理取还车服务单')
          await tx.handoffServiceOrder.update({ where: { id: service.id },
            data: { vehiclePlate: vehicle.licensePlate ?? '', version: { increment: 1 } } })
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
          vehicleId: vehicle.id,
          ...await rebindChangedRentalCommission(tx, order, vehicle.id, quote.rental.rentalFeeCents),
          totalAmount: quote.totalAmount,
          actualAmount: quote.actualAmount,
          pricingVersion: { increment: 1 },
          pricingSnapshot: { ...quote.snapshot, ...quote.rental, couponDiscountCents: quote.couponDiscountCents,
            deliveryVehicleChange: { vehicleId: vehicle.id, previousVehicleId, pricingVersion: order.pricingVersion + 1, quoteVersion: quote.quoteVersion } }
        }
      })

      let remainingRefund = quote.refundAmount
      if (order.commissionPlanId && order.commissionPlanId !== updatedOrder.commissionPlanId) {
        await tx.adminAuditLog.create({ data: {
          module: 'commission', action: 'commission.plan.order_reassigned', actorId: request.user.sub,
          targetType: 'commission_plan', targetId: order.commissionPlanId,
          metadata: { orderId: order.id, previousVersion: order.commissionPlanVersion, replacementPlanId: updatedOrder.commissionPlanId }
        } })
      }
      for (const payment of quote.payments) {
        if (!remainingRefund) break
        const refunded = quote.refunds.reduce((sum, refund) => sum + (refund.paymentId === payment.id ? refund.amount : 0), 0)
        const amount = Math.min(remainingRefund, Math.max(0, payment.amount - refunded))
        if (!amount) continue
        await tx.paymentRefund.create({ data: {
          refundNo: `RF${Date.now()}${refundNoAlphabet()}`, paymentId: payment.id, paymentNo: payment.paymentNo,
          orderId: order.id, orderNo: order.orderNo, accountId: order.accountId, amount, status: 'pending',
          reason: `换车差额退款：${body.reason ?? '更换交付车辆'}`
        } })
        remainingRefund -= amount
      }
      if (remainingRefund) throw createHttpError(409, '原支付记录的可退金额不足，换车未保存')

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
            reason: body.reason ?? '订单已确认后更换交付车辆'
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
            reason: body.reason ?? '订单已确认后更换交付车辆',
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

      const pickupTaskResult = order.status === 'ready' ? await createOrReusePickupTaskForOrder(tx, {
        orderId: order.id,
        pickupTime: dueAt,
        operatorId: request.user.sub,
        note: '订单更换交付车辆后衔接取车交付记录'
      }) : null

      const pickupTask = pickupTaskResult?.task

      if (pickupTask) await tx.fulfillmentTaskLog.create({
        data: {
          taskId: pickupTask.id,
          action: 'vehicle_changed',
          status: pickupTask.status,
          note: body.reason ?? '订单已更换交付车辆',
          operatorId: request.user.sub,
          operatorSource: 'admin_console',
          metadata: {
            orderNo: order.orderNo,
            vehicleId: vehicle.id
          } satisfies Prisma.InputJsonObject
        }
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: updatedOrder.status,
          message: `订单已更换交付车辆 ${order.vehicle.licensePlate ?? order.vehicle.name} → ${vehicle.licensePlate ?? vehicle.name}，应付 ¥${centsToYuan(order.actualAmount)} → ¥${centsToYuan(updatedOrder.actualAmount)}`
        }
      })

      return {
        order,
        updatedOrder,
        vehicle,
        pickupTask,
        pickupTaskCreated: pickupTaskResult?.created ?? false,
        amounts: vehicleChangeAmounts(order, quote),
        dueAt
      }
    }, { isolationLevel: 'ReadCommitted' })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.fulfillment.vehicle_change',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'order',
      targetId: vehicleChange.updatedOrder.id,
      reason: body.reason ?? null,
      before: {
        orderNo: vehicleChange.order.orderNo,
        status: vehicleChange.order.status,
        vehicleId: vehicleChange.order.vehicleId,
        licensePlate: vehicleChange.order.vehicle.licensePlate,
        actualAmount: vehicleChange.amounts.oldAmount
      },
      after: {
        orderNo: vehicleChange.updatedOrder.orderNo,
        status: vehicleChange.updatedOrder.status,
        vehicleId: vehicleChange.vehicle.id,
        vehicleName: vehicleChange.vehicle.name,
        fulfillmentTaskId: vehicleChange.pickupTask?.id ?? null,
        licensePlate: vehicleChange.vehicle.licensePlate,
        actualAmount: vehicleChange.amounts.newAmount,
        fulfillmentTaskCreated: vehicleChange.pickupTaskCreated
      }
    })

    return success({
      id: vehicleChange.updatedOrder.id,
      orderNo: vehicleChange.updatedOrder.orderNo,
      status: vehicleChange.updatedOrder.status,
      ...vehicleChange.amounts,
      vehicleName: vehicleChange.vehicle.name,
      licensePlate: vehicleChange.vehicle.licensePlate,
      fulfillmentTaskId: vehicleChange.pickupTask?.id ?? null,
      fulfillmentTaskNo: vehicleChange.pickupTask?.taskNo ?? null,
      fulfillmentTaskCreated: vehicleChange.pickupTaskCreated,
      dueAt: vehicleChange.dueAt.toISOString()
    })
  })
}
