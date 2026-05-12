import test from 'node:test'
import assert from 'node:assert/strict'

import { createTaskPageFlow } from '../../utils/task-page-logic.mjs'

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
  assert.deepEqual(calls, [['fetchOpsTasks', { status: 'pending', page: 1, pageSize: 20 }]])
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
  assert.deepEqual(calls, [['fetchOpsTasks', { page: 1, pageSize: 20 }]])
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
  assert.deepEqual(calls, [['fetchOpsTasks', { page: 1, pageSize: 20 }]])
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
          photos: [' /proof-a.jpg ', 42, ' /proof-b.jpg ']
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
      photos: ['/proof-a.jpg', '/proof-b.jpg']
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
  assert.deepEqual(calls, [{ status: 'accepted', page: 1, pageSize: 20 }])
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
  assert.deepEqual(calls, [{ page: 1, pageSize: 20 }])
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
    ['fetchOpsTasks', { status: 'completed', page: 1, pageSize: 20 }],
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
    ['confirmAction', '确认完成任务', '确认完成custom_pickup TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成custom_pickup'],
    ['fetchOpsTasks', { page: 1, pageSize: 20 }],
    ['showToast', { title: '任务已完成', icon: 'success' }]
  ])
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
  assert.deepEqual(calls[2], ['fetchOpsTasks', { status: 'pending', page: 1, pageSize: 20 }])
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
    ['confirmAction', '确认推进任务', '确认将任务 TK1 推进到已接单？'],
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
    ['confirmAction', '确认推进任务', '确认将任务 TK1 推进到已接单？'],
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
    ['confirmAction', '确认完成任务', '确认完成custom_pickup TK1？'],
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
    ['confirmAction', '确认完成任务', '确认完成custom_pickup TK1？'],
    ['showToast', { title: 'service unavailable', icon: 'none' }]
  ])
})


test('task page flow saves a local completion draft with field evidence when weak network completion fails', async () => {
  const calls = []
  const savedDrafts = []
  const state = createState()
  const task = {
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'inspection',
    status: 'in_progress',
    completionResult: { resultType: 'normal', summary: 'pass' },
    photos: ['https://cdn.example.com/photo.jpg'],
    vin: 'VIN12345',
    signature: 'https://cdn.example.com/signature.png',
    contractNo: 'contract-001'
  }

  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => ({ tasks: [task], pagination: { total: 1 } }),
    updateFulfillmentTaskStatus: async () => {
      throw new Error('request:fail timeout')
    },
    saveTaskActionDraft: (draft) => {
      savedDrafts.push(draft)
      return draft
    },
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    now: () => '2026-05-11T15:30:00.000Z'
  })

  const result = await flow.handleComplete(task)

  assert.deepEqual(result, {
    kind: 'draft_saved',
    message: '现场数据已保存为本地草稿，请网络恢复后手动重试',
    draftKey: 'ops-task-action:task-1:completed'
  })
  assert.equal(savedDrafts.length, 1)
  assert.equal(savedDrafts[0].evidence.VIN, 'VIN12345')
  assert.deepEqual(savedDrafts[0].submitPayload, {
    completionResult: { resultType: 'normal', summary: 'pass' }
  })
})

test('task page flow does not save local draft when completion action is unauthorized', async () => {
  const calls = []
  const savedDrafts = []
  const state = createState()
  const task = { id: 'task-1', taskNo: 'TK1', taskType: 'inspection', status: 'in_progress', completionResult: 'pass' }

  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => ({ tasks: [task], pagination: { total: 1 } }),
    updateFulfillmentTaskStatus: async () => {
      const error = new Error('session expired')
      error.statusCode = 401
      throw error
    },
    saveTaskActionDraft: (draft) => {
      savedDrafts.push(draft)
      return draft
    },
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    delay: (callback) => callback()
  })

  const result = await flow.handleComplete(task)

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.deepEqual(savedDrafts, [])
})

test('task page flow retries a saved completion draft through ops status API and clears it after success', async () => {
  const calls = []
  const removedDraftKeys = []
  const state = createState()

  const flow = createTaskPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return { tasks: [], pagination: { total: 0 } }
    },
    updateFulfillmentTaskStatus: async (taskId, status, note, payload) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note, payload])
    },
    removeTaskActionDraft: (draftKey) => removedDraftKeys.push(draftKey),
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession')
  })

  const result = await flow.retryTaskActionDraft({
    taskId: 'task-1',
    nextStatus: 'completed',
    note: '移动管理端已完成Inspection work order',
    submitPayload: {
      completionResult: { resultType: 'normal', summary: 'pass' }
    }
  })

  assert.equal(result.kind, 'success')
  assert.deepEqual(removedDraftKeys, ['ops-task-action:task-1:completed'])
  assert.deepEqual(calls, [
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成Inspection work order', { completionResult: { resultType: 'normal', summary: 'pass' } }],
    ['fetchOpsTasks'],
    ['showToast', { title: '草稿已重试提交', icon: 'success' }]
  ])
})
