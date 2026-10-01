import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createFinancialPosting, findFinancialPostingByChannel } from '../services/financial-posting-service.js'
import { getNextRetryAt, upsertChannelCallbackJob } from '../services/channel-callback-job-service.js'
import { verifyChannelCallbackPayload } from '../services/channel-callback-service.js'
import { processVendorPaymentCallback } from '../services/vendor-payment-callback-service.js'
import { createWalletTransaction } from '../services/wallet-service.js'
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { ensureUnifiedServiceWorkOrder } from '../services/service-work-order-service.js'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const incidentReportNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const resolutionNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const expenseNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const vendorSettlementNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const reconciliationExportNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const CLOSED_RESOLUTION_STATUSES = ['settled', 'cancelled'] as const
const CLOSED_VENDOR_SETTLEMENT_STATUSES = ['paid', 'cancelled'] as const
const CLOSED_GUARANTEE_LEDGER_STATUSES = ['released', 'deducted', 'cancelled'] as const

const listRenewalsQuerySchema = z.object({
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewRenewalSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

const listIncidentsQuerySchema = z.object({
  incidentId: z.string().trim().optional(),
  orderId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  reportType: z.string().trim().optional(),
  reportNo: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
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

const adminIncidentOrderStatuses = ['paid', 'confirmed', 'ready', 'in_use', 'completed'] as const

const createIncidentReportSchema = z.object({
  orderIdOrOrderNo: z.string().trim().min(1),
  reportType: z.enum(incidentReportTypes),
  description: z.string().trim().min(1).max(1000),
  images: z.array(z.string().trim()).default([]),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/).optional(),
  location: z.object({
    address: z.string().trim().max(120).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional()
  }).optional(),
  status: z.enum(['reported', 'processing']).default('reported')
})

const updateIncidentStatusSchema = z.object({
  status: z.enum(['reported', 'processing', 'resolved', 'closed', 'rejected']),
  remark: z.string().trim().max(200).optional(),
  createTask: z.boolean().optional(),
  taskType: z.enum(['incident_followup', 'repair', 'cleaning', 'maintenance', 'inspection']).optional(),
  assigneeId: z.string().trim().min(1).optional(),
  dueAt: z.string().trim().min(1).optional(),
  vehicleStatus: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning']).optional(),
  operationRecord: z.object({
    recordType: z.enum(['maintenance', 'cleaning', 'accident', 'inspection']),
    title: z.string().trim().min(1).max(120),
    status: z.string().trim().min(1).max(40).default('pending'),
    occurredAt: z.string().trim().optional(),
    cost: z.coerce.number().min(0).default(0),
    mileage: z.coerce.number().int().min(0).optional(),
    handlerName: z.string().trim().max(80).optional(),
    description: z.string().trim().max(1000).optional(),
    attachments: z.array(z.string().trim()).default([])
  }).optional()
})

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
  attachments: z.array(z.string().trim()).default([]),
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

const productionChannelCallbackFields = {
  timestamp: z.string().trim().min(1).max(80),
  nonce: z.string().trim().min(1).max(120),
  signature: z.string().trim().min(1).max(256)
}

const productionIncidentClaimCallbackSchema = incidentClaimCallbackSchema.extend(productionChannelCallbackFields)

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
  attachments: z.array(z.string().trim()).default([]),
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
  paymentProofAttachments: z.array(z.string().trim()).default([]),
  paymentRemark: z.string().trim().max(300).optional()
})

const incidentVendorSettlementPaymentCallbackSchema = updateIncidentVendorSettlementPaymentProofSchema.extend({
  channel: z.string().trim().min(1).max(60),
  channelTransactionNo: z.string().trim().min(1).max(120),
  callbackPayload: z.record(z.unknown()).optional()
})

const productionIncidentVendorSettlementPaymentCallbackSchema = incidentVendorSettlementPaymentCallbackSchema.extend(productionChannelCallbackFields)

const incidentReconciliationExportQuerySchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  status: z.string().trim().optional(),
  expenseType: z.string().trim().optional(),
  orderId: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  vendorName: z.string().trim().optional()
})

const renewalInclude = {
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
  }
} satisfies Prisma.OrderExtensionRequestInclude

const incidentInclude = {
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
  followUpTask: true,
  serviceWorkOrders: { select: { id: true, workOrderNo: true, serviceCode: true, status: true, sourceNo: true } },
  operationRecord: true
} satisfies Prisma.OrderIncidentReportInclude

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

const incidentExpenseInclude = {
  incident: true,
  operationRecord: true,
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
  reviewer: {
    select: {
      id: true,
      nickname: true,
      phone: true
    }
  }
} satisfies Prisma.OrderIncidentExpenseReviewInclude

const incidentVendorSettlementInclude = {
  expense: true,
  incident: true,
  operationRecord: true,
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
} satisfies Prisma.OrderIncidentVendorSettlementLedgerInclude

type RenewalWithRelations = Prisma.OrderExtensionRequestGetPayload<{
  include: typeof renewalInclude
}>

type IncidentWithRelations = Prisma.OrderIncidentReportGetPayload<{
  include: typeof incidentInclude
}>

type IncidentResolutionWithRelations = Prisma.OrderIncidentResolutionLedgerGetPayload<{
  include: typeof incidentResolutionInclude
}>

