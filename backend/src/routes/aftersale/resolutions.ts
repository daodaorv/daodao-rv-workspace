import { customAlphabet } from "nanoid";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { acquireTransactionLock } from '../../lib/transaction-lock.js'
import { createFinancialPosting, findFinancialPostingByChannel } from "../../services/financial-posting-service.js";
import { getNextRetryAt, upsertChannelCallbackJob } from "../../services/channel-callback-job-service.js";
import { verifyChannelCallbackPayload } from "../../services/channel-callback-service.js";
import { createWalletTransaction } from "../../services/wallet-service.js";
import { createNotificationMessage } from '../../services/notification-service.js'
import { createRentalIncidentCorrection } from '../../services/rental-incident-correction.js'
import { resolveRolePermissions } from '../../services/system-role-service.js'
import { refreshRentalIncidentCorrectionRefund, reviewUnifiedBusinessRefund } from '../../services/unified-business-payment-service.js'
import { buildPagination, centsToYuan, createHttpError, ensureAdminStoreScope, ensurePcAdminUser, getAdminDataScope, toIsoString } from ".././admin-helpers.js";
import { createAdminAuditLog } from ".././admin-system.js";
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { productionChannelCallbackFields, normalizeJsonArray, toOrderSummary, toVehicleSummary, toStoreSummary, buildLatestChannelCallbackMap, findIncidentOrThrow, yuanToCents, normalizeStringArray, toProductionCallbackPayload, createRouteError, bindAftersalePrivateAssets } from './shared.js'

const resolutionNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const CLOSED_RESOLUTION_STATUSES = ['settled', 'cancelled'] as const
const MUTABLE_RESOLUTION_STATUSES = new Set(['draft', 'confirmed'])

const CLOSED_GUARANTEE_LEDGER_STATUSES = ['released', 'deducted', 'cancelled'] as const

