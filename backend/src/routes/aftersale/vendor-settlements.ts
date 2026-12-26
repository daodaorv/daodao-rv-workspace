import { aftersaleOfficeOrderScope } from './mobile-scope.js'
import { customAlphabet } from "nanoid";
import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { getNextRetryAt, recordInitialVendorPaymentFailure, upsertChannelCallbackJob } from "../../services/channel-callback-job-service.js";
import { verifyChannelCallbackPayload } from "../../services/channel-callback-service.js";
import { processVendorPaymentCallback } from "../../services/vendor-payment-callback-service.js";
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from ".././admin-helpers.js";
import { createAdminAuditLog } from ".././admin-system.js";
import { persistMultipartUpload, proofMimeTypes } from '../../lib/upload-asset.js'
import { productionChannelCallbackFields, incidentVendorSettlementInclude, normalizeJsonArray, toOperationRecordPayload, toOrderSummary, toVehicleSummary, toStoreSummary, buildLatestChannelCallbackMap, findIncidentExpenseOrThrow, parseOptionalDate, yuanToCents, normalizeStringArray, toProductionCallbackPayload, createRouteError, bindAftersalePrivateAssets } from './shared.js'

const vendorSettlementNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const CLOSED_VENDOR_SETTLEMENT_STATUSES = ['paid', 'cancelled'] as const