type IncidentExpenseWithRelations = Prisma.OrderIncidentExpenseReviewGetPayload<{
  include: typeof incidentExpenseInclude
}>

type IncidentVendorSettlementWithRelations = Prisma.OrderIncidentVendorSettlementLedgerGetPayload<{
  include: typeof incidentVendorSettlementInclude
}>

type IncidentHandlingTemplate = {
  code: string
  label: string
  taskType: 'incident_followup' | 'repair' | 'cleaning' | 'maintenance' | 'inspection'
  vehicleStatus: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning'
  remark: string
  operationRecord: {
    recordType: 'maintenance' | 'cleaning' | 'accident' | 'inspection'
    title: string
    status: 'pending'
    description: string
  }
}

type ChannelCallbackStatusPayload = {
  jobId: string
  processingStatus: string
  signatureStatus: string
  retryCount: number
  maxRetryCount: number
  nextRetryAt: string | null
  errorMessage: string | null
  channel: string
  channelTransactionNo: string
  idempotentReplay: boolean
}

type IncidentSummaryCountMap = Record<string, number>

type IncidentResolutionSummaryPayload = {
  total: number
  statusCounts: IncidentSummaryCountMap
  claimStatusCounts: IncidentSummaryCountMap
  claimAmount: number
  approvedClaimAmount: number
  compensationAmount: number
  deductGuaranteeAmount: number
}

type IncidentExpenseSummaryPayload = {
  total: number
  statusCounts: IncidentSummaryCountMap
  amount: number
  approvedAmount: number
  taxAmount: number
}

type IncidentVendorSettlementSummaryPayload = {
  total: number
  statusCounts: IncidentSummaryCountMap
  payableAmount: number
  paidAmount: number
  taxAmount: number
}

type IncidentAftersaleSummaryPayload = {
  resolutionSummary: IncidentResolutionSummaryPayload
  expenseSummary: IncidentExpenseSummaryPayload
  vendorSettlementSummary: IncidentVendorSettlementSummaryPayload
}

function generateTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

function generateIncidentReportNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `IR${y}${m}${d}${incidentReportNoAlphabet()}`
}

function getIncidentReportTypeText(reportType: string) {
  return incidentReportTypeText[reportType as IncidentReportType] ?? '异常'
}

function generateResolutionNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `RS${y}${m}${d}${resolutionNoAlphabet()}`
}

function generateExpenseNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `EX${y}${m}${d}${expenseNoAlphabet()}`
}

function generateVendorSettlementNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `VS${y}${m}${d}${vendorSettlementNoAlphabet()}`
}

function generateReconciliationExportNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `ASX${y}${m}${d}${reconciliationExportNoAlphabet()}`
}

function parseOptionalDate(value?: string | null, fieldName = 'dueAt') {
  if (!value) {
    return null
  }

  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(400, `${fieldName} is invalid`)
  }

  return date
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

function yuanToCents(value: number) {
  return Math.round(value * 100)
}

function normalizeJsonArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

function normalizeStringArray(value: string[] | undefined) {
  return value?.map((item) => item.trim()).filter(Boolean)
}

function createEmptyIncidentAftersaleSummary(): IncidentAftersaleSummaryPayload {
  return {
    resolutionSummary: {
      total: 0,
      statusCounts: {},
      claimStatusCounts: {},
      claimAmount: 0,
      approvedClaimAmount: 0,
      compensationAmount: 0,
      deductGuaranteeAmount: 0
    },
    expenseSummary: {
      total: 0,
      statusCounts: {},
      amount: 0,
      approvedAmount: 0,
      taxAmount: 0
    },
    vendorSettlementSummary: {
      total: 0,
      statusCounts: {},
      payableAmount: 0,
      paidAmount: 0,
      taxAmount: 0
    }
  }
}

function incrementSummaryCount(counts: IncidentSummaryCountMap, key: string) {
  counts[key] = (counts[key] ?? 0) + 1
}

function getIncidentSummary(summaryMap: Map<string, IncidentAftersaleSummaryPayload>, incidentId: string) {
  let summary = summaryMap.get(incidentId)
  if (!summary) {
    summary = createEmptyIncidentAftersaleSummary()
    summaryMap.set(incidentId, summary)
  }
  return summary
}

