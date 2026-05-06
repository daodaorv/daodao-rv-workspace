import test from 'node:test'
import assert from 'node:assert/strict'

import { createMinePageFlow } from '../../utils/mine-page-logic.mjs'

function ref(value) {
  return { value }
}

function createState() {
  return {
    profile: ref(null),
    loading: ref(false)
  }
}

test('mine page flow redirects immediately when token is missing', async () => {
  const calls = []
  const state = createState()
  const flow = createMinePageFlow({
    state,
    getSession: () => null,
    refreshMineProfile: async () => {
      calls.push('refreshMineProfile')
    },
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options])
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'redirect' })
  assert.deepEqual(calls, [['reLaunch', { url: '/pages/login/index' }]])
})

test('mine page flow returns busy when loadPage is already loading', async () => {
  const calls = []
  const state = createState()
  state.loading.value = true
  const flow = createMinePageFlow({
    state,
    getSession: () => {
      calls.push('getSession')
      return { token: 'token-1' }
    },
    refreshMineProfile: async () => {
      calls.push('refreshMineProfile')
    },
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options])
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'busy' })
  assert.equal(state.loading.value, true)
  assert.deepEqual(calls, [])
})

test('mine page flow reuses cached profile and then refreshes the latest profile', async () => {
  const state = createState()
  const flow = createMinePageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached',
        phone: '13700000000'
      }
    }),
    refreshMineProfile: async () => ({
      kind: 'success',
      profile: {
        nickname: 'fresh',
        phone: '13700000000',
        roles: [{ name: 'ops' }]
      }
    }),
    clearSession: () => {
      throw new Error('clearSession should not run')
    },
    showToast: () => {
      throw new Error('showToast should not run')
    },
    reLaunch: () => {
      throw new Error('reLaunch should not run')
    }
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, {
    kind: 'success',
    profile: {
      nickname: 'fresh',
      phone: '13700000000',
      roles: [{ name: 'ops' }]
    }
  })
  assert.deepEqual(state.profile.value, {
    nickname: 'fresh',
    phone: '13700000000',
    roles: [{ name: 'ops' }]
  })
  assert.equal(state.loading.value, false)
})

test('mine page flow clears session, toasts, and redirects when refresh is unauthorized', async () => {
  const calls = []
  const state = createState()
  const flow = createMinePageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached'
      }
    }),
    refreshMineProfile: async () => ({
      kind: 'unauthorized',
      message: 'session expired'
    }),
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options]),
    delay: (callback) => callback()
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'unauthorized', message: 'session expired' })
  assert.deepEqual(state.profile.value, { nickname: 'cached' })
  assert.deepEqual(calls, [
    ['showToast', { title: 'session expired', icon: 'none' }],
    ['reLaunch', { url: '/pages/login/index' }]
  ])
})

test('mine page flow keeps current profile on ordinary refresh errors', async () => {
  const calls = []
  const state = createState()
  const flow = createMinePageFlow({
    state,
    getSession: () => ({
      token: 'token-1',
      profile: {
        nickname: 'cached'
      }
    }),
    refreshMineProfile: async () => ({
      kind: 'error',
      message: 'service unavailable'
    }),
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options])
  })

  const result = await flow.loadPage()

  assert.deepEqual(result, { kind: 'error', message: 'service unavailable' })
  assert.deepEqual(state.profile.value, { nickname: 'cached' })
  assert.deepEqual(calls, [['showToast', { title: 'service unavailable', icon: 'none' }]])
})

test('mine page flow logs out explicitly', () => {
  const calls = []
  const flow = createMinePageFlow({
    state: createState(),
    getSession: () => ({ token: 'token-1' }),
    refreshMineProfile: async () => ({ kind: 'success', profile: {} }),
    clearSession: () => calls.push('clearSession'),
    showToast: (options) => calls.push(['showToast', options]),
    reLaunch: (options) => calls.push(['reLaunch', options])
  })

  const result = flow.handleLogout()

  assert.deepEqual(result, { kind: 'logout' })
  assert.deepEqual(calls, ['clearSession', ['reLaunch', { url: '/pages/login/index' }]])
})
