import { describe, expect, it } from 'vitest'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'
import {
  buildIncidentHandlingRoute,
  buildFulfillmentTaskActionPlan,
  canAdvanceFulfillmentTask,
  canCompleteFulfillmentTask,
  createFulfillmentTaskCardDisplay,
  evaluateFulfillmentTaskLoad,
  getFulfillmentTaskNextStatus,
  normalizeFulfillmentTaskListPayload
} from '@/modules/fulfillment/task-page-logic'

function createTask(overrides: Partial<Record<keyof FulfillmentTaskRecord, unknown>> = {}): FulfillmentTaskRecord {
  return {
    id: 'task-1',
    taskNo: 'TK202604260001',
    taskType: 'pickup',
    taskTypeName: '取车交付记录',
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
  it.each([
    ['suspended', '还车异常处理中'],
    ['settled_pending_payment', '异常费用待补款'],
    ['future_status', '未知状态'],
    ['constructor', '未知状态']
  ])('localizes the rental order status %s without displaying a code', (code, name) => {
    const task = createTask({ orderStatus: { code, name: 'raw status' } })
    expect(createFulfillmentTaskCardDisplay(task).orderStatusName).toBe(name)
  })

  it.each(['future_task_code', 'constructor'])('uses Chinese labels for unknown task fields (%s)', code => {
    const task = createTask({ taskType: code, taskTypeName: code, status: { code, name: code } })
    expect(createFulfillmentTaskCardDisplay(task)).toMatchObject({
      title: '任务类型待核查',
      statusName: '任务状态待核查',
      canAssign: false,
      canAdvance: false,
      canComplete: false
    })
  })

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
          taskTypeName: ' 取车交付记录 ',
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
      taskTypeName: '取车交付记录',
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
      title: '还车回收记录',
      orderReference: 'DD202604260003',
      incidentReference: '',
      incidentStatus: '',
      vehicleStoreSummary: '房车 C / 福田店',
      assigneeName: '待分配',
      assigneePhone: '--',
      statusName: '已完成',
      orderStatusName: '--',
      canAssign: false,
      canAdvance: false,
      canComplete: false,
      nextStatus: undefined,
      nextActionLabel: undefined,
      requiresCompletionSummary: true,
      canOpenIncidentHandling: false,
      incidentHandlingRoute: undefined
    })
  })

  it('builds a focused aftersale route for incident-backed field tasks', () => {
    const task = createTask({
      taskType: 'repair',
      sourceType: ' order_incident_task ',
      sourceId: ' incident-1 ',
      incidentReportId: ' incident-1 ',
      incidentReportNo: ' IR202605270001 ',
      incidentStatus: ' processing '
    })

    expect(buildIncidentHandlingRoute(task)).toEqual({
      path: '/orders/aftersale',
      query: {
        incidentId: 'incident-1'
      }
    })
    expect(createFulfillmentTaskCardDisplay(task)).toMatchObject({
      incidentReference: 'IR202605270001',
      incidentStatus: 'processing',
      canOpenIncidentHandling: true,
      incidentHandlingRoute: {
        path: '/orders/aftersale',
        query: {
          incidentId: 'incident-1'
        }
      }
    })
  })

  it('treats pending tasks as assignable in the display layer', () => {
    expect(createFulfillmentTaskCardDisplay(createTask()).canAssign).toBe(true)
  })

  it('marks pending tasks as advanceable to accepted and completable by pc admin fallback', () => {
    const task = createTask()

    expect(getFulfillmentTaskNextStatus(task)).toBe('accepted')
    expect(canAdvanceFulfillmentTask(task)).toBe(true)
    expect(canCompleteFulfillmentTask(task)).toBe(true)
    expect(createFulfillmentTaskCardDisplay(task)).toMatchObject({
      canAdvance: true,
      canComplete: true,
      nextStatus: 'accepted',
      nextActionLabel: '记录为已接单',
      requiresCompletionSummary: true
    })
  })

  it('packs RV handover inspection sections into the completion result', () => {
    const plan = buildFulfillmentTaskActionPlan({
      task: createTask(),
      nextStatus: 'completed',
      acting: false,
      draft: {
        summary: '车辆外观正常，客户已签收',
        mileage: '12008',
        fuelLevel: '80%',
        batteryLevel: '90%',
        waterLevel: '满水',
        exteriorStatus: '车身四周无新增划痕',
        interiorStatus: '内饰清洁，厨卫正常',
        tireStatus: '胎压正常',
        dashboardStatus: '无故障灯',
        rvLivingSystemStatus: '冰箱、空调、清水箱已确认',
        equipmentStatus: '钥匙、桌椅、床品齐全',
        documentStatus: '行驶证、保单、交接单齐全',
        customerConfirmation: '客户已签收',
        photoAssetIds: ['asset-full-car'],
        signatureAssetId: 'asset-signature'
      }
    })

    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') {
      return
    }

    expect(plan.payload.completionResult?.metrics).toMatchObject({
      exteriorStatus: '车身四周无新增划痕',
      rvLivingSystemStatus: '冰箱、空调、清水箱已确认',
      customerConfirmation: '客户已签收'
    })
    expect(plan.payload.completionResult?.checklist?.map((item) => item.label)).toEqual(
      expect.arrayContaining(['外观与车身', '内饰与卫生', '轮胎与仪表', '房车生活系统', '证件资料与客户确认'])
    )
    expect(plan.payload.completionResult?.assetIds).toEqual([
      'asset-full-car',
      'asset-signature'
    ])
  })

  it('packs checkbox handover selections with optional notes', () => {
    const plan = buildFulfillmentTaskActionPlan({
      task: createTask(),
      nextStatus: 'completed',
      acting: false,
      draft: {
        summary: '勾选式验车完成',
        mileage: '12009',
        fuelLevel: '80%以上',
        batteryLevel: '满电',
        waterLevel: '满水',
        exteriorIssues: ['车身四周正常', '玻璃正常'],
        interiorIssues: ['座椅正常', '厨卫正常'],
        tireStatusOption: '轮胎正常',
        dashboardStatusOption: '仪表正常',
        rvLivingSystemItems: ['清水正常', '电源正常', '空调正常'],
        equipmentItems: ['钥匙齐全', '灭火器有效'],
        documentItems: ['行驶证已核对', '保单已核对'],
        customerConfirmationOption: '客户已讲解并签收',
        photoAssetIds: ['asset-handover']
      }
    })

    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') {
      return
    }

    expect(plan.payload.completionResult?.metrics).toMatchObject({
      exteriorStatus: '车身四周正常；玻璃正常',
      equipmentChecklist: '钥匙齐全；灭火器有效',
      customerConfirmation: '客户已讲解并签收'
    })
    expect(plan.payload.completionResult?.checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '外观与车身', remark: '车身四周正常；玻璃正常' }),
        expect.objectContaining({ label: '随车设备', remark: '钥匙齐全；灭火器有效' })
      ])
    )
  })

  it('rejects permanent URLs instead of treating them as task private assets', () => {
    const plan = buildFulfillmentTaskActionPlan({
      task: createTask(),
      nextStatus: 'completed',
      acting: false,
      draft: { summary: '已核验车辆', mileage: '12', photoAssetIds: ['https://example.com/photo.jpg'] }
    })

    expect(plan).toMatchObject({ status: 'invalid', reason: 'invalid_assets' })
  })

  it('retains private asset IDs in completion results and nested evidence while dropping legacy attachments', () => {
    const [task] = normalizeFulfillmentTaskListPayload({ tasks: [createTask({
      completionResult: {
        resultType: 'pc_admin_pickup_completion',
        assetIds: [' asset-photo ', 'asset-photo', '', 42, 'https://example.com/photo.jpg'],
        attachments: ['https://example.com/legacy.jpg'],
        checklist: [{ code: 'pickup_signature', assetIds: [' asset-signature '], attachments: ['legacy.jpg'] }],
        issueReports: [{ code: 'pickup_exception', assetIds: [' asset-photo '], attachments: ['legacy.jpg'] }]
      }
    })] }).tasks

    expect(task?.completionResult).toMatchObject({
      assetIds: ['asset-photo'],
      checklist: [{ code: 'pickup_signature', assetIds: ['asset-signature'] }],
      issueReports: [{ code: 'pickup_exception', assetIds: ['asset-photo'] }]
    })
    expect(JSON.stringify(task?.completionResult)).not.toContain('attachments')
  })

  it('marks accepted tasks as advanceable to in_progress', () => {
    const task = createTask({
      status: {
        code: 'accepted',
        name: '已接单'
      }
    })

    expect(getFulfillmentTaskNextStatus(task)).toBe('in_progress')
    expect(createFulfillmentTaskCardDisplay(task)).toMatchObject({
      canAdvance: true,
      nextStatus: 'in_progress',
      nextActionLabel: '记录为处理中'
    })
  })

  it('marks completed tasks as non-assignable and non-advanceable', () => {
    const task = createTask({
      status: {
        code: 'completed',
        name: '已完成'
      }
    })

    expect(getFulfillmentTaskNextStatus(task)).toBeUndefined()
    expect(canAdvanceFulfillmentTask(task)).toBe(false)
    expect(canCompleteFulfillmentTask(task)).toBe(false)
    expect(createFulfillmentTaskCardDisplay(task)).toMatchObject({
      canAssign: false,
      canAdvance: false,
      canComplete: false
    })
  })
})
