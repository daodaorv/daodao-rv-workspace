import test from 'node:test'
import assert from 'node:assert/strict'

import { createHostingPageFlow } from '../../utils/hosting-page-logic.mjs'
import { filterHostingTasksByView } from '../../utils/hosting-logic.mjs'

function ref(value) {
  return { value }
}

function createState() {
  return {
    allHostingTasks: ref([]),
    summary: ref({
      total: 0,
      open: 0,
      inProgress: 0,
      completed: 0
    }),
    activeView: ref('all'),
    loading: ref(false),
    refreshing: ref(false),
    errorText: ref(''),
    lastUpdatedAt: ref(''),
    activeTaskId: ref('')
  }
}

test('hosting page flow redirects and stops pull-down refresh when token is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => null,
    clearSession: () => calls.push('clearSession'),
    fetchOpsTasks: async () => {
      throw new Error('fetch should not run')
    },
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    switchTab: (options) => calls.push(['switchTab', options])
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'redirect' })
  assert.deepEqual(calls, ['stopPullDownRefresh', ['reLaunch', { url: '/pages/login/index' }]])
})

test('hosting page flow redirects and stops pull-down refresh when the cached token is blank', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: '   ' }),
    clearSession: () => calls.push('clearSession'),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          pages: 0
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
    switchTab: (options) => calls.push(['switchTab', options])
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'redirect' })
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(calls, ['stopPullDownRefresh', ['reLaunch', { url: '/pages/login/index' }]])
})

test('hosting page flow loads and summarizes hosting-only tasks', async () => {
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    fetchOpsTasks: async ({ page }) => ({
      tasks: page === 1
        ? [
            {
              id: 'hosting-verify',
              taskType: 'hosting_verify',
              status: 'in_progress',
              applicationNo: 'HOC001'
            },
            {
              id: 'normal',
              taskType: 'pickup',
              status: 'pending',
              remarks: 'standard-order'
            }
          ]
        : [
            {
              id: 'hosting-return',
              taskType: 'return',
              status: 'completed',
              remarks: 'hosting-self-use:HSU001'
            }
          ],
      pagination: {
        pages: 2
      }
    }),
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: () => {
      throw new Error('showToast should not run')
    },
    reLaunch: () => {
      throw new Error('reLaunch should not run')
    },
    stopPullDownRefresh: () => {},
    switchTab: () => {},
    now: () => 1700000000000
  })

  const result = await flow.loadPage()

  assert.equal(result.kind, 'success')
  assert.deepEqual(
    state.allHostingTasks.value.map((task) => task.id),
    ['hosting-verify', 'hosting-return']
  )
  assert.deepEqual(state.summary.value, {
    total: 2,
    open: 1,
    inProgress: 1,
    completed: 1
  })
  assert.equal(state.lastUpdatedAt.value, '2023-11-14 22:13')
})

test('hosting page flow clears session once and redirects when loading is unauthorized', async () => {
  const calls = []
  const state = createState()
  state.allHostingTasks.value = [
    { id: 'existing', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }
  ]
  state.summary.value = {
    total: 1,
    open: 1,
    inProgress: 1,
    completed: 0
  }
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => calls.push('clearSession'),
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
    switchTab: () => {},
    delay: (callback) => callback()
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.equal(state.errorText.value, 'session expired')
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(state.allHostingTasks.value, [
    { id: 'existing', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }
  ])
  assert.deepEqual(state.summary.value, {
    total: 1,
    open: 1,
    inProgress: 1,
    completed: 0
  })
  assert.deepEqual(calls, [
    'clearSession',
    ['showToast', { title: 'session expired', icon: 'none' }],
    ['reLaunch', { url: '/pages/login/index' }],
    'stopPullDownRefresh'
  ])
})

test('hosting page flow keeps session and existing data when loading fails ordinarily', async () => {
  const calls = []
  const state = createState()
  state.allHostingTasks.value = [
    { id: 'existing', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }
  ]
  state.summary.value = {
    total: 1,
    open: 1,
    inProgress: 1,
    completed: 0
  }
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => calls.push('clearSession'),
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
    switchTab: () => {}
  })

  const result = await flow.loadPage({ pullDown: true })

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.equal(state.errorText.value, 'service unavailable')
  assert.equal(state.loading.value, false)
  assert.equal(state.refreshing.value, false)
  assert.deepEqual(state.allHostingTasks.value, [
    { id: 'existing', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }
  ])
  assert.deepEqual(state.summary.value, {
    total: 1,
    open: 1,
    inProgress: 1,
    completed: 0
  })
  assert.deepEqual(calls, [['showToast', { title: 'service unavailable', icon: 'none' }], 'stopPullDownRefresh'])
})

test('hosting page flow completes owner-car verification and reloads', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {},
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: [{ id: 'task-1', taskType: 'hosting_verify', status: 'completed', applicationNo: 'HOC001' }],
        pagination: {
          pages: 1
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
    switchTab: () => {},
    now: () => 1700000000000
  })

  const result = await flow.handleCompleteVerification({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  })

  assert.equal(result.kind, 'success')
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成核验', '确认完成自有车现场核验 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001'],
    ['fetchOpsTasks', { page: 1, pageSize: 50 }],
    ['showToast', { title: '核验已完成', icon: 'success' }]
  ])
})

