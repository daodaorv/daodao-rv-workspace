import test from 'node:test'
import assert from 'node:assert/strict'

import { createTaskContractActions, createTaskPageFlow } from '../../utils/task-page-logic.mjs'

test('task contract flow loads records and suppresses duplicate submission until the request resolves', async () => {
  const busyTaskId = ref('')
  let complete
  const calls = []
  const actions = createTaskContractActions({
    busyTaskId,
    get: async url => { calls.push(url); return [{ title: '异常协议', status: 'pending' }] },
    post: (url, data) => { calls.push([url, data]); return new Promise(resolve => { complete = resolve }) }
  })
  assert.equal(await actions.load('task/1'), '异常协议：待签署')
  const pending = actions.start('task/1', 'incident-agreement')
  assert.equal(busyTaskId.value, 'task/1')
  assert.equal(await actions.start('task/1', 'incident-agreement'), null)
  complete({ status: 'uncertain' })
  assert.deepEqual(await pending, { title: '合同待核实', icon: 'none' })
  assert.equal(busyTaskId.value, '')
  assert.deepEqual(calls, ['/ops/v1/tasks/task%2F1/electronic-contracts', ['/ops/v1/tasks/task%2F1/incident-agreement', { send: true }]])
})

function ref(value) {
  return { value }
}

function createState() {
  return {
    tasks: ref([]),
    activeStatus: ref('all'),
    expandedTaskId: ref(''),
    busyTaskId: ref(''),
    errorText: ref(''),
    loading: ref(false),
    refreshing: ref(false),
    totalCount: ref(0),
    lastUpdatedAt: ref('')
  }
}

test('task page flow loads tasks using the active status query', async () => {
  const calls = []
  const state = createState()
  state.activeStatus.value = 'pending'
  state.expandedTaskId.value = 'stale-task'
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: [{ id: 'task-1', taskNo: 'TK1', status: 'pending' }],
        pagination: {
          total: 1
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      throw new Error('update should not run')
    },
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    now: () => '2026-04-23T10:00:00.000Z'
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, [{ id: 'task-1', taskNo: 'TK1', status: 'pending' }])
  assert.deepEqual(calls, [['fetchOpsTasks', { domain: 'rental', status: 'pending', page: 1, pageSize: 20 }]])
  assert.deepEqual(state.tasks.value, [{ id: 'task-1', taskNo: 'TK1', status: 'pending' }])
  assert.equal(state.expandedTaskId.value, '')
  assert.equal(state.totalCount.value, 1)
  assert.equal(state.lastUpdatedAt.value, '2026-04-23 10:00')
  assert.equal(state.loading.value, false)
})

test('task page flow falls back to valid task length when pagination total is malformed', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: [
          { id: 'task-1', taskNo: 'TK1', status: 'pending' },
          { id: 'task-2', taskNo: 'TK2', status: 'accepted' }
        ],
        pagination: {
          total: '2'
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      throw new Error('update should not run')
    },
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    now: () => '2026-04-23T10:00:00.000Z'
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, [
    { id: 'task-1', taskNo: 'TK1', status: 'pending' },
    { id: 'task-2', taskNo: 'TK2', status: 'accepted' }
  ])
  assert.deepEqual(state.tasks.value, result)
  assert.equal(state.totalCount.value, 2)
  assert.equal(state.lastUpdatedAt.value, '2026-04-23 10:00')
  assert.deepEqual(calls, [['fetchOpsTasks', { domain: 'rental', page: 1, pageSize: 20 }]])
})

test('task page flow falls back to zero when tasks and pagination total are malformed', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: 'not-an-array',
        pagination: {
          total: Number.POSITIVE_INFINITY
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      throw new Error('update should not run')
    },
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    now: () => '2026-04-23T10:00:00.000Z'
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, [])
  assert.deepEqual(state.tasks.value, [])
  assert.equal(state.totalCount.value, 0)
  assert.equal(state.lastUpdatedAt.value, '2026-04-23 10:00')
  assert.deepEqual(calls, [['fetchOpsTasks', { domain: 'rental', page: 1, pageSize: 20 }]])
})

