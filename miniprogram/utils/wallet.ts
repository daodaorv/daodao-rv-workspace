import type { WalletTransaction, WalletTransactionStatus, WalletTransactionType } from '../api/wallet'

interface WalletWithdrawalValidationInput {
  amount: number | null
  balance: number
  minAmount: number
  accountInfo: string
}

export function getWalletTransactionIcon(transaction: Pick<WalletTransaction, 'type' | 'source'>) {
  if (transaction.source === 'REFUND') {
    return 'reload'
  }

  if (transaction.type === 'INCOME') {
    return 'plus-circle-fill'
  }

  return 'minus-circle-fill'
}

export function getWalletTransactionColor(type: WalletTransactionType) {
  return type === 'INCOME' ? '#4CAF50' : '#FF4D4F'
}

export function getWalletTransactionAmountPrefix(type: WalletTransactionType) {
  return type === 'INCOME' ? '+' : '-'
}

export function getWalletTransactionStatusText(status: WalletTransactionStatus) {
  return walletTransactionStatuses.get(status.trim().toLowerCase()) ?? '流水状态待核查'
}

const walletTransactionStatuses = new Map([
  ['pending', '审核中'], ['success', '已完成'], ['rejected', '已驳回'], ['failed', '已失败']
])

export function getWalletTransactionDescription(transaction: Pick<WalletTransaction, 'source' | 'description'>) {
  if (transaction.source.trim().toUpperCase() !== 'INCIDENT_COMPENSATION') return transaction.description
  return transaction.description.replace(/^Incident compensation\b/i, '租赁异常赔付') || '租赁异常赔付'
}

export function getWalletAccountTypeLabel(type: 'wechat' | 'alipay' | 'bank') {
  return (
    {
      wechat: '微信',
      alipay: '支付宝',
      bank: '银行卡'
    }[type] || type
  )
}

export function formatWalletDateTime(value?: string | null) {
  if (!value) {
    return '--'
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mi = String(date.getMinutes()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`
}

export function validateWalletWithdrawal(input: WalletWithdrawalValidationInput) {
  if (!input.amount || input.amount <= 0) {
    return '请输入提现金额'
  }

  if (input.amount < input.minAmount) {
    return `单次提现金额不能低于 ${input.minAmount} 元`
  }

  if (input.amount > input.balance) {
    return '可提现余额不足'
  }

  if (!input.accountInfo.trim()) {
    return '请填写收款账号'
  }

  return ''
}
