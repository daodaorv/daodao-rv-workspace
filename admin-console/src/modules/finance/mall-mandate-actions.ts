export function nextMandateStatuses(status: string): Array<{ value: string; label: string }> {
  const actions: Record<string, Array<{ value: string; label: string }>> = {
    submitted: [{ value: 'evaluating', label: '开始评估' }, { value: 'rejected', label: '驳回' }],
    evaluating: [{ value: 'pending_authorization', label: '请求授权' }, { value: 'rejected', label: '驳回' }],
    pending_authorization: [{ value: 'rejected', label: '驳回' }],
    authorized: [{ value: 'vehicle_linked', label: '核对已关联车辆' }, { value: 'cancelled', label: '取消委托' }],
    sold: [{ value: 'settlement_pending', label: '申请结算' }],
  }
  return actions[status] ?? []
}
