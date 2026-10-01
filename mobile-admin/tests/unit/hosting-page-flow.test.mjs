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
    activeTaskId: ref(''),
    assetIntakeDrafts: ref({})
  }
}

const validHostingAssetIntakeInput = {
  vin: 'LFV3A24G9P3000001',
  licensePlate: 'ZJ-HOC-09',
  signerName: '王师傅',
  signatureImage: '/signatures/hoc-1.png',
  contractConfirmed: true,
  contractArchiveNo: 'HT-20260509-001',
  contractFileUrl: '/contracts/hoc-1.pdf',
  vehicleEntryConfirmed: true,
  inventoryLocation: '上海中心仓'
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
              remarks: 'hosting-owner-car:HSU001'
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

test('hosting page flow always writes an iterable hosting task list when backend returns null', async () => {
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    fetchOpsTasks: async () => ({
      tasks: null,
      pagination: null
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
  assert.deepEqual(state.allHostingTasks.value, [])
  assert.deepEqual([...state.allHostingTasks.value], [])
  assert.deepEqual(state.summary.value, {
    total: 0,
    open: 0,
    inProgress: 0,
    completed: 0
  })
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
    updateFulfillmentTaskStatus: async (taskId, status, note, completionResult, assetIntake) => {
      calls.push(['updateFulfillmentTaskStatus', taskId, status, note, completionResult, assetIntake])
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

  const result = await flow.handleCompleteVerification(
    {
      id: 'task-1',
      taskNo: 'TK1',
      taskType: 'hosting_verify',
      status: 'in_progress',
      applicationNo: 'HOC001'
    },
    {
      vin: 'LFV3A24G9P3000001',
      licensePlate: 'ZJ-HOC-09',
      signerName: '王师傅',
      signatureImage: '/signatures/hoc-1.png',
      contractConfirmed: true,
      contractArchiveNo: 'HT-20260509-001',
      contractFileUrl: '/contracts/hoc-1.pdf',
      vehicleEntryConfirmed: true,
      inventoryLocation: '上海中心仓'
    }
  )

  assert.equal(result.kind, 'success')
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls[0], [
    'confirmAction',
    '确认完成核验',
    '确认提交 VIN、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'
  ])
  assert.deepEqual(calls[1].slice(0, 4), [
    'updateFulfillmentTaskStatus',
    'task-1',
    'completed',
    '移动管理端已完成自有车现场核验：HOC001；VIN LFV3A24G9P3000001；合同归档 HT-20260509-001；车辆已入库'
  ])
  assert.deepEqual(calls[1][4], {
    resultType: 'normal',
    summary: '自有车现场核验完成，VIN LFV3A24G9P3000001，合同归档 HT-20260509-001，车辆已入库'
  })
  assert.deepEqual(calls[1][5], {
    vin: 'LFV3A24G9P3000001',
    licensePlate: 'ZJ-HOC-09',
    signatureAssetUrl: '/signatures/hoc-1.png',
    contractNo: 'HT-20260509-001',
    contractFileUrl: '/contracts/hoc-1.pdf',
    contractSignedAt: '2023-11-14T22:13:20.000Z',
    photos: ['/signatures/hoc-1.png']
  })
  assert.deepEqual(calls.slice(2), [
    ['fetchOpsTasks', { domain: 'hosting', page: 1, pageSize: 50 }],
    ['showToast', { title: '核验已完成', icon: 'success' }]
  ])
})

test('hosting page flow blocks formal verification completion when intake fields are missing', async () => {
  const calls = []
  const state = createState()
  const flow = createHostingPageFlow({
    state,
    getSession: () => ({ token: 'ops-token' }),
    clearSession: () => {},
    fetchOpsTasks: async () => {
      calls.push(['fetchOpsTasks'])
      return { tasks: [], pagination: { pages: 0 } }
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
    switchTab: () => {},
    now: () => 1700000000000
  })

  const result = await flow.handleCompleteVerification({
    id: 'task-1',
    taskNo: 'TK1',
    taskType: 'hosting_verify',
    status: 'in_progress',
    applicationNo: 'HOC001'
  }, {
    vin: '   ',
    licensePlate: 'ZJ-HOC-09',
    signerName: '王师傅',
    signatureImage: '/signatures/hoc-1.png',
    contractConfirmed: false,
    contractArchiveNo: 'HT-20260509-001',
    contractFileUrl: '/contracts/hoc-1.pdf',
    vehicleEntryConfirmed: true,
    inventoryLocation: '上海中心仓'
  })

  assert.deepEqual(result, {
    kind: 'invalid',
    reason: 'missing_asset_intake',
    message: '请补全 VIN 和合同确认后再完成核验',
    missingFields: ['vin', 'contractConfirmed']
  })
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls, [['showToast', { title: '请补全 VIN 和合同确认后再完成核验', icon: 'none' }]])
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
  }, validHostingAssetIntakeInput)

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
    ['confirmAction', '确认完成核验', '确认提交 VIN、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001；VIN LFV3A24G9P3000001；合同归档 HT-20260509-001；车辆已入库'],
    ['fetchOpsTasks', { domain: 'hosting', page: 1, pageSize: 50 }],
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
  }, validHostingAssetIntakeInput)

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
    ['confirmAction', '确认完成核验', '确认提交 VIN、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001；VIN LFV3A24G9P3000001；合同归档 HT-20260509-001；车辆已入库'],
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
  }, validHostingAssetIntakeInput)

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
  }, validHostingAssetIntakeInput)

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.equal(state.activeTaskId.value, '')
  assert.equal(state.errorText.value, 'session expired')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成核验', '确认提交 VIN、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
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
  }, validHostingAssetIntakeInput)

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.equal(state.activeTaskId.value, '')
  assert.equal(state.errorText.value, 'service unavailable')
  assert.deepEqual(calls, [
    ['confirmAction', '确认完成核验', '确认提交 VIN、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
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
