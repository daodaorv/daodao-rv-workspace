import { requireFinanceAccess } from './mobile-access.js'
import { customAlphabet } from "nanoid";
import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { createFinancialPosting } from "../../services/financial-posting-service.js";
import { buildChannelReconciliationDiff } from "../../services/channel-reconciliation-diff-service.js";
import { centsToYuan, createHttpError, toIsoString } from ".././admin-helpers.js";
import { parseDateBoundary, buildPaymentsWhere, paymentInclude, refundInclude, walletTransactionInclude, writeFinanceAuditLog } from './shared.js'

const reconciliationFileNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const reconciliationDiffNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT = '确认生成渠道对账调整凭证'

const reconciliationExportQuerySchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  status: z.string().trim().optional(),
  paymentMethod: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional()
})

const channelReconciliationDiffSchema = z.object({
  provider: z.string().trim().min(1).max(50),
  internalFileId: z.string().trim().min(1).optional(),
  internalCsv: z.string().trim().min(1).optional(),
  internalFileName: z.string().trim().max(160).optional(),
  channelStatementCsv: z.string().trim().min(1),
  channelStatementFileName: z.string().trim().min(1).max(160).default('channel-statement.csv')
}).refine((value) => Boolean(value.internalFileId || value.internalCsv), {
  message: 'internalFileId or internalCsv is required',
  path: ['internalFileId']
})

const channelReconciliationDifferenceParamsSchema = z.object({
  id: z.string().trim().min(1)
})

const reviewChannelReconciliationDifferenceSchema = z.object({
  action: z.enum(['resolve', 'ignore']),
  remark: z.string().trim().min(1).max(300)
})

const channelReconciliationAdjustmentSchema = z.object({
  remark: z.string().trim().min(1).max(300),
  secondConfirmText: z.string().trim().min(1).max(80)
})

type FinancialPostingExportRow = {
  postingNo: string
  postingType: string
  direction: string
  status: string
  amount: number
  accountId: string
  orderNo: string
  relatedType: string
  relatedId: string
  channel: string
  debitAccountCode: string
  debitAccountName: string
  creditAccountCode: string
  creditAccountName: string
  occurredAt: Date
  description: string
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

function csvEscape(value: unknown) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function buildCsv(rows: Array<Record<string, unknown>>) {
  const headers = [
    'category',
    'paymentNo',
    'refundId',
    'refundNo',
    'postingNo',
    'postingType',
    'direction',
    'orderNo',
    'accountId',
    'source',
    'status',
    'amount',
    'debitAccountCode',
    'debitAccountName',
    'creditAccountCode',
    'creditAccountName',
    'relatedType',
    'relatedId',
    'occurredAt',
    'description'
  ]

  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))
  ].join('\n')
}

function buildFinancialPostingExportWhereSql(input: {
  status?: string
  orderNo?: string
  accountId?: string
  from: Date | null
  to: Date | null
}) {
  const conditions: Prisma.Sql[] = []

  if (input.status) {
    conditions.push(Prisma.sql`\`status\` = ${input.status}`)
  }
  if (input.orderNo) {
    conditions.push(Prisma.sql`COALESCE(\`orderNo\`, '') LIKE ${`%${input.orderNo}%`}`)
  }
  if (input.accountId) {
    conditions.push(Prisma.sql`\`accountId\` = ${input.accountId}`)
  }
  if (input.from) {
    conditions.push(Prisma.sql`COALESCE(\`postedAt\`, \`createdAt\`) >= ${input.from}`)
  }
  if (input.to) {
    conditions.push(Prisma.sql`COALESCE(\`postedAt\`, \`createdAt\`) <= ${input.to}`)
  }

  return conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty
}

