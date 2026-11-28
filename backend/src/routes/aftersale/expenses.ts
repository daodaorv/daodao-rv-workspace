import { aftersaleOfficeOrderScope } from './mobile-scope.js'
import type { FastifyInstance } from 'fastify'
import { customAlphabet } from "nanoid";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { buildPagination, centsToYuan, createHttpError, toIsoString } from ".././admin-helpers.js";
import { createAdminAuditLog } from ".././admin-system.js";
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { incidentExpenseInclude, normalizeJsonArray, toOperationRecordPayload, toOrderSummary, toVehicleSummary, toStoreSummary, findIncidentOrThrow, yuanToCents, normalizeStringArray, findIncidentExpenseOrThrow, bindAftersalePrivateAssets } from './shared.js'

const expenseNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const listIncidentExpensesQuerySchema = z.object({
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

const createIncidentExpenseSchema = z.object({
  operationRecordId: z.string().trim().min(1).optional(),
  expenseType: z.enum(['repair_invoice', 'repair_quote', 'cleaning_invoice', 'inspection_report', 'other']),
  vendorName: z.string().trim().min(1).max(120),
  invoiceNo: z.string().trim().max(120).optional(),
  amount: z.coerce.number().positive(),
  taxAmount: z.coerce.number().min(0).default(0),
  description: z.string().trim().max(1000).optional(),
  assetIds: z.array(z.string().trim()).default([])
})

const reviewIncidentExpenseSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional()
})

const updateIncidentExpenseTaxValidationSchema = z.object({
  status: z.enum(['unchecked', 'valid', 'invalid', 'not_applicable']),
  remark: z.string().trim().max(300).optional(),
  taxValidationAssetIds: z.array(z.string().trim()).default([])
})

const stableExpenseIdPattern = /^[A-Za-z0-9_-]+$/

export function validateAftersaleExpensePdf(mimeType: string, buffer: Buffer) {
  if (mimeType !== 'application/pdf') {
    throw createHttpError(400, '费用凭证只支持 PDF')
  }
  if (buffer.length < 5 || buffer.toString('ascii', 0, 5) !== '%PDF-') {
    throw createHttpError(400, '费用凭证内容不是有效 PDF')
  }
  return { mimeType: 'application/pdf' as const }
}

export function buildAftersaleExpenseMediaDescriptor(expenseId: string, purpose: 'invoice' | 'evidence') {
  const normalizedId = expenseId.trim()
  if (!stableExpenseIdPattern.test(normalizedId)) {
    throw createHttpError(400, '费用凭证业务 ID 无效')
  }
  return {
    domain: 'aftersale' as const,
    entityId: normalizedId,
    purpose,
    visibility: 'private' as const
  }
}

type IncidentExpenseWithRelations = Prisma.OrderIncidentExpenseReviewGetPayload<{
  include: typeof incidentExpenseInclude
}>

function generateExpenseNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `EX${y}${m}${d}${expenseNoAlphabet()}`
}