test('task page flow always writes an iterable task list when backend returns null', async () => {
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => ({
      tasks: null,
      pagination: null
    }),
    updateFulfillmentTaskStatus: async () => {
      throw new Error('update should not run')
    },
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {},
    now: () => '2026-04-23T10:00:00.000Z'
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, [])
  assert.deepEqual(state.tasks.value, [])
  assert.deepEqual([...state.tasks.value], [])
  assert.equal(state.totalCount.value, 0)
})

test('task page flow filters and normalizes task list payload before writing state', async () => {
  const state = createState()
  state.expandedTaskId.value = 'task-1'
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => ({
      tasks: [
        {
          id: ' task-1 ',
          taskNo: ' TK1 ',
          taskType: ' pickup ',
          status: {
            code: ' pending ',
            name: ' Pending '
          },
          orderNo: null,
          assetIds: [' asset-proof-a ', 42, ' https://legacy.example/proof.jpg ', ' asset-proof-b ']
        },
        {
          id: '   ',
          taskNo: ' TK-missing-id ',
          status: ' pending '
        },
        'bad-task',
        null,
        {
          id: ' task-2 ',
          taskNo: ' TK2 ',
          status: ' completed ',
          contactName: ' Alice '
        }
      ],
      pagination: {
        total: '5'
      }
    }),
    updateFulfillmentTaskStatus: async () => {
      throw new Error('update should not run')
    },
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {},
    now: () => '2026-04-23T10:00:00.000Z'
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, [
    {
      id: 'task-1',
      taskNo: 'TK1',
      taskType: 'pickup',
      status: {
        code: 'pending',
        name: 'Pending'
      },
      orderNo: null,
      assetIds: ['asset-proof-a', 'asset-proof-b']
    },
    {
      id: 'task-2',
      taskNo: 'TK2',
      status: 'completed',
      contactName: 'Alice'
    }
  ])
  assert.deepEqual(state.tasks.value, result)
  assert.equal(state.expandedTaskId.value, 'task-1')
  assert.equal(state.totalCount.value, 2)
  assert.equal(state.lastUpdatedAt.value, '2026-04-23 10:00')
})

test('task page flow redirects to login when token is missing on loadPage', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => null,
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'redirect' })
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, [['reLaunch', { url: '/pages/login/index' }]])
})

test('task page flow redirects to login when the cached token is blank', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: '   ' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'redirect' })
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, [['reLaunch', { url: '/pages/login/index' }]])
})

test('task page flow stops pull-down refresh when token is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => null,
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'redirect' })
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, [['reLaunch', { url: '/pages/login/index' }], 'stopPullDownRefresh'])
})

test('task page flow stops pull-down refresh when the cached token is blank', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: '   ' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'redirect' })
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, [['reLaunch', { url: '/pages/login/index' }], 'stopPullDownRefresh'])
})

test('task page flow returns busy without side effects while already loading', async () => {
  const calls = []
  const state = createState()
  state.loading.value = true
  const flow = createTaskPageFlow({
    state,
    getSession: () => {
      calls.push('getSession')
      return { token: 'ops-token' }
    },
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'busy' })
  assert.equal(state.loading.value, true)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, [])
})

test('task page flow stops pull-down refresh while already refreshing', async () => {
  const calls = []
  const state = createState()
  state.refreshing.value = true
  state.tasks.value = [{ id: 'existing', taskNo: 'TK1' }]
  const flow = createTaskPageFlow({
    state,
    getSession: () => {
      calls.push('getSession')
      return { token: 'ops-token' }
    },
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'busy' })
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, true)
  assert.deepEqual(state.tasks.value, [{ id: 'existing', taskNo: 'TK1' }])
  assert.deepEqual(calls, ['stopPullDownRefresh'])
})

test('task page flow reloads when selecting a new status', async () => {
  const calls = []
  const state = createState()
  state.tasks.value = [{ id: 'existing' }]
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(params)
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {},
    now: () => '2026-04-23T10:00:00.000Z'
  })

  await flow.selectStatus('accepted')

  assert.equal(state.activeStatus.value, 'accepted')
  assert.deepEqual(calls, [{ domain: 'rental', status: 'accepted', page: 1, pageSize: 20 }])
})