const listIncidentResolutionsQuerySchema = z.object({
  incidentId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  responsibility: z.string().trim().optional(),
  claimStatus: z.string().trim().optional(),
  orderId: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createIncidentResolutionSchema = z.object({
  responsibility: z.enum(['customer', 'platform', 'vehicle_owner', 'third_party', 'shared', 'unknown']),
  claimStatus: z.enum(['not_required', 'pending', 'submitted', 'approved', 'rejected', 'settled']).default('not_required'),
  claimAmount: z.coerce.number().min(0).default(0),
  approvedClaimAmount: z.coerce.number().min(0).default(0),
  compensationType: z.enum(['none', 'refund', 'coupon', 'wallet_credit', 'offline']).default('none'),
  compensationAmount: z.coerce.number().min(0).default(0),
  deductGuaranteeAmount: z.coerce.number().min(0).default(0),
  resolution: z.string().trim().min(1).max(1000),
  negotiationSummary: z.string().trim().max(1000).optional(),
  assetIds: z.array(z.string().trim()).default([]),
  status: z.enum(['draft', 'confirmed']).default('draft')
})

async function resolutionPickupStore(app: FastifyInstance, request: FastifyRequest, mobile: boolean) {
  if (!mobile) {
    ensurePcAdminUser(request)
    const scope = await getAdminDataScope(app, request)
    return scope.type === 'platform' ? undefined : scope.storeId ?? '__none__'
  }
  if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '当前账号没有异常金额确认权限')
  const actor = await app.prisma.account.findFirst({
    where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' },
    select: { adminStoreId: true, roles: true }
  })
  if (!actor?.adminStoreId || !(await resolveRolePermissions(app.prisma, actor.roles)).includes('orders.aftersale.resolutions.manage')) {
    throw createHttpError(403, '当前账号没有异常金额确认权限')
  }
  return actor.adminStoreId
}

function assertResolutionPickupStore(scope: string | undefined, pickupStoreId: string | undefined) {
  if (scope !== undefined && scope !== pickupStoreId) throw createHttpError(404, '未找到异常结算记录')
}

const updateIncidentResolutionStatusSchema = z.object({
  status: z.enum(['confirmed', 'settled', 'cancelled']),
  deductGuaranteeAmount: z.number().min(0).optional(),
  remark: z.string().trim().max(300).optional()
}).refine(value => value.deductGuaranteeAmount === undefined || (value.status === 'settled' && Boolean(value.remark)), {
  path: ['remark'], message: '调整拟扣保证金须填写原因并确认执行'
})

const createCorrectionSchema = z.object({
  amountCents: z.number().int().positive().max(2147483647),
  reason: z.string().trim().min(1).max(500),
  idempotencyKey: z.string().trim().min(1).max(191)
}).strict()

const correctionQuerySchema = listIncidentResolutionsQuerySchema.pick({ page: true, pageSize: true })
const correctionRefundReviewSchema = z.object({ action: z.enum(['approve', 'reject']), remark: z.string().trim().max(300).optional() }).strict().refine(
  value => value.action !== 'reject' || Boolean(value.remark), { path: ['remark'], message: '拒绝更正退款须填写原因' }
)

function toCorrectionPayload(correction: Prisma.RentalIncidentCorrectionGetPayload<{ include: { lines: { include: { refund: true } } } }>) {
  return {
    id: correction.id,
    resolutionId: correction.resolutionId,
    amountCents: correction.amount,
    reason: correction.reason,
    createdAt: correction.createdAt.toISOString(),
    lines: correction.lines.map(line => ({
      id: line.id,
      sourceType: line.sourceType,
      method: line.method,
      amountCents: line.amount,
      status: line.refund?.status ?? (line.walletTransactionId ? 'COMPLETED' : 'UNKNOWN')
    }))
  }
}

export function registerAftersaleRentalIncidentCorrectionsRoutes(app: FastifyInstance) {
  const path = '/v1/orders/incidents/resolutions/:id/corrections'
  const ensureCorrectionAccess = async (request: Parameters<typeof getAdminDataScope>[1], id: string, actionCode = 'orders.aftersale.resolutions.manage') => {
    ensurePcAdminUser(request)
    const resolution = await app.prisma.orderIncidentResolutionLedger.findUnique({ where: { id }, select: { order: { select: { pickupStoreId: true } } } })
    if (!resolution) throw createHttpError(404, '异常结算单不存在')
    await ensureAdminStoreScope(app, request, await getAdminDataScope(app, request), {
      actionCode, targetType: 'order_incident_resolution_ledger', targetId: id, storeId: resolution.order.pickupStoreId
    })
  }
  app.get(path, { preHandler: [app.authenticate] }, async request => {
    const { id } = request.params as { id: string }
    await ensureCorrectionAccess(request, id)
    const { page, pageSize } = correctionQuerySchema.parse(request.query)
    const where = { resolutionId: id }
    const [total, rows] = await Promise.all([
      app.prisma.rentalIncidentCorrection.count({ where }),
      app.prisma.rentalIncidentCorrection.findMany({ where, include: { lines: { include: { refund: true }, orderBy: { id: 'asc' } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize })
    ])
    return success({ items: rows.map(toCorrectionPayload), pagination: buildPagination({ page, pageSize, total }) })
  })
  app.post(path, { preHandler: [app.authenticate] }, async request => {
    const { id } = request.params as { id: string }
    await ensureCorrectionAccess(request, id)
    const body = createCorrectionSchema.parse(request.body)
    const result = await createRentalIncidentCorrection(app.prisma, { resolutionId: id, amount: body.amountCents, reason: body.reason, idempotencyKey: body.idempotencyKey, operatorId: request.user.sub })
    return success(toCorrectionPayload(result))
  })
  const findCorrectionRefund = async (request: Parameters<typeof getAdminDataScope>[1]) => {
    const { id, correctionId, lineId } = request.params as { id: string; correctionId: string; lineId: string }
    await ensureCorrectionAccess(request, id, 'finance.refunds.review')
    const line = await app.prisma.rentalIncidentCorrectionLine.findFirst({
      where: { id: lineId, correctionId, correction: { resolutionId: id }, refund: { businessType: 'rental_incident_correction', businessId: correctionId } },
      select: { id: true, refund: { select: { refundNo: true } } }
    })
    if (!line?.refund) throw createHttpError(404, '更正渠道退款单不存在')
    return { lineId: line.id, refundNo: line.refund.refundNo }
  }
  app.patch(`${path}/:correctionId/lines/:lineId/review`, { preHandler: [app.authenticate] }, async request => {
    const body = correctionRefundReviewSchema.parse(request.body)
    const { lineId, refundNo } = await findCorrectionRefund(request)
    const refund = await reviewUnifiedBusinessRefund({ refundNo, expectedBusinessType: 'rental_incident_correction', approved: body.action === 'approve', reviewerId: request.user.sub, remark: body.remark })
    return success({ lineId, status: refund.status })
  })
  app.post(`${path}/:correctionId/lines/:lineId/refresh`, { preHandler: [app.authenticate] }, async request => {
    const { lineId, refundNo } = await findCorrectionRefund(request)
    const refund = await refreshRentalIncidentCorrectionRefund(refundNo)
    return success({ lineId, status: refund.status })
  })
}

const incidentClaimCallbackSchema = z.object({
  channel: z.string().trim().min(1).max(60),
  channelTransactionNo: z.string().trim().min(1).max(120),
  providerClaimNo: z.string().trim().max(120).optional(),
  claimStatus: z.enum(['submitted', 'approved', 'rejected', 'settled']),
  approvedClaimAmount: z.coerce.number().min(0),
  remark: z.string().trim().max(300).optional(),
  callbackPayload: z.record(z.unknown()).optional()
})

const productionIncidentClaimCallbackSchema = incidentClaimCallbackSchema.extend(productionChannelCallbackFields)

const incidentResolutionInclude = {
  incident: true,
  topUps: { select: { id: true }, take: 1 },
  order: {
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  },
  account: {
    select: {
      id: true,
      nickname: true,
      phone: true
    }
  },
  operator: {
    select: {
      id: true,
      nickname: true,
      phone: true
    }
  }
} satisfies Prisma.OrderIncidentResolutionLedgerInclude

type IncidentResolutionWithRelations = Prisma.OrderIncidentResolutionLedgerGetPayload<{
  include: typeof incidentResolutionInclude
}>

function generateResolutionNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `RS${y}${m}${d}${resolutionNoAlphabet()}`
}

function buildIncidentResolutionWhere(query: z.infer<typeof listIncidentResolutionsQuerySchema>) {
  const where: Prisma.OrderIncidentResolutionLedgerWhereInput = {}

  if (query.incidentId) {
    where.incidentId = query.incidentId
  }
  if (query.status) {
    where.status = query.status
  }
  if (query.responsibility) {
    where.responsibility = query.responsibility
  }
  if (query.claimStatus) {
    where.claimStatus = query.claimStatus
  }
  if (query.orderId) {
    where.orderId = query.orderId
  }
  if (query.orderNo) {
    where.orderNo = {
      contains: query.orderNo
    }
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

function toIncidentResolutionPayload(resolution: IncidentResolutionWithRelations) {
  return {
    id: resolution.id,
    resolutionNo: resolution.resolutionNo,
    incidentId: resolution.incidentId,
    reportNo: resolution.reportNo,
    orderId: resolution.orderId,
    orderNo: resolution.orderNo,
    accountId: resolution.accountId,
    responsibility: resolution.responsibility,
    claimStatus: resolution.claimStatus,
    claimAmount: centsToYuan(resolution.claimAmount),
    approvedClaimAmount: centsToYuan(resolution.approvedClaimAmount),
    compensationType: resolution.compensationType,
    compensationAmount: centsToYuan(resolution.compensationAmount),
    deductGuaranteeAmount: centsToYuan(resolution.deductGuaranteeAmount),
    resolution: resolution.resolution,
    negotiationSummary: resolution.negotiationSummary ?? '',
    agreementSignedAt: toIsoString(resolution.agreementSignedAt),
    agreementSignedById: resolution.agreementSignedById,
    agreementAssetIds: normalizeJsonArray(resolution.agreementAssetIds),
    agreementDueAt: toIsoString(resolution.agreementDueAt),
    hasIssuedTopUp: resolution.topUps.length > 0,
    assetIds: normalizeJsonArray(resolution.attachments),
    status: resolution.status,
    settledAt: toIsoString(resolution.settledAt),
    operatedAt: toIsoString(resolution.operatedAt),
    operatedById: resolution.operatedById,
    incident: {
      id: resolution.incident.id,
      reportNo: resolution.incident.reportNo,
      reportType: resolution.incident.reportType,
      status: resolution.incident.status
    },
    customer: resolution.account,
    operator: resolution.operator,
    order: toOrderSummary(resolution.order),
    vehicle: toVehicleSummary(resolution.order),
    pickupStore: toStoreSummary(resolution.order.pickupStore),
    returnStore: toStoreSummary(resolution.order.returnStore),
    channelCallback: null,
    createdAt: resolution.createdAt.toISOString(),
    updatedAt: resolution.updatedAt.toISOString()
  }
}

async function findIncidentResolutionOrThrow(app: FastifyInstance, id: string) {
  const resolution = await app.prisma.orderIncidentResolutionLedger.findUnique({
    where: { id },
    include: incidentResolutionInclude
  })

  if (!resolution) {
    throw createHttpError(404, 'incident resolution ledger not found')
  }

  return resolution
}

export function toMobileIncidentResolutionPayload(resolution: Pick<IncidentResolutionWithRelations,
  'id' | 'incidentId' | 'resolutionNo' | 'responsibility' | 'claimAmount' | 'approvedClaimAmount' | 'deductGuaranteeAmount' | 'compensationType' | 'compensationAmount' | 'status' | 'agreementSignedAt' | 'topUps'>) {
  return {
    id: resolution.id,
    incidentId: resolution.incidentId,
    resolutionNo: resolution.resolutionNo,
    responsibility: resolution.responsibility,
    claimAmount: centsToYuan(resolution.claimAmount),
    approvedClaimAmount: centsToYuan(resolution.approvedClaimAmount),
    deductGuaranteeAmount: centsToYuan(resolution.deductGuaranteeAmount),
    hasIssuedTopUp: resolution.topUps.length > 0,
    agreementSignedAt: toIsoString(resolution.agreementSignedAt),
    requiresPcSettlement: resolution.compensationType !== 'none' || resolution.compensationAmount > 0,
    status: resolution.status
  }
}

export function registerAftersaleGetV1OrdersIncidentsResolutionsRoute(app: FastifyInstance) {


  app.get('/v1/orders/incidents/resolutions', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listIncidentResolutionsQuerySchema.parse(request.query)
    const where = buildIncidentResolutionWhere(query)
    const scope = await getAdminDataScope(app, request)
    if (scope.type === 'store') where.order = { pickupStoreId: scope.storeId ?? '__none__' }
    const skip = (query.page - 1) * query.pageSize

    const [total, resolutions] = await Promise.all([
      app.prisma.orderIncidentResolutionLedger.count({ where }),
      app.prisma.orderIncidentResolutionLedger.findMany({
        where,
        include: incidentResolutionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    const callbackMap = await buildLatestChannelCallbackMap(
      app,
      'order_incident_resolution_ledger',
      resolutions.map((resolution) => resolution.id)
    )

    return success({
      resolutions: resolutions.map((resolution) => ({
        ...toIncidentResolutionPayload(resolution),
        channelCallback: callbackMap.get(resolution.id) ?? null
      })),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

async function assertNoExecutedOriginalResolution(tx: Prisma.TransactionClient, incidentId: string, exceptId?: string) {
  const executed = await tx.orderIncidentResolutionLedger.findFirst({
    where: {
      incidentId,
      ...(exceptId ? { id: { not: exceptId } } : {}),
      OR: [{ status: 'settled' }, { settledAt: { not: null } }, { topUps: { some: {} } }]
    },
    select: { id: true }
  })
  if (executed) throw createHttpError(409, '该异常已有已执行的结算单，请通过更正单或退款单处理')
}

export function registerAftersalePostV1OrdersIncidentsByIdResolutionRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/orders/incidents/:id/resolution', { preHandler: [app.authenticate] }, async (request) => {
    const pickupStoreId = await resolutionPickupStore(app, request, mobile)
    const { id } = request.params as { id: string }
    const body = createIncidentResolutionSchema.parse(request.body)
    if (mobile && (body.compensationType !== 'none' || body.compensationAmount > 0 || body.assetIds.length > 0)) {
      throw createHttpError(400, '移动端异常金额确认仅支持责任金额、保证金抵扣和补款')
    }
    const incident = await findIncidentOrThrow(app, id)
    assertResolutionPickupStore(pickupStoreId, incident.order.pickupStoreId)
    const responsibilityCap = body.approvedClaimAmount > 0 ? body.approvedClaimAmount : body.claimAmount
    if (body.deductGuaranteeAmount > responsibilityCap) {
      throw createHttpError(409, '保证金扣除金额超过已确认责任金额上限')
    }

    const created = await app.prisma.$transaction(async tx => {
      // Serialize original-resolution creation and execution on the common order.
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${incident.orderId} FOR UPDATE`
      if (pickupStoreId !== undefined) {
        const order = await tx.order.findUnique({ where: { id: incident.orderId }, select: { pickupStoreId: true } })
        assertResolutionPickupStore(pickupStoreId, order?.pickupStoreId)
      }
      await assertNoExecutedOriginalResolution(tx, incident.id)
      const created = await tx.orderIncidentResolutionLedger.create({
        data: {
        resolutionNo: generateResolutionNo(),
        incidentId: incident.id,
        reportNo: incident.reportNo,
        orderId: incident.orderId,
        orderNo: incident.order.orderNo,
        accountId: incident.order.accountId,
        responsibility: body.responsibility,
        claimStatus: body.claimStatus,
        claimAmount: yuanToCents(body.claimAmount),
        approvedClaimAmount: yuanToCents(body.approvedClaimAmount),
        compensationType: body.compensationType,
        compensationAmount: yuanToCents(body.compensationAmount),
        deductGuaranteeAmount: yuanToCents(body.deductGuaranteeAmount),
        resolution: body.resolution,
        negotiationSummary: body.negotiationSummary ?? null,
        attachments: normalizeStringArray(body.assetIds) ?? [],
        status: body.status,
        operatedAt: new Date(),
        operatedById: request.user.sub,
        agreementDueAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        },
        include: incidentResolutionInclude
      })
      await bindAftersalePrivateAssets(tx, body.assetIds, 'order_incident_resolution', created.id, 'assetIds', 'attachment')
      return created
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.resolution.create',
      actorId: request.user.sub,
      targetType: 'order_incident_resolution_ledger',
      targetId: created.id,
      reason: body.resolution,
      after: toIncidentResolutionPayload(created) as Prisma.InputJsonValue,
      metadata: {
        reportNo: incident.reportNo,
        orderId: incident.orderId,
        orderNo: incident.order.orderNo,
        responsibility: body.responsibility,
        claimStatus: body.claimStatus,
        compensationType: body.compensationType
      } as Prisma.InputJsonValue
    })

    return success(mobile ? toMobileIncidentResolutionPayload(created) : toIncidentResolutionPayload(created))
  })

  app.post('/v1/orders/incidents/resolutions/:id/assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const resolution = await app.prisma.orderIncidentResolutionLedger.findUnique({ where: { id }, select: { id: true } })
    if (!resolution) throw createHttpError(404, 'incident resolution not found')
    return success(await persistMultipartUpload(app, request, `aftersale-resolution-${id}`, {
      mediaOnly: false,
      maxBytes: 20 * 1024 * 1024,
      mediaDescriptor: { domain: 'aftersale', entityId: id, purpose: 'attachment', visibility: 'private' }
    }))
  })
}

export function registerAftersalePatchV1OrdersIncidentsResolutionsByIdStatusRoute(app: FastifyInstance, mobile = false) {


  app.patch('/v1/orders/incidents/resolutions/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    const pickupStoreId = await resolutionPickupStore(app, request, mobile)
    const { id } = request.params as { id: string }
    const body = updateIncidentResolutionStatusSchema.parse(request.body)
    const existing = await findIncidentResolutionOrThrow(app, id)
    assertResolutionPickupStore(pickupStoreId, existing.order.pickupStoreId)

    if (CLOSED_RESOLUTION_STATUSES.includes(existing.status as typeof CLOSED_RESOLUTION_STATUSES[number])) {
      throw createHttpError(409, 'incident resolution ledger is closed')
    }
    if (!MUTABLE_RESOLUTION_STATUSES.has(existing.status)) {
      throw createHttpError(409, '异常结算状态待核查，无法变更')
    }
    if (existing.status === body.status) {
      throw createHttpError(409, 'incident resolution status is unchanged')
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${existing.orderId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM \`OrderIncidentResolutionLedger\` WHERE id = ${id} FOR UPDATE`
      const locked = await tx.orderIncidentResolutionLedger.findUnique({
        where: { id },
        include: incidentResolutionInclude
      })
      if (!locked) {
        throw createHttpError(404, 'incident resolution ledger not found')
      }
      assertResolutionPickupStore(pickupStoreId, locked.order.pickupStoreId)
      if (mobile && (locked.compensationType !== 'none' || locked.compensationAmount > 0)) {
        throw createHttpError(403, '包含赔付的异常结算请在电脑端办理')
      }
      if (CLOSED_RESOLUTION_STATUSES.includes(locked.status as typeof CLOSED_RESOLUTION_STATUSES[number])) {
        throw createHttpError(409, 'incident resolution ledger is closed')
      }
      if (!MUTABLE_RESOLUTION_STATUSES.has(locked.status)) {
        throw createHttpError(409, '异常结算状态待核查，无法变更')
      }
      if (locked.status === body.status) {
        throw createHttpError(409, 'incident resolution status is unchanged')
      }
      const issuedTopUp = await tx.orderIncidentTopUp.findFirst({
        where: { resolutionId: id },
        select: { id: true }
      })
      if (issuedTopUp) throw createHttpError(409, '异常结算已执行，请在补款单处理后查看结算结果')

      const deductGuaranteeAmount = body.deductGuaranteeAmount === undefined ? locked.deductGuaranteeAmount : yuanToCents(body.deductGuaranteeAmount)
      if (body.status === 'settled') {
        await assertNoExecutedOriginalResolution(tx, locked.incidentId, locked.id)
        const responsibilityCap = locked.approvedClaimAmount > 0 ? locked.approvedClaimAmount : locked.claimAmount
        if (deductGuaranteeAmount > responsibilityCap) {
          throw createHttpError(409, '保证金扣除金额超过已确认责任金额上限')
        }
        let currentBalance: number | null = null

        if (locked.compensationType === 'wallet_credit' && locked.compensationAmount > 0) {
          const account = await tx.account.update({
            where: { id: locked.accountId },
            data: { balance: { increment: locked.compensationAmount } },
            select: { balance: true }
          })
          currentBalance = account.balance
          const transaction = await createWalletTransaction(tx, {
            accountId: locked.accountId,
            type: 'INCOME',
            source: 'INCIDENT_COMPENSATION',
            status: 'success',
            amount: locked.compensationAmount,
            balanceAfter: currentBalance,
            description: `租赁异常赔付 ${locked.resolutionNo}`,
            relatedType: 'order_incident_resolution_ledger',
            relatedId: locked.id
          })
          await createFinancialPosting(tx, {
            postingType: 'incident_wallet_compensation',
            direction: 'outbound',
            amount: locked.compensationAmount,
            accountId: locked.accountId,
            orderId: locked.orderId,
            orderNo: locked.orderNo,
            relatedType: 'order_incident_resolution_ledger',
            relatedId: locked.id,
            channel: 'wallet',
            channelTransactionNo: transaction.id,
            idempotencyKey: `order_incident_resolution_ledger:${locked.id}:wallet_compensation`,
            description: `Incident compensation ${locked.resolutionNo}`,
            metadata: {
              resolutionNo: locked.resolutionNo,
              walletTransactionId: transaction.id
            } as Prisma.InputJsonValue
          })
        }

        if (deductGuaranteeAmount > 0) {
          const guarantees = await tx.orderGuaranteeLedger.findMany({
            where: {
              orderId: locked.orderId, accountId: locked.accountId, frozenAmount: { gt: 0 },
              guaranteeType: { in: ['rental_deposit', 'violation_deposit'] },
              status: { notIn: [...CLOSED_GUARANTEE_LEDGER_STATUSES] }
            },
            orderBy: [{ guaranteeType: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
          })
          let topUpAmount = deductGuaranteeAmount
          for (const guarantee of guarantees) {
            if (topUpAmount === 0) break
            const deductionAmount = Math.min(guarantee.frozenAmount, topUpAmount)
            const nextFrozenAmount = guarantee.frozenAmount - deductionAmount
            await tx.orderGuaranteeLedger.update({
              where: { id: guarantee.id },
              data: {
                status: nextFrozenAmount > 0 ? 'partially_deducted' : 'deducted',
                frozenAmount: nextFrozenAmount,
                deductedAmount: guarantee.deductedAmount + deductionAmount,
                operationRemark: body.remark ?? null,
                operatedAt: new Date(),
                operatedById: request.user.sub
              }
            })
            await createFinancialPosting(tx, {
              postingType: 'guarantee_deduct',
              direction: 'outbound',
              amount: deductionAmount,
              accountId: locked.accountId,
              orderId: locked.orderId,
              orderNo: locked.orderNo,
              relatedType: 'order_guarantee_ledger',
              relatedId: guarantee.id,
              channel: 'guarantee_ledger',
              idempotencyKey: `order_incident_resolution_ledger:${locked.id}:guarantee_deduct:${guarantee.id}`,
              description: `Incident guarantee deduction ${locked.resolutionNo}`,
              metadata: {
                resolutionNo: locked.resolutionNo,
                guaranteeNo: guarantee.guaranteeNo,
                guaranteeLedgerId: guarantee.id
              } as Prisma.InputJsonValue
            })
            topUpAmount -= deductionAmount
          }
          if (topUpAmount > 0) {
            const existingTopUp = await tx.orderIncidentTopUp.findFirst({ where: { resolutionId: locked.id, status: { in: ['pending', 'paid'] } } })
            if (!existingTopUp) {
              await tx.orderIncidentTopUp.create({ data: { topUpNo: `TU${Date.now()}${customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)()}`, orderId: locked.orderId, resolutionId: locked.id, orderNo: locked.orderNo, accountId: locked.accountId, amount: topUpAmount, reason: `异常结算保证金不足，需补款 ${centsToYuan(topUpAmount)} 元`, evidence: [], status: 'pending', expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } })
            }
          }
        }
      }

      const pendingTopUps = await tx.orderIncidentTopUp.count({ where: { resolutionId: id, status: 'pending' } })
      if (pendingTopUps > 0) {
        await tx.order.update({ where: { id: locked.orderId }, data: { status: 'settled_pending_payment' } })
        await tx.orderStatusLog.create({ data: { orderId: locked.orderId, status: 'settled_pending_payment', message: `异常结算 ${locked.resolutionNo} 已扣除可用保证金，待补款 ${pendingTopUps} 笔` } })
      }
      if (body.status === 'settled') {
        await createNotificationMessage(tx, {
          recipientAccountId: locked.accountId,
          type: 'rental_incident_settlement',
          title: pendingTopUps > 0 ? '异常结算待补款' : '异常结算已完成',
          content: pendingTopUps > 0
            ? `订单 ${locked.orderNo} 的异常结算已确认，请前往订单详情查看并支付补款。`
            : `订单 ${locked.orderNo} 的异常结算已完成，请前往订单详情查看。`,
          metadata: { orderId: locked.orderId, resolutionId: locked.id }
        })
      }
      return tx.orderIncidentResolutionLedger.update({
        where: { id },
        data: {
          deductGuaranteeAmount,
          status: body.status === 'settled' && pendingTopUps > 0 ? 'confirmed' : body.status,
          settledAt: body.status === 'settled' && pendingTopUps === 0 ? new Date() : locked.settledAt,
          operatedAt: new Date(),
          operatedById: request.user.sub
        },
        include: incidentResolutionInclude
      })
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.resolution.status.update',
      actorId: request.user.sub,
      targetType: 'order_incident_resolution_ledger',
      targetId: id,
      reason: body.remark,
      before: {
        status: existing.status,
        deductGuaranteeAmount: existing.deductGuaranteeAmount
      } as Prisma.InputJsonValue,
      after: {
        status: updated.status,
        deductGuaranteeAmount: updated.deductGuaranteeAmount
      } as Prisma.InputJsonValue,
      metadata: {
        reportNo: existing.reportNo,
        orderId: existing.orderId,
        orderNo: existing.orderNo
      } as Prisma.InputJsonValue
    })

    return success({
      ...(mobile ? toMobileIncidentResolutionPayload(updated) : toIncidentResolutionPayload(updated)),
      remark: body.remark ?? null
    })
  })
}

export function registerAftersalePostV1OrdersIncidentsResolutionsByIdClaimCallbackRoute(app: FastifyInstance) {


  app.post('/v1/orders/incidents/resolutions/:id/claim-callback', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = incidentClaimCallbackSchema.parse(request.body)
    const amount = yuanToCents(body.approvedClaimAmount)

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`OrderIncidentResolutionLedger\` WHERE id = ${id} FOR UPDATE`
      const existing = await tx.orderIncidentResolutionLedger.findUnique({
        where: { id },
        include: incidentResolutionInclude
      })
      if (!existing) {
        throw createHttpError(404, 'incident resolution ledger not found')
      }
      if (!MUTABLE_RESOLUTION_STATUSES.has(existing.status) || existing.claimStatus === 'not_required' || existing.claimAmount <= 0) {
        throw createHttpError(409, '当前异常结算单不允许人工登记理赔回调')
      }
      if (amount > existing.claimAmount) {
        throw createHttpError(409, 'approved claim amount cannot exceed claim amount')
      }
      const duplicate = await findFinancialPostingByChannel(tx, {
        postingType: 'insurance_claim',
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo
      })
      if (duplicate) {
        throw createHttpError(409, 'insurance claim callback already posted')
      }

      const result = await tx.orderIncidentResolutionLedger.update({
        where: { id },
        data: {
          claimStatus: body.claimStatus,
          approvedClaimAmount: amount,
          settledAt: body.claimStatus === 'settled' ? new Date() : existing.settledAt,
          operatedAt: new Date(),
          operatedById: request.user.sub
        },
        include: incidentResolutionInclude
      })

      if (amount > 0 && ['approved', 'settled'].includes(body.claimStatus)) {
        await createFinancialPosting(tx, {
          postingType: 'insurance_claim',
          direction: 'inbound',
          amount,
          accountId: existing.accountId,
          orderId: existing.orderId,
          orderNo: existing.orderNo,
          relatedType: 'order_incident_resolution_ledger',
          relatedId: existing.id,
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo,
          idempotencyKey: `insurance_claim:${body.channel}:${body.channelTransactionNo}`,
          description: `Insurance claim ${existing.resolutionNo} callback`,
          callbackPayload: body.callbackPayload as Prisma.InputJsonValue | undefined,
          metadata: {
            resolutionNo: existing.resolutionNo,
            providerClaimNo: body.providerClaimNo ?? null,
            claimStatus: body.claimStatus
          } as Prisma.InputJsonValue
        })
      }

      return result
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.resolution.claim_callback',
      actorId: request.user.sub,
      targetType: 'order_incident_resolution_ledger',
      targetId: id,
      reason: body.remark,
      after: {
        claimStatus: updated.claimStatus,
        approvedClaimAmount: centsToYuan(updated.approvedClaimAmount)
      } as Prisma.InputJsonValue,
      metadata: {
        reportNo: updated.reportNo,
        orderNo: updated.orderNo,
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo,
        providerClaimNo: body.providerClaimNo ?? null
      } as Prisma.InputJsonValue
    })

    return success({
      ...toIncidentResolutionPayload(updated),
      remark: body.remark ?? null
    })
  })
}

export function registerAftersalePostV1OrdersIncidentsResolutionsByIdProductionClaimCallbackRoute(app: FastifyInstance) {


  app.post('/v1/orders/incidents/resolutions/:id/production-claim-callback', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = productionIncidentClaimCallbackSchema.parse(request.body)
    const idempotencyKey = `insurance_claim:${body.channel}:${body.channelTransactionNo}`
    const requestPayload = toProductionCallbackPayload(body)
    const verification = verifyChannelCallbackPayload(body)

    if (!verification.verified) {
      await app.prisma.$transaction(async (tx) => {
        await acquireTransactionLock(tx, idempotencyKey)
        const existingJob = await tx.channelCallbackJob.findUnique({ where: { idempotencyKey } })
        if (existingJob?.signatureStatus === 'verified') return
        await upsertChannelCallbackJob(tx, {
          businessType: 'insurance_claim',
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo,
          signatureStatus: verification.signatureStatus,
          processingStatus: 'failed',
          relatedType: 'order_incident_resolution_ledger',
          relatedId: id,
          idempotencyKey,
          requestPayload,
          errorMessage: verification.errorMessage ?? '理赔回调验签失败'
        })
      })
      throw createRouteError(401, '理赔回调验签失败')
    }

    const processed = await app.prisma.$transaction(async (tx) => {
      await acquireTransactionLock(tx, idempotencyKey)
      const existingJob = await tx.channelCallbackJob.findUnique({
        where: { idempotencyKey }
      })
      if (existingJob?.signatureStatus === 'verified' && existingJob.relatedId !== id) {
        throw createRouteError(409, '理赔回调流水与原处置单不一致')
      }
      if (existingJob?.processingStatus === 'processed') {
        const resolution = await tx.orderIncidentResolutionLedger.findUnique({
          where: { id },
          include: incidentResolutionInclude
        })
        if (!resolution) {
          throw createRouteError(404, 'incident resolution ledger not found')
        }
        return {
          resolution,
          job: existingJob,
          idempotentReplay: true
        }
      }

      try {
        const amount = yuanToCents(body.approvedClaimAmount)
        const existing = await tx.orderIncidentResolutionLedger.findUnique({
          where: { id },
          include: incidentResolutionInclude
        })
        if (!existing) {
          throw createHttpError(404, 'incident resolution ledger not found')
        }
        if (amount > existing.claimAmount) {
          throw createHttpError(409, 'approved claim amount cannot exceed claim amount')
        }

        const duplicate = await findFinancialPostingByChannel(tx, {
          postingType: 'insurance_claim',
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo
        })
        if (duplicate) {
          throw createHttpError(409, 'insurance claim callback already posted')
        }

        const resolution = await tx.orderIncidentResolutionLedger.update({
          where: { id },
          data: {
            claimStatus: body.claimStatus,
            approvedClaimAmount: amount,
            settledAt: body.claimStatus === 'settled' ? new Date() : existing.settledAt,
            operatedAt: new Date(),
            operatedById: request.user.sub
          },
          include: incidentResolutionInclude
        })

        if (amount > 0 && ['approved', 'settled'].includes(body.claimStatus)) {
          await createFinancialPosting(tx, {
            postingType: 'insurance_claim',
            direction: 'inbound',
            amount,
            accountId: existing.accountId,
            orderId: existing.orderId,
            orderNo: existing.orderNo,
            relatedType: 'order_incident_resolution_ledger',
            relatedId: existing.id,
            channel: body.channel,
            channelTransactionNo: body.channelTransactionNo,
            idempotencyKey,
            description: `Insurance claim ${existing.resolutionNo} production callback`,
            callbackPayload: requestPayload,
            metadata: {
              resolutionNo: existing.resolutionNo,
              providerClaimNo: body.providerClaimNo ?? null,
              claimStatus: body.claimStatus
            } as Prisma.InputJsonValue
          })
        }

        const job = await upsertChannelCallbackJob(tx, {
          businessType: 'insurance_claim',
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo,
          signatureStatus: 'verified',
          processingStatus: 'processed',
          relatedType: 'order_incident_resolution_ledger',
          relatedId: id,
          idempotencyKey,
          requestPayload,
          responsePayload: {
            resolutionId: resolution.id,
            claimStatus: resolution.claimStatus
          } as Prisma.InputJsonValue,
          processedAt: new Date()
        })
        await createAdminAuditLog({ prisma: tx }, {
          module: 'orders',
          action: 'orders.incident.resolution.production_claim_callback',
          actorId: request.user.sub,
          targetType: 'order_incident_resolution_ledger',
          targetId: id,
          reason: body.remark,
          after: {
            claimStatus: resolution.claimStatus,
            approvedClaimAmount: centsToYuan(resolution.approvedClaimAmount)
          },
          metadata: {
            channel: body.channel,
            channelTransactionNo: body.channelTransactionNo,
            channelCallbackJobId: job.id,
            idempotentReplay: false
          }
        })
        return { resolution, job, idempotentReplay: false }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'process insurance claim callback failed'
        await upsertChannelCallbackJob(tx, {
          businessType: 'insurance_claim',
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo,
          signatureStatus: 'verified',
          processingStatus: 'retry_scheduled',
          relatedType: 'order_incident_resolution_ledger',
          relatedId: id,
          idempotencyKey,
          requestPayload,
          errorMessage: message,
          retryCount: 1,
          nextRetryAt: getNextRetryAt(1)
        })
        throw error
      }
    })

    return success({
      ...toIncidentResolutionPayload(processed.resolution),
      remark: body.remark ?? null,
      channelCallback: {
        jobId: processed.job.id,
        processingStatus: processed.job.processingStatus,
        signatureStatus: processed.job.signatureStatus,
        idempotentReplay: processed.idempotentReplay
      }
    })
  })
}
