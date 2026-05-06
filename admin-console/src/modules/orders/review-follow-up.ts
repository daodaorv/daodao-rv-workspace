import type { RouteLocationRaw } from 'vue-router'
import type { ReviewTransferProofResult } from '@/api/types'

export interface ReviewFollowUp {
  message: string
  route: RouteLocationRaw
}

export function buildReviewFollowUp(result: ReviewTransferProofResult): ReviewFollowUp | null {
  if (result.action !== 'approve' || !result.fulfillmentTaskId) {
    return null
  }

  const taskNo = result.fulfillmentTaskNo?.trim()
  const taskLabel = taskNo ? `取车任务 ${taskNo}` : '取车任务'
  const actionLabel = result.fulfillmentTaskCreated ? '已自动创建' : '已自动衔接'

  return {
    message: `转账凭证审核通过，${actionLabel}${taskLabel}，正在前往指派`,
    route: {
      name: 'fulfillment-tasks',
      query: {
        taskId: result.fulfillmentTaskId,
        taskNo: taskNo || undefined,
        taskType: 'pickup',
        orderNo: result.orderNo,
        autoAssign: '1'
      }
    }
  }
}
