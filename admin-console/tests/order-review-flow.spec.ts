import { describe, expect, it } from 'vitest'
import type { ReviewTransferProofResult } from '@/api/types'
import { buildReviewFollowUp } from '@/modules/orders/review-follow-up'

function createApproveResult(overrides: Partial<ReviewTransferProofResult> = {}): ReviewTransferProofResult {
  return {
    orderNo: 'DD202604180001',
    action: 'approve',
    paymentNo: 'PM202604180001',
    paymentStatus: 'success',
    orderStatus: 'ready',
    reviewedAt: '2026-04-18T10:00:00.000Z',
    reviewedProofCount: 1,
    fulfillmentTaskCreated: true,
    fulfillmentTaskId: 'task-pickup-1',
    fulfillmentTaskNo: 'TK202604180001',
    cancelledFulfillmentTaskCount: 0,
    ...overrides
  }
}

describe('order review follow-up', () => {
  it('builds a fulfillment assignment redirect when approval creates a pickup task', () => {
    expect(buildReviewFollowUp(createApproveResult())).toEqual({
      message: '转账凭证审核通过，已自动创建取车任务 TK202604180001，正在前往指派',
      route: {
        name: 'fulfillment-tasks',
        query: {
          taskId: 'task-pickup-1',
          taskNo: 'TK202604180001',
          taskType: 'pickup',
          orderNo: 'DD202604180001',
          autoAssign: '1'
        }
      }
    })
  })

  it('uses a neutral handoff copy when approval reuses an existing pickup task', () => {
    expect(
      buildReviewFollowUp(
        createApproveResult({
          fulfillmentTaskCreated: false
        })
      )
    ).toEqual({
      message: '转账凭证审核通过，已自动衔接取车任务 TK202604180001，正在前往指派',
      route: {
        name: 'fulfillment-tasks',
        query: {
          taskId: 'task-pickup-1',
          taskNo: 'TK202604180001',
          taskType: 'pickup',
          orderNo: 'DD202604180001',
          autoAssign: '1'
        }
      }
    })
  })

  it('returns no redirect when the review result has no fulfillment task handoff', () => {
    expect(
      buildReviewFollowUp(
        createApproveResult({
          fulfillmentTaskId: null,
          fulfillmentTaskNo: null
        })
      )
    ).toBeNull()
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