const listIncidentVendorSettlementsQuerySchema = z.object({
  expenseId: z.string().trim().optional(),
  incidentId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  expenseType: z.string().trim().optional(),
  orderId: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  vendorName: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createIncidentVendorSettlementSchema = z.object({
  payableAmount: z.coerce.number().positive(),
  taxAmount: z.coerce.number().min(0).default(0),
  payeeAccountName: z.string().trim().max(120).optional(),
  payeeAccountNo: z.string().trim().max(120).optional(),
  payeeBankName: z.string().trim().max(120).optional(),
  plannedPayAt: z.string().trim().min(1).optional(),
  settlementRemark: z.string().trim().max(1000).optional(),
  assetIds: z.array(z.string().trim()).default([]),
  status: z.enum(['pending', 'confirmed']).default('pending')
})

const updateIncidentVendorSettlementStatusSchema = z.object({
  status: z.enum(['confirmed', 'paid', 'cancelled']),
  remark: z.string().trim().max(300).optional()
})

const updateIncidentVendorSettlementPaymentProofSchema = z.object({
  paidAmount: z.coerce.number().positive(),
  paymentMethod: z.string().trim().min(1).max(60),
  paymentReferenceNo: z.string().trim().min(1).max(120),
  paymentProofAssetIds: z.array(z.string().trim()).default([]),
  paymentRemark: z.string().trim().max(300).optional()
})

const incidentVendorSettlementPaymentCallbackSchema = updateIncidentVendorSettlementPaymentProofSchema.extend({
  channel: z.string().trim().min(1).max(60),
  channelTransactionNo: z.string().trim().min(1).max(120),
  callbackPayload: z.record(z.string(), z.unknown()).optional()
})

const productionIncidentVendorSettlementPaymentCallbackSchema = incidentVendorSettlementPaymentCallbackSchema.extend(productionChannelCallbackFields)

type IncidentVendorSettlementWithRelations = Prisma.OrderIncidentVendorSettlementLedgerGetPayload<{
  include: typeof incidentVendorSettlementInclude
}>

function generateVendorSettlementNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `VS${y}${m}${d}${vendorSettlementNoAlphabet()}`
}

function buildIncidentVendorSettlementWhere(query: z.infer<typeof listIncidentVendorSettlementsQuerySchema>) {
  const where: Prisma.OrderIncidentVendorSettlementLedgerWhereInput = {}

  if (query.expenseId) {
    where.expenseId = query.expenseId
  }
  if (query.incidentId) {
    where.incidentId = query.incidentId
  }
  if (query.status) {
    where.status = query.status
  }
  if (query.expenseType) {
    where.expenseType = query.expenseType
  }
  if (query.orderId) {
    where.orderId = query.orderId
  }
  if (query.orderNo) {
    where.orderNo = {
      contains: query.orderNo
    }
  }
  if (query.vendorName) {
    where.vendorName = {
      contains: query.vendorName
    }
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

function toIncidentVendorSettlementPayload(settlement: IncidentVendorSettlementWithRelations) {
  return {
    id: settlement.id,
    settlementNo: settlement.settlementNo,
    expenseId: settlement.expenseId,
    expenseNo: settlement.expenseNo,
    incidentId: settlement.incidentId,
    reportNo: settlement.reportNo,
    orderId: settlement.orderId,
    orderNo: settlement.orderNo,
    accountId: settlement.accountId,
    operationRecordId: settlement.operationRecordId,
    expenseType: settlement.expenseType,
    vendorName: settlement.vendorName,
    invoiceNo: settlement.invoiceNo ?? '',
    payableAmount: centsToYuan(settlement.payableAmount),
    taxAmount: centsToYuan(settlement.taxAmount),
    payeeAccountName: settlement.payeeAccountName ?? '',
    payeeAccountNo: settlement.payeeAccountNo ?? '',
    payeeBankName: settlement.payeeBankName ?? '',
    plannedPayAt: toIsoString(settlement.plannedPayAt),
    settlementRemark: settlement.settlementRemark ?? '',
    assetIds: normalizeJsonArray(settlement.attachments),
    paidAmount: settlement.paidAmount === null ? null : centsToYuan(settlement.paidAmount),
    paymentMethod: settlement.paymentMethod ?? '',
    paymentReferenceNo: settlement.paymentReferenceNo ?? '',
    paymentProofAssetIds: normalizeJsonArray(settlement.paymentProofAttachments),
    paymentRemark: settlement.paymentRemark ?? '',
    paidAt: toIsoString(settlement.paidAt),
    paidById: settlement.paidById,
    status: settlement.status,
    settledAt: toIsoString(settlement.settledAt),
    operatedAt: toIsoString(settlement.operatedAt),
    operatedById: settlement.operatedById,
    expense: {
      id: settlement.expense.id,
      expenseNo: settlement.expense.expenseNo,
      expenseType: settlement.expense.expenseType,
      vendorName: settlement.expense.vendorName,
      invoiceNo: settlement.expense.invoiceNo ?? '',
      amount: centsToYuan(settlement.expense.amount),
      taxAmount: centsToYuan(settlement.expense.taxAmount),
      status: settlement.expense.status
    },
    incident: {
      id: settlement.incident.id,
      reportNo: settlement.incident.reportNo,
      reportType: settlement.incident.reportType,
      status: settlement.incident.status
    },
    operationRecord: settlement.operationRecord ? toOperationRecordPayload(settlement.operationRecord) : null,
    customer: settlement.account,
    operator: settlement.operator,
    order: toOrderSummary(settlement.order),
    vehicle: toVehicleSummary(settlement.order),
    pickupStore: toStoreSummary(settlement.order.pickupStore),
    returnStore: toStoreSummary(settlement.order.returnStore),
    channelCallback: null,
    createdAt: settlement.createdAt.toISOString(),
    updatedAt: settlement.updatedAt.toISOString()
  }
}

async function findIncidentVendorSettlementOrThrow(app: FastifyInstance, id: string, scope: Prisma.OrderIncidentVendorSettlementLedgerWhereInput) {
  const settlement = await app.prisma.orderIncidentVendorSettlementLedger.findFirst({
    where: { ...scope, id },
    include: incidentVendorSettlementInclude
  })

  if (!settlement) {
    throw createHttpError(404, '找不到该供应商结算单')
  }

  return settlement
}

export function registerAftersaleGetV1OrdersIncidentsVendorSettlementsRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/orders/incidents/vendor-settlements', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.view')
    const query = listIncidentVendorSettlementsQuerySchema.parse(request.query)
    const where = { ...buildIncidentVendorSettlementWhere(query), ...scope }
    const skip = (query.page - 1) * query.pageSize

    const [total, settlements] = await Promise.all([
      app.prisma.orderIncidentVendorSettlementLedger.count({ where }),
      app.prisma.orderIncidentVendorSettlementLedger.findMany({
        where,
        include: incidentVendorSettlementInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    const callbackMap = await buildLatestChannelCallbackMap(
      app,
      'order_incident_vendor_settlement_ledger',
      settlements.map((settlement) => settlement.id)
    )

    return success({
      settlements: settlements.map((settlement) => ({
        ...toIncidentVendorSettlementPayload(settlement),
        channelCallback: callbackMap.get(settlement.id) ?? null
      })),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerAftersalePostV1OrdersIncidentsExpensesByIdVendorSettlementRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/orders/incidents/expenses/:id/vendor-settlement', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.vendor_settlements.create', true)
    const { id } = request.params as { id: string }
    const body = createIncidentVendorSettlementSchema.parse(request.body)
    const expense = await findIncidentExpenseOrThrow(app, id, scope)
    const plannedPayAt = parseOptionalDate(body.plannedPayAt, 'plannedPayAt')

    if (expense.status !== 'approved') {
      throw createHttpError(409, '请先完成费用审核')
    }

    const existing = await app.prisma.orderIncidentVendorSettlementLedger.findUnique({
      where: { expenseId: id },
      select: { id: true }
    })
    if (existing) {
      throw createHttpError(409, '该费用已有供应商结算单')
    }

    const created = await app.prisma.$transaction(async tx => {
      const created = await tx.orderIncidentVendorSettlementLedger.create({
        data: {
        settlementNo: generateVendorSettlementNo(),
        expenseId: expense.id,
        expenseNo: expense.expenseNo,
        incidentId: expense.incidentId,
        reportNo: expense.reportNo,
        orderId: expense.orderId,
        orderNo: expense.orderNo,
        accountId: expense.accountId,
        operationRecordId: expense.operationRecordId,
        expenseType: expense.expenseType,
        vendorName: expense.vendorName,
        invoiceNo: expense.invoiceNo,
        payableAmount: yuanToCents(body.payableAmount),
        taxAmount: yuanToCents(body.taxAmount),
        payeeAccountName: body.payeeAccountName ?? null,
        payeeAccountNo: body.payeeAccountNo ?? null,
        payeeBankName: body.payeeBankName ?? null,
        plannedPayAt,
        settlementRemark: body.settlementRemark ?? null,
        attachments: normalizeStringArray(body.assetIds) ?? [],
        status: body.status,
        operatedAt: new Date(),
        operatedById: request.user.sub
        },
        include: incidentVendorSettlementInclude
      })
      await bindAftersalePrivateAssets(tx, body.assetIds, 'order_incident_vendor_settlement', created.id, 'assetIds', 'settlement')
      return created
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.vendor_settlement.create',
      actorId: request.user.sub,
      targetType: 'order_incident_vendor_settlement_ledger',
      targetId: created.id,
      reason: body.settlementRemark,
      after: toIncidentVendorSettlementPayload(created) as Prisma.InputJsonValue,
      metadata: {
        reportNo: expense.reportNo,
        orderId: expense.orderId,
        orderNo: expense.orderNo,
        expenseId: expense.id,
        expenseNo: expense.expenseNo,
        expenseType: expense.expenseType,
        vendorName: expense.vendorName
      } as Prisma.InputJsonValue
    })

    return success(toIncidentVendorSettlementPayload(created))
  })

  app.post('/v1/orders/incidents/vendor-settlements/:id/assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.vendor_payments.proof', true)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const settlement = await app.prisma.orderIncidentVendorSettlementLedger.findUnique({ where: { ...scope, id }, select: { id: true } })
    if (!settlement) throw createHttpError(404, '找不到该供应商结算单')
    const query = z.object({ purpose: z.enum(['settlement', 'transfer-proof', 'attachment']).default('settlement') }).parse(request.query)
    return success(await persistMultipartUpload(app, request, `aftersale-vendor-settlement-${id}`, {
      mediaOnly: false, allowedMimeTypes: proofMimeTypes,
      maxBytes: 20 * 1024 * 1024,
      mediaDescriptor: { domain: 'aftersale', entityId: id, purpose: query.purpose, visibility: 'private' }
    }))
  })
}

export function registerAftersalePatchV1OrdersIncidentsVendorSettlementsByIdPaymentProofRoute(app: FastifyInstance, mobile = false) {


  app.patch('/v1/orders/incidents/vendor-settlements/:id/payment-proof', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.vendor_payments.proof', true)
    const { id } = request.params as { id: string }
    const body = updateIncidentVendorSettlementPaymentProofSchema.parse(request.body)
    const existing = await findIncidentVendorSettlementOrThrow(app, id, scope)

    if (existing.status !== 'confirmed') {
      throw createHttpError(409, '请先确认供应商结算单')
    }

    const paidAmount = yuanToCents(body.paidAmount)
    if (paidAmount > existing.payableAmount) {
      throw createHttpError(409, '实付金额不可超过应付金额')
    }

    const now = new Date()
    const paymentProofAssetIds = normalizeStringArray(body.paymentProofAssetIds) ?? []
    if (mobile && !paymentProofAssetIds.length) throw createHttpError(400, '请上传实际付款凭证')
    const updated = await app.prisma.$transaction(async tx => {
      const result = await tx.orderIncidentVendorSettlementLedger.updateMany({
        where: { id, status: 'confirmed' },
        data: {
        status: 'paid',
        paidAmount,
        paymentMethod: body.paymentMethod,
        paymentReferenceNo: body.paymentReferenceNo,
        paymentProofAttachments: paymentProofAssetIds,
        paymentRemark: body.paymentRemark ?? null,
        paidAt: now,
        paidById: request.user.sub,
        settledAt: now,
        operatedAt: now,
        operatedById: request.user.sub
        }
      })
      if (result.count !== 1) throw createHttpError(409, '供应商结算单状态已变更，请刷新后重试')
      await bindAftersalePrivateAssets(tx, paymentProofAssetIds, 'order_incident_vendor_settlement', id, 'paymentProofAssetIds', 'transfer-proof')
      return tx.orderIncidentVendorSettlementLedger.findUniqueOrThrow({ where: { id }, include: incidentVendorSettlementInclude })
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.vendor_settlement.payment_proof.update',
      actorId: request.user.sub,
      targetType: 'order_incident_vendor_settlement_ledger',
      targetId: id,
      reason: body.paymentRemark,
      before: {
        status: existing.status,
        paidAmount: existing.paidAmount === null ? null : centsToYuan(existing.paidAmount),
        paymentMethod: existing.paymentMethod,
        paymentReferenceNo: existing.paymentReferenceNo
      } as Prisma.InputJsonValue,
      after: {
        status: updated.status,
        paidAmount: centsToYuan(updated.paidAmount ?? 0),
        paymentMethod: updated.paymentMethod,
        paymentReferenceNo: updated.paymentReferenceNo
      } as Prisma.InputJsonValue,
      metadata: {
        reportNo: existing.reportNo,
        orderId: existing.orderId,
        orderNo: existing.orderNo,
        expenseId: existing.expenseId,
        expenseNo: existing.expenseNo,
        vendorName: existing.vendorName,
        paidAmount: centsToYuan(paidAmount),
        paymentReferenceNo: body.paymentReferenceNo
      } as Prisma.InputJsonValue
    })

    return success(toIncidentVendorSettlementPayload(updated))
  })
}

export function registerAftersalePostV1OrdersIncidentsVendorSettlementsByIdProductionPaymentCallbackRoute(app: FastifyInstance) {



  app.post('/v1/orders/incidents/vendor-settlements/:id/production-payment-callback', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = productionIncidentVendorSettlementPaymentCallbackSchema.parse(request.body)
    const idempotencyKey = `vendor_payment:${body.channel}:${body.channelTransactionNo}`
    const requestPayload = toProductionCallbackPayload(body)
    const verification = verifyChannelCallbackPayload(body)

    if (!verification.verified) {
      await app.prisma.$transaction(async (tx) => {
        await upsertChannelCallbackJob(tx, {
          businessType: 'vendor_payment',
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo,
          signatureStatus: verification.signatureStatus,
          processingStatus: 'failed',
          relatedType: 'order_incident_vendor_settlement_ledger',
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
        const settlement = await tx.orderIncidentVendorSettlementLedger.findUnique({
          where: { id },
          include: incidentVendorSettlementInclude
        })
        if (!settlement) {
          throw createRouteError(404, '找不到该供应商结算单')
        }
        return {
          settlement,
          job: existingJob,
          idempotentReplay: true
        }
      }

      const result = await processVendorPaymentCallback(tx, {
        settlementId: id,
        operatorId: request.user.sub,
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo,
        paidAmount: body.paidAmount,
        paymentMethod: body.paymentMethod,
        paymentReferenceNo: body.paymentReferenceNo,
        paymentProofAttachments: normalizeStringArray(body.paymentProofAssetIds) ?? [],
        paymentRemark: body.paymentRemark,
        callbackPayload: requestPayload
      }, incidentVendorSettlementInclude)

      const job = await upsertChannelCallbackJob(tx, {
        businessType: 'vendor_payment',
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo,
        signatureStatus: 'verified',
        processingStatus: 'processed',
        relatedType: 'order_incident_vendor_settlement_ledger',
        relatedId: id,
        idempotencyKey,
        requestPayload,
        responsePayload: {
          settlementId: result.settlement.id,
          status: result.settlement.status,
          idempotentReplay: result.idempotentReplay
        } as Prisma.InputJsonValue,
        processedAt: new Date()
      })

      return {
        settlement: result.settlement,
        job,
        idempotentReplay: result.idempotentReplay
      }
    }).catch(async (error: unknown) => {
      // Record a retry only after all settlement and posting writes have rolled back.
      await recordInitialVendorPaymentFailure(app.prisma, {
        businessType: 'vendor_payment',
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo,
        signatureStatus: 'verified',
        processingStatus: 'retry_scheduled',
        relatedType: 'order_incident_vendor_settlement_ledger',
        relatedId: id,
        idempotencyKey,
        requestPayload,
        errorMessage: error instanceof Error ? error.message : '供应商付款回调处理失败',
        retryCount: 1,
        nextRetryAt: getNextRetryAt(1)
      })
      throw error
    })

    const processedSettlement = processed.settlement

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.vendor_settlement.production_payment_callback',
      actorId: request.user.sub,
      targetType: 'order_incident_vendor_settlement_ledger',
      targetId: id,
      reason: body.paymentRemark,
      after: {
        status: processedSettlement.status,
        paidAmount: centsToYuan(processedSettlement.paidAmount ?? 0),
        paymentMethod: processedSettlement.paymentMethod,
        paymentReferenceNo: processedSettlement.paymentReferenceNo
      } as Prisma.InputJsonValue,
      metadata: {
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo,
        channelCallbackJobId: processed.job.id,
        idempotentReplay: processed.idempotentReplay
      } as Prisma.InputJsonValue
    })

    return success({
      ...toIncidentVendorSettlementPayload(processedSettlement),
      channelCallback: {
        jobId: processed.job.id,
        processingStatus: processed.job.processingStatus,
        signatureStatus: processed.job.signatureStatus,
        idempotentReplay: processed.idempotentReplay
      }
    })
  })
}

