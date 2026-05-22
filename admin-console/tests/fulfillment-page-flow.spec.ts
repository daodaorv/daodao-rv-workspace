import { describe, expect, it } from 'vitest'
import {
  buildFulfillmentTaskActionPlan,
  buildFulfillmentTaskSubmitPlan,
  evaluateFulfillmentTaskLoad
} from '@/modules/fulfillment/task-page-logic'
import type { FulfillmentTaskRecord } from '@/api/types'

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

  it('builds create payloads for repair and other rental fulfillment task types', () => {
    expect(
      buildFulfillmentTaskSubmitPlan({
        creating: false,
        editingTaskId: '',
        draftTask: {
          ...baseDraft,
          orderNo: ' DD202604260002 ',
          taskType: 'repair'
        }
      })
    ).toEqual({
      status: 'create',
      payload: {
        orderNo: 'DD202604260002',
        taskType: 'repair',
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

  it('requires summary before completing pickup or return tasks from PC admin', () => {
    expect(
      buildFulfillmentTaskActionPlan({
        acting: false,
        nextStatus: 'completed',
        task: {
          id: 'task-1',
          taskType: 'pickup',
          status: { code: 'accepted', name: '已接单' }
        } as FulfillmentTaskRecord,
        draft: {
          summary: '   ',
          note: '现场已联系'
        }
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_summary',
      message: '完成现场记录前请填写处理摘要'
    })
  })

  it('builds completion payload for pc admin task fallback handling', () => {
    expect(
      buildFulfillmentTaskActionPlan({
        acting: false,
        nextStatus: 'completed',
        task: {
          id: ' task-1 ',
          taskType: 'pickup',
          status: { code: 'accepted', name: '已接单' }
        } as FulfillmentTaskRecord,
        draft: {
          summary: ' 已完成交车并核对证件 ',
          note: ' PC 值班兜底处理 '
        }
      })
    ).toEqual({
      status: 'ready',
      taskId: 'task-1',
      payload: {
        status: 'completed',
        note: 'PC 值班兜底处理',
        completionResult: {
          resultType: 'pc_admin_task_completion',
          summary: '已完成交车并核对证件'
        }
      },
      successMessage: '现场执行记录已完成并同步订单节点'
    })
  })
})
