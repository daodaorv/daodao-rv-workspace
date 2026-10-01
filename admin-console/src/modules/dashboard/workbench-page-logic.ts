import type { AdminWorkbenchPayload } from '@/api/types/dashboard'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'

export type AdminWorkbenchSummary = AdminWorkbenchPayload['summary']

export type AdminWorkbenchQuickAction = {
  key: string
  title: string
  helper: string
  to: string
}

export type AdminWorkbenchTodoItem = {
  key: string
  title: string
  value: string
  helper: string
  to: string
  emphasis?: 'warning' | 'success' | 'neutral'
}

export type AdminWorkbenchRiskItem = {
  key: string
  title: string
  description: string
  to: string
  level: 'warning' | 'info'
}

const EMPTY_SUMMARY: AdminWorkbenchSummary = {
  total: 0,
  pending: 0,
  accepted: 0,
  inProgress: 0,
  completed: 0,
  unassigned: 0,
  pendingPaymentReviews: 0,
  pendingWalletWithdrawals: 0
}

type UnsafeWorkbenchPayload = Partial<{
  summary: Partial<Record<keyof AdminWorkbenchSummary, unknown>>
  recentTasks: unknown
}>

type UnsafeRecord = Record<string, unknown>

export function evaluateAdminWorkbenchLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function isPlainRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNullableString(value: unknown) {
  if (value === null || value === undefined) {
    return null
  }

  return typeof value === 'string' ? value.trim() : null
}

function normalizeStatus(value: unknown): FulfillmentTaskRecord['status'] {
  if (typeof value === 'string') {
    return {
      code: value.trim(),
      name: ''
    }
  }

  if (!isPlainRecord(value)) {
    return {
      code: '',
      name: ''
    }
  }

  return {
    code: normalizeString(value.code),
    name: normalizeString(value.name)
  }
}

export function normalizeAdminWorkbenchTask(value: unknown): FulfillmentTaskRecord | null {
  if (!isPlainRecord(value)) {
    return null
  }

  return {
    id: normalizeString(value.id),
    taskNo: normalizeString(value.taskNo),
    taskType: normalizeString(value.taskType) as FulfillmentTaskRecord['taskType'],
    taskTypeName: normalizeString(value.taskTypeName),
    status: normalizeStatus(value.status),
    orderId: normalizeNullableString(value.orderId),
    orderNo: normalizeNullableString(value.orderNo),
    orderStatus: normalizeStatus(value.orderStatus),
    vehicleId: normalizeNullableString(value.vehicleId),
    vehicleName: normalizeNullableString(value.vehicleName),
    storeId: normalizeString(value.storeId),
    storeName: normalizeString(value.storeName),
    pickupTime: normalizeString(value.pickupTime),
    returnTime: normalizeString(value.returnTime),
    dueAt: normalizeNullableString(value.dueAt),
    assigneeId: normalizeNullableString(value.assigneeId),
    assigneeName: normalizeNullableString(value.assigneeName),
    assigneePhone: normalizeNullableString(value.assigneePhone),
    applicationId: normalizeNullableString(value.applicationId),
    applicationNo: normalizeNullableString(value.applicationNo),
    applicationType: normalizeNullableString(value.applicationType),
    contactName: normalizeString(value.contactName),
    contactPhone: normalizeString(value.contactPhone),
    remarks: normalizeNullableString(value.remarks),
    note: normalizeNullableString(value.note),
    acceptedAt: normalizeNullableString(value.acceptedAt),
    startedAt: normalizeNullableString(value.startedAt),
    completedAt: normalizeNullableString(value.completedAt),
    cancelledAt: normalizeNullableString(value.cancelledAt),
    completionResult: null,
    createdAt: normalizeString(value.createdAt),
    updatedAt: normalizeString(value.updatedAt)
  }
}

export function normalizeAdminWorkbenchPayload(payload: UnsafeWorkbenchPayload) {
  const sourceSummary = payload.summary ?? {}
  const summary: AdminWorkbenchSummary = {
    total: normalizeNumber(sourceSummary.total),
    pending: normalizeNumber(sourceSummary.pending),
    accepted: normalizeNumber(sourceSummary.accepted),
    inProgress: normalizeNumber(sourceSummary.inProgress),
    completed: normalizeNumber(sourceSummary.completed),
    unassigned: normalizeNumber(sourceSummary.unassigned),
    pendingPaymentReviews: normalizeNumber(sourceSummary.pendingPaymentReviews),
    pendingWalletWithdrawals: normalizeNumber(sourceSummary.pendingWalletWithdrawals)
  }

  return {
    summary,
    recentTasks: Array.isArray(payload.recentTasks)
      ? payload.recentTasks
          .map(normalizeAdminWorkbenchTask)
          .filter((task): task is FulfillmentTaskRecord => Boolean(task))
      : []
  }
}

export function createEmptyAdminWorkbenchSummary() {
  return {
    ...EMPTY_SUMMARY
  }
}

const TASK_TYPE_LABELS: Record<string, string> = {
  pickup: '取车交付记录',
  return: '还车回收记录',
  hosting_verify: '自有车现场核验'
}

const TASK_STATUS_LABELS: Record<string, string> = {
  pending: '待接单',
  accepted: '已接单',
  in_progress: '处理中',
  completed: '已完成',
  cancelled: '已取消'
}

