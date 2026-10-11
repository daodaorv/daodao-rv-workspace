import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createWorkbenchTaskCardDisplay,
  getWorkbenchPageInitialState,
  normalizeWorkbenchPayload,
  normalizeWorkbenchTaskPayload,
  loadWorkbenchPageData
} from '../../utils/workbench-page-logic.mjs'

test('getWorkbenchPageInitialState reuses cached profile and requires login without token', () => {
  assert.deepEqual(
    getWorkbenchPageInitialState({
      token: 'token-1',
      profile: {
        phone: '13700000000',
        nickname: 'cached-user'
      }
    }),
    {
      shouldRedirectToLogin: false,
      profile: {
        phone: '13700000000',
        nickname: 'cached-user'
      }
    }
  )

  assert.deepEqual(getWorkbenchPageInitialState(null), {
    shouldRedirectToLogin: true,
    profile: null
  })

  assert.deepEqual(getWorkbenchPageInitialState({ token: '   ' }), {
    shouldRedirectToLogin: true,
    profile: null
  })
})

test('loadWorkbenchPageData refreshes profile and workbench data then saves the session', async () => {
  const savedSessions = []

  const result = await loadWorkbenchPageData({
    session: {
      token: 'token-1',
      refreshToken: 'refresh-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => ({
      phone: '13700000000',
      nickname: 'fresh-user'
    }),
    fetchOpsWorkbench: async () => ({
      summary: {
        total: 6,
        pending: 2,
        accepted: 1,
        inProgress: 1,
        completed: 2
      },
      recentTasks: [{ id: 'task-1', taskNo: 'TK-1' }]
    }),
    saveSession(nextSession) {
      savedSessions.push(nextSession)
    },
    clearSession() {
      throw new Error('clearSession should not run')
    },
    now: () => 1700000000000
  })

  assert.deepEqual(result, {
    kind: 'success',
    profile: {
      phone: '13700000000',
      nickname: 'fresh-user'
    },
    summary: {
      total: 6,
      pending: 2,
      accepted: 1,
      inProgress: 1,
      completed: 2
    },
    recentTasks: [{ id: 'task-1', taskNo: 'TK-1' }]
  })
  assert.deepEqual(savedSessions, [
    {
      token: 'token-1',
      refreshToken: 'refresh-1',
      profile: {
        phone: '13700000000',
        nickname: 'fresh-user'
      },
      loggedInAt: 1700000000000
    }
  ])
})

