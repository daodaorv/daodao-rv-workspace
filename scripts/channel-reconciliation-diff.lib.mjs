import fs from 'node:fs'
import path from 'node:path'

const INTERNAL_TRANSACTION_ALIASES = [
  'channeltransactionno',
  'channel_transaction_no',
  'transactionid',
  'transaction_id',
  'paymentno',
  'payment_no',
  'refundno',
  'refund_no',
  'postingno',
  'posting_no',
  'relatedid',
  'related_id'
]
const CHANNEL_TRANSACTION_ALIASES = [
  'transaction_id',
  'transaction_no',
  'trade_no',
  'out_trade_no',
  'channel_transaction_no',
  'payment_no',
  'refund_no'
]
const CHANNEL_AMOUNT_ALIASES = [
  'amount',
  'total_amount',
  'order_amount',
  'settlement_amount',
  'refund_amount'
]
const STATUS_ALIASES = ['status', 'trade_state', 'trade_status', 'transaction_status', 'payment_status', 'refund_status']
const INTERNAL_RECONCILIATION_CATEGORIES = new Set(['payment', 'refund'])
const DIFFERENCE_REVIEW_ACTIONS = {
  duplicate_channel_transaction: '检查渠道账单是否重复导出或存在重复行',
  amount_mismatch: '核对渠道实收/实退金额、手续费和退款拆分',
  internal_missing: '检查支付回调、退款回调或财务入账是否漏入库',
  channel_missing: '检查渠道账单下载范围、交易状态或内部交易是否未成功'
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeHeader(value) {
  return normalizeString(value)
    .replace(/^\uFEFF/, '')
    .replace(/^"(.*)"$/, '$1')
    .replace(/[\s-]/g, '_')
    .toLowerCase()
}

function parseCsvLine(line) {
  const values = []
  let current = ''
  let inQuotes = false

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    const next = line[index + 1]

    if (char === '"' && inQuotes && next === '"') {
      current += '"'
      index += 1
      continue
    }

    if (char === '"') {
      inQuotes = !inQuotes
      continue
    }

    if (char === ',' && !inQuotes) {
      values.push(current)
      current = ''
      continue
    }

    current += char
  }

  values.push(current)
  return values.map((value) => normalizeString(value))
}

