import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createMineProfileDisplay,
  getMinePageInitialState,
  refreshMineProfile
} from '../../utils/mine-page-logic.mjs'

test('getMinePageInitialState reuses the cached session profile before refreshing', () => {
  assert.deepEqual(
    getMinePageInitialState({
      token: 'token-1',
      profile: {
        nickname: 'cached-user',
        phone: '13700000000'
      }
    }),
    {
      shouldRedirectToLogin: false,
      profile: {
        nickname: 'cached-user',
        phone: '13700000000'
      }
    }
  )

  assert.deepEqual(getMinePageInitialState(null), {
    shouldRedirectToLogin: true,
    profile: null
  })

  assert.deepEqual(getMinePageInitialState({ token: '   ' }), {
    shouldRedirectToLogin: true,
    profile: null
  })
})

test('createMineProfileDisplay trims profile fields and joins valid role names', () => {
  assert.deepEqual(
    createMineProfileDisplay({
      nickname: ' Alice ',
      realName: ' Fallback Name ',
      phone: ' 13700000000 ',
      roles: [
        { name: ' ops ' },
        ' manager ',
        { name: '   ' },
        { code: 'ignored' },
        42
      ]
    }),
    {
      nickname: 'Alice',
      phone: '13700000000',
      roleSummary: 'ops / manager'
    }
  )
})

test('createMineProfileDisplay falls back safely for malformed profile fields', () => {
  assert.deepEqual(
    createMineProfileDisplay({
      nickname: '   ',
      realName: ' Real User ',
      phone: ' 13800000000 ',
      roles: 'ops'
    }),
    {
      nickname: 'Real User',
      phone: '13800000000',
      roleSummary: '--'
    }
  )

  assert.deepEqual(
    createMineProfileDisplay({
      nickname: '',
      realName: '',
      phone: 123,
      roles: [{ name: '   ' }, null]
    }),
    {
      nickname: '--',
      phone: '--',
      roleSummary: '--'
    }
  )

  assert.deepEqual(createMineProfileDisplay(null), {
    nickname: '--',
    phone: '--',
    roleSummary: '--'
  })
})

test('refreshMineProfile stores the latest profile when the refresh succeeds', async () => {
  const savedSessions = []
  const session = {
    token: 'token-1',
    refreshToken: 'refresh-1',
    profile: {
      nickname: 'stale-profile'
    }
  }

  const result = await refreshMineProfile({
    session,
    fetchProfile: async () => ({
      nickname: 'fresh-profile',
      phone: '13700000000'
    }),
    saveSession(nextSession) {
      savedSessions.push(nextSession)
    },
    clearSession() {
      throw new Error('clearSession should not run')
    }
  })

  assert.deepEqual(result, {
    kind: 'success',
    profile: {
      nickname: 'fresh-profile',
      phone: '13700000000'
    }
  })
  assert.deepEqual(savedSessions, [
    {
      token: 'token-1',
      refreshToken: 'refresh-1',
      profile: {
        nickname: 'fresh-profile',
        phone: '13700000000'
      }
    }
  ])
})

test('refreshMineProfile rejects malformed profile payload without saving or clearing session', async () => {
  let saved = 0
  let cleared = 0

  const result = await refreshMineProfile({
    session: {
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => ['not-a-profile'],
    saveSession() {
      saved += 1
    },
    clearSession() {
      cleared += 1
    }
  })

  assert.deepEqual(result, {
    kind: 'error',
    message: 'profile response malformed'
  })
  assert.equal(saved, 0)
  assert.equal(cleared, 0)
})

test('refreshMineProfile clears the session and reports auth expiration on 401', async () => {
  let cleared = 0

  const result = await refreshMineProfile({
    session: {
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => {
      const error = new Error('session expired')
      error.statusCode = 401
      throw error
    },
    saveSession() {
      throw new Error('saveSession should not run')
    },
    clearSession() {
      cleared += 1
    }
  })

  assert.deepEqual(result, {
    kind: 'unauthorized',
    message: 'session expired'
  })
  assert.equal(cleared, 1)
})

test('refreshMineProfile also treats payload code 401 as unauthorized', async () => {
  let cleared = 0

  const result = await refreshMineProfile({
    session: {
      token: 'token-1'
    },
    fetchProfile: async () => {
      const error = new Error('token invalid')
      error.code = 401
      throw error
    },
    saveSession() {
      throw new Error('saveSession should not run')
    },
    clearSession() {
      cleared += 1
    }
  })

  assert.deepEqual(result, {
    kind: 'unauthorized',
    message: 'token invalid'
  })
  assert.equal(cleared, 1)
})

test('refreshMineProfile keeps the session on ordinary profile refresh errors', async () => {
  let cleared = 0

  const result = await refreshMineProfile({
    session: {
      token: 'token-1',
      profile: {
        nickname: 'cached-user'
      }
    },
    fetchProfile: async () => {
      const error = new Error('service unavailable')
      error.statusCode = 500
      throw error
    },
    saveSession() {
      throw new Error('saveSession should not run')
    },
    clearSession() {
      cleared += 1
    }
  })

  assert.deepEqual(result, {
    kind: 'error',
    message: 'service unavailable'
  })
  assert.equal(cleared, 0)
})