async function buildIncidentAftersaleSummaryMap(app: FastifyInstance, incidentIds: string[]) {
  const summaryMap = new Map<string, IncidentAftersaleSummaryPayload>(
    incidentIds.map((incidentId) => [incidentId, createEmptyIncidentAftersaleSummary()])
  )

  if (incidentIds.length === 0) {
    return summaryMap
  }

  const [resolutions, expenses, settlements] = await Promise.all([
    app.prisma.orderIncidentResolutionLedger.findMany({
      where: {
        incidentId: {
          in: incidentIds
        }
      },
      select: {
        incidentId: true,
        status: true,
        claimStatus: true,
        claimAmount: true,
        approvedClaimAmount: true,
        compensationAmount: true,
        deductGuaranteeAmount: true
      }
    }),
    app.prisma.orderIncidentExpenseReview.findMany({
      where: {
        incidentId: {
          in: incidentIds
        }
      },
      select: {
        incidentId: true,
        status: true,
        amount: true,
        taxAmount: true
      }
    }),
    app.prisma.orderIncidentVendorSettlementLedger.findMany({
      where: {
        incidentId: {
          in: incidentIds
        }
      },
      select: {
        incidentId: true,
        status: true,
        payableAmount: true,
        paidAmount: true,
        taxAmount: true
      }
    })
  ])

  for (const resolution of resolutions) {
    const summary = getIncidentSummary(summaryMap, resolution.incidentId).resolutionSummary
    summary.total += 1
    incrementSummaryCount(summary.statusCounts, resolution.status)
    incrementSummaryCount(summary.claimStatusCounts, resolution.claimStatus)
    summary.claimAmount += centsToYuan(resolution.claimAmount)
    summary.approvedClaimAmount += centsToYuan(resolution.approvedClaimAmount)
    summary.compensationAmount += centsToYuan(resolution.compensationAmount)
    summary.deductGuaranteeAmount += centsToYuan(resolution.deductGuaranteeAmount)
  }

  for (const expense of expenses) {
    const summary = getIncidentSummary(summaryMap, expense.incidentId).expenseSummary
    summary.total += 1
    incrementSummaryCount(summary.statusCounts, expense.status)
    summary.amount += centsToYuan(expense.amount)
    if (expense.status === 'approved') {
      summary.approvedAmount += centsToYuan(expense.amount)
    }
    summary.taxAmount += centsToYuan(expense.taxAmount)
  }

  for (const settlement of settlements) {
    const summary = getIncidentSummary(summaryMap, settlement.incidentId).vendorSettlementSummary
    summary.total += 1
    incrementSummaryCount(summary.statusCounts, settlement.status)
    summary.payableAmount += centsToYuan(settlement.payableAmount)
    summary.paidAmount += centsToYuan(settlement.paidAmount ?? 0)
    summary.taxAmount += centsToYuan(settlement.taxAmount)
  }

  return summaryMap
}

function toProductionCallbackPayload(input: Record<string, unknown>) {
  return input as Prisma.InputJsonValue
}

function createRouteError(statusCode: number, message: string) {
  const error = new Error(message) as Error & { statusCode: number }
  error.statusCode = statusCode
  return error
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

function toFollowUpTaskPayload(task: IncidentWithRelations['followUpTask']) {
  if (!task) {
    return null
  }

  return {
    id: task.id,
    taskNo: task.taskNo,
    orderId: task.orderId,
    taskType: task.taskType,
    status: task.status,
    assigneeId: task.assigneeId,
    dueAt: toIsoString(task.dueAt),
    createdAt: task.createdAt.toISOString()
  }
}

function toOperationRecordPayload(record: IncidentWithRelations['operationRecord']) {
  if (!record) {
    return null
  }

  return {
    id: record.id,
    vehicleId: record.vehicleId,
    recordType: record.recordType,
    title: record.title,
    status: record.status,
    occurredAt: record.occurredAt.toISOString(),
    cost: centsToYuan(record.costCents),
    mileage: record.mileage,
    handlerName: record.handlerName,
    description: record.description,
    attachments: normalizeJsonArray(record.attachments),
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString()
  }
}

function toOrderSummary(order: RenewalWithRelations['order'] | IncidentWithRelations['order']) {
  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    pickupTime: order.pickupTime.toISOString(),
    returnTime: order.returnTime.toISOString(),
    actualAmount: centsToYuan(order.actualAmount)
  }
}

function toCustomerSummary(order: RenewalWithRelations['order'] | IncidentWithRelations['order']) {
  return {
    id: order.account.id,
    nickname: order.account.nickname,
    phone: order.account.phone
  }
}

function toVehicleSummary(order: RenewalWithRelations['order'] | IncidentWithRelations['order']) {
  return {
    id: order.vehicle.id,
    name: order.vehicle.name,
    brand: order.vehicle.brand,
    model: order.vehicle.model,
    status: order.vehicle.status
  }
}

function toStoreSummary(store: RenewalWithRelations['order']['pickupStore']) {
  return {
    id: store.id,
    name: store.name,
    cityId: store.cityId,
    address: store.address
  }
}

function buildIncidentHandlingTemplate(
  incident: Pick<IncidentWithRelations, 'reportNo'>,
  template: Omit<IncidentHandlingTemplate, 'remark' | 'operationRecord'> & {
    operationRecord: Omit<IncidentHandlingTemplate['operationRecord'], 'title' | 'status'>
  }
): IncidentHandlingTemplate {
  const title = `${incident.reportNo} ${template.label}`

  return {
    ...template,
    remark: title,
    operationRecord: {
      ...template.operationRecord,
      title,
      status: 'pending'
    }
  }
}

