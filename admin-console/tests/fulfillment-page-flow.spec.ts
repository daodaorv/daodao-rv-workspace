import { describe, expect, it } from 'vitest'
import {
  buildFulfillmentTaskSubmitPlan,
  evaluateFulfillmentTaskLoad
} from '@/modules/fulfillment/task-page-logic'

const baseDraft = {
  orderNo: 'DD202604260001',
  taskType: 'pickup' as const,
  assigneeId: 'mobile-admin-1',
  dueAt: '2026-04-26 18:00:00'
}

describe('fulfillment page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateFulfillmentTaskLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateFulfillmentTaskLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('returns busy before submit side effects when a save is already in progress', () => {
    expect(
      buildFulfillmentTaskSubmitPlan({
        creating: true,
        editingTaskId: '',
        draftTask: baseDraft
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('requires order number before creating a new fulfillment task', () => {
    expect(
      buildFulfillmentTaskSubmitPlan({
        creating: false,
        editingTaskId: '',
        draftTask: {
          ...baseDraft,
          orderNo: '   '
        }
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_order_no',
      message: '请先输入订单号'
    })
  })

  it('requires assignee before creating or assigning a fulfillment task', () => {
    expect(
      buildFulfillmentTaskSubmitPlan({
        creating: false,
        editingTaskId: 'task-1',
        draftTask: {
          ...baseDraft,
          assigneeId: ''
        }
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_assignee',
      message: '请选择执行人'
    })
  })

  it('builds the current compatible create payload for hosting verify selections', () => {
    expect(
      buildFulfillmentTaskSubmitPlan({
        creating: false,
        editingTaskId: '',
        draftTask: {
          ...baseDraft,
          orderNo: ' DD202604260002 ',
          taskType: 'hosting_verify'
        }
      })
    ).toEqual({
      status: 'create',
      payload: {
        orderNo: 'DD202604260002',
        taskType: 'pickup',
        assigneeId: 'mobile-admin-1',
        dueAt: '2026-04-26 18:00:00'
      }
    })
  })

  it('builds an assign payload without empty dueAt', () => {
    expect(
      buildFulfillmentTaskSubmitPlan({
        creating: false,
        editingTaskId: 'task-1',
        draftTask: {
          ...baseDraft,
          dueAt: ''
        }
      })
    ).toEqual({
      status: 'assign',
      taskId: 'task-1',
      payload: {
        assigneeId: 'mobile-admin-1'
      }
    })
  })
})
