import test from 'node:test'
import assert from 'node:assert/strict'

import { createHostingPageFlow } from '../../utils/hosting-page-logic.mjs'
import { filterHostingTasksByView } from '../../utils/hosting-logic.mjs'
import {
  createPendingStaticParkingMedia,
  hydrateStaticParkingRecords,
  normalizeStaticParkingMedia,
  requestPrivateMediaPreview,
  staticParkingMediaAssetIds
} from '../../utils/static-parking-media.mjs'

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

test('static parking media keeps assetId/type and only retains local pending preview', async () => {
  const pending = createPendingStaticParkingMedia('wxfile://tmp/intake.jpg', 'image')
  assert.deepEqual(pending, {
    assetId: '',
    type: 'image',
    localPath: 'wxfile://tmp/intake.jpg',
    previewUrl: 'wxfile://tmp/intake.jpg',
    pending: true
  })

  assert.deepEqual(
    normalizeStaticParkingMedia({ assetId: 'asset-1', type: 'image', url: 'https://oss.example/private.jpg' }),
    { assetId: 'asset-1', type: 'image', localPath: '', previewUrl: '', pending: false }
  )
  assert.deepEqual(staticParkingMediaAssetIds([
    { assetId: 'asset-1', type: 'image' },
    { url: 'https://oss.example/should-not-be-submitted.jpg', type: 'image' },
    pending
  ]), ['asset-1'])
})

test('static parking records refresh through the authenticated private media reader', async () => {
  const reads = []
  const records = await hydrateStaticParkingRecords([
    {
      id: 'record-1',
      media: [{ assetId: 'asset-1', type: 'image', url: 'https://oss.example/old-permanent-url.jpg' }],
      updates: [{ id: 'update-1', media: [{ assetId: 'asset-2', type: 'video' }] }]
    }
  ], async (media) => {
    reads.push(media.assetId)
    return `blob:private-${media.assetId}`
  })

  assert.deepEqual(reads.sort(), ['asset-1', 'asset-2'])
  assert.equal(records[0].media[0].previewUrl, 'blob:private-asset-1')
  assert.equal(records[0].media[0].url, undefined)
  assert.equal(records[0].updates[0].media[0].type, 'video')
  assert.equal(records[0].updates[0].media[0].previewUrl, 'blob:private-asset-2')
})

test('private static parking media rejects cross-account reads instead of falling back to a URL', async () => {
  const calls = []
  await assert.rejects(
    requestPrivateMediaPreview({
      url: '/ops/v1/hosting/static-parking/application-b/media/asset-a',
      token: 'worker-a-token',
      requestImpl: (options) => {
        calls.push(options)
        options.success({ statusCode: 404, data: { code: 404, message: '媒体不存在或无权访问' } })
      },
      createObjectUrl: () => 'blob:should-not-be-created'
    }),
    (error) => error.statusCode === 404 && error.message === '媒体不存在或无权访问'
  )
  assert.deepEqual(calls.map((item) => item.header), [{ Authorization: 'Bearer worker-a-token' }])
})

test('private static parking media preview reads an authenticated binary response', async () => {
  const calls = []
  const preview = await requestPrivateMediaPreview({
    url: '/ops/v1/hosting/static-parking/application-a/media/asset-a',
    token: 'worker-a-token',
    requestImpl: (options) => {
      calls.push(options)
      options.success({ statusCode: 200, data: new Uint8Array([1, 2, 3]), header: { 'content-type': 'image/png' } })
    },
    createObjectUrl: (data, mimeType) => `blob:${mimeType}:${data.byteLength}`
  })

  assert.equal(preview, 'blob:image/png:3')
  assert.equal(calls[0].responseType, 'arraybuffer')
  assert.deepEqual(calls[0].header, { Authorization: 'Bearer worker-a-token' })
})

const validHostingAssetIntakeInput = {
  vehicleId: 'vehicle-hosting-1',
  licensePlate: 'ZJ-HOC-09',
  signerName: '王师傅',
  signatureAssetId: 'asset-signature-1',
  contractConfirmed: true,
  contractArchiveNo: 'HT-20260509-001',
  contractFileAssetId: 'asset-contract-1',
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
      vehicleId: 'vehicle-hosting-1',
      licensePlate: 'ZJ-HOC-09',
      signerName: '王师傅',
      signatureAssetId: 'asset-signature-1',
      contractConfirmed: true,
      contractArchiveNo: 'HT-20260509-001',
      contractFileAssetId: 'asset-contract-1',
      vehicleEntryConfirmed: true,
      inventoryLocation: '上海中心仓'
    }
  )

  assert.equal(result.kind, 'success')
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls[0], [
    'confirmAction',
    '确认完成核验',
    '确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'
  ])
  assert.deepEqual(calls[1].slice(0, 4), [
    'updateFulfillmentTaskStatus',
    'task-1',
    'completed',
    '移动管理端已完成自有车现场核验：HOC001；车辆 vehicle-hosting-1；合同归档 HT-20260509-001；车辆已入库'
  ])
  assert.deepEqual(calls[1][4], {
    resultType: 'normal',
    summary: '自有车现场核验完成，车辆 vehicle-hosting-1，合同归档 HT-20260509-001，车辆已入库',
    assetIds: ['asset-signature-1', 'asset-contract-1']
  })
  assert.deepEqual(calls[1][5], {
    vehicleId: 'vehicle-hosting-1',
    licensePlate: 'ZJ-HOC-09',
    signatureAssetId: 'asset-signature-1',
    contractNo: 'HT-20260509-001',
    contractFileAssetId: 'asset-contract-1',
    contractSignedAt: '2023-11-14T22:13:20.000Z'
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
    vehicleId: '   ',
    licensePlate: 'ZJ-HOC-09',
    signerName: '王师傅',
    signatureAssetId: '/signatures/hoc-1.png',
    contractConfirmed: false,
    contractArchiveNo: 'HT-20260509-001',
    contractFileAssetId: '/contracts/hoc-1.pdf',
    vehicleEntryConfirmed: true,
    inventoryLocation: '上海中心仓'
  })

  assert.deepEqual(result, {
    kind: 'invalid',
    reason: 'missing_asset_intake',
    message: '请补全 已选车辆 和合同确认后再完成核验',
    missingFields: ['vehicleId', 'contractConfirmed']
  })
  assert.equal(state.activeTaskId.value, '')
  assert.deepEqual(calls, [['showToast', { title: '请补全 已选车辆 和合同确认后再完成核验', icon: 'none' }]])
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
    ['confirmAction', '确认完成核验', '确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001；车辆 vehicle-hosting-1；合同归档 HT-20260509-001；车辆已入库'],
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
    ['confirmAction', '确认完成核验', '确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
    ['updateFulfillmentTaskStatus', 'task-1', 'completed', '移动管理端已完成自有车现场核验：HOC001；车辆 vehicle-hosting-1；合同归档 HT-20260509-001；车辆已入库'],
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
    ['confirmAction', '确认完成核验', '确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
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
    ['confirmAction', '确认完成核验', '确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK1？'],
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
