import type { OrderAftersaleSummary, OrderAftersaleTimelineItem } from '../../types/order'

export interface AftersaleSummaryRow {
  label: string
  value: string
}

export interface AftersaleSummaryCard {
  title: string
  rows: AftersaleSummaryRow[]
}

export interface AftersaleTimelineDisplayItem {
  title: string
  description: string
  occurredAt: string
  amountText: string
  status: string
}

export interface AftersaleTimelineCard {
  title: string
  items: AftersaleTimelineDisplayItem[]
}

const renewalStatusText: Record<string, string> = {
  approved: '已通过',
  paid: '已通过',
  pending: '待处理',
  pending_payment: '待处理',
  pending_review: '待处理',
  rejected: '未通过',
  cancelled: '已取消'
}

const incidentTypeText: Record<string, string> = {
  accident: '事故',
  breakdown: '故障',
  rescue: '救援',
  violation: '违章',
  dispute: '争议'
}

const incidentStatusText: Record<string, string> = {
  reported: '已提交',
  processing: '处理中',
  resolved: '已处理',
  closed: '已关闭',
  cancelled: '已取消'
}

const claimStatusText: Record<string, string> = {
  not_required: '无需理赔',
  pending: '理赔待处理',
  submitted: '理赔已提交',
  approved: '理赔通过',
  rejected: '理赔未通过',
  settled: '理赔已结清'
}

function formatAmount(value: unknown) {
  const amount = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return `¥${amount.toFixed(2)}`
}

function hasPositiveAmount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function formatTimelineTime(value: string) {
  const isoLike = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/)
  if (isoLike) {
    return `${isoLike[1]} ${isoLike[2]}`
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  const pad = (part: number) => String(part).padStart(2, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('-') + ` ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function buildAftersaleSummaryCard(summary?: OrderAftersaleSummary | null): AftersaleSummaryCard | null {
  if (!summary?.hasAftersale) {
    return null
  }

  const rows: AftersaleSummaryRow[] = []
  const latestRenewal = summary.renewals?.latest
  if (latestRenewal) {
    const statusText = renewalStatusText[latestRenewal.status] ?? latestRenewal.status
    rows.push({
      label: '续租申请',
      value: `${statusText}，${latestRenewal.requestedDays}天，${formatAmount(latestRenewal.totalAmount)}`
    })
  }

  const latestIncident = summary.incidents?.latest
  if (latestIncident) {
    rows.push({
      label: '异常申报',
      value: `${incidentTypeText[latestIncident.reportType] ?? '异常'}${incidentStatusText[latestIncident.status] ?? latestIncident.status}`
    })
  }

  const latestResolution = summary.resolutions?.latest
  if (latestResolution) {
    const resolutionParts = [claimStatusText[latestResolution.claimStatus] ?? latestResolution.claimStatus]
    if (hasPositiveAmount(latestResolution.compensationAmount)) {
      resolutionParts.push(`补偿${formatAmount(latestResolution.compensationAmount)}`)
    } else if (hasPositiveAmount(summary.resolutions?.totalApprovedClaimAmount)) {
      resolutionParts.push(`理赔金额${formatAmount(summary.resolutions.totalApprovedClaimAmount)}`)
    }
    rows.push({
      label: '理赔/赔付',
      value: resolutionParts.join('，')
    })
  }

  if (hasPositiveAmount(summary.expenses?.approvedAmount) || hasPositiveAmount(summary.expenses?.taxAmount)) {
    const expenseParts = [`已审核${formatAmount(summary.expenses?.approvedAmount)}`]
    if (hasPositiveAmount(summary.expenses?.taxAmount)) {
      expenseParts.push(`税额${formatAmount(summary.expenses.taxAmount)}`)
    }
    rows.push({
      label: '费用审核',
      value: expenseParts.join('，')
    })
  }

  if (
    hasPositiveAmount(summary.guarantees?.frozenAmount)
    || hasPositiveAmount(summary.guarantees?.deductedAmount)
    || hasPositiveAmount(summary.guarantees?.releasedAmount)
  ) {
    rows.push({
      label: '保证金',
      value: [
        `冻结${formatAmount(summary.guarantees?.frozenAmount)}`,
        `扣减${formatAmount(summary.guarantees?.deductedAmount)}`,
        `释放${formatAmount(summary.guarantees?.releasedAmount)}`
      ].join('，')
    })
  }

  if (hasPositiveAmount(summary.vendorSettlements?.paidAmount)) {
    rows.push({
      label: '处理进度',
      value: `售后费用已处理${formatAmount(summary.vendorSettlements?.paidAmount)}`
    })
  } else if (hasPositiveAmount(summary.vendorSettlements?.payableAmount)) {
    rows.push({
      label: '处理进度',
      value: `售后费用处理中${formatAmount(summary.vendorSettlements?.payableAmount)}`
    })
  }

  if (rows.length === 0) {
    return null
  }

  return {
    title: '售后进展',
    rows
  }
}

export function buildAftersaleTimelineCard(timeline?: OrderAftersaleTimelineItem[] | null): AftersaleTimelineCard | null {
  if (!Array.isArray(timeline) || timeline.length === 0) {
    return null
  }

  const items = timeline
    .filter((item) => item?.title && item.occurredAt)
    .map((item) => ({
      title: item.title,
      description: item.description ?? '',
      occurredAt: formatTimelineTime(item.occurredAt),
      amountText: hasPositiveAmount(item.amount) ? formatAmount(item.amount) : '',
      status: item.status
    }))

  if (items.length === 0) {
    return null
  }

  return {
    title: '售后时间线',
    items
  }
}
