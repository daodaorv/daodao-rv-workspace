import { describe, expect, it } from 'vitest'
import type { ReviewTransferProofResult } from '@/api/types/orders'
import { buildReviewFollowUp } from '@/modules/orders/review-follow-up'

function createApproveResult(overrides: Partial<ReviewTransferProofResult> = {}): ReviewTransferProofResult {
  return {
    orderNo: 'DD202604180001',
    action: 'approve',
    paymentNo: 'PM202604180001',
    paymentStatus: 'success',
    orderStatus: 'paid',
    reviewedAt: '2026-04-18T10:00:00.000Z',
    reviewedProofCount: 1,
    fulfillmentTaskCreated: false,
    fulfillmentTaskId: null,
    fulfillmentTaskNo: null,
    cancelledFulfillmentTaskCount: 0,
    ...overrides
  }
}

describe('order review follow-up', () => {
  it('builds an order detail redirect after finance-only payment approval', () => {
    expect(buildReviewFollowUp(createApproveResult())).toEqual({
      message: '转账凭证审核通过，资金已确认，请在订单详情完成订单确认或拒单',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'DD202604180001'
        }
      }
    })
  })

  it('does not enter fulfillment even if a legacy approval payload includes a pickup task', () => {
    expect(
      buildReviewFollowUp(
        createApproveResult({
          fulfillmentTaskCreated: true,
          fulfillmentTaskId: 'task-pickup-1',
          fulfillmentTaskNo: 'TK202604180001'
        })
      )
    ).toEqual({
      message: '转账凭证审核通过，资金已确认，请在订单详情完成订单确认或拒单',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'DD202604180001'
        }
      }
    })
  })

  it('does not enter fulfillment when a legacy approval payload reuses an existing pickup task', () => {
    expect(
      buildReviewFollowUp(
        createApproveResult({
          fulfillmentTaskId: 'task-pickup-1',
          fulfillmentTaskNo: 'TK202604180001',
          fulfillmentTaskCreated: false
        })
      )
    ).toEqual({
      message: '转账凭证审核通过，资金已确认，请在订单详情完成订单确认或拒单',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'DD202604180001'
        }
      }
    })
  })

  it('returns no redirect for rejected transfer proof reviews', () => {
    expect(
      buildReviewFollowUp(
        createApproveResult({
          action: 'reject',
          paymentStatus: 'failed',
          orderStatus: 'pending',
          fulfillmentTaskCreated: false,
          fulfillmentTaskId: null,
          fulfillmentTaskNo: null
        })
      )
    ).toBeNull()
  })
})
