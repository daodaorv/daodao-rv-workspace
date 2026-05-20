import test from 'node:test'
import assert from 'node:assert/strict'

import { createWorkbenchPageFlow } from '../../utils/workbench-page-logic.mjs'

function ref(value) {
  return { value }
}

function createState() {
  return {
    profile: ref(null),
    loading: ref(false),
    errorText: ref(''),
    summary: ref({
      total: 0,
      pending: 0,
      accepted: 0,
      inProgress: 0,
      completed: 0
    }),
    recentTasks: ref([])
  }
}

test('workbench page flow redirects immediately when no token exists', async () => {
  const calls = []
  const state = createState()
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => null,
    fetchProfile: async () => {
      calls.push('fetchProfile')
    },
    fetchOpsWorkbench: async () => {
      calls.push('fetchOpsWorkbench')
    },
    saveSession: () => calls.push('saveSession'),
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    delay: (callback) => callback()
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'redirect' })
  assert.deepEqual(calls, [['reLaunch', { url: '/pages/login/index' }]])
  assert.equal(state.loading.value, false)
})

test('workbench page flow returns busy without side effects while already loading', async () => {
  const calls = []
  const state = createState()
  state.loading.value = true
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => {
      calls.push('getSession')
      return { token: 'token-1' }
    },
    fetchProfile: async () => {
      calls.push('fetchProfile')
    },
    fetchOpsWorkbench: async () => {
      calls.push('fetchOpsWorkbench')
    },
    saveSession: () => calls.push('saveSession'),
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    delay: (callback) => callback()
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'busy' })
  assert.equal(state.loading.value, true)
  assert.deepEqual(calls, [])
})

test('workbench page flow loads profile and recent tasks into page state', async () => {
  const savedSessions = []
  const state = createState()
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached'
      }
    }),
    fetchProfile: async () => ({
      nickname: 'fresh',
      phone: '13700000000'
    }),
    fetchOpsWorkbench: async () => ({
      summary: {
        total: 2,
        pending: 1,
        accepted: 0,
        inProgress: 1,
        completed: 0
      },
      recentTasks: [{ id: 'task-1', taskNo: 'TK1' }]
    }),
    saveSession: (session) => savedSessions.push(session),
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    showToast: () => {
      throw new Error('showToast should not run')
    },
    reLaunch: () => {
      throw new Error('reLaunch should not run')
    },
    now: () => 1700000000000
  })

  const result = await flow.loadPage()

  assert.equal(result.kind, 'success')
  assert.deepEqual(state.profile.value, {
    nickname: 'fresh',
    phone: '13700000000'
  })
  assert.deepEqual(state.summary.value, {
    total: 2,
    pending: 1,
    accepted: 0,
    inProgress: 1,
    completed: 0
  })
  assert.deepEqual(state.recentTasks.value, [{ id: 'task-1', taskNo: 'TK1' }])
  assert.equal(state.loading.value, false)
  assert.deepEqual(savedSessions, [
    {
      token: 'token-1',
      profile: {
        nickname: 'fresh',
        phone: '13700000000'
      },
      loggedInAt: 1700000000000
    }
  ])
})

test('workbench page flow writes normalized summary into page state', async () => {
  const savedSessions = []
  const state = createState()
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached'
      }
    }),
    fetchProfile: async () => ({
      nickname: 'fresh',
      phone: '13700000000'
    }),
    fetchOpsWorkbench: async () => ({
      summary: {
        total: 4,
        pending: '1',
        accepted: 2,
        inProgress: undefined,
        completed: Number.NaN
      },
      recentTasks: 'not-an-array'
    }),
    saveSession: (session) => savedSessions.push(session),
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    showToast: () => {
      throw new Error('showToast should not run')
    },
    reLaunch: () => {
      throw new Error('reLaunch should not run')
    },
    now: () => 1700000000000
  })

  const result = await flow.loadPage()

  assert.equal(result.kind, 'success')
  assert.deepEqual(state.summary.value, {
    total: 4,
    pending: 0,
    accepted: 2,
    inProgress: 0,
    completed: 0
  })
  assert.deepEqual(state.recentTasks.value, [])
  assert.deepEqual(state.profile.value, {
    nickname: 'fresh',
    phone: '13700000000'
  })
  assert.equal(state.loading.value, false)
  assert.equal(savedSessions.length, 1)
})

test('workbench page flow writes normalized recent tasks into page state', async () => {
  const state = createState()
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached'
      }
    }),
    fetchProfile: async () => ({
      nickname: 'fresh',
      phone: '13700000000'
    }),
    fetchOpsWorkbench: async () => ({
      summary: {
        total: 1,
        pending: 1,
        accepted: 0,
        inProgress: 0,
        completed: 0
      },
      recentTasks: [
        null,
        {
          id: ' task-1 ',
          taskNo: ' TK1 ',
          taskType: ' pickup ',
          status: {
            code: ' pending ',
            name: ' 待接单 '
          },
          orderNo: 123,
          storeName: ' 西湖门店 '
        }
      ]
    }),
    saveSession: () => {},
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    showToast: () => {
      throw new Error('showToast should not run')
    },
    reLaunch: () => {
      throw new Error('reLaunch should not run')
    },
    now: () => 1700000000000
  })

  const result = await flow.loadPage()

  assert.equal(result.kind, 'success')
  assert.deepEqual(state.recentTasks.value, [
    {
      id: 'task-1',
      taskNo: 'TK1',
      taskType: 'pickup',
      status: {
        code: 'pending',
        name: '待接单'
      },
      orderNo: undefined,
      storeName: '西湖门店'
    }
  ])
  assert.equal(state.loading.value, false)
})

