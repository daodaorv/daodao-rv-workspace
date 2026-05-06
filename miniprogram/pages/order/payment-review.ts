import type { OrderRecord } from '../../types/order'
import { buildTransferPayUrl, getPaymentReviewBanner } from '../../utils/paymentReview.ts'

export type TransferProofReviewKind = 'pending' | 'approved' | 'rejected'
export type TransferProofReviewTone = 'info' | 'success' | 'warning'

export interface TransferProofReviewSummary {
  kind: TransferProofReviewKind
  tone: TransferProofReviewTone
  title: string
  description: string
  remark: string | null
  actionText: string | null
}

type TransferProofReviewOrder = Pick<
  OrderRecord,
  | 'orderNo'
  | 'actualAmount'
  | 'totalAmount'
  | 'transferProofSubmitted'
  | 'paymentSummary'
  | 'latestTransferProofReviewStatus'
  | 'latestTransferProofReviewRemark'
>

export function getTransferProofReviewSummary(
  order?: Partial<TransferProofReviewOrder> | null
): TransferProofReviewSummary | null {
  const banner = getPaymentReviewBanner(order)

  if (!banner) {
    return null
  }

  return {
    kind: banner.stage,
    tone: banner.tone,
    title: banner.title,
    description: banner.description,
    remark: banner.remark || null,
    actionText: banner.actionText || null
  }
}

export function buildTransferProofRetryUrl(order: Pick<TransferProofReviewOrder, 'orderNo' | 'actualAmount' | 'totalAmount'>) {
  return buildTransferPayUrl({
    orderNo: order.orderNo,
    amount: Number(order.actualAmount ?? order.totalAmount ?? 0)
  })
}
