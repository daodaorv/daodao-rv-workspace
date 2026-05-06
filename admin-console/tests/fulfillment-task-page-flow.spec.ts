import { describe, expect, it } from 'vitest'
import type { FulfillmentTaskRecord } from '@/api/types'
import {
  createFulfillmentTaskCardDisplay,
  evaluateFulfillmentTaskLoad,
  normalizeFulfillmentTaskListPayload
} from '@/modules/fulfillment/task-page-logic'

function createTask(overrides: Partial<Record<keyof FulfillmentTaskRecord, unknown>> = {}): FulfillmentTaskRecord {
  return {
    id: 'task-1',
    taskNo: 'TK202604260001',
    taskType: 'pickup',
    taskTypeName: '取车任务',
    status: {
      code: 'pending',
      name: '待接单'
    },
    orderId: 'order-1',
    orderNo: 'DD202604260001',
    vehicleName: '房车 A',
    storeName: '南山店',
    assigneeId: 'mobile-admin-1',
    assigneeName: '执行人甲',
    assigneePhone: '13800000000',
    createdAt: '2026-04-26T10:00:00.000Z',
    ...overrides
  } as FulfillmentTaskRecord
}

describe('fulfillment task page flow guards', () => {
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

  it('normalizes dirty task payloads before writing page state', () => {
    const normalized = normalizeFulfillmentTaskListPayload({
      tasks: [
        'not-a-task',
        {
          id: ' task-2 ',
          taskNo: ' TK202604260002 ',
          taskType: ' pickup ',
          taskTypeName: ' 取车任务 ',
          status: {
            code: ' pending ',
            name: ' 待接单 '
          },
          orderId: 123,
          orderNo: ' DD202604260002 ',
          vehicleName: ' 房车 B ',
          storeName: ' 南山店 ',
          assigneeId: ' mobile-admin-2 ',
          assigneeName: ' 执行人乙 ',
          assigneePhone: ' 13900000000 ',
          createdAt: ' 2026-04-26T11:00:00.000Z '
        },
        {
          id: '   ',
          taskNo: ' TK202604260003 ',
          taskType: ' return ',
          status: ' completed ',
          createdAt: '2026-04-26T12:00:00.000Z'
        }
      ]
    } as never)

    expect(normalized.tasks).toHaveLength(1)
    expect(normalized.tasks[0]).toMatchObject({
      id: 'task-2',
      taskNo: 'TK202604260002',
      taskType: 'pickup',
      taskTypeName: '取车任务',
      status: {
        code: 'pending',
        name: '待接单'
      },
      orderId: null,
      orderNo: 'DD202604260002',
      vehicleName: '房车 B',
      storeName: '南山店',
      assigneeId: 'mobile-admin-2',
      assigneeName: '执行人乙',
      assigneePhone: '13900000000',
      createdAt: '2026-04-26T11:00:00.000Z'
    })
  })

  it('creates safe task display rows for the workbench page', () => {
    expect(
      createFulfillmentTaskCardDisplay(
        createTask({
          id: ' task-3 ',
          taskNo: ' TK202604260003 ',
          taskTypeName: '   ',
          taskType: ' return ',
          status: ' completed ',
          orderNo: ' DD202604260003 ',
          vehicleName: ' 房车 C ',
          storeName: ' 福田店 ',
          assigneeName: '   ',
          assigneePhone: null
        })
      )
    ).toEqual({
      rowKey: 'task-3',
      title: '还车任务',
      orderReference: 'DD202604260003',
      vehicleStoreSummary: '房车 C / 福田店',
      assigneeName: '待分配',
      assigneePhone: '--',
      statusName: '已完成',
      orderStatusName: '--',
      canAssign: false
    })
  })

  it('treats pending tasks as assignable in the display layer', () => {
    expect(createFulfillmentTaskCardDisplay(createTask()).canAssign).toBe(true)
  })
})