test('task page flow normalizes invalid selected status before loading', async () => {
  const calls = []
  const state = createState()
  state.activeStatus.value = 'pending'
  state.tasks.value = [{ id: 'existing' }]
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(params)
      return {
        tasks: [{ id: 'task-all' }],
        pagination: {
          total: 1
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {}
  })

  const result = await flow.selectStatus('unexpected')

  assert.deepEqual(result, [{ id: 'task-all' }])
  assert.equal(state.activeStatus.value, 'all')
  assert.deepEqual(calls, [{ domain: 'rental', page: 1, pageSize: 20 }])
})

test('task page flow skips invalid selected status when already on populated all view', async () => {
  const calls = []
  const state = createState()
  state.activeStatus.value = 'all'
  state.tasks.value = [{ id: 'existing' }]
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(params)
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {}
  })

  const result = await flow.selectStatus('unexpected')

  assert.deepEqual(result, { kind: 'skipped' })
  assert.equal(state.activeStatus.value, 'all')
  assert.deepEqual(calls, [])
})

test('task page flow toggles details with trimmed ids and ignores malformed task ids', () => {
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => ({ tasks: [], pagination: { total: 0 } }),
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {}
  })

  assert.deepEqual(flow.toggleExpand({ id: ' task-1 ' }), {
    kind: 'expanded',
    expandedTaskId: 'task-1'
  })
  assert.equal(state.expandedTaskId.value, 'task-1')

  assert.deepEqual(flow.toggleExpand({ id: 123 }), {
    kind: 'invalid',
    reason: 'missing_task_id',
    expandedTaskId: 'task-1'
  })
  assert.equal(state.expandedTaskId.value, 'task-1')

  assert.deepEqual(flow.toggleExpand({ id: ' task-1 ' }), {
    kind: 'collapsed',
    expandedTaskId: ''
  })
  assert.equal(state.expandedTaskId.value, '')
})

test('task page flow rolls back the selected status when filtered loading fails', async () => {
  const calls = []
  const state = createState()
  state.activeStatus.value = 'pending'
  state.tasks.value = [{ id: 'task-1', taskNo: 'TK1', status: 'pending' }]
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      const error = new Error('service unavailable')
      error.statusCode = 500
      throw error
    },
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.selectStatus('completed')

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.equal(state.activeStatus.value, 'pending')
  assert.deepEqual(state.tasks.value, [{ id: 'task-1', taskNo: 'TK1', status: 'pending' }])
  assert.equal(state.errorText.value, 'service unavailable')
  assert.deepEqual(calls, [
    ['fetchOpsTasks', { domain: 'rental', status: 'completed', page: 1, pageSize: 20 }],
    ['showToast', { title: 'service unavailable', icon: 'none' }]
  ])
})

test('task page flow completes a task, reloads the list, and clears busy state', async () => {
  const calls = []
  const state = createState()
  state.tasks.value = [{ id: 'task-1', taskNo: 'TK1', taskType: 'custom_pickup', status: 'in_progress' }]
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: [{ id: 'task-1', taskNo: 'TK1', taskType: 'custom_pickup', status: 'completed' }],
        pagination: {
          total: 1
        }
      }
    },
    updateFulfillmentTaskStatus: async (taskId, status, note) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note])
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {},
    now: () => '2026-04-23T10:00:00.000Z'
  })

  const result = await flow.handleComplete({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'custom_pickup',
    status: 'in_progress'
  })

  assert.equal(result.kind, 'success')
  assert.equal(state.busyTaskId.value, '')
  assert.deepEqual(state.tasks.value, [{ id: 'task-1', taskNo: 'TK1', taskType: 'custom_pickup', status: 'completed' }])
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成记录', '确认完成现场任务 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成现场任务'],
    ['fetchOpsTasks', { domain: 'rental', page: 1, pageSize: 20 }],
    ['showToast', { title: '现场记录已完成', icon: 'success' }]
  ])
})

