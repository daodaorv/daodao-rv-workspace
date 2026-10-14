import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildAdvanceTaskAction,
  buildCompleteTaskAction,
  buildStructuredCompletionResult,
  performTaskAction
} from '../../utils/task-action-logic.mjs'

test('buildAdvanceTaskAction maps the next status and success copy for a pending task', () => {
  assert.deepEqual(
    buildAdvanceTaskAction(
      {
        id: 'task-1',
        taskNo: 'TK202604230001',
        status: 'pending'
      },
      {
        getNextTaskStatusCode: (task) => (task.status === 'pending' ? 'accepted' : ''),
        getTaskStatusName: (status) => (status === 'accepted' ? 'Accepted' : status)
      }
    ),
    {
      nextStatus: 'accepted',
      title: '确认处理记录',
      content: '确认将现场记录 TK202604230001 记录为Accepted？',
      successMessage: '已记录为Accepted'
    }
  )
})

test('buildAdvanceTaskAction returns null when the task cannot advance', () => {
  assert.equal(
    buildAdvanceTaskAction(
      {
        id: 'task-1',
        taskNo: 'TK202604230001',
        status: 'completed'
      },
      {
        getNextTaskStatusCode: () => '',
        getTaskStatusName: () => 'Completed'
      }
    ),
    null
  )
})

test('buildCompleteTaskAction builds the completion note from the task type', () => {
  assert.deepEqual(
    buildCompleteTaskAction(
      {
        id: 'task-1',
        taskNo: 'TK202604230001'
      },
      {
        getTaskTypeName: () => 'Pickup'
      }
    ),
    {
      nextStatus: 'completed',
      note: '移动管理端已完成Pickup',
      title: '确认完成记录',
      content: '确认完成Pickup TK202604230001？',
      successMessage: '现场记录已完成'
    }
  )
})

test('buildCompleteTaskAction attaches structured onsite completion result for field tasks', () => {
  assert.deepEqual(
    buildCompleteTaskAction(
      {
        id: 'task-1',
        taskNo: 'TK202605090001',
        taskType: 'cleaning'
      },
      {
        getTaskTypeName: () => '清洁任务'
      },
      {
        summary: ' 车厢清洁完成 ',
        assetIds: ' asset-clean-a, asset-clean-b ',
        checklistResults: [
          { code: ' interior ', checked: true, note: ' 已清洁 ' },
          { code: 'bad', note: '缺少勾选态' },
          'bad-item'
        ]
      }
    ),
    {
      nextStatus: 'completed',
      note: '移动管理端已完成清洁任务：车厢清洁完成',
      title: '确认完成记录',
      content: '确认完成清洁任务 TK202605090001？',
      completionResult: {
        resultType: 'onsite_task_completion',
        summary: '车厢清洁完成',
        assetIds: ['asset-clean-a', 'asset-clean-b'],
        checklist: [
          { code: 'interior', passed: true, remark: '已清洁' }
        ]
      },
      successMessage: '现场记录已完成'
    }
  )

  assert.deepEqual(buildStructuredCompletionResult({ taskType: 'pickup' }, { summary: '完成取车' }), {
    resultType: 'mobile_onsite_inspection',
    taskType: 'pickup',
    summary: '完成取车',
    checklist: [
      {
        code: 'pickup_onsite_inspection',
        label: '现场验车单',
        passed: true,
        remark: '完成取车'
      }
    ]
  })
})

test('buildCompleteTaskAction attaches mobile inspection evidence for rental handoff tasks', () => {
  assert.deepEqual(
    buildCompleteTaskAction(
      {
        id: 'task-pickup-1',
        taskNo: 'TK202605260001',
        taskType: 'pickup'
      },
      {
        getTaskTypeName: () => '取车交付记录'
      },
      {
        summary: ' 取车验车完成 ',
        assetIds: [
          ' asset-pickup-front ',
          'asset-pickup-front',
          'asset-pickup-mileage',
          'https://assets.example/pickup/legacy.jpg',
          'blob:legacy-pickup.jpg',
          'wxfile://legacy-pickup.jpg',
          'file:///legacy-pickup.jpg',
          'data:image/png;base64,legacy',
          '/tmp/legacy-pickup.jpg',
          'C:\\tmp\\legacy-pickup.jpg'
        ],
        signatureSigner: ' 张三 ',
        signatureAssetId: ' asset-pickup-signature ',
        locationAddress: ' 杭州西湖门店 ',
        latitude: '30.2501',
        longitude: '120.1551',
        offlineDraftId: ' pickup-draft-1 ',
        offlineSavedAt: '2026-05-26T09:00:00.000Z',
        photoWatermarkText: '叨叨房车现场验车 / 任务 TK1 / 时间 2026-05-26T09:00:00.000Z',
        exceptionDescription: ' 遮阳棚轻微划痕 ',
        exceptionSeverity: ' normal ',
        exceptionAssetIds: 'asset-pickup-scratch'
      }
    ),
    {
      nextStatus: 'completed',
      note: '移动管理端已完成取车交付记录：取车验车完成',
      title: '确认完成记录',
      content: '确认完成取车交付记录 TK202605260001？',
      completionResult: {
        resultType: 'mobile_onsite_inspection',
        taskType: 'pickup',
        summary: '取车验车完成',
        assetIds: [
          'asset-pickup-front',
          'asset-pickup-mileage',
          'asset-pickup-signature',
          'asset-pickup-scratch'
        ],
        checklist: [
          {
            code: 'pickup_onsite_inspection',
            label: '现场验车单',
            passed: true,
            remark: '取车验车完成'
          }
        ],
        metrics: {
          signature: {
            signerName: '张三',
            assetId: 'asset-pickup-signature'
          },
          location: {
            address: '杭州西湖门店',
            latitude: 30.2501,
            longitude: 120.1551
          },
          offlineDraft: {
            id: 'pickup-draft-1',
            savedAt: '2026-05-26T09:00:00.000Z'
          },
          photoWatermark: {
            text: '叨叨房车现场验车 / 任务 TK1 / 时间 2026-05-26T09:00:00.000Z'
          }
        },
        issueReports: [
          {
            code: 'onsite_exception',
            severity: 'normal',
            resolved: false,
            remark: '遮阳棚轻微划痕',
            assetIds: ['asset-pickup-scratch']
          }
        ]
      },
      successMessage: '现场记录已完成'
    }
  )
})

