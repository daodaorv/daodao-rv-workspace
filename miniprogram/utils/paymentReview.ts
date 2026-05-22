export const BANK_TRANSFER_PAYMENT_METHOD = 'bank_transfer'

type ReviewStage = 'pending' | 'approved' | 'rejected'
type BannerTone = 'info' | 'success' | 'warning'

interface TransferProofRecordLike {
  reviewStatus?: string | null
  reviewRemark?: string | null
}

interface PaymentSummaryLike {
  paymentMethod?: string | null
  paymentStatus?: string | null
  reviewStatus?: string | null
  reviewRemark?: string | null
}

export interface PaymentReviewOrderLike {
  orderNo?: string
  actualAmount?: number
  totalAmount?: number
  paymentSummary?: PaymentSummaryLike | null
  transferProofSubmitted?: boolean
  latestTransferProofReviewStatus?: string | null
  latestTransferProofReviewRemark?: string | null
  transferProofs?: TransferProofRecordLike[] | null
}

export interface PaymentReviewBanner {
  stage: ReviewStage
  tone: BannerTone
  title: string
  description: string
  remark: string
  actionText: string
}

interface TransferPayUrlOptions {
  orderNo: string
  amount: number
  orderType?: string
  projectId?: string
}

function normalizeReviewStage(value?: string | null): ReviewStage | null {
  if (value === 'pending' || value === 'approved' || value === 'rejected') {
    return value
  }

  return null
}

function fallbackReviewStageByPaymentStatus(value?: string | null): ReviewStage | null {
  if (value === 'pending') {
    return 'pending'
  }

  if (value === 'success') {
    return 'approved'
  }

  if (value === 'failed') {
    return 'rejected'
  }

  return null
}

function getLatestTransferProof(order: PaymentReviewOrderLike) {
  return Array.isArray(order.transferProofs) && order.transferProofs.length > 0
    ? order.transferProofs[0]
    : null
}

export function isBankTransferPayment(order: PaymentReviewOrderLike | null | undefined) {
  if (!order) {
    return false
  }

  return (
    order.paymentSummary?.paymentMethod === BANK_TRANSFER_PAYMENT_METHOD ||
    Boolean(order.transferProofSubmitted) ||
    Boolean(order.latestTransferProofReviewStatus) ||
    Boolean(order.latestTransferProofReviewRemark) ||
    Boolean(getLatestTransferProof(order))
  )
}

export function getPaymentReviewStage(order: PaymentReviewOrderLike | null | undefined): ReviewStage | null {
  if (!order || !isBankTransferPayment(order)) {
    return null
  }

  return (
    normalizeReviewStage(order.latestTransferProofReviewStatus) ||
    normalizeReviewStage(order.paymentSummary?.reviewStatus) ||
    normalizeReviewStage(getLatestTransferProof(order)?.reviewStatus) ||
    fallbackReviewStageByPaymentStatus(order.paymentSummary?.paymentStatus)
  )
}

export function getPaymentReviewRemark(order: PaymentReviewOrderLike | null | undefined) {
  if (!order) {
    return ''
  }

  return (
    order.latestTransferProofReviewRemark ||
    order.paymentSummary?.reviewRemark ||
    getLatestTransferProof(order)?.reviewRemark ||
    ''
  )
}

export function isTransferProofRejected(order: PaymentReviewOrderLike | null | undefined) {
  return getPaymentReviewStage(order) === 'rejected'
}

export function getPaymentReviewBanner(order: PaymentReviewOrderLike | null | undefined): PaymentReviewBanner | null {
  const stage = getPaymentReviewStage(order)

  if (!stage) {
    return null
  }

  const remark = getPaymentReviewRemark(order)

  if (stage === 'pending') {
    return {
      stage,
      tone: 'info',
      title: '转账凭证待审核',
      description: '已收到你的转账凭证，审核通过后订单会进入已支付待确认。',
      remark: '',
      actionText: ''
    }
  }

  if (stage === 'approved') {
    return {
      stage,
      tone: 'success',
      title: '转账凭证审核已通过',
      description: '订单已完成支付审核，等待平台确认订单后再衔接取车。',
      remark,
      actionText: ''
    }
  }

  return {
    stage,
    tone: 'warning',
    title: '转账凭证审核未通过',
    description: '订单已退回待支付，请根据审核意见重新上传转账凭证。',
    remark,
    actionText: '重新上传凭证'
  }
}

export function getPaymentReviewListSummary(order: PaymentReviewOrderLike | null | undefined) {
  const banner = getPaymentReviewBanner(order)

  if (!banner) {
    return ''
  }

  if (banner.stage === 'pending') {
    return '转账凭证待审核'
  }

  if (banner.stage === 'rejected') {
    return banner.remark ? `凭证已驳回：${banner.remark}` : '凭证已驳回，请重新上传'
  }

  return ''
}

export function buildTransferPayUrl(options: TransferPayUrlOptions) {
  const query = [
    ['orderNo', options.orderNo],
    ['amount', options.amount.toFixed(2)],
    options.orderType ? ['orderType', options.orderType] : null,
    options.projectId ? ['projectId', options.projectId] : null
  ]
    .filter((entry): entry is [string, string] => Array.isArray(entry))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')

  return `/pages/order/transfer-pay?${query}`
}