test('hosting page flow refreshes summary and keeps the active view after verification succeeds', async () => {
  const calls = []
  const state = createState()
  state.activeView.value = 'open'
  state.errorText.value = 'old failure'
  state.lastUpdatedAt.value = '2026-04-23 10:00'
  state.allHostingTasks.value = [
    { id: 'task-1', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }
  ]
  state.summary.value = {
    total: 1,
    open: 1,
    inProgress: 1,
    completed: 0
  }
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {},
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return {
        tasks: [{ id: 'task-1', taskType: 'hosting_verify', status: 'completed', applicationNo: 'HOC001' }],
        pagination: {
          pages: 1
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
    switchTab: () => {},
    now: () => 1713958920000
  })

  const result = await flow.handleCompleteVerification({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  })

  assert.equal(result.kind, 'success')
  assert.equal(state.activeView.value, 'open')
  assert.equal(state.errorText.value, '')
  assert.deepEqual(state.allHostingTasks.value, [
    { id: 'task-1', taskType: 'hosting_verify', status: 'completed', applicationNo: 'HOC001' }
  ])
  assert.deepEqual(state.summary.value, {
    total: 1,
    open: 0,
    inProgress: 0,
    completed: 1
  })
  assert.equal(state.lastUpdatedAt.value, '2024-04-24 11:42')
  assert.deepEqual(filterHostingTasksByView(state.allHostingTasks.value, state.activeView.value), [])
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成核验', '确认完成自有车现场核验 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001'],
    ['fetchOpsTasks', { page: 1, pageSize: 50 }],
    ['showToast', { title: '核验已完成', icon: 'success' }]
  ])
})

test('hosting page flow keeps existing page data when verification reload fails after status update succeeds', async () => {
  const calls = []
  const state = createState()
  state.activeView.value = 'open'
  state.lastUpdatedAt.value = '2026-04-23 10:00'
  state.allHostingTasks.value = [
    { id: 'task-1', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }
  ]
  state.summary.value = {
    total: 1,
    open: 1,
    inProgress: 1,
    completed: 0
  }
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => calls.push('clearSession'),
    fetchOpsTasks: async () => {
      const error = new Error('reload failed')
      error.statusCode = 500
      throw error
    },
    updateFulfillmentTaskStatus: async (taskId, status, note) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note])
    },
    confirmAction: async (title, content) => {
      calls.push(['confirmAction', title, content])
      return true
    },
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    stopPullDownRefresh: () => {},
    switchTab: () => {}
  })

  const result = await flow.handleCompleteVerification({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  })

  assert.deepEqual(result, { kind: 'error', message: 'reload failed' })
  assert.equal(state.activeView.value, 'open')
  assert.equal(state.errorText.value, 'reload failed')
  assert.equal(state.lastUpdatedAt.value, '2026-04-23 10:00')
  assert.deepEqual(state.allHostingTasks.value, [
    { id: 'task-1', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }
  ])
  assert.deepEqual(state.summary.value, {
    total: 1,
    open: 1,
    inProgress: 1,
    completed: 0
  })
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成核验', '确认完成自有车现场核验 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001'],
    ['showToast', { title: 'reload failed', icon: 'none' }]
  ])
})

test('hosting page flow ignores duplicate verification completion while the task is already active', async () => {
  const calls = []
  const state = createState()
  state.activeTaskId.value = 'task-1'
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {},
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          pages: 1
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
    switchTab: () => {}
  })

  const result = await flow.handleCompleteVerification({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  })

  assert.deepEqual(result, { kind: 'busy' })
  assert.equal(state.activeTaskId.value, 'task-1')
  assert.deepEqual(calls, [])
})

test('hosting page flow blocks verification completion before confirmation when task id is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => calls.push('clearSession'),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          pages: 1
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
    switchTab: () => {}
  })

  const result = await flow.handleCompleteVerification({
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  })

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls, [])
})

test('hosting page flow blocks verification completion before confirmation when task object is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => calls.push('clearSession'),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          pages: 1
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
    switchTab: () => {}
  })

  const result = await flow.handleCompleteVerification(undefined)

  assert.deepEqual(result, { kind: 'invalid', reason: 'missing_task_id' })
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls, [])
})

test('hosting page flow returns unauthorized when verification action loses session', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => calls.push('clearSession'),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          pages: 1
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
    switchTab: () => {},
    delay: (callback) => callback()
  })

  const result = await flow.handleCompleteVerification({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  })

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.equal(state.activeTaskId.value, '')
  assert.equal(state.errorText.value, 'session expired')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成核验', '确认完成自有车现场核验 TK1？'],
    'clearSession',
    ['showToast', { title: 'session expired', icon: 'none' }],
    ['reLaunch', { url: '/pages/login/index' }]
  ])
})

