import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SESSION_STORAGE_KEY,
  clearSessionFromStorage,
  getAccessTokenFromStorage,
  getSessionFromStorage,
  saveSessionToStorage
} from '../../utils/session-core.mjs'

function createStorage() {
  const data = new Map()

  return {
    getStorageSync(key) {
      return data.get(key)
    },
    setStorageSync(key, value) {
      data.set(key, value)
    },
    removeStorageSync(key) {
      data.delete(key)
    }
  }
}

test('session helpers persist and clear the mobile admin session', () => {
  const storage = createStorage()
  const session = {
    token: 'token-1',
    profile: {
      phone: '13700000000'
    }
  }

  assert.equal(getSessionFromStorage(storage), null)
  assert.equal(getAccessTokenFromStorage(storage), '')

  saveSessionToStorage(storage, session)

  assert.deepEqual(getSessionFromStorage(storage), session)
  assert.equal(getAccessTokenFromStorage(storage), 'token-1')

  clearSessionFromStorage(storage)

  assert.equal(getSessionFromStorage(storage), null)
  assert.equal(getAccessTokenFromStorage(storage), '')
})

test('session helpers support custom storage keys', () => {
  const storage = createStorage()

  saveSessionToStorage(storage, { token: 'token-2' }, 'custom-key')

  assert.equal(getAccessTokenFromStorage(storage), '')
  assert.equal(getAccessTokenFromStorage(storage, 'custom-key'), 'token-2')
  assert.equal(SESSION_STORAGE_KEY, 'mobileAdminSession')
})

test('session helpers reject malformed cached sessions', () => {
  const samples = [
    'not-a-session',
    { profile: { phone: '13700000000' } },
    { token: '' },
    { token: '   ' },
    { token: 12345 }
  ]

  for (const sample of samples) {
    const storage = createStorage()
    saveSessionToStorage(storage, sample)

    assert.equal(getSessionFromStorage(storage), null)
    assert.equal(getAccessTokenFromStorage(storage), '')
  }
})

test('session helpers trim persisted access tokens when reading storage', () => {
  const storage = createStorage()

  saveSessionToStorage(storage, {
    token: '  token-1  ',
    refreshToken: 'refresh-1',
    profile: {
      phone: '13700000000'
    }
  })

  assert.deepEqual(getSessionFromStorage(storage), {
    token: 'token-1',
    refreshToken: 'refresh-1',
    profile: {
      phone: '13700000000'
    }
  })
  assert.equal(getAccessTokenFromStorage(storage), 'token-1')
})

test('session helpers drop malformed cached profiles while keeping valid tokens', () => {
  const samples = ['not-a-profile', null, [{ phone: '13700000000' }]]

  for (const profile of samples) {
    const storage = createStorage()
    saveSessionToStorage(storage, {
      token: 'token-1',
      profile
    })

    assert.deepEqual(getSessionFromStorage(storage), {
      token: 'token-1'
    })
    assert.equal(getAccessTokenFromStorage(storage), 'token-1')
  }
})