export function createAdminWorkbenchTaskDisplay(task: FulfillmentTaskRecord) {
  const normalizedTask = normalizeAdminWorkbenchTask(task)
  const rowKey = normalizedTask?.id || normalizedTask?.taskNo || 'unknown-task'
  const taskType = normalizedTask?.taskType || ''
  const title = TASK_TYPE_LABELS[taskType] || normalizedTask?.taskTypeName || taskType || '--'
  const orderNo = normalizedTask?.orderNo || normalizedTask?.applicationNo || '--'
  const vehicleName = normalizedTask?.vehicleName || '--'
  const storeName = normalizedTask?.storeName || '--'
  const assigneeName = normalizedTask?.assigneeName || '待分配'
  const statusCode = normalizedTask?.status.code || ''
  const statusName = TASK_STATUS_LABELS[statusCode] || normalizedTask?.status.name || statusCode || '--'

  return {
    rowKey,
    title,
    subtitle: `${orderNo} / ${vehicleName}`,
    storeName,
    assigneeName,
    statusName
  }
}

export function createAdminWorkbenchQuickActions(): AdminWorkbenchQuickAction[] {
  return [
    {
      key: 'fulfillment',
      title: '现场执行记录',
      helper: '回看自动生成记录，处理异常兜底',
      to: '/fulfillment/tasks'
    },
    {
      key: 'order-review',
      title: '支付审核',
      helper: '处理各业务转账凭证与资金回查',
      to: '/orders/review'
    },
    {
      key: 'withdrawals',
      title: '提现审核',
      helper: '查看钱包提现申请与审核结果',
      to: '/wallet/withdrawals'
    },
    {
      key: 'orders',
      title: '租赁订单流转',
      helper: '回到订单主链路处理支付、确认、取还车节点',
      to: '/orders'
    }
  ]
}

export function createAdminWorkbenchTodoItems(summary: AdminWorkbenchSummary): AdminWorkbenchTodoItem[] {
  return [
    {
      key: 'payment-review',
      title: '待支付审核',
      value: String(summary.pendingPaymentReviews),
      helper: '待处理的线下转账凭证审核订单',
      to: '/orders/review',
      emphasis: summary.pendingPaymentReviews > 0 ? 'warning' : 'neutral'
    },
    {
      key: 'wallet-withdrawals',
      title: '待提现审核',
      value: String(summary.pendingWalletWithdrawals),
      helper: '待处理的钱包提现申请',
      to: '/wallet/withdrawals',
      emphasis: summary.pendingWalletWithdrawals > 0 ? 'warning' : 'neutral'
    },
    {
      key: 'unassigned',
      title: '待补执行人记录',
      value: String(summary.unassigned),
      helper: '自动生成后仍缺少执行人的现场记录',
      to: '/fulfillment/tasks?status=pending',
      emphasis: summary.unassigned > 0 ? 'warning' : 'neutral'
    },
    {
      key: 'pending',
      title: '待接收现场记录',
      value: String(summary.pending),
      helper: '已生成但尚未开始处理的现场节点',
      to: '/fulfillment/tasks?status=pending',
      emphasis: summary.pending > 0 ? 'warning' : 'neutral'
    },
    {
      key: 'inflight',
      title: '执行中现场记录',
      value: String(summary.accepted + summary.inProgress),
      helper: '已接单或处理中，需关注现场进展',
      to: '/fulfillment/tasks?status=accepted',
      emphasis: summary.accepted + summary.inProgress > 0 ? 'success' : 'neutral'
    }
  ]
}

export function createAdminWorkbenchRiskItems(summary: AdminWorkbenchSummary): AdminWorkbenchRiskItem[] {
  const items: AdminWorkbenchRiskItem[] = []

  if (summary.pendingPaymentReviews > 0) {
    items.push({
      key: 'payment-review-risk',
      title: '存在待支付审核订单',
      description: `当前有 ${summary.pendingPaymentReviews} 笔线下转账凭证待审核，建议优先处理避免影响订单交付。`,
      to: '/orders/review',
      level: 'warning'
    })
  }

  if (summary.pendingWalletWithdrawals > 0) {
    items.push({
      key: 'wallet-withdrawal-risk',
      title: '存在待提现审核申请',
      description: `当前有 ${summary.pendingWalletWithdrawals} 笔提现申请待审核，建议尽快回查资金状态。`,
      to: '/wallet/withdrawals',
      level: 'info'
    })
  }

  if (summary.unassigned > 0) {
    items.push({
      key: 'unassigned-risk',
      title: '存在未补执行人的现场记录',
      description: `当前还有 ${summary.unassigned} 个现场记录没有执行人，建议检查门店默认执行配置或补录人员，避免漏单。`,
      to: '/fulfillment/tasks?status=pending',
      level: 'warning'
    })
  }

  if (summary.accepted + summary.inProgress > 0) {
    items.push({
      key: 'inflight-risk',
      title: '执行中现场记录需要回看进度',
      description: `当前有 ${summary.accepted + summary.inProgress} 个现场记录处于进行中，PC 端可回看节点进展并处理异常兜底。`,
      to: '/fulfillment/tasks?status=accepted',
      level: 'info'
    })
  }

  if (items.length === 0) {
    items.push({
      key: 'stable',
      title: '当前履约链路相对平稳',
      description: '暂未发现未分配或积压中的关键履约风险，可继续关注资金审核与订单异常。',
      to: '/orders/review',
      level: 'info'
    })
  }

  return items
}
