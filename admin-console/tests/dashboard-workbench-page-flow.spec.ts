import { describe, expect, it } from 'vitest'
import {
  createAdminWorkbenchQuickActions,
  createAdminWorkbenchRiskItems,
  createAdminWorkbenchTaskDisplay,
  createAdminWorkbenchTodoItems,
  evaluateAdminWorkbenchLoad,
  normalizeAdminWorkbenchPayload
} from '@/modules/dashboard/workbench-page-logic'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'

function createTask(overrides: Partial<FulfillmentTaskRecord> = {}): FulfillmentTaskRecord {
  return {
    id: 'task-dashboard-1',
    taskNo: 'TK202604260001',
    taskType: 'pickup',
    taskTypeName: '取车交付记录',
    status: {
      code: 'pending',
      name: '待接单'
    },
    orderId: 'order-1',
    orderNo: 'DD202604260001',
    createdAt: '2026-04-26T10:00:00.000Z',
    ...overrides
  }
}

describe('dashboard workbench page flow guards', () => {
  it('returns busy before loading side effects when workbench is already loading', () => {
    expect(evaluateAdminWorkbenchLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when dashboard workbench is idle', () => {
    expect(evaluateAdminWorkbenchLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('keeps a valid workbench payload unchanged for page state', () => {
    const task = createTask()

    const normalized = normalizeAdminWorkbenchPayload({
      summary: {
        total: 3,
        pending: 1,
        accepted: 1,
        inProgress: 0,
        completed: 1,
        unassigned: 1,
        pendingPaymentReviews: 2,
        pendingWalletWithdrawals: 1
      },
      recentTasks: [task]
    })

    expect(normalized.summary).toEqual({
      total: 3,
      pending: 1,
      accepted: 1,
      inProgress: 0,
      completed: 1,
      unassigned: 1,
      pendingPaymentReviews: 2,
      pendingWalletWithdrawals: 1
    })
    expect(normalized.recentTasks[0]).toMatchObject(task)
  })

  it('defaults missing summary numbers to zero before writing page state', () => {
    expect(
      normalizeAdminWorkbenchPayload({
      summary: {
        total: 2,
        pending: 1
      },
        recentTasks: []
      })
    ).toEqual({
      summary: {
        total: 2,
        pending: 1,
        accepted: 0,
        inProgress: 0,
        completed: 0,
        unassigned: 0,
        pendingPaymentReviews: 0,
        pendingWalletWithdrawals: 0
      },
      recentTasks: []
    })
  })

  it('defaults invalid recentTasks to an empty array before writing page state', () => {
    expect(
      normalizeAdminWorkbenchPayload({
        summary: {
          total: 1,
          pending: 1,
          accepted: 0,
          inProgress: 0,
          completed: 0,
          unassigned: 1
        },
        recentTasks: null
      })
    ).toEqual({
      summary: {
        total: 1,
        pending: 1,
        accepted: 0,
        inProgress: 0,
        completed: 0,
        unassigned: 1,
        pendingPaymentReviews: 0,
        pendingWalletWithdrawals: 0
      },
      recentTasks: []
    })
  })

  it('normalizes dirty recent task payloads before writing dashboard state', () => {
    const normalized = normalizeAdminWorkbenchPayload({
      summary: {
        total: 1,
        pending: 1
      },
      recentTasks: [
        'not-a-task',
        {
          id: ' task-dashboard-2 ',
          taskNo: ' TK202604260002 ',
          taskType: ' pickup ',
          taskTypeName: ' 取车交付记录 ',
          status: {
            code: ' pending ',
            name: ' 待接单 '
          },
          orderId: 123,
          orderNo: ' DD202604260002 ',
          vehicleName: ' 房车 A ',
          storeName: ' 南山店 ',
          assigneeId: ' mobile-admin-1 ',
          assigneeName: ' 执行人甲 ',
          createdAt: ' 2026-04-26T11:00:00.000Z '
        },
        {
          id: [],
          taskNo: null,
          taskType: false,
          status: ' completed ',
          orderId: null,
          orderNo: 123,
          createdAt: {}
        }
      ]
    } as never)

    expect(normalized.recentTasks).toHaveLength(2)
    expect(normalized.recentTasks[0]).toMatchObject({
      id: 'task-dashboard-2',
      taskNo: 'TK202604260002',
      taskType: 'pickup',
      taskTypeName: '取车交付记录',
      status: {
        code: 'pending',
        name: '待接单'
      },
      orderId: null,
      orderNo: 'DD202604260002',
      vehicleName: '房车 A',
      storeName: '南山店',
      assigneeId: 'mobile-admin-1',
      assigneeName: '执行人甲',
      createdAt: '2026-04-26T11:00:00.000Z'
    })
    expect(normalized.recentTasks[1]).toMatchObject({
      id: '',
      taskNo: '',
      taskType: '',
      status: {
        code: 'completed',
        name: ''
      },
      orderId: null,
      orderNo: null,
      createdAt: ''
    })
  })

  it('creates safe task displays for dashboard recent task rows', () => {
    expect(
      createAdminWorkbenchTaskDisplay(
        createTask({
          id: ' task-dashboard-3 ',
          taskNo: ' TK202604260003 ',
          taskType: ' return ',
          taskTypeName: '   ',
          status: {
            code: ' completed ',
            name: '   '
          },
          orderNo: ' DD202604260003 ',
          vehicleName: ' 房车 B ',
          storeName: ' 福田店 ',
          assigneeName: '   '
        } as never)
      )
    ).toEqual({
      rowKey: 'task-dashboard-3',
      title: '还车回收记录',
      subtitle: 'DD202604260003 / 房车 B',
      storeName: '福田店',
      assigneeName: '待分配',
      statusName: '已完成'
    })
  })

  it('builds quick actions around fulfillment and finance follow-up lanes', () => {
    expect(createAdminWorkbenchQuickActions()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'fulfillment', to: '/fulfillment/tasks' }),
        expect.objectContaining({ key: 'order-review', to: '/orders/review' }),
        expect.objectContaining({ key: 'withdrawals', to: '/wallet/withdrawals' })
      ])
    )
  })

  it('builds todo items from workbench summary counts', () => {
    expect(
      createAdminWorkbenchTodoItems({
        total: 10,
        pending: 4,
        accepted: 2,
        inProgress: 1,
        completed: 3,
        unassigned: 2,
        pendingPaymentReviews: 5,
        pendingWalletWithdrawals: 1
      })
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'payment-review',
          value: '5',
          emphasis: 'warning'
        }),
        expect.objectContaining({
          key: 'wallet-withdrawals',
          value: '1',
          emphasis: 'warning'
        }),
        expect.objectContaining({
          key: 'unassigned',
          value: '2',
          emphasis: 'warning'
        }),
        expect.objectContaining({
          key: 'inflight',
          value: '3',
          emphasis: 'success'
        })
      ])
    )
  })

  it('builds warning risks when unassigned or in-flight tasks are present', () => {
    expect(
      createAdminWorkbenchRiskItems({
        total: 6,
        pending: 2,
        accepted: 1,
        inProgress: 1,
        completed: 2,
        unassigned: 1,
        pendingPaymentReviews: 3,
        pendingWalletWithdrawals: 2
      })
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'payment-review-risk',
          level: 'warning'
        }),
        expect.objectContaining({
          key: 'wallet-withdrawal-risk',
          level: 'info'
        }),
        expect.objectContaining({
          key: 'unassigned-risk',
          level: 'warning'
        }),
        expect.objectContaining({
          key: 'inflight-risk',
          level: 'info'
        })
      ])
    )
  })
})