function buildIncidentHandlingTemplates(
  incident: Pick<IncidentWithRelations, 'reportNo' | 'reportType'>
): IncidentHandlingTemplate[] {
  const reportType = incident.reportType.trim()

  if (reportType === 'accident') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'accident_assessment',
        label: '事故勘察处理',
        taskType: 'inspection',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'accident',
          description: '核实事故地点、损伤范围、责任初判和现场照片'
        }
      }),
      buildIncidentHandlingTemplate(incident, {
        code: 'accident_repair',
        label: '事故维修处理',
        taskType: 'repair',
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'accident',
          description: '记录事故维修项目、费用预估、维修进度和验收材料'
        }
      })
    ]
  }

  if (reportType === 'breakdown' || reportType === 'fault') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'breakdown_repair',
        label: '故障维修处理',
        taskType: 'repair',
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'maintenance',
          description: '排查车辆故障原因、维修方案、费用预估和交付时间'
        }
      })
    ]
  }

  if (reportType === 'rescue') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'rescue_followup',
        label: '救援跟进处理',
        taskType: 'incident_followup',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'inspection',
          description: '确认救援位置、服务方、到场时间、拖车或临时处置结果'
        }
      })
    ]
  }

  if (reportType === 'violation') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'violation_followup',
        label: '违章核查处理',
        taskType: 'incident_followup',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'inspection',
          description: '核对违章时间、地点、驾驶人和处理材料'
        }
      })
    ]
  }

  if (reportType === 'dispute') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'dispute_followup',
        label: '争议协商处理',
        taskType: 'incident_followup',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'inspection',
          description: '梳理争议事实、客户诉求、责任判断和协商记录'
        }
      })
    ]
  }

  return [
    buildIncidentHandlingTemplate(incident, {
      code: 'incident_followup',
      label: '异常跟进处理',
      taskType: 'incident_followup',
      vehicleStatus: 'locked',
      operationRecord: {
        recordType: 'inspection',
        description: '补充异常事实、现场材料、责任判断和后续处理建议'
      }
    })
  ]
}

function toRenewalPayload(renewal: RenewalWithRelations) {
  return {
    id: renewal.id,
    extensionNo: renewal.extensionNo,
    orderId: renewal.orderId,
    orderNo: renewal.order.orderNo,
    requestedDays: renewal.requestedDays,
    originalReturnTime: renewal.originalReturnTime.toISOString(),
    newReturnTime: renewal.newReturnTime.toISOString(),
    dailyPrice: centsToYuan(renewal.dailyPrice),
    totalAmount: centsToYuan(renewal.totalAmount),
    status: renewal.status,
    customer: toCustomerSummary(renewal.order),
    vehicle: toVehicleSummary(renewal.order),
    pickupStore: toStoreSummary(renewal.order.pickupStore),
    returnStore: toStoreSummary(renewal.order.returnStore),
    order: toOrderSummary(renewal.order),
    createdAt: renewal.createdAt.toISOString(),
    updatedAt: renewal.updatedAt.toISOString()
  }
}

