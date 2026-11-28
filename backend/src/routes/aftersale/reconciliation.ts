import type { FastifyInstance } from 'fastify'
import { customAlphabet } from "nanoid";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { centsToYuan, toIsoString } from ".././admin-helpers.js";
import { requireFinanceAccess } from '../finance/mobile-access.js'
import { createAdminAuditLog } from ".././admin-system.js";
import { incidentExpenseInclude, incidentVendorSettlementInclude } from './shared.js'

const reconciliationExportNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const incidentReconciliationExportQuerySchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  status: z.string().trim().optional(),
  expenseType: z.string().trim().optional(),
  orderId: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  vendorName: z.string().trim().optional()
})

function generateReconciliationExportNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `ASX${y}${m}${d}${reconciliationExportNoAlphabet()}`
}

function parseDateBoundary(value: string | undefined, endOfDay: boolean) {
  const text = value?.trim()
  if (!text) {
    return null
  }

  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? `${text}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : text
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function buildCreatedAtRange(from: Date | null, to: Date | null) {
  const range: Prisma.DateTimeFilter = {}

  if (from) {
    range.gte = from
  }
  if (to) {
    range.lte = to
  }

  return Object.keys(range).length > 0 ? range : undefined
}

function shouldApplyQueryValue(value?: string) {
  return Boolean(value && value.toLowerCase() !== 'all')
}

function buildIncidentReconciliationQueryMetadata(query: z.infer<typeof incidentReconciliationExportQuerySchema>) {
  const metadata: Record<string, string> = {}

  for (const key of ['from', 'to', 'status', 'expenseType', 'orderId', 'orderNo', 'vendorName'] as const) {
    const value = query[key]
    if (shouldApplyQueryValue(value)) {
      metadata[key] = value as string
    }
  }

  return metadata
}

function buildIncidentReconciliationWhere(
  query: z.infer<typeof incidentReconciliationExportQuerySchema>,
  createdAt?: Prisma.DateTimeFilter
) {
  const baseWhere = {
    ...(shouldApplyQueryValue(query.status) ? { status: query.status } : {}),
    ...(shouldApplyQueryValue(query.expenseType) ? { expenseType: query.expenseType } : {}),
    ...(shouldApplyQueryValue(query.orderId) ? { orderId: query.orderId } : {}),
    ...(shouldApplyQueryValue(query.orderNo) ? { orderNo: { contains: query.orderNo } } : {}),
    ...(shouldApplyQueryValue(query.vendorName) ? { vendorName: { contains: query.vendorName } } : {}),
    ...(createdAt ? { createdAt } : {})
  }

  return {
    expenseWhere: baseWhere as Prisma.OrderIncidentExpenseReviewWhereInput,
    settlementWhere: baseWhere as Prisma.OrderIncidentVendorSettlementLedgerWhereInput
  }
}

function csvEscape(value: unknown) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function buildIncidentReconciliationCsv(rows: Array<Record<string, unknown>>) {
  const headers = [
    'category',
    'recordId',
    'recordNo',
    'expenseNo',
    'settlementNo',
    'orderNo',
    'accountId',
    'incidentId',
    'reportNo',
    'expenseType',
    'vendorName',
    'invoiceNo',
    'status',
    'amount',
    'payableAmount',
    'taxAmount',
    'occurredAt',
    'description'
  ]

  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))
  ].join('\n')
}

export function registerAftersaleGetV1OrdersIncidentsReconciliationExportRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/orders/incidents/reconciliation/export', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'orders.aftersale.reconciliation.export')
    const query = incidentReconciliationExportQuerySchema.parse(request.query)
    const from = parseDateBoundary(query.from, false)
    const to = parseDateBoundary(query.to, true)
    const createdAt = buildCreatedAtRange(from, to)
    const { expenseWhere, settlementWhere } = buildIncidentReconciliationWhere(query, createdAt)

    const [expenses, settlements] = await Promise.all([
      app.prisma.orderIncidentExpenseReview.findMany({
        where: expenseWhere,
        include: incidentExpenseInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      app.prisma.orderIncidentVendorSettlementLedger.findMany({
        where: settlementWhere,
        include: incidentVendorSettlementInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      })
    ])

    const expenseRows = expenses.map((expense) => ({
      category: 'incident_expense',
      recordId: expense.id,
      recordNo: expense.expenseNo,
      expenseNo: expense.expenseNo,
      settlementNo: '',
      orderNo: expense.orderNo,
      accountId: expense.accountId,
      incidentId: expense.incidentId,
      reportNo: expense.reportNo,
      expenseType: expense.expenseType,
      vendorName: expense.vendorName,
      invoiceNo: expense.invoiceNo ?? '',
      status: expense.status,
      amount: centsToYuan(expense.amount),
      payableAmount: 0,
      taxAmount: centsToYuan(expense.taxAmount),
      occurredAt: expense.createdAt.toISOString(),
      description: expense.description ?? ''
    }))
    const settlementRows = settlements.map((settlement) => ({
      category: 'vendor_settlement',
      recordId: settlement.id,
      recordNo: settlement.settlementNo,
      expenseNo: settlement.expenseNo,
      settlementNo: settlement.settlementNo,
      orderNo: settlement.orderNo,
      accountId: settlement.accountId,
      incidentId: settlement.incidentId,
      reportNo: settlement.reportNo,
      expenseType: settlement.expenseType,
      vendorName: settlement.vendorName,
      invoiceNo: settlement.invoiceNo ?? '',
      status: settlement.status,
      amount: 0,
      payableAmount: centsToYuan(settlement.payableAmount),
      taxAmount: centsToYuan(settlement.taxAmount),
      occurredAt: settlement.createdAt.toISOString(),
      description: settlement.settlementRemark ?? ''
    }))
    const rows = [...expenseRows, ...settlementRows].sort((left, right) => {
      const occurredCompare = right.occurredAt.localeCompare(left.occurredAt)
      return occurredCompare !== 0 ? occurredCompare : right.recordId.localeCompare(left.recordId)
    })
    const exportBatchNo = generateReconciliationExportNo()
    const summary = {
      expenseCount: expenses.length,
      expenseAmount: centsToYuan(expenses.reduce((sum, expense) => sum + expense.amount, 0)),
      settlementCount: settlements.length,
      payableAmount: centsToYuan(settlements.reduce((sum, settlement) => sum + settlement.payableAmount, 0)),
      taxAmount: centsToYuan(
        expenses.reduce((sum, expense) => sum + expense.taxAmount, 0)
        + settlements.reduce((sum, settlement) => sum + settlement.taxAmount, 0)
      )
    }
    const queryMetadata = buildIncidentReconciliationQueryMetadata(query)

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.reconciliation.export',
      actorId: request.user.sub,
      targetType: 'order_incident_reconciliation_export',
      targetId: exportBatchNo,
      metadata: {
        query: queryMetadata,
        range: {
          from: toIsoString(from),
          to: toIsoString(to)
        },
        summary
      } as Prisma.InputJsonValue
    })

    return success({
      exportBatchNo,
      generatedAt: new Date().toISOString(),
      range: {
        from: toIsoString(from),
        to: toIsoString(to)
      },
      summary,
      rows,
      csvText: buildIncidentReconciliationCsv(rows)
    })
  })
}