async function listFinancialPostingsForReconciliation(
  prismaClient: FastifyInstance['prisma'],
  input: {
    status?: string
    orderNo?: string
    accountId?: string
    from: Date | null
    to: Date | null
  }
) {
  const whereSql = buildFinancialPostingExportWhereSql(input)

  return prismaClient.$queryRaw<FinancialPostingExportRow[]>(Prisma.sql`
    SELECT
      COALESCE(\`postingNo\`, '') AS \`postingNo\`,
      COALESCE(\`postingType\`, '') AS \`postingType\`,
      COALESCE(\`direction\`, '') AS \`direction\`,
      COALESCE(\`status\`, '') AS \`status\`,
      \`amount\` AS \`amount\`,
      COALESCE(\`accountId\`, '') AS \`accountId\`,
      COALESCE(\`orderNo\`, '') AS \`orderNo\`,
      COALESCE(\`relatedType\`, '') AS \`relatedType\`,
      COALESCE(\`relatedId\`, '') AS \`relatedId\`,
      COALESCE(\`channel\`, '') AS \`channel\`,
      COALESCE(\`debitAccountCode\`, '') AS \`debitAccountCode\`,
      COALESCE(\`debitAccountName\`, '') AS \`debitAccountName\`,
      COALESCE(\`creditAccountCode\`, '') AS \`creditAccountCode\`,
      COALESCE(\`creditAccountName\`, '') AS \`creditAccountName\`,
      COALESCE(\`postedAt\`, \`createdAt\`) AS \`occurredAt\`,
      COALESCE(\`description\`, '') AS \`description\`
    FROM \`FinancialPostingLedger\`
    ${whereSql}
    ORDER BY \`createdAt\` DESC, \`id\` DESC
    LIMIT 500
  `)
}

function generateReconciliationFileNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `FRC${y}${m}${d}${reconciliationFileNoAlphabet()}`
}

function generateReconciliationDiffBatchNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `FRD${y}${m}${d}${reconciliationDiffNoAlphabet()}`
}

function toReconciliationFilePayload(file: {
  id: string
  fileNo: string
  fileName: string
  contentType: string
  byteSize: number
  rowCount: number
  createdAt: Date
}) {
  return {
    id: file.id,
    fileNo: file.fileNo,
    fileName: file.fileName,
    contentType: file.contentType,
    byteSize: file.byteSize,
    rowCount: file.rowCount,
    downloadUrl: `/api/admin/v1/finance/reconciliation/files/${file.id}/download`,
    createdAt: file.createdAt.toISOString()
  }
}

function toChannelReconciliationBatchPayload(batch: {
  id: string
  batchNo: string
  provider: string
  status: string
  internalFileId: string | null
  internalFileName: string | null
  channelStatementFileName: string
  createdAt: Date
  differences?: unknown[]
  _count?: {
    differences: number
  }
  pendingDifferenceCount?: number
}) {
  const differenceCount = batch._count?.differences ?? batch.differences?.length ?? 0

  return {
    id: batch.id,
    batchNo: batch.batchNo,
    provider: batch.provider,
    status: batch.status,
    internalFileId: batch.internalFileId,
    internalFileName: batch.internalFileName ?? '',
    channelStatementFileName: batch.channelStatementFileName,
    differenceCount,
    pendingDifferenceCount: batch.pendingDifferenceCount ?? (batch.status === 'pending_review' ? differenceCount : 0),
    createdAt: batch.createdAt.toISOString()
  }
}

function toChannelReconciliationDifferencePayload(difference: {
  id: string
  differenceType: string
  transactionId: string
  internalAmount: number | null
  channelAmount: number | null
  internalStatus: string | null
  channelStatus: string | null
  channelRowCount: number | null
  reviewAction: string
  reviewRemark: string | null
  reviewedById: string | null
  reviewedAt: Date | null
  adjustmentPostingId?: string | null
  adjustmentPostingNo?: string | null
  adjustmentRemark?: string | null
  adjustedById?: string | null
  adjustedAt?: Date | null
  status: string
}) {
  return {
    id: difference.id,
    type: difference.differenceType,
    transactionId: difference.transactionId,
    internalAmount: difference.internalAmount === null ? null : centsToYuan(difference.internalAmount),
    channelAmount: difference.channelAmount === null ? null : centsToYuan(difference.channelAmount),
    internalStatus: difference.internalStatus ?? '',
    channelStatus: difference.channelStatus ?? '',
    channelRowCount: difference.channelRowCount ?? 0,
    reviewAction: difference.reviewAction,
    reviewRemark: difference.reviewRemark ?? '',
    reviewedById: difference.reviewedById ?? '',
    reviewedAt: difference.reviewedAt?.toISOString() ?? '',
    adjustmentPostingId: difference.adjustmentPostingId ?? '',
    adjustmentPostingNo: difference.adjustmentPostingNo ?? '',
    adjustmentRemark: difference.adjustmentRemark ?? '',
    adjustedById: difference.adjustedById ?? '',
    adjustedAt: difference.adjustedAt?.toISOString() ?? '',
    status: difference.status
  }
}