function toIncidentPayload(incident: IncidentWithRelations, summary?: IncidentAftersaleSummaryPayload) {
  const payload = {
    id: incident.id,
    reportNo: incident.reportNo,
    orderId: incident.orderId,
    orderNo: incident.order.orderNo,
    reportType: incident.reportType,
    description: incident.description,
    imageUrls: Array.isArray(incident.imageUrls) ? incident.imageUrls : [],
    contactPhone: incident.contactPhone,
    location: {
      address: incident.address,
      latitude: incident.latitude,
      longitude: incident.longitude
    },
    status: incident.status,
    handlingTemplates: buildIncidentHandlingTemplates(incident),
    followUpTask: toFollowUpTaskPayload(incident.followUpTask),
    serviceWorkOrders: incident.serviceWorkOrders.map(workOrder => ({ id: workOrder.id, workOrderNo: workOrder.workOrderNo, serviceCode: workOrder.serviceCode, status: workOrder.status, sourceNo: workOrder.sourceNo })),
    operationRecord: toOperationRecordPayload(incident.operationRecord),
    customer: toCustomerSummary(incident.order),
    vehicle: toVehicleSummary(incident.order),
    pickupStore: toStoreSummary(incident.order.pickupStore),
    returnStore: toStoreSummary(incident.order.returnStore),
    order: toOrderSummary(incident.order),
    createdAt: incident.createdAt.toISOString(),
    updatedAt: incident.updatedAt.toISOString()
  }

  return summary
    ? {
        ...payload,
        resolutionSummary: summary.resolutionSummary,
        expenseSummary: summary.expenseSummary,
        vendorSettlementSummary: summary.vendorSettlementSummary
      }
    : payload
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
    attachments: normalizeJsonArray(resolution.attachments),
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
    attachments: normalizeJsonArray(settlement.attachments),
    paidAmount: settlement.paidAmount === null ? null : centsToYuan(settlement.paidAmount),
    paymentMethod: settlement.paymentMethod ?? '',
    paymentReferenceNo: settlement.paymentReferenceNo ?? '',
    paymentProofAttachments: normalizeJsonArray(settlement.paymentProofAttachments),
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

function toChannelCallbackStatusPayload(
  job: Pick<
    Prisma.ChannelCallbackJobGetPayload<Record<string, never>>,
    | 'id'
    | 'processingStatus'
    | 'signatureStatus'
    | 'retryCount'
    | 'maxRetryCount'
    | 'nextRetryAt'
    | 'errorMessage'
    | 'channel'
    | 'channelTransactionNo'
  >
): ChannelCallbackStatusPayload {
  return {
    jobId: job.id,
    processingStatus: job.processingStatus,
    signatureStatus: job.signatureStatus,
    retryCount: job.retryCount,
    maxRetryCount: job.maxRetryCount,
    nextRetryAt: toIsoString(job.nextRetryAt),
    errorMessage: job.errorMessage ?? null,
    channel: job.channel,
    channelTransactionNo: job.channelTransactionNo,
    idempotentReplay: false
  }
}

async function buildLatestChannelCallbackMap(
  app: FastifyInstance,
  relatedType: string,
  relatedIds: string[]
) {
  const uniqueIds = [...new Set(relatedIds.filter(Boolean))]
  const map = new Map<string, ChannelCallbackStatusPayload>()

  if (uniqueIds.length === 0) {
    return map
  }

  const jobs = await app.prisma.channelCallbackJob.findMany({
    where: {
      relatedType,
      relatedId: {
        in: uniqueIds
      }
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  })

  for (const job of jobs) {
    if (map.has(job.relatedId)) {
      continue
    }
    map.set(job.relatedId, toChannelCallbackStatusPayload(job))
  }

  return map
}

async function findRenewalOrThrow(app: FastifyInstance, id: string) {
  const renewal = await app.prisma.orderExtensionRequest.findUnique({
    where: { id },
    include: renewalInclude
  })

  if (!renewal) {
    throw createHttpError(404, 'renewal not found')
  }

  return renewal
}

async function findIncidentOrThrow(app: FastifyInstance, id: string) {
  const incident = await app.prisma.orderIncidentReport.findUnique({
    where: { id },
    include: incidentInclude
  })

  if (!incident) {
    throw createHttpError(404, 'incident not found')
  }

  return incident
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

async function findIncidentExpenseOrThrow(app: FastifyInstance, id: string) {
  const expense = await app.prisma.orderIncidentExpenseReview.findUnique({
    where: { id },
    include: incidentExpenseInclude
  })

  if (!expense) {
    throw createHttpError(404, 'incident expense review not found')
  }

  return expense
}

async function findIncidentVendorSettlementOrThrow(app: FastifyInstance, id: string) {
  const settlement = await app.prisma.orderIncidentVendorSettlementLedger.findUnique({
    where: { id },
    include: incidentVendorSettlementInclude
  })

  if (!settlement) {
    throw createHttpError(404, 'incident vendor settlement ledger not found')
  }

  return settlement
}

export async function registerAdminOrderAftersaleRoutes(app: FastifyInstance) {
  app.get('/v1/orders/renewals', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listRenewalsQuerySchema.parse(request.query)
    const where: Prisma.OrderExtensionRequestWhereInput = query.status ? { status: query.status } : {}
    const skip = (query.page - 1) * query.pageSize

    const [total, renewals] = await Promise.all([
      app.prisma.orderExtensionRequest.count({ where }),
      app.prisma.orderExtensionRequest.findMany({
        where,
        include: renewalInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      renewals: renewals.map(toRenewalPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/orders/renewals/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = reviewRenewalSchema.parse(request.body)
    const renewal = await findRenewalOrThrow(app, id)
    const nextStatus = body.action === 'approve' ? 'approved' : 'rejected'

    if (!['pending_payment', 'pending', 'submitted'].includes(renewal.status)) {
      throw createHttpError(409, 'renewal is not reviewable')
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      const updatedRenewal = await tx.orderExtensionRequest.update({
        where: { id },
        data: { status: nextStatus },
        include: renewalInclude
      })

      if (body.action === 'approve') {
        await tx.order.update({
          where: { id: renewal.orderId },
          data: {
            returnTime: renewal.newReturnTime
          }
        })
      }

      await tx.orderStatusLog.create({
        data: {
          orderId: renewal.orderId,
          status: renewal.order.status,
          message:
            body.action === 'approve'
              ? `Renewal ${renewal.extensionNo} approved${body.remark ? `: ${body.remark}` : ''}`
              : `Renewal ${renewal.extensionNo} rejected${body.remark ? `: ${body.remark}` : ''}`
        }
      })

      return updatedRenewal
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.renewal.review',
      actorId: request.user.sub,
      targetType: 'order_extension_request',
      targetId: id,
      reason: body.remark,
      before: {
        status: renewal.status,
        orderReturnTime: renewal.order.returnTime.toISOString()
      } as Prisma.InputJsonValue,
      after: {
        status: updated.status,
        orderReturnTime: body.action === 'approve' ? renewal.newReturnTime.toISOString() : renewal.order.returnTime.toISOString()
      } as Prisma.InputJsonValue,
      metadata: {
        action: body.action,
        extensionNo: renewal.extensionNo,
        orderId: renewal.orderId,
        orderNo: renewal.order.orderNo
      } as Prisma.InputJsonValue
    })

    return success({
      ...toRenewalPayload(updated),
      action: body.action,
      remark: body.remark ?? null
    })
  })

  app.get('/v1/orders/incidents', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listIncidentsQuerySchema.parse(request.query)
    const where: Prisma.OrderIncidentReportWhereInput = {}
    if (query.incidentId) {
      where.id = query.incidentId
    }
    if (query.status) {
      where.status = query.status
    }
    if (query.reportType) {
      where.reportType = query.reportType
    }
    if (query.orderId) {
      where.orderId = query.orderId
    }
    if (query.reportNo) {
      where.reportNo = query.reportNo
    }
    const skip = (query.page - 1) * query.pageSize

    const [total, incidents] = await Promise.all([
      app.prisma.orderIncidentReport.count({ where }),
      app.prisma.orderIncidentReport.findMany({
        where,
        include: incidentInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    const summaryMap = await buildIncidentAftersaleSummaryMap(
      app,
      incidents.map((incident) => incident.id)
    )

    return success({
      incidents: incidents.map((incident) => toIncidentPayload(incident, summaryMap.get(incident.id))),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/orders/incidents', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createIncidentReportSchema.parse(request.body)
    const order = await app.prisma.order.findFirst({
      where: {
        OR: [
          { id: body.orderIdOrOrderNo },
          { orderNo: body.orderIdOrOrderNo }
        ]
      },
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
    })

    if (!order) {
      throw createHttpError(404, 'order not found')
    }

    if (!adminIncidentOrderStatuses.includes(order.status as typeof adminIncidentOrderStatuses[number])) {
      throw createHttpError(409, '当前订单状态不可新建异常单')
    }

    const imageUrls = normalizeStringArray(body.images) ?? []
    const address = body.location?.address || order.pickupStore.address || order.returnStore.address

    const created = await app.prisma.$transaction(async (tx) => {
      const incident = await tx.orderIncidentReport.create({
        data: {
          orderId: order.id,
          reportNo: generateIncidentReportNo(),
          reportType: body.reportType,
          description: body.description,
          imageUrls,
          contactPhone: body.contactPhone ?? order.contactPhone,
          address,
          latitude: body.location?.latitude ?? null,
          longitude: body.location?.longitude ?? null,
          status: body.status
        },
        include: incidentInclude
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: order.status,
          message: `运营新建${getIncidentReportTypeText(body.reportType)}异常单 ${incident.reportNo}`
        }
      })

      return incident
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.create',
      actorId: request.user.sub,
      targetType: 'order_incident_report',
      targetId: created.id,
      reason: body.description,
      after: {
        id: created.id,
        reportNo: created.reportNo,
        orderId: created.orderId,
        orderNo: order.orderNo,
        reportType: created.reportType,
        status: created.status,
        contactPhone: created.contactPhone,
        location: {
          address: created.address,
          latitude: created.latitude,
          longitude: created.longitude
        }
      } as Prisma.InputJsonValue,
      metadata: {
        source: 'admin_console',
        reportNo: created.reportNo,
        orderId: created.orderId,
        orderNo: order.orderNo,
        reportType: created.reportType
      } as Prisma.InputJsonValue
    })

    return success(toIncidentPayload(created))
  })

  app.patch('/v1/orders/incidents/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateIncidentStatusSchema.parse(request.body)
    const incident = await findIncidentOrThrow(app, id)
    const dueAt = parseOptionalDate(body.dueAt, 'dueAt')
    const occurredAt = parseOptionalDate(body.operationRecord?.occurredAt, 'occurredAt') ?? new Date()
    const taskType = body.taskType ?? 'incident_followup'

    const result = await app.prisma.$transaction(async (tx) => {
      const task =
        body.createTask === true
          ? await tx.fulfillmentTask.create({
              data: {
                taskNo: generateTaskNo(),
                orderId: incident.orderId,
                taskType,
                status: 'pending',
                dueAt,
                assigneeId: body.assigneeId ?? null,
                createdById: request.user.sub,
                lastNote: body.remark ?? null
              }
            })
          : null

      if (task) {
        const workOrder = await ensureUnifiedServiceWorkOrder(tx, {
          serviceCode: taskType,
          sourceType: 'order_incident_report',
          sourceId: incident.id,
          sourceNo: incident.reportNo,
          incidentReportId: incident.id,
          vehicleId: incident.order.vehicleId,
          createdById: request.user.sub,
          status: 'published',
          requirementSnapshot: { incidentId: incident.id, taskType, remark: body.remark ?? null }
        })
        await tx.fulfillmentTask.update({ where: { id: task.id }, data: { serviceWorkOrderId: workOrder.id } })
      }

      const operationRecord = body.operationRecord
        ? await tx.vehicleOperationRecord.create({
            data: {
              vehicleId: incident.order.vehicleId,
              recordType: body.operationRecord.recordType,
              title: body.operationRecord.title,
              status: body.operationRecord.status,
              occurredAt,
              costCents: yuanToCents(body.operationRecord.cost),
              mileage: body.operationRecord.mileage,
              handlerName: body.operationRecord.handlerName,
              description: body.operationRecord.description,
              attachments: normalizeStringArray(body.operationRecord.attachments) ?? [],
              createdById: request.user.sub
            }
          })
        : null

      if (body.vehicleStatus) {
        await tx.vehicle.update({
          where: { id: incident.order.vehicleId },
          data: { status: body.vehicleStatus }
        })
      }

      const updatedIncident = await tx.orderIncidentReport.update({
        where: { id },
        data: {
          status: body.status,
          ...(task ? { followUpTaskId: task.id } : {}),
          ...(operationRecord ? { operationRecordId: operationRecord.id } : {})
        },
        include: incidentInclude
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: incident.orderId,
          status: incident.order.status,
          message: `Incident ${incident.reportNo} marked ${body.status}${body.remark ? `: ${body.remark}` : ''}`
        }
      })

      if (task) {
        await tx.fulfillmentTaskLog.create({
          data: {
            taskId: task.id,
            action: 'created',
            status: 'pending',
            note: body.remark ?? `created from incident ${incident.reportNo}`,
            operatorId: request.user.sub
          }
        })
      }

      return {
        incident: updatedIncident,
        task,
        operationRecord
      }
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.status.update',
      actorId: request.user.sub,
      targetType: 'order_incident_report',
      targetId: id,
      reason: body.remark,
      before: {
        status: incident.status
      } as Prisma.InputJsonValue,
      after: {
        status: result.incident.status
      } as Prisma.InputJsonValue,
      metadata: {
        reportNo: incident.reportNo,
        orderId: incident.orderId,
        orderNo: incident.order.orderNo,
        createdTaskId: result.task?.id ?? null,
        taskType: result.task?.taskType ?? null,
        assigneeId: result.task?.assigneeId ?? null,
        operationRecordId: result.operationRecord?.id ?? null,
        vehicleId: incident.order.vehicleId,
        vehicleStatus: body.vehicleStatus ?? null,
        vehicleStatusBefore: incident.order.vehicle.status
      } as Prisma.InputJsonValue
    })

    return success({
      ...toIncidentPayload(result.incident),
      remark: body.remark ?? null,
      followUpTask: toFollowUpTaskPayload(result.incident.followUpTask),
      operationRecord: toOperationRecordPayload(result.incident.operationRecord)
    })
  })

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

  app.post('/v1/orders/incidents/:id/resolution', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createIncidentResolutionSchema.parse(request.body)
    const incident = await findIncidentOrThrow(app, id)

    const created = await app.prisma.orderIncidentResolutionLedger.create({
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
        attachments: normalizeStringArray(body.attachments) ?? [],
        status: body.status,
        operatedAt: new Date(),
        operatedById: request.user.sub
      },
      include: incidentResolutionInclude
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
              frozenAmount: {
                gte: locked.deductGuaranteeAmount
              }
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
          })
          if (!guarantee) {
            throw createHttpError(409, 'active guarantee ledger is not enough for incident deduction')
          }
          const walletFreeze = await tx.walletFreezeLedger.findFirst({
            where: {
              accountId: locked.accountId,
              relatedType: 'order_guarantee_ledger',
              relatedId: guarantee.id
            }
          })
          if (!walletFreeze || walletFreeze.remainingAmount < locked.deductGuaranteeAmount) {
            throw createHttpError(409, 'active guarantee wallet freeze is not enough for incident deduction')
          }
          if (currentBalance === null) {
            const account = await tx.account.findUnique({
              where: { id: locked.accountId },
              select: { balance: true }
            })
            if (!account) {
              throw createHttpError(404, 'user not found')
            }
            currentBalance = account.balance
          }
          if (currentBalance < locked.deductGuaranteeAmount) {
            throw createHttpError(409, 'wallet balance is lower than incident guarantee deduction amount')
          }
          currentBalance -= locked.deductGuaranteeAmount
          await tx.account.update({
            where: { id: locked.accountId },
            data: {
              balance: currentBalance
            }
          })
          const transaction = await createWalletTransaction(tx, {
            accountId: locked.accountId,
            type: 'EXPENSE',
            source: 'GUARANTEE_DEDUCTION',
            status: 'success',
            amount: locked.deductGuaranteeAmount,
            balanceAfter: currentBalance,
            description: `Incident guarantee deduction ${locked.resolutionNo}`,
            relatedType: 'order_guarantee_ledger',
            relatedId: guarantee.id
          })
          const nextFrozenAmount = guarantee.frozenAmount - locked.deductGuaranteeAmount
          const nextDeductedAmount = guarantee.deductedAmount + locked.deductGuaranteeAmount
          await tx.orderGuaranteeLedger.update({
            where: { id: guarantee.id },
            data: {
              status: nextFrozenAmount > 0 ? 'partially_deducted' : 'deducted',
              frozenAmount: nextFrozenAmount,
              deductedAmount: nextDeductedAmount,
              operationRemark: body.remark ?? null,
              operatedAt: new Date(),
              operatedById: request.user.sub
            }
          })
          const nextFreezeRemainingAmount = walletFreeze.remainingAmount - locked.deductGuaranteeAmount
          await tx.walletFreezeLedger.update({
            where: { id: walletFreeze.id },
            data: {
              status: nextFreezeRemainingAmount > 0 ? 'active' : 'deducted',
              remainingAmount: nextFreezeRemainingAmount,
              deductedAmount: walletFreeze.deductedAmount + locked.deductGuaranteeAmount,
              deductReason: body.remark ?? null,
              operatedAt: new Date(),
              operatedById: request.user.sub
            }
          })
          await createFinancialPosting(tx, {
            postingType: 'guarantee_deduct',
            direction: 'outbound',
            amount: locked.deductGuaranteeAmount,
            accountId: locked.accountId,
            orderId: locked.orderId,
            orderNo: locked.orderNo,
            relatedType: 'order_guarantee_ledger',
            relatedId: guarantee.id,
            channel: 'wallet',
            channelTransactionNo: transaction.id,
            idempotencyKey: `order_incident_resolution_ledger:${locked.id}:guarantee_deduct:${guarantee.id}`,
            description: `Incident guarantee deduction ${locked.resolutionNo}`,
            metadata: {
              resolutionNo: locked.resolutionNo,
              guaranteeNo: guarantee.guaranteeNo,
              walletTransactionId: transaction.id,
              walletFreezeLedgerId: walletFreeze.id
            } as Prisma.InputJsonValue
          })
        }
      }

      return tx.orderIncidentResolutionLedger.update({
        where: { id },
        data: {
          status: body.status,
          settledAt: body.status === 'settled' ? new Date() : locked.settledAt,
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

  app.get('/v1/orders/incidents/vendor-settlements', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listIncidentVendorSettlementsQuerySchema.parse(request.query)
    const where = buildIncidentVendorSettlementWhere(query)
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

  app.get('/v1/orders/incidents/reconciliation/export', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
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

  app.post('/v1/orders/incidents/expenses/:id/vendor-settlement', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createIncidentVendorSettlementSchema.parse(request.body)
    const expense = await findIncidentExpenseOrThrow(app, id)
    const plannedPayAt = parseOptionalDate(body.plannedPayAt, 'plannedPayAt')

    if (expense.status !== 'approved') {
      throw createHttpError(409, 'incident expense review is not approved')
    }

    const existing = await app.prisma.orderIncidentVendorSettlementLedger.findUnique({
      where: { expenseId: id },
      select: { id: true }
    })
    if (existing) {
      throw createHttpError(409, 'incident expense vendor settlement already exists')
    }

    const created = await app.prisma.orderIncidentVendorSettlementLedger.create({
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
        attachments: normalizeStringArray(body.attachments) ?? [],
        status: body.status,
        operatedAt: new Date(),
        operatedById: request.user.sub
      },
      include: incidentVendorSettlementInclude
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

  app.patch('/v1/orders/incidents/vendor-settlements/:id/payment-proof', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateIncidentVendorSettlementPaymentProofSchema.parse(request.body)
    const existing = await findIncidentVendorSettlementOrThrow(app, id)

    if (existing.status !== 'confirmed') {
      throw createHttpError(409, 'incident vendor settlement ledger is not confirmed')
    }

    const paidAmount = yuanToCents(body.paidAmount)
    if (paidAmount > existing.payableAmount) {
      throw createHttpError(409, 'paid amount cannot exceed payable amount')
    }

    const now = new Date()
    const paymentProofAttachments = normalizeStringArray(body.paymentProofAttachments) ?? []
    const updated = await app.prisma.orderIncidentVendorSettlementLedger.update({
      where: { id },
      data: {
        status: 'paid',
        paidAmount,
        paymentMethod: body.paymentMethod,
        paymentReferenceNo: body.paymentReferenceNo,
        paymentProofAttachments,
        paymentRemark: body.paymentRemark ?? null,
        paidAt: now,
        paidById: request.user.sub,
        settledAt: now,
        operatedAt: now,
        operatedById: request.user.sub
      },
      include: incidentVendorSettlementInclude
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
          throw createRouteError(404, 'incident vendor settlement ledger not found')
        }
        return {
          settlement,
          job: existingJob,
          idempotentReplay: true
        }
      }

      try {
        const result = await processVendorPaymentCallback(tx, {
          settlementId: id,
          operatorId: request.user.sub,
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo,
          paidAmount: body.paidAmount,
          paymentMethod: body.paymentMethod,
          paymentReferenceNo: body.paymentReferenceNo,
          paymentProofAttachments: normalizeStringArray(body.paymentProofAttachments) ?? [],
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
      } catch (error) {
        const message = error instanceof Error ? error.message : 'process vendor payment callback failed'
        const job = await upsertChannelCallbackJob(tx, {
          businessType: 'vendor_payment',
          channel: body.channel,
          channelTransactionNo: body.channelTransactionNo,
          signatureStatus: 'verified',
          processingStatus: 'retry_scheduled',
          relatedType: 'order_incident_vendor_settlement_ledger',
          relatedId: id,
          idempotencyKey,
          requestPayload,
          errorMessage: message,
          retryCount: 1,
          nextRetryAt: getNextRetryAt(1)
        })
        return {
          settlement: null,
          job,
          idempotentReplay: false,
          error
        }
      }
    })

    if (processed.error || !processed.settlement) {
      throw processed.error ?? createRouteError(500, 'process vendor payment callback failed')
    }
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
        paymentProofAttachments: normalizeStringArray(body.paymentProofAttachments) ?? [],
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
  app.patch('/v1/orders/incidents/vendor-settlements/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateIncidentVendorSettlementStatusSchema.parse(request.body)
    const existing = await findIncidentVendorSettlementOrThrow(app, id)

    if (CLOSED_VENDOR_SETTLEMENT_STATUSES.includes(existing.status as typeof CLOSED_VENDOR_SETTLEMENT_STATUSES[number])) {
      throw createHttpError(409, 'incident vendor settlement ledger is closed')
    }
    if (existing.status === body.status) {
      throw createHttpError(409, 'incident vendor settlement status is unchanged')
    }

    const updated = await app.prisma.orderIncidentVendorSettlementLedger.update({
      where: { id },
      data: {
        status: body.status,
        settledAt: body.status === 'paid' ? new Date() : existing.settledAt,
        operatedAt: new Date(),
        operatedById: request.user.sub
      },
      include: incidentVendorSettlementInclude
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
