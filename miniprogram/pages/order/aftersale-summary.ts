import type { OrderAftersaleSummary, OrderAftersaleTimelineItem } from '../../types/order'
import { buildRentalLifecycleStatusPayload } from '../../types/rental-contract.ts'
import { getPublicRefundReason } from './refund-summary.ts'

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

export function canStartIncidentPayment(orderStatus: string | undefined, item: { status: string; expiresAt: string | null }, now = Date.now()) {
  return orderStatus === 'settled_pending_payment' && item.status === 'pending' && (!item.expiresAt || Date.parse(item.expiresAt) > now)
}

const incidentPaymentStatusLabels = new Map([['pending', '待支付'], ['paid', '已支付'], ['expired', '已失效']])
const guaranteeTypeLabels = new Map([['rental_deposit', '车辆保证金'], ['violation_deposit', '违章保证金']])
const guaranteeStatusLabels = new Map(Object.entries({
  unpaid: '待支付', pending: '待支付确认', frozen: '已冻结', partially_deducted: '部分扣减', deducted: '已扣减',
  refund_pending: '原路退款处理中', released: '已释放', manual_refund_review: '待人工核实', failed: '支付未完成', cancelled: '已取消'
}))

export function getGuaranteeTypeText(type: string) {
  return guaranteeTypeLabels.get(type) ?? '保证金类型待核查'
}

export function getGuaranteeStatusText(status: string) {
  return guaranteeStatusLabels.get(status) ?? '保证金状态待核查'
}

export function canStartGuaranteePayment(item: { guaranteeType: string; status: string; canPay: boolean }) {
  return item.canPay === true && guaranteeTypeLabels.has(item.guaranteeType) && ['unpaid', 'pending'].includes(item.status)
}

export function getIncidentPaymentStatusText(item: { status: string; expiresAt: string | null; pendingPaymentNo?: string | null }, now = Date.now()) {
  if (item.pendingPaymentNo) return '在线付款待核验'
  if (item.status === 'pending' && item.expiresAt) {
    const deadline = Date.parse(item.expiresAt)
    if (!Number.isFinite(deadline)) return '补款状态待核查'
    if (deadline <= now) return '已失效'
  }
  return incidentPaymentStatusLabels.get(item.status) ?? '补款状态待核查'
}

const additionalChargeStatusLabels = new Map([
  ['pending_review', '待门店审核'],
  ['pending_confirmation', '待确认'], ['pending_payment', '待支付'], ['paid', '已支付']
])

export function getAdditionalChargeStatusText(status?: string | null) {
  const code = status?.trim().toLowerCase() ?? ''
  return code === 'cancelled' ? '已撤销' : additionalChargeStatusLabels.get(code) ?? '费用状态待核查'
}

const renewalStatusText: Record<string, string> = {
  approved: '已通过',
  paid: '已支付',
  pending: '待审核',
  pending_payment: '待支付',
  pending_review: '待审核',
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

const commonTimelineStatus = new Map([
  ['pending', '待处理'], ['pending_review', '待审核'], ['pending_payment', '待支付'],
  ['accepted', '已接单'], ['in_progress', '进行中'], ['processing', '处理中'],
  ['approved', '已批准'], ['rejected', '已拒绝'], ['paid', '已支付'],
  ['draft', '草稿'], ['confirmed', '已确认'], ['ready', '待取车'], ['in_use', '使用中'],
  ['suspended', '已暂停'], ['settled_pending_payment', '待补款'], ['settled', '已结算'],
  ['completed', '已完成'], ['cancelled', '已取消'], ['closed', '已关闭'], ['expired', '已过期'],
  ['frozen', '已冻结'], ['partially_deducted', '部分扣减'], ['deducted', '已扣减'],
  ['refund_pending', '待退款'], ['released', '已释放'], ['refunded', '已退款'], ['failed', '失败']
])

function getDisplayLabel(labels: Record<string, string>, code: string, fallback: string) {
  return Object.prototype.hasOwnProperty.call(labels, code) ? labels[code] : fallback
}

function getTimelineStatus(category: string, status: string) {
  if (category === 'order_status') return buildRentalLifecycleStatusPayload(status).name
  if (category === 'renewal' && Object.prototype.hasOwnProperty.call(renewalStatusText, status)) return renewalStatusText[status]
  if (category === 'incident_reported' && Object.prototype.hasOwnProperty.call(incidentStatusText, status)) return incidentStatusText[status]
  return commonTimelineStatus.get(status) ?? '待核查'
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
    const statusText = getDisplayLabel(renewalStatusText, latestRenewal.status, '续租状态待核查')
    rows.push({
      label: '续租申请',
      value: `${statusText}，${latestRenewal.requestedDays}天，${formatAmount(latestRenewal.totalAmount)}`
    })
  }

  const latestIncident = summary.incidents?.latest
  if (latestIncident) {
    rows.push({
      label: '异常申报',
      value: `${getDisplayLabel(incidentTypeText, latestIncident.reportType, '异常')}${getDisplayLabel(incidentStatusText, latestIncident.status, '状态待核查')}`
    })
  }

  const latestResolution = summary.resolutions?.latest
  if (latestResolution) {
    const resolutionParts = [getDisplayLabel(claimStatusText, latestResolution.claimStatus, '理赔状态待核查')]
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
      description: item.category === 'order_status' && item.status === 'cancelled' && item.description
        ? getPublicRefundReason(item.description)
        : item.description ?? '',
      occurredAt: formatTimelineTime(item.occurredAt),
      amountText: hasPositiveAmount(item.amount) ? formatAmount(item.amount) : '',
      status: getTimelineStatus(item.category, item.status)
    }))

  if (items.length === 0) {
    return null
  }

  return {
    title: '售后时间线',
    items
  }
}