function resolveChannelDifferenceAdjustmentAmount(difference: {
  internalAmount: number | null
  channelAmount: number | null
}) {
  if (typeof difference.internalAmount === 'number' && typeof difference.channelAmount === 'number') {
    return Math.abs(difference.channelAmount - difference.internalAmount)
  }

  if (typeof difference.channelAmount === 'number') {
    return Math.abs(difference.channelAmount)
  }

  if (typeof difference.internalAmount === 'number') {
    return Math.abs(difference.internalAmount)
  }

  return 0
}

function toFinancialPostingPayload(posting: {
  id: string
  postingNo: string
  postingType: string
  direction: string
  status: string
  amount: number
  relatedType: string
  relatedId: string
  channel: string | null
  channelTransactionNo: string | null
  debitAccountCode: string | null
  debitAccountName: string | null
  creditAccountCode: string | null
  creditAccountName: string | null
  description: string
  postedAt: Date
}) {
  return {
    id: posting.id,
    postingNo: posting.postingNo,
    postingType: posting.postingType,
    direction: posting.direction,
    status: posting.status,
    amount: centsToYuan(posting.amount),
    relatedType: posting.relatedType,
    relatedId: posting.relatedId,
    channel: posting.channel ?? '',
    channelTransactionNo: posting.channelTransactionNo ?? '',
    debitAccountCode: posting.debitAccountCode ?? '',
    debitAccountName: posting.debitAccountName ?? '',
    creditAccountCode: posting.creditAccountCode ?? '',
    creditAccountName: posting.creditAccountName ?? '',
    description: posting.description,
    postedAt: posting.postedAt.toISOString()
  }
}

