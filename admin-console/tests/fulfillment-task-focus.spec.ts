import { describe, expect, it } from 'vitest'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'
import { buildTaskFocusNotice, parseTaskFocusQuery } from '@/modules/fulfillment/task-focus'

function createTask(overrides: Partial<FulfillmentTaskRecord> = {}): FulfillmentTaskRecord {
  return {
    id: 'task-pickup-1',
    taskNo: 'TK202604180001',
    taskType: 'pickup',
    taskTypeName: '取车交付记录',
    status: {
      code: 'pending',
      name: '待接单'
    },
    orderId: 'order-1',
    orderNo: 'DD202604180001',
    orderStatus: {
      code: 'ready',
      name: '待取车'
    },
    createdAt: '2026-04-18T10:00:00.000Z',
    ...overrides
  }
}

describe('fulfillment task focus', () => {
  it('parses the auto-assign route query used by payment review handoff', () => {
    expect(
      parseTaskFocusQuery({
        taskId: 'task-pickup-1',
        taskNo: 'TK202604180001',
        taskType: 'pickup',
        autoAssign: '1'
      })
    ).toEqual({
      taskId: 'task-pickup-1',
      taskNo: 'TK202604180001',
      taskType: 'pickup',
      autoAssign: true
    })
  })

  it('builds a success notice for an unassigned task that should enter assign mode', () => {
    const focus = parseTaskFocusQuery({
      taskId: 'task-pickup-1',
      taskNo: 'TK202604180001',
      taskType: 'pickup',
      autoAssign: '1'
    })

    expect(buildTaskFocusNotice(focus, createTask())).toEqual({
      type: 'success',
      message: '已定位取车交付记录 TK202604180001，请先选择执行人完成补录',
      shouldStartAssign: true
    })
  })

  it('builds a success notice for an assigned task that can continue reassignment', () => {
    const focus = parseTaskFocusQuery({
      taskId: 'task-pickup-1',
      taskNo: 'TK202604180001',
      taskType: 'pickup',
      autoAssign: '1'
    })

    expect(
      buildTaskFocusNotice(
        focus,
        createTask({
          assigneeId: 'mobile-admin-1',
          assigneeName: '执行人甲'
        })
      )
    ).toEqual({
      type: 'success',
      message: '已定位取车交付记录 TK202604180001，当前执行人可继续调整',
      shouldStartAssign: true
    })
  })

  it.each([
    {
      code: 'completed',
      name: '已完成'
    },
    {
      code: 'cancelled',
      name: '已取消'
    }
  ])('warns when the requested task is already %s', ({ code, name }) => {
    const focus = parseTaskFocusQuery({
      taskId: 'task-pickup-1',
      taskNo: 'TK202604180001',
      taskType: 'pickup',
      autoAssign: '1'
    })

    expect(
      buildTaskFocusNotice(
        focus,
        createTask({
          status: {
            code,
            name
          }
        })
      )
    ).toEqual({
      type: 'warning',
      message: `取车交付记录 TK202604180001当前已${name}，无需再补录人员`,
      shouldStartAssign: false
    })
  })

  it('warns when the requested task is not present in the current task list', () => {
    const focus = parseTaskFocusQuery({
      taskId: 'task-pickup-1',
      taskNo: 'TK202604180001',
      taskType: 'pickup',
      autoAssign: '1'
    })

    expect(buildTaskFocusNotice(focus, null)).toEqual({
      type: 'warning',
      message: '当前列表未定位到取车交付记录 TK202604180001，请刷新后重试',
      shouldStartAssign: false
    })
  })

  it('builds a hosting verification notice when owner-car review hands off into assignment', () => {
    const focus = parseTaskFocusQuery({
      taskId: 'task-hosting-verify-1',
      taskNo: 'TK202604180099',
      taskType: 'hosting_verify',
      autoAssign: '1'
    })

    expect(
      buildTaskFocusNotice(
        focus,
        createTask({
          id: 'task-hosting-verify-1',
          taskNo: 'TK202604180099',
          taskType: 'hosting_verify',
          taskTypeName: 'Owner-car verification',
          orderId: null,
          orderNo: null,
          orderStatus: undefined,
          applicationId: 'application-1',
          applicationNo: 'HOC202604180001'
        })
      )
    ).toEqual({
      type: 'success',
      message: '已定位现场核验记录 TK202604180099，请先选择执行人完成补录',
      shouldStartAssign: true
    })
  })
})