test('hosting page flow returns error message when verification action fails ordinarily', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => calls.push('clearSession'),
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return {
        tasks: [],
        pagination: {
          pages: 1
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
    switchTab: () => {}
  })

  const result = await flow.handleCompleteVerification({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  })

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.equal(state.activeTaskId.value, '')
  assert.equal(state.errorText.value, 'service unavailable')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成核验', '确认完成自有车现场核验 TK1？'],
    ['showToast', { title: 'service unavailable', icon: 'none' }]
  ])
})

test('hosting page flow uses tab routes for quick navigation', () => {
  const calls = []
  const flow = createHostingPageFlow({
    state: createState(),
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {},
    fetchOpsTasks: async () => ({ tasks: [], pagination: { pages: 0 } }),
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    switchTab: (options) => calls.push(options)
  })

  flow.goToTasks()
  flow.goToWorkbench()

  assert.deepEqual(calls, [{ url: '/pages/tasks/index' }, { url: '/pages/workbench/index' }])
})

test('hosting page flow normalizes an invalid view selection back to all', () => {
  const state = createState()
  state.activeView.value = 'open'
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {},
    fetchOpsTasks: async () => ({ tasks: [], pagination: { pages: 0 } }),
    updateFulfillmentTaskStatus: async () => {},
    confirmAction: async () => true,
    showToast: () => {},
    reLaunch: () => {},
    stopPullDownRefresh: () => {},
    switchTab: () => {}
  })

  flow.selectView('unexpected')

  assert.equal(state.activeView.value, 'all')
})


test('hosting page flow saves verification draft with VIN signature contract evidence after weak network failure', async () => {
  const calls = []
  const savedDrafts = []
  const state = createState()
  const task = {
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001',
    completionResult: { resultType: 'verified', summary: '现场核验通过' },
    photos: ['https://cdn.example.com/photo.jpg'],
    vin: 'VIN12345',
    signature: 'https://cdn.example.com/signature.png',
    contractNo: 'HC-001',
    entryResult: 'ready_for_warehouse',
    assetIntake: {
      vin: 'VIN12345',
      licensePlate: '沪A12345',
      signatureAssetUrl: 'https://cdn.example.com/signature.png',
      contractNo: 'HC-001',
      contractFileUrl: 'https://cdn.example.com/contract.pdf'
    }
  }

  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => ({ tasks: [task], pagination: { total: 1, pages: 1 } }),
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
    switchTab: (options) => calls.push(['switchTab', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    now: () => '2026-05-11T15:30:00.000Z'
  })

  const result = await flow.handleCompleteVerification(task)

  assert.equal(result.kind, 'draft_saved')
  assert.equal(savedDrafts[0].evidence.VIN, 'VIN12345')
  assert.equal(savedDrafts[0].evidence.entryResult, 'ready_for_warehouse')
  assert.deepEqual(savedDrafts[0].submitPayload.assetIntake, task.assetIntake)
})

test('hosting page flow does not save local draft when verification completion is unauthorized', async () => {
  const calls = []
  const savedDrafts = []
  const state = createState()
  const task = { id: 'task-1', taskNo: 'TK1', taskType: 'hosting_verify', status: 'in_progress', applicationNo: 'HOC001' }

  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async () => ({ tasks: [task], pagination: { total: 1, pages: 1 } }),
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
    switchTab: (options) => calls.push(['switchTab', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    delay: (callback) => callback()
  })

  const result = await flow.handleCompleteVerification(task)

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.deepEqual(savedDrafts, [])
})

test('hosting page flow retries verification draft through ops status API and refreshes hosting tasks', async () => {
  const calls = []
  const removedDraftKeys = []
  const state = createState()

  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    fetchOpsTasks: async (params) => {
      calls.push(['fetchOpsTasks', params])
      return { tasks: [], pagination: { total: 0, pages: 1 } }
    },
    updateFulfillmentTaskStatus: async (taskId, status, note, payload) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note, payload])
    },
    removeTaskActionDraft: (draftKey) => removedDraftKeys.push(draftKey),
    confirmAction: async () => true,
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    switchTab: (options) => calls.push(['switchTab', options]),
    stopPullDownRefresh: () => calls.push('stopPullDownRefresh'),
    clearSession: () => calls.push('clearSession'),
    now: () => '2026-05-11T15:30:00.000Z'
  })

  const payload = { assetIntake: { vin: 'VIN12345' } }
  const result = await flow.retryTaskActionDraft({
    taskId: 'task-1',
    nextStatus: 'completed',
    note: '移动管理端已完成自有车现场核验：HOC001',
    submitPayload: payload
  })

  assert.equal(result.kind, 'success')
  assert.deepEqual(removedDraftKeys, ['ops-task-action:task-1:completed'])
  assert.deepEqual(calls, [
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001', payload],
    ['fetchOpsTasks', { page: 1, pageSize: 50 }],
    ['showToast', { title: '草稿已重试提交', icon: 'success' }]
  ])
})