test('task page flow submits structured completion result for cleaning repair and inspection tasks', async () => {
  const calls = []
  const state = createState()
  state.tasks.value = [{ id: 'task-1', taskNo: 'TK1', taskType: 'repair', status: 'in_progress' }]
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: [{ id: 'task-1', taskNo: 'TK1', taskType: 'repair', status: 'completed' }],
        pagination: {
          total: 1
        }
      }
    },
    updateFulfillmentTaskStatus: async (taskId, status, note, completionResult) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note, completionResult])
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {},
    now: () => '2026-05-09T10:00:00.000Z'
  })

  const result = await flow.handleComplete(
    {
      id: 'task-1',
      taskNo: 'TK1',
      taskType: 'repair',
      status: 'in_progress'
    },
    {
      summary: ' 更换水泵并完成试车 ',
       assetIds: ' asset-repair-a, asset-repair-b '
    }
  )

  assert.equal(result.kind, 'success')
  assert.deepEqual(calls[1], [
    'updateFulfillmentTaskStatus',
    'task-1',
    'completed',
    '移动管理端已完成维修处理记录：更换水泵并完成试车',
    {
      resultType: 'onsite_task_completion',
      summary: '更换水泵并完成试车',
       assetIds: ['asset-repair-a', 'asset-repair-b']
    }
  ])
})

test('task page flow blocks field task completion when structured result is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return { tasks: [], pagination: { total: 0 } }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {},
    now: () => '2026-05-09T10:00:00.000Z'
  })

  const result = await flow.handleComplete({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'inspection',
    status: 'in_progress'
  }, {
    summary: '   '
  })

  assert.deepEqual(result, {
    kind: 'invalid',
    reason: 'missing_completion_result',
    message: '请填写现场完成结果后再完成记录'
  })
  assert.equal(state.busyTaskId.value, '')
  assert.deepEqual(calls, [['showToast', { title: '请填写现场完成结果后再完成记录', icon: 'none' }]])
})

test('task page flow clears stale error chrome and refreshes filtered state after advance succeeds', async () => {
  const calls = []
  const state = createState()
  state.activeStatus.value = 'pending'
  state.tasks.value = [
    { id: 'task-1', taskNo: 'TK1', status: 'pending' },
    { id: 'task-2', taskNo: 'TK2', status: 'pending' }
  ]
  state.expandedTaskId.value = 'task-1'
  state.errorText.value = 'old failure'
  state.lastUpdatedAt.value = '2026-04-23 10:00'
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: [{ id: 'task-2', taskNo: 'TK2', status: 'pending' }],
        pagination: {
          total: 1
        }
      }
    },
    updateFulfillmentTaskStatus: async (taskId, status, note) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note])
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {},
    now: () => '2026-04-24T11:22:00.000Z'
  })

  const result = await flow.handleAdvance({
    id: 'task-1',
    taskNo: 'TK1',
    status: 'pending'
  })

  assert.equal(result.kind, 'success')
  assert.deepEqual(state.tasks.value, [{ id: 'task-2', taskNo: 'TK2', status: 'pending' }])
  assert.equal(state.totalCount.value, 1)
  assert.equal(state.expandedTaskId.value, '')
  assert.equal(state.errorText.value, '')
  assert.equal(state.lastUpdatedAt.value, '2026-04-24 11:22')
  assert.equal(state.busyTaskId.value, '')
  assert.deepEqual(calls.map((entry) => entry[0]), [
    'confirmAction',
    'updateFulfillmentTaskStatus',
    'fetchOpsTasks',
    'showToast'
  ])
  assert.deepEqual(calls[1], ['updateFulfillmentTaskStatus', 'task-1', 'accepted', undefined])
  assert.deepEqual(calls[2], ['fetchOpsTasks', { domain: 'rental', status: 'pending', page: 1, pageSize: 20 }])
  assert.deepEqual(calls[3], ['showToast', { title: calls[3][1].title, icon: 'success' }])
})

test('task page flow ignores duplicate advance while the task is already busy', async () => {
  const calls = []
  const state = createState()
  state.busyTaskId.value = 'task-1'
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {}
  })

  const result = await flow.handleAdvance({
    id: 'task-1',
    taskNo: 'TK1',
    status: 'pending'
  })

  assert.deepEqual(result, { kind: 'busy' })
  assert.equal(state.busyTaskId.value, 'task-1')
  assert.deepEqual(calls, [])
})

test('task page flow ignores duplicate completion while the task is already busy', async () => {
  const calls = []
  const state = createState()
  state.busyTaskId.value = 'task-1'
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    clearSession: () => {}
  })

  const result = await flow.handleComplete({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'custom_pickup',
    status: 'in_progress'
  })

  assert.deepEqual(result, { kind: 'busy' })
  assert.equal(state.busyTaskId.value, 'task-1')
  assert.deepEqual(calls, [])
})

