export interface EnterpriseProofReviewRow {
  id: string
  masterOrderNo: string
  amount: number
  assetIds: string[]
  reviewStatus: string
  remark?: string | null
  reviewRemark?: string | null
  createdAt?: string
  reviewedAt?: string | null
}

export type EnterpriseProofReviewStatus = 'pending' | 'approved' | 'rejected'

export interface EnterpriseProofReviewActions<Image> {
  list: (query: { reviewStatus: EnterpriseProofReviewStatus; page: number; pageSize: number }) => Promise<{ items: EnterpriseProofReviewRow[]; total: number; page: number; pageSize: number }>
  image: (id: string, assetId: string) => Promise<Image>
  review: (id: string, payload: EnterpriseProofReviewPayload) => Promise<unknown>
}

export type EnterpriseProofReviewPayload =
  | { action: 'approve'; remark: string; receivedAmount: number }
  | { action: 'reject'; remark: string }

export const enterpriseProofReviewOptions = [
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已驳回' }
] as const

export function proofReviewStatusLabel(status: string) {
  switch (status) {
    case 'pending': return '待审核 · 已暂停余额支付'
    case 'approved': return '审核通过 · 已收款'
    case 'rejected': return '审核驳回 · 未入账'
    default: return '状态待核查'
  }
}

export function receivedAmountCents(value: string) {
  const normalized = value.trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null
  const [yuan, fraction = ''] = normalized.split('.')
  const cents = Number(yuan) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}

export function canApproveEnterpriseProof(row: EnterpriseProofReviewRow, received: string) {
  return row.reviewStatus === 'pending' && receivedAmountCents(received) === row.amount
}

export function proofReviewError(cause: unknown) {
  const status = (cause as { statusCode?: number; status?: number } | null)
  const messages: Partial<Record<number, string>> = {
    400: '审核资料有误，请核对实际到账金额和审核备注',
    403: '当前账号无全域凭证审核权限',
    404: '凭证不存在或当前账号无法访问',
    409: '凭证状态或到账金额已变化，请刷新后重新核对',
    503: '凭证服务暂不可用，请稍后重试'
  }
  const code = status?.statusCode ?? status?.status
  if (code && messages[code]) return messages[code]
  return cause instanceof Error && /[\u3400-\u9fff]/.test(cause.message) ? cause.message : '凭证操作失败，请重试'
}
