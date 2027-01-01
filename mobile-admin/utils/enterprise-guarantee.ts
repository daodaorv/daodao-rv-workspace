export type GuaranteeAction = 'pay-wallet' | 'authorize' | 'revoke' | 'review' | 'deduct' | 'report' | 'settle'
export interface GuaranteeLedger {
  id: string
  guaranteeNo: string
  guaranteeType: 'vehicle' | 'traffic'
  amount: number
  paidAmount: number
  remainingAmount?: number | null
  frozenAmount: number
  deductedAmount: number
  releasedAmount: number
  authorizationId: string | null
  authorizationStatus: 'authorized' | 'pending_review' | 'used' | 'revoked' | 'rejected' | 'expired' | null
  status: 'pending' | 'held' | 'partially_deducted' | 'settled'
  version: number
  allowedActions: GuaranteeAction[]
  settlementBlockers: string[]
  manualReview: boolean
  reviewBlockedReason?: string | null
}

export function money(value: number | null | undefined) {
  if (value == null || !Number.isSafeInteger(value) || value < 0) return '待核查'
  const digits = String(value).padStart(3, '0')
  return `¥${digits.slice(0, -2)}.${digits.slice(-2)}`
}

export function cents(input: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim())
  if (!match) return null
  const result = Number(match[1] + (match[2] || '').padEnd(2, '0'))
  return Number.isSafeInteger(result) ? result : null
}

export function authorizationLabel(status: GuaranteeLedger['authorizationStatus']) {
  if (status == null) return '未授权'
  return new Map(Object.entries({ authorized: '已授权', pending_review: '待复核', used: '已使用', revoked: '已撤销', rejected: '已拒绝', expired: '已过期' })).get(status) || '状态待核查'
}

export function permitted(g: GuaranteeLedger, action: GuaranteeAction, actor: 'admin' | 'owner') {
  if (!Array.isArray(g.allowedActions) || !g.allowedActions.includes(action) || !Number.isSafeInteger(g.version) || g.version < 1 || !g.id) return false
  if (!['vehicle', 'traffic'].includes(g.guaranteeType) || !Number.isSafeInteger(g.amount) || g.amount <= 0) return false
  if (actor === 'owner') {
    if (action === 'revoke') return !!g.authorizationId
    return action === 'pay-wallet' || action === 'authorize'
  }
  if (actor !== 'admin') return false
  if (action === 'review') return !g.reviewBlockedReason && !!g.authorizationId && g.authorizationStatus === 'pending_review'
  if (action === 'report') return g.status === 'settled'
  if (action === 'deduct') return g.status === 'held' || g.status === 'partially_deducted'
  if (g.manualReview !== false || g.authorizationStatus === 'pending_review') return false
  if (action === 'settle') return Array.isArray(g.settlementBlockers) && !g.settlementBlockers.length
  return action === 'pay-wallet' && !!g.authorizationId && g.authorizationStatus === 'authorized'
}

export function needsReview(amount: number, actor: 'admin' | 'owner') {
  return actor === 'admin' && amount > 150000
}

// Keep one key per intent, including after an ambiguous transport failure. Never store passwords.
export function retryKeys() {
  const keys = new Map<string, { signature: string; key: string }>()
  return {
    forRequest(id: string, action: string, fields: object) {
      const scope = JSON.stringify([id, action])
      const signature = JSON.stringify(fields)
      const previous = keys.get(scope)
      if (previous?.signature === signature) return previous.key
      const key = `eg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
      keys.set(scope, { signature, key })
      return key
    },
    reset(id: string, action: string) { keys.delete(JSON.stringify([id, action])) }
  }
}