test('task page flow clears session and redirects on unauthorized errors', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      const error = new Error('session expired')
      error.statusCode = 401
      throw error
    },
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    delay: (callback) => callback()
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.equal(state.errorText.value, 'session expired')
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, [
    'clearSession',
    ['showToast', { title: 'session expired', icon: 'none' }],
    ['reLaunch', { url: '/pages/login/index' }],
    'stopPullDownRefresh'
  ])
})

test('task page flow returns error message when task list loading fails ordinarily', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      const error = new Error('service unavailable')
      error.statusCode = 500
      throw error
    },
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.equal(state.errorText.value, 'service unavailable')
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, [
    ['showToast', { title: 'service unavailable', icon: 'none' }],
    'stopPullDownRefresh'
  ])
})

test('task page flow returns unauthorized when advance action loses session', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      const error = new Error('session expired')
      error.statusCode = 401
      throw error
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession'),
    delay: (callback) => callback()
  })

  const result = await flow.handleAdvance({
    id: 'task-1',
    taskNo: 'TK1',
    status: 'pending'
  })

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.equal(state.busyTaskId.value, '')
  assert.equal(state.errorText.value, 'session expired')
  assert.deepEqual(calls, [
    ['confirmAction', '确认处理记录', '确认将现场记录 TK1 记录为已接单？'],
    'clearSession',
    ['showToast', { title: 'session expired', icon: 'none' }],
    ['reLaunch', { url: '/pages/login/index' }]
  ])
})

test('task page flow returns error message when advance action fails ordinarily', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      const error = new Error('service unavailable')
      error.statusCode = 500
      throw error
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.handleAdvance({
    id: 'task-1',
    taskNo: 'TK1',
    status: 'pending'
  })

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.equal(state.busyTaskId.value, '')
  assert.equal(state.errorText.value, 'service unavailable')
  assert.deepEqual(calls, [
    ['confirmAction', '确认处理记录', '确认将现场记录 TK1 记录为已接单？'],
    ['showToast', { title: 'service unavailable', icon: 'none' }]
  ])
})

test('task page flow blocks advance before confirmation when task id is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.handleAdvance({
    taskNo: 'TK1',
    status: 'pending'
  })

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.equal(state.busyTaskId.value, '')
  assert.deepEqual(calls, [])
})

test('task page flow blocks advance before confirmation when task object is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.handleAdvance(null)

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.equal(state.busyTaskId.value, '')
  assert.deepEqual(calls, [])
})

test('task page flow returns unauthorized when completion action loses session', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      const error = new Error('session expired')
      error.code = 401
      throw error
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession'),
    delay: (callback) => callback()
  })

  const result = await flow.handleComplete({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'custom_pickup',
    status: 'in_progress'
  })

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.equal(state.busyTaskId.value, '')
  assert.equal(state.errorText.value, 'session expired')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成记录', '确认完成现场任务 TK1？'],
    'clearSession',
    ['showToast', { title: 'session expired', icon: 'none' }],
    ['reLaunch', { url: '/pages/login/index' }]
  ])
})

test('task page flow blocks completion before confirmation when task id is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.handleComplete({
    taskNo: 'TK1',
    taskType: 'custom_pickup',
    status: 'in_progress'
  })

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.equal(state.busyTaskId.value, '')
  assert.deepEqual(calls, [])
})

test('task page flow blocks completion before confirmation when task object is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      calls.push(['updateFulfillmentTaskStatus'])
    },
    confirmAction: async () => {
      calls.push(['confirmAction'])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.handleComplete(null)

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.equal(state.busyTaskId.value, '')
  assert.deepEqual(calls, [])
})

test('task page flow returns error message when completion action fails ordinarily', async () => {
  const calls = []
  const state = createState()
  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          total: 0
        }
      }
    },
    updateFulfillmentTaskStatus: async () => {
      throw new Error('service unavailable')
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.handleComplete({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'custom_pickup',
    status: 'in_progress'
  })

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.equal(state.busyTaskId.value, '')
  assert.equal(state.errorText.value, 'service unavailable')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成记录', '确认完成现场任务 TK1？'],
    ['showToast', { title: 'service unavailable', icon: 'none' }]
  ])
})