test('hosting verification completion ignores unsupported legacy input fields', () => {
  assert.deepEqual(
    buildStructuredCompletionResult(
      { taskType: 'hosting_verify' },
      { summary: '托管车辆现场核验完成', legacyField: 'ignored' }
    ),
    {
      resultType: 'mobile_onsite_inspection',
      taskType: 'hosting_verify',
      summary: '托管车辆现场核验完成'
    }
  )
})

test('performTaskAction stops when the user cancels the confirmation', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      id: 'task-1'
    },
    action: {
      nextStatus: 'accepted',
      title: '确认处理记录',
      content: 'Advance task',
      successMessage: 'Updated'
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return false
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
    }
  })

  assert.deepEqual(result, { kind: 'cancelled' })
  assert.deepEqual(calls, [['confirmAction', '确认处理记录', 'Advance task']])
})

test('performTaskAction returns cancelled when action is null', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      id: 'task-1'
    },
    action: null,
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
      return []
    }
  })

  assert.deepEqual(result, { kind: 'cancelled' })
  assert.deepEqual(calls, [])
})

test('performTaskAction returns invalid before confirmation when task id is missing', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      taskNo: 'TK202604230001'
    },
    action: {
      nextStatus: 'accepted',
      title: '确认处理记录',
      content: 'Advance task',
      successMessage: 'Updated'
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
      return []
    }
  })

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.deepEqual(calls, [])
})

test('performTaskAction treats blank task id as missing', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      id: '   ',
      taskNo: 'TK202604230001'
    },
    action: {
      nextStatus: 'completed',
      title: '确认完成记录',
      content: 'Complete task',
      successMessage: 'Completed'
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
      return []
    }
  })

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.deepEqual(calls, [])
})

test('performTaskAction returns invalid before confirmation when next status is missing', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      id: 'task-1',
      taskNo: 'TK202604230001'
    },
    action: {
      title: '确认处理记录',
      content: 'Advance task',
      successMessage: 'Updated'
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
      return []
    }
  })

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_next_status' })
  assert.deepEqual(calls, [])
})

test('performTaskAction treats blank next status as missing', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      id: 'task-1',
      taskNo: 'TK202604230001'
    },
    action: {
      nextStatus: '   ',
      title: '确认处理记录',
      content: 'Advance task',
      successMessage: 'Updated'
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
      return []
    }
  })

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_next_status' })
  assert.deepEqual(calls, [])
})

test('performTaskAction updates the task and reloads the list on success', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      id: 'task-1'
    },
    action: {
      nextStatus: 'completed',
      note: '移动管理端已完成Pickup',
      completionResult: {
        resultType: 'onsite_task_completion',
        summary: '巡检完成'
      },
      title: '确认完成记录',
      content: 'Complete task',
      successMessage: '现场记录已完成'
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    updateFulfillmentTaskStatus: async (taskId, status, note, completionResult) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note, completionResult])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
      return [{ id: 'task-1', status: 'completed' }]
    }
  })

  assert.deepEqual(result, {
    kind: 'success',
    successMessage: '现场记录已完成',
    tasks: [{ id: 'task-1', status: 'completed' }]
  })
  assert.deepEqual(calls, [
    ['confirmAction'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成Pickup', {
      resultType: 'onsite_task_completion',
      summary: '巡检完成'
    }],
    ['reloadTasks']
  ])
})

test('performTaskAction trims next status before updating the task', async () => {
  const calls = []

  const result = await performTaskAction({
    task: {
      id: 'task-1'
    },
    action: {
      nextStatus: '  accepted  ',
      title: '确认处理记录',
      content: 'Advance task',
      successMessage: 'Updated'
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    updateFulfillmentTaskStatus: async (taskId, status, note) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note])
    },
    reloadTasks: async () => {
      calls.push(['reloadTasks'])
      return [{ id: 'task-1', status: 'accepted' }]
    }
  })

  assert.deepEqual(result, {
    kind: 'success',
    successMessage: 'Updated',
    tasks: [{ id: 'task-1', status: 'accepted' }]
  })
  assert.deepEqual(calls, [
    ['confirmAction'],
    ['updateFulfillmentTaskStatus', 'task-1', 'accepted', undefined],
    ['reloadTasks']
  ])
})

test('performTaskAction returns the backend error without swallowing it', async () => {
  const backendError = new Error('session expired')
  backendError.statusCode = 401

  const result = await performTaskAction({
    task: {
      id: 'task-1'
    },
    action: {
      nextStatus: 'accepted',
      title: '确认处理记录',
      content: 'Advance task',
      successMessage: 'Updated'
    },
    confirmAction: async () => true,
    updateFulfillmentTaskStatus: async () => {
      throw backendError
    },
    reloadTasks: async () => {
      throw new Error('reload should not run')
    }
  })

  assert.equal(result.kind, 'error')
  assert.equal(result.error, backendError)
})