function parseDelimitedRows(source) {
  const lines = normalizeString(source).split(/\r?\n/).filter((line) => normalizeString(line))
  if (lines.length === 0) {
    return []
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ','
  const parseLine = delimiter === '\t'
    ? (line) => line.split('\t').map((value) => normalizeString(value))
    : parseCsvLine
  const headers = parseLine(lines[0]).map(normalizeHeader)

  return lines.slice(1).map((line) => {
    const values = parseLine(line)
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']))
  })
}

function readFirstValue(row, aliases) {
  for (const alias of aliases) {
    const value = normalizeString(row[normalizeHeader(alias)])
    if (value) {
      return value
    }
  }

  return ''
}

function amountToCents(value) {
  const normalized = normalizeString(value).replace(/[,¥￥$]/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return null
  }

  const sign = normalized.startsWith('-') ? -1 : 1
  const unsigned = normalized.replace(/^-/, '')
  const [yuan, cents = ''] = unsigned.split('.')
  return sign * (Number(yuan) * 100 + Number(cents.padEnd(2, '0').slice(0, 2)))
}

function centsToYuan(cents) {
  return Number((cents / 100).toFixed(2))
}

function normalizeInternalRows(internalCsv, channel) {
  const normalizedChannel = normalizeString(channel).toLowerCase()

  return parseDelimitedRows(internalCsv)
    .filter((row) => {
      const category = normalizeString(row.category).toLowerCase()
      const source = normalizeString(row.source).toLowerCase()
      return INTERNAL_RECONCILIATION_CATEGORIES.has(category) && (!normalizedChannel || source === normalizedChannel)
    })
    .map((row) => ({
      transactionId: readFirstValue(row, INTERNAL_TRANSACTION_ALIASES),
      amountCents: amountToCents(row.amount),
      source: normalizeString(row.source),
      status: normalizeString(row.status),
      raw: row
    }))
    .filter((row) => row.transactionId && row.amountCents !== null)
}

function normalizeChannelRows(channelCsv) {
  return parseDelimitedRows(channelCsv)
    .map((row) => ({
      transactionId: readFirstValue(row, CHANNEL_TRANSACTION_ALIASES),
      amountCents: amountToCents(readFirstValue(row, CHANNEL_AMOUNT_ALIASES)),
      status: readFirstValue(row, STATUS_ALIASES),
      raw: row
    }))
    .filter((row) => row.transactionId && row.amountCents !== null)
}

function groupByTransactionId(rows) {
  const groups = new Map()

  for (const row of rows) {
    const existing = groups.get(row.transactionId) ?? []
    existing.push(row)
    groups.set(row.transactionId, existing)
  }

  return groups
}

function withReviewAction(difference) {
  return {
    ...difference,
    reviewAction: DIFFERENCE_REVIEW_ACTIONS[difference.type] ?? '人工复核差异来源'
  }
}

export function buildChannelReconciliationDiff({ internalCsv, channelCsv, channel = '' }) {
  const internalRows = normalizeInternalRows(internalCsv, channel)
  const channelRows = normalizeChannelRows(channelCsv)
  const internalGroups = groupByTransactionId(internalRows)
  const channelGroups = groupByTransactionId(channelRows)
  const differences = []
  const matches = []

  for (const [transactionId, rows] of channelGroups) {
    if (rows.length > 1) {
      differences.push(withReviewAction({
        type: 'duplicate_channel_transaction',
        transactionId,
        channelRowCount: rows.length,
        channelAmount: centsToYuan(rows[0].amountCents),
        status: rows[0].status
      }))
    }
  }

  for (const [transactionId, internalGroup] of internalGroups) {
    const internalRow = internalGroup[0]
    const channelRow = channelGroups.get(transactionId)?.[0]

    if (!channelRow) {
      continue
    }

    if (internalRow.amountCents !== channelRow.amountCents) {
      differences.push(withReviewAction({
        type: 'amount_mismatch',
        transactionId,
        internalAmount: centsToYuan(internalRow.amountCents),
        channelAmount: centsToYuan(channelRow.amountCents),
        internalStatus: internalRow.status,
        channelStatus: channelRow.status
      }))
      continue
    }

    matches.push({
      transactionId,
      amount: centsToYuan(internalRow.amountCents),
      internalStatus: internalRow.status,
      channelStatus: channelRow.status
    })
  }

  for (const [transactionId, channelGroup] of channelGroups) {
    if (!internalGroups.has(transactionId)) {
      differences.push(withReviewAction({
        type: 'internal_missing',
        transactionId,
        channelAmount: centsToYuan(channelGroup[0].amountCents),
        channelStatus: channelGroup[0].status
      }))
    }
  }

  for (const [transactionId, internalGroup] of internalGroups) {
    if (!channelGroups.has(transactionId)) {
      differences.push(withReviewAction({
        type: 'channel_missing',
        transactionId,
        internalAmount: centsToYuan(internalGroup[0].amountCents),
        internalStatus: internalGroup[0].status
      }))
    }
  }

  const summary = {
    internalCount: internalRows.length,
    channelCount: channelRows.length,
    matchedCount: matches.length,
    amountMismatchCount: differences.filter((item) => item.type === 'amount_mismatch').length,
    internalMissingCount: differences.filter((item) => item.type === 'internal_missing').length,
    channelMissingCount: differences.filter((item) => item.type === 'channel_missing').length,
    duplicateChannelTransactionCount: differences.filter((item) => item.type === 'duplicate_channel_transaction').length,
    totalDifferenceCount: differences.length
  }

  return {
    channel: normalizeString(channel) || null,
    summary,
    matches,
    differences
  }
}

export function loadChannelReconciliationDiffFromFiles({ internalPath, channelPath, channel = '' }) {
  const resolvedInternalPath = path.resolve(process.cwd(), normalizeString(internalPath))
  const resolvedChannelPath = path.resolve(process.cwd(), normalizeString(channelPath))

  return buildChannelReconciliationDiff({
    internalCsv: fs.readFileSync(resolvedInternalPath, 'utf8'),
    channelCsv: fs.readFileSync(resolvedChannelPath, 'utf8'),
    channel
  })
}

export function summarizeChannelReconciliationDiff(diff) {
  return [
    `Channel reconciliation diff: internal ${diff.summary.internalCount}`,
    `channel ${diff.summary.channelCount}`,
    `matched ${diff.summary.matchedCount}`,
    `differences ${diff.summary.totalDifferenceCount}`
  ].join(', ')
}