export function registerAftersalePostV1OrdersIncidentsVendorSettlementsByIdPaymentCallbackRoute(app: FastifyInstance) {


  app.post('/v1/orders/incidents/vendor-settlements/:id/payment-callback', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = incidentVendorSettlementPaymentCallbackSchema.parse(request.body)

    const updated = await app.prisma.$transaction(async (tx) => {
      const result = await processVendorPaymentCallback(tx, {
        settlementId: id,
        operatorId: request.user.sub,
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo,
        paidAmount: body.paidAmount,
        paymentMethod: body.paymentMethod,
        paymentReferenceNo: body.paymentReferenceNo,
        paymentProofAttachments: normalizeStringArray(body.paymentProofAssetIds) ?? [],
        paymentRemark: body.paymentRemark,
        callbackPayload: body.callbackPayload as Prisma.InputJsonValue | undefined
      }, incidentVendorSettlementInclude)
      if (result.idempotentReplay) {
        throw createHttpError(409, 'vendor payment callback already posted')
      }
      return result.settlement
    })


    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.vendor_settlement.payment_callback',
      actorId: request.user.sub,
      targetType: 'order_incident_vendor_settlement_ledger',
      targetId: id,
      reason: body.paymentRemark,
      after: {
        status: updated.status,
        paidAmount: centsToYuan(updated.paidAmount ?? 0),
        paymentMethod: updated.paymentMethod,
        paymentReferenceNo: updated.paymentReferenceNo
      } as Prisma.InputJsonValue,
      metadata: {
        reportNo: updated.reportNo,
        orderId: updated.orderId,
        orderNo: updated.orderNo,
        expenseId: updated.expenseId,
        expenseNo: updated.expenseNo,
        vendorName: updated.vendorName,
        channel: body.channel,
        channelTransactionNo: body.channelTransactionNo
      } as Prisma.InputJsonValue
    })

    return success(toIncidentVendorSettlementPayload(updated))
  })
}

