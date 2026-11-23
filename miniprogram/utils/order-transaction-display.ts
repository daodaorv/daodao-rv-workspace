import type { OrderTransaction } from '@/api/wallet'

const methods: Record<string, string> = {
  balance: '钱包余额',
  wechat: '微信支付',
  alipay: '支付宝',
  bank_transfer: '银行转账'
}

const statuses: Record<string, string> = {
  pending: '待处理',
  approved: '已审核',
  submitting: '提交中',
  processing: '处理中',
  failed: '处理失败',
  rejected: '已驳回',
  cancelled: '已取消'
}

export function getOrderTransactionMethod(method: string): string {
  return methods[method] ?? '支付方式待核查'
}

export function getOrderTransactionStatus(item: OrderTransaction): string {
  if (item.status === 'success' || item.status === 'succeeded') {
    return item.kind === 'refund' ? '已退款' : '已支付'
  }
  return statuses[item.status] ?? '状态待核查'
}
