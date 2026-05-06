import test from 'node:test'
import assert from 'node:assert/strict'

import { createLoginPageFlow } from '../../utils/login-page-logic.mjs'

function ref(value) {
  return { value }
}

function createState() {
  return {
    phone: ref('13700000000'),
    password: ref('Passw0rd!'),
    loading: ref(false)
  }
}

test('login page flow submits credentials and switches to workbench on success', async () => {
  const calls = []
  const state = createState()
  const flow = createLoginPageFlow({
    state,
    submitLoginAndFetchProfile: async (payload) => {
      calls.push(['submitLoginAndFetchProfile', payload])
      return { token: 'token-1' }
    },
    showToast: (options) => calls.push(['showToast', options]),
    switchTab: (options) => calls.push(['switchTab', options])
  })

  const result = await flow.submit()

  assert.deepEqual(result, { kind: 'success' })
  assert.equal(state.loading.value, false)
  assert.deepEqual(calls, [
    ['submitLoginAndFetchProfile', { phone: '13700000000', password: 'Passw0rd!' }],
    ['switchTab', { url: '/pages/workbench/index' }]
  ])
})

test('login page flow sets loading while submission is pending and resets it after success', async () => {
  const calls = []
  const state = createState()
  let resolveSubmit
  const pendingSubmit = new Promise((resolve) => {
    resolveSubmit = resolve
  })
  const flow = createLoginPageFlow({
    state,
    submitLoginAndFetchProfile: async (payload) => {
      calls.push(['submitLoginAndFetchProfile', payload])
      return pendingSubmit
    },
    showToast: (options) => calls.push(['showToast', options]),
    switchTab: (options) => calls.push(['switchTab', options])
  })

  const submitPromise = flow.submit()

  assert.equal(state.loading.value, true)
  resolveSubmit({ token: 'token-1' })

  const result = await submitPromise

  assert.deepEqual(result, { kind: 'success' })
  assert.equal(state.loading.value, false)
  assert.deepEqual(calls, [
    ['submitLoginAndFetchProfile', { phone: '13700000000', password: 'Passw0rd!' }],
    ['switchTab', { url: '/pages/workbench/index' }]
  ])
})

test('login page flow shows a toast and clears loading when login fails', async () => {
  const calls = []
  const state = createState()
  const flow = createLoginPageFlow({
    state,
    submitLoginAndFetchProfile: async () => {
      throw new Error('Login failed')
    },
    showToast: (options) => calls.push(['showToast', options]),
    switchTab: (options) => calls.push(['switchTab', options])
  })

  const result = await flow.submit()

  assert.deepEqual(result, { kind: 'error', message: 'Login failed' })
  assert.equal(state.loading.value, false)
  assert.deepEqual(calls, [['showToast', { title: 'Login failed', icon: 'none' }]])
})

test('login page flow does not switch to workbench when login payload misses token', async () => {
  const calls = []
  const state = createState()
  const flow = createLoginPageFlow({
    state,
    submitLoginAndFetchProfile: async () => {
      throw new Error('login response missing token')
    },
    showToast: (options) => calls.push(['showToast', options]),
    switchTab: (options) => calls.push(['switchTab', options])
  })

  const result = await flow.submit()

  assert.deepEqual(result, { kind: 'error', message: 'login response missing token' })
  assert.equal(state.loading.value, false)
  assert.deepEqual(calls, [['showToast', { title: 'login response missing token', icon: 'none' }]])
})

test('login page flow ignores duplicate submit while already loading', async () => {
  const calls = []
  const state = createState()
  state.loading.value = true
  const flow = createLoginPageFlow({
    state,
    submitLoginAndFetchProfile: async () => {
      calls.push('submitLoginAndFetchProfile')
    },
    showToast: (options) => calls.push(['showToast', options]),
    switchTab: (options) => calls.push(['switchTab', options])
  })

  const result = await flow.submit()

  assert.deepEqual(result, { kind: 'busy' })
  assert.deepEqual(calls, [])
})