export function registerAftersalePatchV1OrdersIncidentsVendorSettlementsByIdStatusRoute(app: FastifyInstance, mobile = false) {

  app.patch('/v1/orders/incidents/vendor-settlements/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.vendor_settlements.manage', true)
    const { id } = request.params as { id: string }
    const body = updateIncidentVendorSettlementStatusSchema.parse(request.body)
    if (mobile && body.status === 'paid') throw createHttpError(400, '请通过付款凭证登记实际付款')
    const existing = await findIncidentVendorSettlementOrThrow(app, id, scope)

    if (CLOSED_VENDOR_SETTLEMENT_STATUSES.includes(existing.status as typeof CLOSED_VENDOR_SETTLEMENT_STATUSES[number])) {
      throw createHttpError(409, '供应商结算单已关闭')
    }
    if (existing.status !== 'pending' && existing.status !== 'confirmed') {
      throw createHttpError(409, '供应商结算状态待核查，无法变更')
    }
    if (existing.status === body.status) {
      throw createHttpError(409, '结算单已处于所选状态')
    }

    const updated = await app.prisma.$transaction(async tx => {
      const result = await tx.orderIncidentVendorSettlementLedger.updateMany({
        where: { id, status: existing.status },
        data: {
          status: body.status,
          settledAt: body.status === 'paid' ? new Date() : existing.settledAt,
          operatedAt: new Date(),
          operatedById: request.user.sub
        }
      })
      if (result.count !== 1) throw createHttpError(409, '供应商结算单状态已变更，请刷新后重试')
      return tx.orderIncidentVendorSettlementLedger.findUniqueOrThrow({ where: { id }, include: incidentVendorSettlementInclude })
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.vendor_settlement.status.update',
      actorId: request.user.sub,
      targetType: 'order_incident_vendor_settlement_ledger',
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
        orderNo: existing.orderNo,
        expenseId: existing.expenseId,
        expenseNo: existing.expenseNo,
        vendorName: existing.vendorName
      } as Prisma.InputJsonValue
    })

    return success({
      ...toIncidentVendorSettlementPayload(updated),
      remark: body.remark ?? null
    })
  })
}