export function registerFinanceGetV1FinanceReconciliationExportRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/reconciliation/export', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.reconciliation.export')
    const query = reconciliationExportQuerySchema.parse(request.query)
    const from = parseDateBoundary(query.from, false)
    const to = parseDateBoundary(query.to, true)
    if ((query.from && !from) || (query.to && !to) || (from && to && from > to)) {
      throw createHttpError(400, '请核对对账起止日期')
    }
    const createdAt = buildCreatedAtRange(from, to)

    const paymentWhere: Prisma.PaymentWhereInput = {
      ...buildPaymentsWhere({
        status: query.status,
        paymentMethod: query.paymentMethod,
        orderNo: query.orderNo,
        accountId: query.accountId,
        page: 1,
        pageSize: 50
      }),
      ...(createdAt
        ? {
            OR: [
              {
                paidAt: createdAt
              },
              {
                paidAt: null,
                createdAt
              }
            ]
          }
        : {})
    }
    const refundWhere: Prisma.PaymentRefundWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.orderNo ? { orderNo: { contains: query.orderNo } } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(createdAt
        ? {
            OR: [
              {
                reviewedAt: createdAt
              },
              {
                reviewedAt: null,
                createdAt
              }
            ]
          }
        : {})
    }
    const walletWhere: Prisma.WalletTransactionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(createdAt ? { createdAt } : {})
    }
    const [payments, refunds, walletTransactions, financialPostings] = await Promise.all([
      app.prisma.payment.findMany({
        where: paymentWhere,
        include: paymentInclude,
        orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      app.prisma.paymentRefund.findMany({
        where: refundWhere,
        include: refundInclude,
        orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      app.prisma.walletTransaction.findMany({
        where: walletWhere,
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      listFinancialPostingsForReconciliation(app.prisma, {
        status: query.status,
        orderNo: query.orderNo,
        accountId: query.accountId,
        from,
        to
      })
    ])

    const paymentRows = payments.map((payment) => ({
      category: 'payment',
      paymentNo: payment.paymentNo,
      refundId: '',
      refundNo: '',
      orderNo: payment.orderNo,
      accountId: payment.order.accountId,
      source: payment.paymentMethod,
      status: payment.status,
      amount: centsToYuan(payment.amount),
      occurredAt: (payment.paidAt ?? payment.createdAt).toISOString(),
      description: `payment ${payment.paymentNo}`
    }))
    const refundRows = refunds.map((refund) => ({
      category: 'refund',
      paymentNo: refund.paymentNo,
      refundId: refund.id,
      refundNo: refund.refundNo,
      orderNo: refund.orderNo,
      accountId: refund.accountId,
      source: 'REFUND',
      status: refund.status,
      amount: centsToYuan(refund.amount),
      occurredAt: (refund.reviewedAt ?? refund.createdAt).toISOString(),
      description: refund.reason
    }))
    const walletRows = walletTransactions.map((transaction) => ({
      category: 'wallet_transaction',
      paymentNo: '',
      refundId: transaction.relatedType === 'payment_refund' ? transaction.relatedId : '',
      refundNo: '',
      orderNo: '',
      accountId: transaction.accountId,
      source: transaction.source,
      status: transaction.status,
      amount: centsToYuan(transaction.amount),
      occurredAt: transaction.createdAt.toISOString(),
      description: transaction.description,
      relatedId: transaction.relatedId,
      relatedType: transaction.relatedType
    }))
    const postingRows = financialPostings.map((posting) => ({
      category: 'financial_posting',
      paymentNo: '',
      refundId: posting.relatedType === 'payment_refund' ? posting.relatedId : '',
      refundNo: '',
      postingNo: posting.postingNo,
      postingType: posting.postingType,
      direction: posting.direction,
      orderNo: posting.orderNo,
      accountId: posting.accountId,
      source: posting.channel,
      status: posting.status,
      amount: centsToYuan(posting.amount),
      debitAccountCode: posting.debitAccountCode,
      debitAccountName: posting.debitAccountName,
      creditAccountCode: posting.creditAccountCode,
      creditAccountName: posting.creditAccountName,
      relatedType: posting.relatedType,
      relatedId: posting.relatedId,
      occurredAt: posting.occurredAt.toISOString(),
      description: posting.description
    }))
    const rows = [...paymentRows, ...refundRows, ...walletRows, ...postingRows]
    const summary = {
      paymentCount: payments.length,
      refundCount: refunds.length,
      walletTransactionCount: walletTransactions.length,
      financialPostingCount: financialPostings.length,
      paymentAmount: centsToYuan(payments.reduce((sum, payment) => sum + payment.amount, 0)),
      refundAmount: centsToYuan(refunds.reduce((sum, refund) => sum + refund.amount, 0)),
      postingAmount: centsToYuan(financialPostings.reduce((sum, posting) => sum + posting.amount, 0)),
      walletIncomeAmount: centsToYuan(
        walletTransactions
          .filter((transaction) => transaction.type === 'INCOME')
          .reduce((sum, transaction) => sum + transaction.amount, 0)
      ),
      walletExpenseAmount: centsToYuan(
        walletTransactions
          .filter((transaction) => transaction.type === 'EXPENSE')
          .reduce((sum, transaction) => sum + transaction.amount, 0)
      )
    }
    const csvText = buildCsv(rows)
    const generatedAt = new Date()
    const file = await app.prisma.$transaction(async tx => {
      const generated = await tx.reconciliationFile.create({
        data: {
          fileNo: generateReconciliationFileNo(),
          scope: 'finance',
          fileName: `finance-reconciliation-${generatedAt.toISOString().slice(0, 10)}.csv`,
          contentType: 'text/csv; charset=utf-8',
          query: query as Prisma.InputJsonValue,
          summary: summary as Prisma.InputJsonValue,
          rowCount: rows.length,
          byteSize: Buffer.byteLength(csvText, 'utf8'),
          csvText
        }
      })

      await writeFinanceAuditLog(tx, { action: 'finance.reconciliation.export', actorId: request.user.sub, targetType: 'reconciliation_file', targetId: generated.id, metadata: { rowCount: rows.length } })
      return generated
    })
    return success({
      generatedAt: generatedAt.toISOString(),
      range: {
        from: toIsoString(from),
        to: toIsoString(to)
      },
      summary,
      rows,
      csvText,
      file: { ...toReconciliationFilePayload(file), downloadUrl: `/api/${mobile ? 'ops' : 'admin'}/v1/finance/reconciliation/files/${file.id}/download` }
    })
  })
}

export function registerFinancePostV1FinanceReconciliationChannelDiffsRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/finance/reconciliation/channel-diffs', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.reconciliation.export')
    const body = channelReconciliationDiffSchema.parse(request.body)
    let internalCsv = body.internalCsv ?? ''
    let internalFileName = body.internalFileName ?? ''
    let internalFileId = body.internalFileId ?? null

    if (body.internalFileId) {
      const internalFile = await app.prisma.reconciliationFile.findUnique({
        where: {
          id: body.internalFileId
        }
      })

      if (!internalFile || internalFile.scope !== 'finance') {
        throw createHttpError(404, 'internal reconciliation file not found')
      }

      internalCsv = internalFile.csvText
      internalFileName = internalFile.fileName
      internalFileId = internalFile.id
    }

    const diff = buildChannelReconciliationDiff({
      internalCsv,
      channelCsv: body.channelStatementCsv,
      channel: body.provider
    })

    const stored = await app.prisma.$transaction(async (tx) => {
      const batch = await tx.channelReconciliationBatch.create({
        data: {
          batchNo: generateReconciliationDiffBatchNo(),
          provider: body.provider,
          status: diff.summary.totalDifferenceCount > 0 ? 'pending_review' : 'matched',
          internalFileId,
          internalFileName,
          channelStatementFileName: body.channelStatementFileName,
          summary: diff.summary as Prisma.InputJsonValue,
          createdById: request.user.sub
        }
      })

      if (diff.differences.length > 0) {
        await tx.channelReconciliationDifference.createMany({
          data: diff.differences.map((difference) => ({
            batchId: batch.id,
            differenceType: difference.type,
            transactionId: difference.transactionId,
            internalAmount: typeof difference.internalAmountCents === 'number' ? difference.internalAmountCents : null,
            channelAmount: typeof difference.channelAmountCents === 'number' ? difference.channelAmountCents : null,
            internalStatus: difference.internalStatus ?? null,
            channelStatus: difference.channelStatus ?? null,
            channelRowCount: difference.channelRowCount ?? null,
            reviewAction: difference.reviewAction,
            status: 'pending_review',
            metadata: {
              internalAmount: difference.internalAmount ?? null,
              channelAmount: difference.channelAmount ?? null
            }
          }))
        })
      }

      const differences = await tx.channelReconciliationDifference.findMany({
        where: {
          batchId: batch.id
        },
        orderBy: [
          {
            createdAt: 'asc'
          },
          {
            id: 'asc'
          }
        ]
      })

      await writeFinanceAuditLog(tx, {
        action: 'finance.reconciliation.channel_diff.import',
        actorId: request.user.sub,
        actorPhone: request.user.phone,
        targetType: 'channel_reconciliation_batch',
        targetId: batch.id,
        after: {
          batchNo: batch.batchNo,
          provider: batch.provider,
          summary: diff.summary,
          differenceCount: differences.length
        },
        metadata: {
          internalFileId,
          internalFileName,
          channelStatementFileName: body.channelStatementFileName
        }
      })

      return {
        batch: {
          ...batch,
          differences
        },
        differences
      }
    })

    return success({
      batch: toChannelReconciliationBatchPayload(stored.batch),
      summary: diff.summary,
      differences: stored.differences.map(toChannelReconciliationDifferencePayload)
    })
  })
}

