import { describe, expect, it } from 'vitest'
import {
  buildFulfillmentTaskActionPlan,
  buildFulfillmentTaskSubmitPlan,
  evaluateFulfillmentTaskLoad
} from '@/modules/fulfillment/task-page-logic'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'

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

  it('rejects pc admin pickup completion without inspection evidence', () => {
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
      status: 'invalid',
      reason: 'missing_checklist',
      message: '完成取车、还车或整备前请填写验车单'
    })
  })

  it('builds a structured pickup completion result for pc admin execution', () => {
    expect(
      buildFulfillmentTaskActionPlan({
        acting: false,
        nextStatus: 'completed',
        task: {
          id: 'task-pickup',
          taskType: 'pickup',
          status: { code: 'in_progress', name: '处理中' }
        } as FulfillmentTaskRecord,
        draft: {
          summary: ' 已完成取车交付 ',
          mileage: '12345',
          fuelLevel: '80%',
          batteryLevel: '90%',
          waterLevel: '满水',
          equipmentStatus: '随车设备齐全',
          photoUrls: 'https://assets.example/pickup-1.jpg\nhttps://assets.example/pickup-2.jpg',
          signatureUrl: 'https://assets.example/signature.png',
          costYuan: '35.5',
          issueSummary: '客户提出遮阳棚轻微划痕，已拍照留档'
        }
      })
    ).toEqual({
      status: 'ready',
      taskId: 'task-pickup',
      payload: {
        status: 'completed',
        note: '已完成取车交付',
        completionResult: {
          resultType: 'pc_admin_pickup_completion',
          summary: '已完成取车交付',
          mileage: 12345,
          costCents: 3550,
          attachments: [
            'https://assets.example/pickup-1.jpg',
            'https://assets.example/pickup-2.jpg',
            'https://assets.example/signature.png'
          ],
          checklist: [
            {
              code: 'pickup_mileage',
              label: '交付里程',
              passed: true,
              result: '12345'
            },
            {
              code: 'pickup_energy_water',
              label: '油电水状态',
              passed: true,
              remark: '油量 80%；电量 90%；水量 满水'
            },
            {
              code: 'pickup_equipment',
              label: '随车设备',
              passed: true,
              remark: '随车设备齐全'
            },
            {
              code: 'pickup_signature',
              label: '签收凭证',
              passed: true,
              attachments: ['https://assets.example/signature.png']
            }
          ],
          metrics: {
            source: 'admin_console',
            fulfillmentTaskType: 'pickup',
            mileage: 12345,
            fuelLevel: '80%',
            batteryLevel: '90%',
            waterLevel: '满水',
            equipmentStatus: '随车设备齐全',
            equipmentChecklist: '随车设备齐全',
            signatureUrl: 'https://assets.example/signature.png'
          },
          issueReports: [
            {
              code: 'pickup_exception',
              severity: 'normal',
              resolved: false,
              remark: '客户提出遮阳棚轻微划痕，已拍照留档',
              attachments: [
                'https://assets.example/pickup-1.jpg',
                'https://assets.example/pickup-2.jpg',
                'https://assets.example/signature.png'
              ]
            }
          ]
        }
      },
      successMessage: '现场执行记录已完成并同步订单节点'
    })
  })

  it('builds a structured return completion result with damage and overtime details', () => {
    expect(
      buildFulfillmentTaskActionPlan({
        acting: false,
        nextStatus: 'completed',
        task: {
          id: 'task-return',
          taskType: 'return',
          status: { code: 'in_progress', name: '处理中' }
        } as FulfillmentTaskRecord,
        draft: {
          summary: ' 已完成还车验收 ',
          mileage: '13020',
          damageSummary: '右后侧有新划痕',
          overtimeMinutes: '45',
          cleaningStatus: '待深度清洁',
          equipmentStatus: '露营桌缺失',
          photoUrls: 'https://assets.example/return-damage.jpg',
          costYuan: '120'
        }
      })
    ).toEqual({
      status: 'ready',
      taskId: 'task-return',
      payload: {
        status: 'completed',
        note: '已完成还车验收',
        completionResult: {
          resultType: 'pc_admin_return_completion',
          summary: '已完成还车验收',
          mileage: 13020,
          costCents: 12000,
          attachments: ['https://assets.example/return-damage.jpg'],
          checklist: [
            {
              code: 'return_mileage',
              label: '还车里程',
              passed: true,
              result: '13020'
            },
            {
              code: 'return_equipment',
              label: '随车设备',
              passed: true,
              remark: '露营桌缺失'
            },
            {
              code: 'return_cleaning',
              label: '清洁状态',
              passed: true,
              result: '待深度清洁'
            }
          ],
          metrics: {
            source: 'admin_console',
            fulfillmentTaskType: 'return',
            mileage: 13020,
            equipmentStatus: '露营桌缺失',
            equipmentChecklist: '露营桌缺失',
            damageSummary: '右后侧有新划痕',
            overtimeMinutes: 45,
            cleaningStatus: '待深度清洁'
          },
          issueReports: [
            {
              code: 'return_damage',
              severity: 'high',
              resolved: false,
              remark: '右后侧有新划痕',
              attachments: ['https://assets.example/return-damage.jpg']
            }
          ]
        }
      },
      successMessage: '现场执行记录已完成并同步订单节点'
    })
  })

  it('rejects invalid structured completion numbers before submitting', () => {
    expect(
      buildFulfillmentTaskActionPlan({
        acting: false,
        nextStatus: 'completed',
        task: {
          id: 'task-invalid',
          taskType: 'pickup',
          status: { code: 'accepted', name: '已接单' }
        } as FulfillmentTaskRecord,
        draft: {
          summary: '已完成交车',
          mileage: '12.5'
        }
      })
    ).toEqual({
      status: 'invalid',
      reason: 'invalid_mileage',
      message: '里程必须是大于等于 0 的整数'
    })
  })
})
