const states = {
  active: '有效',
  pending: '待办理',
  approved: '已通过',
  rejected: '已驳回',
  paid: '已支付',
  unpaid: '待支付',
  success: '成功',
  succeeded: '成功',
  failed: '失败',
  completed: '已完成',
  refunded: '已退款',
  cancelled: '已取消',
  processing: '处理中',
  released: '已释放',
  frozen: '已冻结',
  deducted: '已扣减',
  settled: '已结算',
  recovered: '已追回',
  pending_review: '待复核',
  resolved: '已处理',
  ignored: '已忽略',
  abnormal: '异常',
  submitting: '提交中',
  partially_recovered: '部分追回',
  partially_released: '部分释放',
  closed: '已关闭'
}
export function financeState(code) {
  return states[String(code || '').toLowerCase()] || '待核对'
}
export function operationKey() {
  return (
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2) +
    '-' +
    Math.random().toString(36).slice(2)
  )
}
function financeDialog(options) {
  return new Promise((resolve, reject) => uni.showModal({ ...options, success: resolve, fail: reject }))
}
export async function confirmFinance(content, editable = false) {
  let remark = ''
  if (editable) {
    const input = await financeDialog({ title: '填写办理说明', editable: true, placeholderText: '请填写办理原因' })
    if (!input.confirm) return null
    remark = input.content?.trim() || ''
    if (!remark) throw new Error('请填写办理原因')
  }
  const confirmed = await financeDialog({ title: '财务操作确认', content: remark ? content + '\n办理说明：' + remark : content })
  return confirmed.confirm ? { remark } : null
}