export function registerFinancePatchV1FinanceReconciliationChannelDifferencesByIdReviewRoute(app: FastifyInstance, mobile = false) {


  app.patch('/v1/finance/reconciliation/channel-differences/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.reconciliation.export')
    const { id } = channelReconciliationDifferenceParamsSchema.parse(request.params)
    const body = reviewChannelReconciliationDifferenceSchema.parse(request.body)
    const nextStatus = body.action === 'resolve' ? 'resolved' : 'ignored'

    const stored = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT b.id FROM ChannelReconciliationBatch b JOIN ChannelReconciliationDifference d ON d.batchId=b.id WHERE d.id=${id} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM ChannelReconciliationDifference WHERE id=${id} FOR UPDATE`
      const existing = await tx.channelReconciliationDifference.findUnique({
        where: {
          id
        },
        include: {
          batch: true
        }
      })

      if (!existing) {
        throw createHttpError(404, 'channel reconciliation difference not found')
      }
      if (existing.status !== 'pending_review') {
        throw createHttpError(409, 'channel reconciliation difference already reviewed')
      }

      const reviewedAt = new Date()
      const difference = await tx.channelReconciliationDifference.update({
        where: {
          id
        },
        data: {
          status: nextStatus,
          reviewRemark: body.remark,
          reviewedById: request.user.sub,
          reviewedAt
        }
      })

      const pendingDifferenceCount = await tx.channelReconciliationDifference.count({
        where: {
          batchId: existing.batchId,
          status: 'pending_review'
        }
      })
      const batchStatus = pendingDifferenceCount === 0 ? 'resolved' : 'partially_resolved'
      const batch = await tx.channelReconciliationBatch.update({
        where: {
          id: existing.batchId
        },
        data: {
          status: batchStatus
        },
        include: {
          _count: {
            select: {
              differences: true
            }
          }
        }
      })

      await writeFinanceAuditLog(tx, {
        action: 'finance.reconciliation.channel_diff.review',
        actorId: request.user.sub,
        actorPhone: request.user.phone,
        targetType: 'channel_reconciliation_difference',
        targetId: difference.id,
        reason: body.remark,
        before: {
          status: existing.status,
          reviewRemark: existing.reviewRemark,
          reviewedById: existing.reviewedById,
          reviewedAt: existing.reviewedAt?.toISOString() ?? null
        },
        after: {
          status: difference.status,
          reviewRemark: difference.reviewRemark,
          reviewedById: difference.reviewedById,
          reviewedAt: difference.reviewedAt?.toISOString() ?? null,
          batchStatus
        },
        metadata: {
          batchId: batch.id,
          batchNo: batch.batchNo,
          provider: batch.provider,
          action: body.action,
          pendingDifferenceCount
        }
      })

      return {
        batch: {
          ...batch,
          pendingDifferenceCount
        },
        difference
      }
    })

    return success({
      batch: toChannelReconciliationBatchPayload(stored.batch),
      difference: toChannelReconciliationDifferencePayload(stored.difference)
    })
  })
}

export function registerFinancePostV1FinanceReconciliationChannelDifferencesByIdAdjustmentRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/finance/reconciliation/channel-differences/:id/adjustment', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.reconciliation.adjust')
    const { id } = channelReconciliationDifferenceParamsSchema.parse(request.params)
    const body = channelReconciliationAdjustmentSchema.parse(request.body)
    if (body.secondConfirmText !== CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT) {
      throw createHttpError(400, 'channel reconciliation adjustment second confirmation mismatch')
    }

    const stored = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM ChannelReconciliationDifference WHERE id=${id} FOR UPDATE`
      const existing = await tx.channelReconciliationDifference.findUnique({
        where: {
          id
        },
        include: {
          batch: true
        }
      })

      if (!existing) {
        throw createHttpError(404, 'channel reconciliation difference not found')
      }
      if (existing.status !== 'resolved') {
        throw createHttpError(409, 'channel reconciliation difference must be resolved before adjustment')
      }
      if (existing.adjustmentPostingId || existing.adjustmentPostingNo) {
        throw createHttpError(409, 'channel reconciliation difference already adjusted')
      }

      const amount = resolveChannelDifferenceAdjustmentAmount(existing)
      if (amount <= 0) {
        throw createHttpError(409, 'channel reconciliation adjustment amount must be positive')
      }

      const posting = await createFinancialPosting(tx, {
        postingType: 'channel_reconciliation_adjustment',
        direction: 'adjustment',
        amount,
        relatedType: 'channel_reconciliation_difference',
        relatedId: existing.id,
        channel: existing.batch.provider,
        channelTransactionNo: existing.transactionId,
        idempotencyKey: `channel_reconciliation_difference:${existing.id}:adjustment`,
        description: `渠道对账差异调整 ${existing.transactionId}`,
        metadata: {
          batchId: existing.batchId,
          batchNo: existing.batch.batchNo,
          provider: existing.batch.provider,
          differenceType: existing.differenceType,
          transactionId: existing.transactionId,
          internalAmount: existing.internalAmount,
          channelAmount: existing.channelAmount,
          reviewRemark: existing.reviewRemark,
          adjustmentRemark: body.remark
        }
      })

      if (!posting) {
        throw createHttpError(409, 'channel reconciliation adjustment posting failed')
      }

      const adjustedAt = new Date()
      const difference = await tx.channelReconciliationDifference.update({
        where: {
          id: existing.id
        },
        data: {
          adjustmentPostingId: posting.id,
          adjustmentPostingNo: posting.postingNo,
          adjustmentRemark: body.remark,
          adjustedById: request.user.sub,
          adjustedAt
        }
      })

      const postingRows = await tx.financialPostingLedger.findMany({
        where: {
          id: posting.id
        },
        take: 1
      })
      const postingRecord = postingRows[0]
      if (!postingRecord) {
        throw createHttpError(409, 'channel reconciliation adjustment posting not found')
      }

      await writeFinanceAuditLog(tx, {
        action: 'finance.reconciliation.channel_diff.adjustment',
        actorId: request.user.sub,
        actorPhone: request.user.phone,
        targetType: 'channel_reconciliation_difference',
        targetId: difference.id,
        reason: body.remark,
        before: {
          status: existing.status,
          adjustmentPostingId: existing.adjustmentPostingId,
          adjustmentPostingNo: existing.adjustmentPostingNo,
          adjustmentRemark: existing.adjustmentRemark,
          adjustedById: existing.adjustedById,
          adjustedAt: existing.adjustedAt?.toISOString() ?? null
        },
        after: {
          status: difference.status,
          adjustmentPostingId: difference.adjustmentPostingId,
          adjustmentPostingNo: difference.adjustmentPostingNo,
          adjustmentRemark: difference.adjustmentRemark,
          adjustedById: difference.adjustedById,
          adjustedAt: difference.adjustedAt?.toISOString() ?? null,
          postingType: postingRecord.postingType,
          amount: postingRecord.amount
        },
        metadata: {
          batchId: existing.batchId,
          batchNo: existing.batch.batchNo,
          provider: existing.batch.provider,
          differenceType: existing.differenceType,
          transactionId: existing.transactionId,
          idempotencyKey: `channel_reconciliation_difference:${existing.id}:adjustment`,
          highRiskSecondConfirm: true,
          secondConfirmText: body.secondConfirmText
        }
      })

      return {
        difference,
        posting: postingRecord
      }
    })

    return success({
      difference: toChannelReconciliationDifferencePayload(stored.difference),
      posting: toFinancialPostingPayload(stored.posting)
    })
  })
}