test('loadWorkbenchPageData normalizes malformed summary and recent tasks payloads', async () => {
  const result = await loadWorkbenchPageData({
    session: {
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => ({
      phone: '13700000000',
      nickname: 'fresh-user'
    }),
    fetchOpsWorkbench: async () => ({
      summary: {
        total: 6,
        pending: '2',
        accepted: Number.NaN,
        inProgress: Number.POSITIVE_INFINITY,
        completed: null
      },
      recentTasks: 'not-an-array'
    }),
    saveSession() {},
    clearSession() {
      throw new Error('clearSession should not run')
    },
    now: () => 1700000000000
  })

  assert.deepEqual(result.summary, {
    total: 6,
    pending: 0,
    accepted: 0,
    inProgress: 0,
    completed: 0
  })
  assert.deepEqual(result.recentTasks, [])
})

test('normalizeWorkbenchTaskPayload keeps valid recent task payload usable', () => {
  const task = {
    id: 'task-1',
    taskNo: 'TK202605010001',
    taskType: 'pickup',
    taskTypeName: '取车交付记录',
    status: {
      code: 'pending',
      name: '待接单'
    },
    orderId: 'order-1',
    orderNo: 'DD202605010001',
    orderStatus: {
      code: 'ready',
      name: '待取车'
    },
    vehicleId: 'vehicle-1',
    vehicleName: 'Daodao V90',
    storeId: 'store-1',
    storeName: '杭州西湖门店',
    photos: ['https://assets.example/car.jpg'],
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z'
  }

  assert.deepEqual(normalizeWorkbenchTaskPayload(task), task)
})

test('normalizeWorkbenchTaskPayload keeps hosting asset ids and removes legacy URL fields', () => {
  assert.deepEqual(
    normalizeWorkbenchTaskPayload({
      id: 'task-hosting-1',
      taskNo: 'TK-HOSTING-1',
      taskType: 'hosting_verify',
      licenseAssetId: 'asset-license-1',
      photoAssetIds: [' asset-photo-1 ', 42, ' ', 'asset-photo-2'],
      licenseImage: 'https://assets.example/legacy-license.jpg',
      photos: ['https://assets.example/legacy-photo.jpg']
    }),
    {
      id: 'task-hosting-1',
      taskNo: 'TK-HOSTING-1',
      taskType: 'hosting_verify',
      licenseAssetId: 'asset-license-1',
      photoAssetIds: ['asset-photo-1', 'asset-photo-2']
    }
  )
})

test('normalizeWorkbenchTaskPayload normalizes malformed recent task fields before page state', () => {
  assert.deepEqual(
    normalizeWorkbenchTaskPayload({
      id: 123,
      taskNo: ' TK202605010001 ',
      taskType: ' pickup ',
      taskTypeName: [],
      status: {
        code: ' accepted ',
        name: 456
      },
      orderId: null,
      orderNo: 987,
      orderStatus: {
        code: ' ready ',
        name: ' 待取车 '
      },
      vehicleId: {},
      vehicleName: ' V90 ',
      storeId: [],
      storeName: ' 西湖门店 ',
      contactName: null,
      contactPhone: 13800000000,
      dueAt: undefined,
      assigneeId: ' mobile-admin-1 ',
      assigneeName: undefined,
      assigneePhone: 123,
      applicationNo: ' HOC001 ',
      applicationType: ' hosting_owner_car ',
      photos: ['keep.jpg', 123, '', null],
      remarks: ' hosting-owner-car:HOC001 ',
      note: 123,
      createdAt: ' 2026-05-01T08:00:00.000Z ',
      updatedAt: 456
    }),
    {
      id: '',
      taskNo: 'TK202605010001',
      taskType: 'pickup',
      taskTypeName: '',
      status: {
        code: 'accepted',
        name: ''
      },
      orderId: null,
      orderNo: undefined,
      orderStatus: {
        code: 'ready',
        name: '待取车'
      },
      vehicleId: undefined,
      vehicleName: 'V90',
      storeId: undefined,
      storeName: '西湖门店',
      contactName: null,
      contactPhone: undefined,
      dueAt: undefined,
      assigneeId: 'mobile-admin-1',
      assigneeName: undefined,
      assigneePhone: undefined,
      applicationNo: 'HOC001',
      applicationType: 'hosting_owner_car',
      photos: ['keep.jpg', ''],
      remarks: 'hosting-owner-car:HOC001',
      note: undefined,
      createdAt: '2026-05-01T08:00:00.000Z',
      updatedAt: undefined
    }
  )
})

test('normalizeWorkbenchPayload drops non-object recent tasks and normalizes object items', () => {
  assert.deepEqual(
    normalizeWorkbenchPayload({
      summary: {
        total: 1,
        pending: 1,
        accepted: 0,
        inProgress: 0,
        completed: 0
      },
      recentTasks: [
        'bad-task',
        {
          id: ' task-1 ',
          taskNo: ' TK1 ',
          status: ' pending '
        }
      ]
    }),
    {
      summary: {
        total: 1,
        pending: 1,
        accepted: 0,
        inProgress: 0,
        completed: 0
      },
      recentTasks: [
        {
          id: 'task-1',
          taskNo: 'TK1',
          status: 'pending'
        }
      ]
    }
  )
})

test('createWorkbenchTaskCardDisplay normalizes recent task fields for rendering', () => {
  assert.deepEqual(
    createWorkbenchTaskCardDisplay({
      id: ' task-1 ',
      taskNo: ' TK001 ',
      taskType: ' custom_task ',
      status: {
        code: ' pending ',
        name: ' Pending '
      },
      orderNo: ' DD001 ',
      vehicleName: ' Roadvan ',
      storeName: ' Hangzhou Store '
    }),
    {
      taskId: 'task-1',
      taskNo: 'TK001',
      taskTypeName: 'custom_task',
      taskStatusName: '待接单',
      orderNo: 'DD001',
      vehicleName: 'Roadvan',
      storeName: 'Hangzhou Store',
      orderVehicleText: 'DD001 / Roadvan'
    }
  )
})

test('createWorkbenchTaskCardDisplay falls back safely for malformed display fields', () => {
  assert.deepEqual(
    createWorkbenchTaskCardDisplay({
      id: 123,
      taskNo: '   ',
      taskType: null,
      status: '',
      orderNo: null,
      vehicleName: [],
      storeName: undefined
    }),
    {
      taskId: '',
      taskNo: '--',
      taskTypeName: '--',
      taskStatusName: '--',
      orderNo: '--',
      vehicleName: '--',
      storeName: '--',
      orderVehicleText: '-- / --'
    }
  )
})

test('loadWorkbenchPageData rejects malformed profile payload without saving or clearing session', async () => {
  let saved = 0
  let cleared = 0

  const result = await loadWorkbenchPageData({
    session: {
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => null,
    fetchOpsWorkbench: async () => ({
      summary: {
        total: 1
      },
      recentTasks: []
    }),
    saveSession() {
      saved += 1
    },
    clearSession() {
      cleared += 1
    },
    now: () => 1700000000000
  })

  assert.deepEqual(result, {
    kind: 'error',
    message: 'profile response malformed'
  })
  assert.equal(saved, 0)
  assert.equal(cleared, 0)
})

test('loadWorkbenchPageData clears the session when profile or workbench responds with 401', async () => {
  let cleared = 0
  const unauthorizedError = new Error('session expired')
  unauthorizedError.statusCode = 401

  const result = await loadWorkbenchPageData({
    session: {
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => {
      throw unauthorizedError
    },
    fetchOpsWorkbench: async () => ({
      summary: {},
      recentTasks: []
    }),
    saveSession() {
      throw new Error('saveSession should not run')
    },
    clearSession() {
      cleared += 1
    },
    now: () => 1700000000000
  })

  assert.deepEqual(result, {
    kind: 'unauthorized',
    message: 'session expired'
  })
  assert.equal(cleared, 1)
})

test('loadWorkbenchPageData keeps the session on ordinary workbench loading errors', async () => {
  let cleared = 0

  const result = await loadWorkbenchPageData({
    session: {
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => ({
      phone: '13700000000',
      nickname: 'fresh-user'
    }),
    fetchOpsWorkbench: async () => {
      const error = new Error('service unavailable')
      error.code = 500
      throw error
    },
    saveSession() {
      throw new Error('saveSession should not run')
    },
    clearSession() {
      cleared += 1
    },
    now: () => 1700000000000
  })

  assert.deepEqual(result, {
    kind: 'error',
    message: 'service unavailable'
  })
  assert.equal(cleared, 0)
})