function buildIncidentExpenseWhere(query: z.infer<typeof listIncidentExpensesQuerySchema>) {
  const where: Prisma.OrderIncidentExpenseReviewWhereInput = {}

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

function toIncidentExpensePayload(expense: IncidentExpenseWithRelations) {
  return {
    id: expense.id,
    expenseNo: expense.expenseNo,
    incidentId: expense.incidentId,
    reportNo: expense.reportNo,
    orderId: expense.orderId,
    orderNo: expense.orderNo,
    accountId: expense.accountId,
    operationRecordId: expense.operationRecordId,
    expenseType: expense.expenseType,
    vendorName: expense.vendorName,
    invoiceNo: expense.invoiceNo ?? '',
    amount: centsToYuan(expense.amount),
    taxAmount: centsToYuan(expense.taxAmount),
    description: expense.description ?? '',
    assetIds: normalizeJsonArray(expense.attachments),
    status: expense.status,
    reviewRemark: expense.reviewRemark ?? '',
    reviewedAt: toIsoString(expense.reviewedAt),
    reviewedById: expense.reviewedById,
    taxValidationStatus: expense.taxValidationStatus,
    taxValidationRemark: expense.taxValidationRemark ?? '',
    taxValidationAssetIds: normalizeJsonArray(expense.taxValidationAttachments),
    taxValidatedAt: toIsoString(expense.taxValidatedAt),
    taxValidatedById: expense.taxValidatedById,
    incident: {
      id: expense.incident.id,
      reportNo: expense.incident.reportNo,
      reportType: expense.incident.reportType,
      status: expense.incident.status
    },
    operationRecord: expense.operationRecord ? toOperationRecordPayload(expense.operationRecord) : null,
    customer: expense.account,
    reviewer: expense.reviewer,
    order: toOrderSummary(expense.order),
    vehicle: toVehicleSummary(expense.order),
    pickupStore: toStoreSummary(expense.order.pickupStore),
    returnStore: toStoreSummary(expense.order.returnStore),
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString()
  }
}

export function registerAftersaleGetV1OrdersIncidentsExpensesRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/orders/incidents/expenses', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.view')
    const query = listIncidentExpensesQuerySchema.parse(request.query)
    const where = { ...buildIncidentExpenseWhere(query), ...scope }
    const skip = (query.page - 1) * query.pageSize

    const [total, expenses] = await Promise.all([
      app.prisma.orderIncidentExpenseReview.count({ where }),
      app.prisma.orderIncidentExpenseReview.findMany({
        where,
        include: incidentExpenseInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      expenses: expenses.map(toIncidentExpensePayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerAftersalePostV1OrdersIncidentsByIdExpensesRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/orders/incidents/:id/expenses', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.expenses.create')
    const { id } = request.params as { id: string }
    const body = createIncidentExpenseSchema.parse(request.body)
    const incident = await findIncidentOrThrow(app, id, scope)

    if (body.operationRecordId) {
      const operationRecord = await app.prisma.vehicleOperationRecord.findUnique({
        where: { id: body.operationRecordId },
        select: { id: true, vehicleId: true }
      })
      if (!operationRecord) {
        throw createHttpError(404, '找不到该车辆作业记录')
      }
      if (operationRecord.vehicleId !== incident.order.vehicleId) {
        throw createHttpError(409, '作业记录与异常车辆不匹配')
      }
    }

    const created = await app.prisma.$transaction(async tx => {
      const created = await tx.orderIncidentExpenseReview.create({
        data: {
        expenseNo: generateExpenseNo(),
        incidentId: incident.id,
        reportNo: incident.reportNo,
        orderId: incident.orderId,
        orderNo: incident.order.orderNo,
        accountId: incident.order.accountId,
        operationRecordId: body.operationRecordId ?? null,
        expenseType: body.expenseType,
        vendorName: body.vendorName,
        invoiceNo: body.invoiceNo ?? null,
        amount: yuanToCents(body.amount),
        taxAmount: yuanToCents(body.taxAmount),
        description: body.description ?? null,
        attachments: normalizeStringArray(body.assetIds) ?? [],
        status: 'pending'
        },
        include: incidentExpenseInclude
      })
      await bindAftersalePrivateAssets(tx, body.assetIds, 'order_incident_expense', created.id, 'assetIds', 'invoice')
      return created
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.expense.create',
      actorId: request.user.sub,
      targetType: 'order_incident_expense_review',
      targetId: created.id,
      reason: body.description,
      after: toIncidentExpensePayload(created) as Prisma.InputJsonValue,
      metadata: {
        reportNo: incident.reportNo,
        orderId: incident.orderId,
        orderNo: incident.order.orderNo,
        expenseType: body.expenseType,
        vendorName: body.vendorName,
        operationRecordId: body.operationRecordId ?? null
      } as Prisma.InputJsonValue
    })

    return success(toIncidentExpensePayload(created))
  })

  app.post('/v1/orders/incidents/expenses/:id/assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    const query = z.object({ purpose: z.enum(['invoice', 'evidence']).default('invoice') }).parse(request.query)
    const isTaxEvidence = query.purpose === 'evidence'
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, isTaxEvidence ? 'orders.aftersale.tax_invoices.validate' : 'orders.aftersale.expenses.create', isTaxEvidence)
    const { id } = z.object({ id: z.string().trim().regex(stableExpenseIdPattern, '费用凭证业务 ID 无效') }).parse(request.params)
    const expense = await app.prisma.orderIncidentExpenseReview.findUnique({ where: { id, ...scope }, select: { id: true } })
    if (!expense) throw createHttpError(404, '找不到该费用记录')
    const uploaded = await persistMultipartUpload(app, request, `aftersale-expense-${id}`, {
      mediaOnly: false,
      maxBytes: 20 * 1024 * 1024,
      allowedMimeTypes: ['application/pdf'],
      validateFile: ({ mimetype, buffer }) => { validateAftersaleExpensePdf(mimetype, buffer) },
      mediaDescriptor: buildAftersaleExpenseMediaDescriptor(id, query.purpose)
    })
    try {
      const updated = await app.prisma.$transaction(async tx => {
        const field = query.purpose === 'invoice' ? 'assetIds' : 'taxValidationAssetIds'
        // 两端可能同时补传票据，读取附件数组前先锁定费用记录。
        await tx.$queryRaw`SELECT id FROM OrderIncidentExpenseReview WHERE id = ${id} FOR UPDATE`
        const existing = await tx.orderIncidentExpenseReview.findUnique({
          where: { id, ...scope },
          select: { attachments: true, taxValidationAttachments: true }
        })
        if (!existing) throw createHttpError(404, '找不到该费用记录')
        const current = field === 'assetIds'
          ? normalizeStringArray(normalizeJsonArray(existing.attachments).filter((item): item is string => typeof item === 'string')) ?? []
          : normalizeStringArray(normalizeJsonArray(existing.taxValidationAttachments).filter((item): item is string => typeof item === 'string')) ?? []
        await bindAftersalePrivateAssets(tx, [uploaded.id], 'order_incident_expense', id, field, query.purpose)
        return tx.orderIncidentExpenseReview.update({
          where: { id, ...scope },
          data: field === 'assetIds'
            ? { attachments: [...new Set([...current, uploaded.id])] }
            : { taxValidationAttachments: [...new Set([...current, uploaded.id])] },
          select: { id: true }
        })
      })
      return success({ ...uploaded, expenseId: updated.id })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '费用凭证绑定失败且 OSS 补偿清理失败') }
      throw error
    }
  })
}