export function registerFinanceGetV1FinanceReconciliationFilesByIdDownloadRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/reconciliation/files/:id/download', { preHandler: [app.authenticate] }, async (request, reply) => {
    await requireFinanceAccess(app, request, mobile, 'finance.reconciliation.export')
    const { id } = request.params as { id: string }
    const file = await app.prisma.reconciliationFile.findUnique({
      where: { id }
    })

    if (!file || file.scope !== 'finance') {
      throw createHttpError(404, 'reconciliation file not found')
    }

    reply
      .header('content-type', file.contentType)
      .header('content-disposition', `attachment; filename="${file.fileName}"`)
      .send(file.csvText)
  })
}

export function registerOpsReconciliationHistory(app: FastifyInstance) {
  const pagination = z.object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20)
  })
  app.get('/v1/finance/reconciliation/batches', { preHandler: [app.authenticate] }, async request => {
    await requireFinanceAccess(app, request, true, 'finance.reconciliation.export')
    const { page, pageSize } = pagination.parse(request.query)
    const [total, batches] = await Promise.all([
      app.prisma.channelReconciliationBatch.count(),
      app.prisma.channelReconciliationBatch.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: pageSize, skip: (page - 1) * pageSize,
        include: { _count: { select: { differences: true } } }
      })
    ])
    const pending = await app.prisma.channelReconciliationDifference.groupBy({
      by: ['batchId'], where: { batchId: { in: batches.map(batch => batch.id) }, status: 'pending_review' }, _count: true
    })
    const counts = new Map(pending.map(item => [item.batchId, item._count]))
    return success({ items: batches.map(batch => toChannelReconciliationBatchPayload({ ...batch, pendingDifferenceCount: counts.get(batch.id) ?? 0 })), total })
  })
  app.get('/v1/finance/reconciliation/batches/:id/differences', { preHandler: [app.authenticate] }, async request => {
    await requireFinanceAccess(app, request, true, 'finance.reconciliation.export')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { page, pageSize } = pagination.parse(request.query)
    const where = { batchId: id }
    const [total, items] = await Promise.all([
      app.prisma.channelReconciliationDifference.count({ where }),
      app.prisma.channelReconciliationDifference.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: pageSize, skip: (page - 1) * pageSize })
    ])
    return success({ items: items.map(toChannelReconciliationDifferencePayload), total })
  })
}
