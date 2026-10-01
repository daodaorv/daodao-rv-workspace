import type { RouteLocationRaw } from 'vue-router'
import type { ReviewTransferProofResult } from '@/api/types/orders'

export interface ReviewFollowUp {
  message: string
  route: RouteLocationRaw
}

export function buildReviewFollowUp(result: ReviewTransferProofResult): ReviewFollowUp | null {
  if (result.action !== 'approve') {
    return null
  }

  const orderNo = result.orderNo.trim()
  return {
    message: '转账凭证审核通过，资金已确认，请在订单详情完成订单确认或拒单',
    route: {
      name: 'order-detail',
      params: {
        orderIdOrOrderNo: orderNo
      }
    }
  }
}
