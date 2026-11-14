import { customAlphabet } from "nanoid";
import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { createFinancialPosting, findFinancialPostingByChannel } from "../../services/financial-posting-service.js";
import { getNextRetryAt, upsertChannelCallbackJob } from "../../services/channel-callback-job-service.js";
import { verifyChannelCallbackPayload } from "../../services/channel-callback-service.js";
import { createWalletTransaction } from "../../services/wallet-service.js";
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from ".././admin-helpers.js";
import { createAdminAuditLog } from ".././admin-system.js";
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { productionChannelCallbackFields, normalizeJsonArray, toOrderSummary, toVehicleSummary, toStoreSummary, buildLatestChannelCallbackMap, findIncidentOrThrow, yuanToCents, normalizeStringArray, toProductionCallbackPayload, createRouteError, bindAftersalePrivateAssets } from './shared.js'

const resolutionNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const CLOSED_RESOLUTION_STATUSES = ['settled', 'cancelled'] as const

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

const updateIncidentResolutionStatusSchema = z.object({
  status: z.enum(['confirmed', 'settled', 'cancelled']),
  remark: z.string().trim().max(300).optional()
})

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

export function registerAftersaleGetV1OrdersIncidentsResolutionsRoute(app: FastifyInstance) {


  app.get('/v1/orders/incidents/resolutions', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listIncidentResolutionsQuerySchema.parse(request.query)
    const where = buildIncidentResolutionWhere(query)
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

export function registerAftersalePostV1OrdersIncidentsByIdResolutionRoute(app: FastifyInstance) {


  app.post('/v1/orders/incidents/:id/resolution', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createIncidentResolutionSchema.parse(request.body)
    const incident = await findIncidentOrThrow(app, id)
    const responsibilityCap = body.approvedClaimAmount > 0 ? body.approvedClaimAmount : body.claimAmount
    if (body.deductGuaranteeAmount > responsibilityCap) {
      throw createHttpError(409, '保证金扣除金额超过已确认责任金额上限')
    }

    const created = await app.prisma.$transaction(async tx => {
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

    return success(toIncidentResolutionPayload(created))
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

export function registerAftersalePostV1OrdersIncidentsResolutionAgreementRoute(app: FastifyInstance) {
  app.post('/v1/orders/incidents/resolutions/:id/agreement/sign', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ assetIds: z.array(z.string().trim().min(1)).default([]) }).strict().parse(request.body ?? {})
    const existing = await app.prisma.orderIncidentResolutionLedger.findUnique({ where: { id }, select: { id: true, accountId: true, status: true, agreementSignedAt: true } })
    if (!existing || existing.accountId !== request.user.sub) throw createHttpError(404, '异常订单处理协议不存在')
    if (existing.status === 'settled') throw createHttpError(409, '异常订单已结算')
    const signed = await app.prisma.orderIncidentResolutionLedger.update({ where: { id }, data: { agreementSignedAt: existing.agreementSignedAt ?? new Date(), agreementSignedById: request.user.sub, agreementAssetIds: body.assetIds } })
    return success({ id: signed.id, agreementSignedAt: signed.agreementSignedAt?.toISOString() ?? null, agreementSignedById: signed.agreementSignedById, agreementAssetIds: body.assetIds })
  })
}

export function registerAftersalePatchV1OrdersIncidentsResolutionsByIdStatusRoute(app: FastifyInstance) {


  app.patch('/v1/orders/incidents/resolutions/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateIncidentResolutionStatusSchema.parse(request.body)
    const existing = await findIncidentResolutionOrThrow(app, id)

    if (CLOSED_RESOLUTION_STATUSES.includes(existing.status as typeof CLOSED_RESOLUTION_STATUSES[number])) {
      throw createHttpError(409, 'incident resolution ledger is closed')
    }
    if (existing.status === body.status) {
      throw createHttpError(409, 'incident resolution status is unchanged')
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      const locked = await tx.orderIncidentResolutionLedger.findUnique({
        where: { id },
        include: incidentResolutionInclude
      })
      if (!locked) {
        throw createHttpError(404, 'incident resolution ledger not found')
      }
      if (CLOSED_RESOLUTION_STATUSES.includes(locked.status as typeof CLOSED_RESOLUTION_STATUSES[number])) {
        throw createHttpError(409, 'incident resolution ledger is closed')
      }
      if (locked.status === body.status) {
        throw createHttpError(409, 'incident resolution status is unchanged')
      }

      if (body.status === 'settled') {
        const responsibilityCap = locked.approvedClaimAmount > 0 ? locked.approvedClaimAmount : locked.claimAmount
        if (locked.deductGuaranteeAmount > responsibilityCap) {
          throw createHttpError(409, '保证金扣除金额超过已确认责任金额上限')
        }
        let currentBalance: number | null = null

        if (locked.compensationType === 'wallet_credit' && locked.compensationAmount > 0) {
          const account = await tx.account.findUnique({
            where: { id: locked.accountId },
            select: { balance: true }
          })
          if (!account) {
            throw createHttpError(404, 'user not found')
          }
          currentBalance = account.balance + locked.compensationAmount
          await tx.account.update({
            where: { id: locked.accountId },
            data: {
              balance: currentBalance
            }
          })
          const transaction = await createWalletTransaction(tx, {
            accountId: locked.accountId,
            type: 'INCOME',
            source: 'INCIDENT_COMPENSATION',
            status: 'success',
            amount: locked.compensationAmount,
            balanceAfter: currentBalance,
            description: `Incident compensation ${locked.resolutionNo}`,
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

        if (locked.deductGuaranteeAmount > 0) {
          const guarantee = await tx.orderGuaranteeLedger.findFirst({
            where: {
              orderId: locked.orderId,
              accountId: locked.accountId,
              status: {
                notIn: CLOSED_GUARANTEE_LEDGER_STATUSES as unknown as string[]
              },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
          })
          if (!guarantee) {
            throw createHttpError(409, '不存在可扣减的保证金独立台账')
          }
          const deductionAmount = Math.min(guarantee.frozenAmount, locked.deductGuaranteeAmount)
          let totalDeduction = deductionAmount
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
          const remainingGuaranteeAmount = locked.deductGuaranteeAmount - totalDeduction
          if (remainingGuaranteeAmount > 0) {
            const secondGuarantee = await tx.orderGuaranteeLedger.findFirst({ where: { orderId: locked.orderId, accountId: locked.accountId, id: { not: guarantee.id }, status: { notIn: CLOSED_GUARANTEE_LEDGER_STATUSES as unknown as string[] }, frozenAmount: { gt: 0 } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
            if (secondGuarantee) {
              const secondDeduction = Math.min(secondGuarantee.frozenAmount, remainingGuaranteeAmount)
              const secondFrozen = secondGuarantee.frozenAmount - secondDeduction
              totalDeduction += secondDeduction
              await tx.orderGuaranteeLedger.update({ where: { id: secondGuarantee.id }, data: { status: secondFrozen > 0 ? 'partially_deducted' : 'deducted', frozenAmount: secondFrozen, deductedAmount: secondGuarantee.deductedAmount + secondDeduction, operationRemark: body.remark ?? null, operatedAt: new Date(), operatedById: request.user.sub } })
              await createFinancialPosting(tx, { postingType: 'guarantee_deduct', direction: 'outbound', amount: secondDeduction, accountId: locked.accountId, orderId: locked.orderId, orderNo: locked.orderNo, relatedType: 'order_guarantee_ledger', relatedId: secondGuarantee.id, channel: 'guarantee_ledger', idempotencyKey: `order_incident_resolution_ledger:${locked.id}:guarantee_deduct:${secondGuarantee.id}`, description: `Incident guarantee deduction ${locked.resolutionNo}`, metadata: { resolutionNo: locked.resolutionNo, guaranteeNo: secondGuarantee.guaranteeNo, guaranteeLedgerId: secondGuarantee.id } as Prisma.InputJsonValue })
            }
          }
          const topUpAmount = locked.deductGuaranteeAmount - totalDeduction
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
      return tx.orderIncidentResolutionLedger.update({
        where: { id },
        data: {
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
        status: existing.status
      } as Prisma.InputJsonValue,
      after: {
        status: updated.status
      } as Prisma.InputJsonValue,
      metadata: {
        reportNo: existing.reportNo,
        orderId: existing.orderId,
        orderNo: existing.orderNo
      } as Prisma.InputJsonValue
    })

    return success({
      ...toIncidentResolutionPayload(updated),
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
          errorMessage: verification.errorMessage ?? 'channel callback signature verification failed'
        })
      })
      throw createRouteError(401, verification.errorMessage ?? 'channel callback signature verification failed')
    }

    const processed = await app.prisma.$transaction(async (tx) => {
      const existingJob = await tx.channelCallbackJob.findUnique({
        where: { idempotencyKey }
      })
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

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.resolution.production_claim_callback',
      actorId: request.user.sub,
      targetType: 'order_incident_resolution_ledger',
      targetId: id,
      reason: body.remark,
      after: {
        claimStatus: processed.resolution.claimStatus,
        approvedClaimAmount: centsToYuan(processed.resolution.approvedClaimAmount)
      } as Prisma.InputJsonValue,
      metadata: {
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo,
        channelCallbackJobId: processed.job.id,
        idempotentReplay: processed.idempotentReplay
      } as Prisma.InputJsonValue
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
