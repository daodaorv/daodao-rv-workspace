const refundStatuses = new Map([
  ['pending', '待审核'], ['pending_review', '待审核'], ['approved', '已审核'],
  ['submitting', '提交中'], ['processing', '退款处理中'], ['succeeded', '已退款'],
  ['failed', '退款失败'], ['rejected', '已驳回'], ['closed', '已关闭'], ['abnormal', '退款异常']
])

const settlementStatuses = new Map([['completed', '已结算'], ['pending', '待结算'], ['processing', '结算处理中'], ['failed', '结算失败']])

const additionalChargeStatuses = new Map([['pending_review', '待员工复核'],['pending_confirmation', '待客户确认'], ['pending_payment', '待支付'], ['paid', '已支付'], ['cancelled', '已撤销']])

export function getAdditionalChargeStatusName(status?: string | null) {
  return additionalChargeStatuses.get(status?.trim().toLowerCase() ?? '') ?? '费用状态待核查'
}

const guaranteeLedgerTitles = new Map([['rental_deposit', '车辆保证金台账'], ['violation_deposit', '违章保证金台账']])

export function getGuaranteeLedgerTitle(type: string) {
  return guaranteeLedgerTitles.get(type) ?? '保证金台账类型待核查'
}

const refundReasons = new Map([
  ['customer', '客户取消'], ['admin', '管理员取消'], ['timeout', '支付超时'],
  ['contract_refusal', '拒签租赁合同'], ['pickup_refusal', '拒绝取车'], ['inventory_refusal', '库存确认未通过'],
  ['用户取消租赁订单', '客户取消'], ['管理端取消租赁订单', '管理员取消'], ['pc 管理端取消订单', '管理员取消'], ['admin-console detail cancel', '管理员取消'],
  ['用户明确拒签租赁主合同', '拒签租赁合同'], ['无库存', '库存确认未通过'],
  ['订单创建后30分钟内未完成支付，订单自动取消', '支付超时'],
  ['支付成功后4小时内未确认库存，订单自动取消并原路退款', '库存确认超时']
])

export function getRefundStatusName(status?: string | null) {
  return status?.trim() ? refundStatuses.get(status.trim().toLowerCase()) ?? '退款状态待核查' : '无退款'
}

export function getRefundSettlementStatusName(status?: string | null) {
  return settlementStatuses.get(status?.trim().toLowerCase() ?? '') ?? '待核查'
}

export function getBenefitRefundStatusName(status?: string | null) {
  const value = status?.trim().toLowerCase()
  if (value === 'none') return '无需返还'
  if (value === 'completed') return '已返还'
  if (value === 'pending') return '待返还'
  return '返还状态待核查'
}

export function getRefundReasonText(reason?: string | null) {
  const text = reason?.trim()
  if (!text) return '未填写原因'
  return refundReasons.get(text.toLowerCase()) ?? (/^(?:unknown|constructor|__proto__|[a-z][a-z0-9]*(?:[_-][a-z0-9]+)+)$/i.test(text) ? '退款原因待核查' : text)
}