test('workbench page flow always writes an iterable recent task list when backend returns null', async () => {
  const state = createState()
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached'
      }
    }),
    fetchProfile: async () => ({
      nickname: 'fresh',
      phone: '13700000000'
    }),
    fetchOpsWorkbench: async () => ({
      summary: null,
      recentTasks: null
    }),
    saveSession: () => {},
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    showToast: () => {
      throw new Error('showToast should not run')
    },
    reLaunch: () => {
      throw new Error('reLaunch should not run')
    },
    now: () => 1700000000000
  })

  const result = await flow.loadPage()

  assert.equal(result.kind, 'success')
  assert.deepEqual(state.summary.value, {
    total: 0,
    pending: 0,
    accepted: 0,
    inProgress: 0,
    completed: 0
  })
  assert.deepEqual(state.recentTasks.value, [])
  assert.deepEqual([...state.recentTasks.value], [])
})

test('workbench page flow shows cached profile while latest workbench data is loading', async () => {
  const savedSessions = []
  const state = createState()
  let resolveProfile
  let resolveWorkbench
  const profilePromise = new Promise((resolve) => {
    resolveProfile = resolve
  })
  const workbenchPromise = new Promise((resolve) => {
    resolveWorkbench = resolve
  })
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached-user',
        phone: '13700000000'
      }
    }),
    fetchProfile: async () => profilePromise,
    fetchOpsWorkbench: async () => workbenchPromise,
    saveSession: (session) => savedSessions.push(session),
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    showToast: () => {
      throw new Error('showToast should not run')
    },
    reLaunch: () => {
      throw new Error('reLaunch should not run')
    },
    now: () => 1700000000000
  })

  const loadPromise = flow.loadPage()

  assert.deepEqual(state.profile.value, {
    nickname: 'cached-user',
    phone: '13700000000'
  })
  assert.equal(state.loading.value, true)

  resolveProfile({
    nickname: 'fresh-user',
    phone: '13700000000'
  })
  resolveWorkbench({
    summary: {
      total: 1,
      pending: 1,
      accepted: 0,
      inProgress: 0,
      completed: 0
    },
    recentTasks: [{ id: 'task-1', taskNo: 'TK1' }]
  })

  const result = await loadPromise

  assert.equal(result.kind, 'success')
  assert.deepEqual(state.profile.value, {
    nickname: 'fresh-user',
    phone: '13700000000'
  })
  assert.deepEqual(state.summary.value, {
    total: 1,
    pending: 1,
    accepted: 0,
    inProgress: 0,
    completed: 0
  })
  assert.deepEqual(state.recentTasks.value, [{ id: 'task-1', taskNo: 'TK1' }])
  assert.equal(state.loading.value, false)
  assert.deepEqual(savedSessions, [
    {
      token: 'token-1',
      profile: {
        nickname: 'fresh-user',
        phone: '13700000000'
      },
      loggedInAt: 1700000000000
    }
  ])
})

test('workbench page flow toasts and redirects when workbench loading is unauthorized', async () => {
  const calls = []
  const state = createState()
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    }),
    fetchProfile: async () => {
      const error = new Error('session expired')
      error.statusCode = 401
      throw error
    },
    fetchOpsWorkbench: async () => ({
      summary: {},
      recentTasks: []
    }),
    saveSession: () => calls.push('saveSession'),
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    delay: (callback) => callback()
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, {
    kind: 'unauthorized',
    message: 'session expired'
  })
  assert.equal(state.profile.value.nickname, 'cached-user')
  assert.equal(state.errorText.value, 'session expired')
  assert.equal(state.loading.value, false)
  assert.deepEqual(calls, [
    'clearSession',
    ['showToast', { title: 'session expired', icon: 'none' }],
    ['reLaunch', { url: '/pages/login/index' }]
  ])
})

test('workbench page flow surfaces ordinary load errors without redirecting', async () => {
  const calls = []
  const state = createState()
  const flow = createWorkbenchPageFlow({
    state,
    getSession: () => ({ token: 'token-1' }),
    fetchProfile: async () => {
      throw new Error('profile unavailable')
    },
    fetchOpsWorkbench: async () => ({
      summary: {},
      recentTasks: []
    }),
    saveSession: () => calls.push('saveSession'),
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    delay: (callback) => callback()
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, {
    kind: 'error',
    message: 'profile unavailable'
  })
  assert.equal(state.errorText.value, 'profile unavailable')
  assert.equal(state.loading.value, false)
  assert.deepEqual(calls, [['showToast', { title: 'profile unavailable', icon: 'none' }]])
})
