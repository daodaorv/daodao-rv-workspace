import type { FastifyInstance } from 'fastify'
import { customAlphabet } from "nanoid";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from ".././admin-helpers.js";
import { createAdminAuditLog } from ".././admin-system.js";
import { incidentExpenseInclude, normalizeJsonArray, toOperationRecordPayload, toOrderSummary, toVehicleSummary, toStoreSummary, findIncidentOrThrow, yuanToCents, normalizeStringArray, findIncidentExpenseOrThrow } from './shared.js'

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
  attachments: z.array(z.string().trim()).default([])
})

const reviewIncidentExpenseSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional()
})

const updateIncidentExpenseTaxValidationSchema = z.object({
  status: z.enum(['unchecked', 'valid', 'invalid', 'not_applicable']),
  remark: z.string().trim().max(300).optional(),
  attachments: z.array(z.string().trim()).default([])
})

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
    attachments: normalizeJsonArray(expense.attachments),
    status: expense.status,
    reviewRemark: expense.reviewRemark ?? '',
    reviewedAt: toIsoString(expense.reviewedAt),
    reviewedById: expense.reviewedById,
    taxValidationStatus: expense.taxValidationStatus,
    taxValidationRemark: expense.taxValidationRemark ?? '',
    taxValidationAttachments: normalizeJsonArray(expense.taxValidationAttachments),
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

export function registerAftersaleGetV1OrdersIncidentsExpensesRoute(app: FastifyInstance) {


  app.get('/v1/orders/incidents/expenses', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listIncidentExpensesQuerySchema.parse(request.query)
    const where = buildIncidentExpenseWhere(query)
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

export function registerAftersalePostV1OrdersIncidentsByIdExpensesRoute(app: FastifyInstance) {


  app.post('/v1/orders/incidents/:id/expenses', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createIncidentExpenseSchema.parse(request.body)
    const incident = await findIncidentOrThrow(app, id)

    if (body.operationRecordId) {
      const operationRecord = await app.prisma.vehicleOperationRecord.findUnique({
        where: { id: body.operationRecordId },
        select: { id: true, vehicleId: true }
      })
      if (!operationRecord) {
        throw createHttpError(404, 'operation record not found')
      }
      if (operationRecord.vehicleId !== incident.order.vehicleId) {
        throw createHttpError(409, 'operation record does not belong to incident vehicle')
      }
    }

    const created = await app.prisma.orderIncidentExpenseReview.create({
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
        attachments: normalizeStringArray(body.attachments) ?? [],
        status: 'pending'
      },
      include: incidentExpenseInclude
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
}

export function registerAftersalePatchV1OrdersIncidentsExpensesByIdReviewRoute(app: FastifyInstance) {


  app.patch('/v1/orders/incidents/expenses/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = reviewIncidentExpenseSchema.parse(request.body)
    const existing = await findIncidentExpenseOrThrow(app, id)

    if (existing.status !== 'pending') {
      throw createHttpError(409, 'incident expense review is not pending')
    }

    const nextStatus = body.action === 'approve' ? 'approved' : 'rejected'
    const updated = await app.prisma.orderIncidentExpenseReview.update({
      where: { id },
      data: {
        status: nextStatus,
        reviewRemark: body.remark ?? null,
        reviewedAt: new Date(),
        reviewedById: request.user.sub
      },
      include: incidentExpenseInclude
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.expense.review',
      actorId: request.user.sub,
      targetType: 'order_incident_expense_review',
      targetId: id,
      reason: body.remark,
      before: {
        status: existing.status
      } as Prisma.InputJsonValue,
      after: {
        status: updated.status
      } as Prisma.InputJsonValue,
      metadata: {
        action: body.action,
        reportNo: existing.reportNo,
        orderId: existing.orderId,
        orderNo: existing.orderNo,
        expenseType: existing.expenseType,
        vendorName: existing.vendorName
      } as Prisma.InputJsonValue
    })

    return success({
      ...toIncidentExpensePayload(updated),
      action: body.action
    })
  })
}

export function registerAftersalePatchV1OrdersIncidentsExpensesByIdTaxValidationRoute(app: FastifyInstance) {


  app.patch('/v1/orders/incidents/expenses/:id/tax-validation', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateIncidentExpenseTaxValidationSchema.parse(request.body)
    const existing = await findIncidentExpenseOrThrow(app, id)

    if (existing.status !== 'approved') {
      throw createHttpError(409, 'incident expense review is not approved')
    }

    if (body.status === 'valid' && !existing.invoiceNo?.trim()) {
      throw createHttpError(409, 'invoice number is required')
    }

    const attachments = normalizeStringArray(body.attachments) ?? []
    const updated = await app.prisma.orderIncidentExpenseReview.update({
      where: { id },
      data: {
        taxValidationStatus: body.status,
        taxValidationRemark: body.remark || null,
        taxValidationAttachments: attachments,
        taxValidatedAt: new Date(),
        taxValidatedById: request.user.sub
      },
      include: incidentExpenseInclude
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
