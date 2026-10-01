import type { FulfillmentTaskRecord } from './fulfillment'

export interface AdminWorkbenchPayload {
  summary: {
    total: number
    pending: number
    accepted: number
    inProgress: number
    completed: number
    unassigned: number
    pendingPaymentReviews: number
    pendingWalletWithdrawals: number
  }
  recentTasks: FulfillmentTaskRecord[]
}