export function registerAftersalePatchV1OrdersIncidentsExpensesByIdReviewRoute(app: FastifyInstance, mobile = false) {


  app.patch('/v1/orders/incidents/expenses/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.expenses.review', true)
    const { id } = request.params as { id: string }
    const body = reviewIncidentExpenseSchema.parse(request.body)
    const nextStatus = body.action === 'approve' ? 'approved' : 'rejected'
    const updated = await app.prisma.$transaction(async tx => {
      const result = await tx.orderIncidentExpenseReview.updateMany({
        where: { id, status: 'pending', ...scope },
        data: {
          status: nextStatus,
          reviewRemark: body.remark ?? null,
          reviewedAt: new Date(),
          reviewedById: request.user.sub
        }
      })
      const expense = await tx.orderIncidentExpenseReview.findUnique({ where: { id, ...scope }, include: incidentExpenseInclude })
      if (!expense) throw createHttpError(404, '找不到该费用记录')
      if (result.count !== 1) throw createHttpError(409, '该费用已处理，请刷新后查看')

      await tx.adminAuditLog.create({ data: {
        module: 'orders',
        action: 'orders.incident.expense.review',
        actorId: request.user.sub,
        targetType: 'order_incident_expense_review',
        targetId: id,
        reason: body.remark,
        before: { status: 'pending' },
        after: { status: expense.status },
        metadata: {
          action: body.action,
          reportNo: expense.reportNo,
          orderId: expense.orderId,
          orderNo: expense.orderNo,
          expenseType: expense.expenseType,
          vendorName: expense.vendorName
        }
      } })
      return expense
    }, { isolationLevel: 'ReadCommitted' })

    return success({
      ...toIncidentExpensePayload(updated),
      action: body.action
    })
  })
}

export function registerAftersalePatchV1OrdersIncidentsExpensesByIdTaxValidationRoute(app: FastifyInstance, mobile = false) {


  app.patch('/v1/orders/incidents/expenses/:id/tax-validation', { preHandler: [app.authenticate] }, async (request) => {
    const scope = await aftersaleOfficeOrderScope(app, request, mobile, 'orders.aftersale.tax_invoices.validate', true)
    const { id } = request.params as { id: string }
    const body = updateIncidentExpenseTaxValidationSchema.parse(request.body)
    const existing = await findIncidentExpenseOrThrow(app, id, scope)

    if (existing.status !== 'approved') {
      throw createHttpError(409, '请先完成费用审核')
    }

    if (body.status === 'valid' && !existing.invoiceNo?.trim()) {
      throw createHttpError(409, '请先填写发票号码')
    }

    const taxValidationAssetIds = normalizeStringArray(body.taxValidationAssetIds) ?? []
    const updated = await app.prisma.$transaction(async tx => {
      const updated = await tx.orderIncidentExpenseReview.update({
        where: { id, ...scope },
        data: {
          taxValidationStatus: body.status,
          taxValidationRemark: body.remark || null,
          taxValidationAttachments: taxValidationAssetIds,
          taxValidatedAt: new Date(),
          taxValidatedById: request.user.sub
        },
        include: incidentExpenseInclude
      })
      await bindAftersalePrivateAssets(tx, taxValidationAssetIds, 'order_incident_expense', id, 'taxValidationAssetIds', 'evidence')
      return updated
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.expense.tax_validation.update',
      actorId: request.user.sub,
      targetType: 'order_incident_expense_review',
      targetId: id,
      reason: body.remark,
      before: {
        taxValidationStatus: existing.taxValidationStatus,
        taxValidationRemark: existing.taxValidationRemark,
        taxValidationAttachments: normalizeJsonArray(existing.taxValidationAttachments)
      } as Prisma.InputJsonValue,
      after: {
        taxValidationStatus: updated.taxValidationStatus,
        taxValidationRemark: updated.taxValidationRemark,
        taxValidationAttachments: normalizeJsonArray(updated.taxValidationAttachments)
      } as Prisma.InputJsonValue,
      metadata: {
        expenseNo: existing.expenseNo,
        invoiceNo: existing.invoiceNo ?? '',
        taxValidationStatus: updated.taxValidationStatus
      } as Prisma.InputJsonValue
    })

    return success(toIncidentExpensePayload(updated))
  })
}
