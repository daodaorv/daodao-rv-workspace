import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createLoginInitialState,
  normalizeLoginErrorMessage,
  submitLoginAndFetchProfile
} from '../../utils/login-page-logic.mjs'

test('createLoginInitialState keeps credentials blank by default', () => {
  assert.deepEqual(createLoginInitialState(), {
    phone: '',
    password: '',
    credentialHint: ''
  })
})

test('createLoginInitialState reads optional development credentials from explicit env flags', () => {
  assert.deepEqual(
    createLoginInitialState({
      VITE_MOBILE_ADMIN_LOGIN_PHONE: ' 13700000000 ',
      VITE_MOBILE_ADMIN_LOGIN_PASSWORD: ' Passw0rd! ',
      VITE_MOBILE_ADMIN_SHOW_LOGIN_HINT: ' true '
    }),
    {
      phone: '13700000000',
      password: 'Passw0rd!',
      credentialHint: '联调账号：13700000000 / Passw0rd!'
    }
  )
})

test('createLoginInitialState does not expose partial or disabled credential hints', () => {
  assert.deepEqual(
    createLoginInitialState({
      VITE_MOBILE_ADMIN_LOGIN_PHONE: '13700000000',
      VITE_MOBILE_ADMIN_LOGIN_PASSWORD: 'Passw0rd!'
    }),
    {
      phone: '13700000000',
      password: 'Passw0rd!',
      credentialHint: ''
    }
  )

  assert.deepEqual(
    createLoginInitialState({
      VITE_MOBILE_ADMIN_LOGIN_PHONE: '13700000000',
      VITE_MOBILE_ADMIN_LOGIN_PASSWORD: '   ',
      VITE_MOBILE_ADMIN_SHOW_LOGIN_HINT: 'true'
    }),
    {
      phone: '13700000000',
      password: '',
      credentialHint: ''
    }
  )
})

test('normalizeLoginErrorMessage keeps login page user-facing errors in Chinese', () => {
  assert.equal(normalizeLoginErrorMessage(new Error('Login failed')), '登录失败，请检查账号密码或网络连接')
  assert.equal(
    normalizeLoginErrorMessage(Object.assign(new Error('phone or password invalid'), { statusCode: 401 })),
    '手机号或密码错误，请使用已分配的移动管理端账号'
  )
  assert.equal(
    normalizeLoginErrorMessage(Object.assign(new Error('账号尚未通过审核或已停用'), { statusCode: 403 })),
    '账号尚未通过审核或已停用，请联系管理员'
  )
  assert.equal(
    normalizeLoginErrorMessage(new Error('request:fail abort statusCode:-1 Failed to connect to /127.0.0.1:3001')),
    '网络连接失败，请确认本地后端已启动并重新登录'
  )
  assert.equal(
    normalizeLoginErrorMessage(new Error('login response missing token')),
    '登录响应缺少登录凭证，请稍后重试'
  )
  assert.equal(normalizeLoginErrorMessage(new Error('手机号或密码错误')), '手机号或密码错误')
})

test('submitLoginAndFetchProfile persists tokens before fetching profile and then stores the hydrated session', async () => {
  const calls = []
  const savedSessions = []

  const session = await submitLoginAndFetchProfile({
    phone: '13700000000',
    password: 'Passw0rd!',
    now: () => 1700000000000,
    loginWithPassword: async (payload) => {
      calls.push(['loginWithPassword', payload])
      return {
        token: 'token-1',
        refreshToken: 'refresh-1'
      }
    },
    saveSession(sessionPayload) {
      calls.push(['saveSession', sessionPayload])
      savedSessions.push(sessionPayload)
    },
    fetchProfile: async () => {
      calls.push(['fetchProfile'])
      return {
        nickname: 'inspector',
        phone: '13700000000'
      }
    }
  })

  assert.deepEqual(savedSessions, [
    {
      token: 'token-1',
      refreshToken: 'refresh-1',
      loggedInAt: 1700000000000
    },
    {
      token: 'token-1',
      refreshToken: 'refresh-1',
      loggedInAt: 1700000000000,
      profile: {
        nickname: 'inspector',
        phone: '13700000000'
      }
    }
  ])
  assert.deepEqual(calls, [
    ['loginWithPassword', { phone: '13700000000', password: 'Passw0rd!' }],
    ['saveSession', savedSessions[0]],
    ['fetchProfile'],
    ['saveSession', savedSessions[1]]
  ])
  assert.deepEqual(session, savedSessions[1])
})

test('submitLoginAndFetchProfile normalizes credentials before login request', async () => {
  const calls = []

  await submitLoginAndFetchProfile({
    phone: ' 13700000000 ',
    password: ' Passw0rd! ',
    loginWithPassword: async (payload) => {
      calls.push(['loginWithPassword', payload])
      return {
        token: 'token-1'
      }
    },
    saveSession(sessionPayload) {
      calls.push(['saveSession', sessionPayload])
    },
    fetchProfile: async () => {
      calls.push(['fetchProfile'])
      return {
        nickname: 'inspector'
      }
    },
    now: () => 1700000000000
  })

  assert.deepEqual(calls[0], [
    'loginWithPassword',
    {
      phone: '13700000000',
      password: 'Passw0rd!'
    }
  ])
})

test('submitLoginAndFetchProfile rejects malformed credentials before login request', async () => {
  const calls = []

  await assert.rejects(
    submitLoginAndFetchProfile({
      phone: '   ',
      password: 'Passw0rd!',
      loginWithPassword: async () => {
        calls.push('loginWithPassword')
        return {
          token: 'token-1'
        }
      },
      saveSession(sessionPayload) {
        calls.push(['saveSession', sessionPayload])
      },
      fetchProfile: async () => {
        calls.push('fetchProfile')
        return {
          nickname: 'inspector'
        }
      }
    }),
    /phone is required/
  )

  await assert.rejects(
    submitLoginAndFetchProfile({
      phone: '13700000000',
      password: '   ',
      loginWithPassword: async () => {
        calls.push('loginWithPassword')
        return {
          token: 'token-1'
        }
      },
      saveSession(sessionPayload) {
        calls.push(['saveSession', sessionPayload])
      },
      fetchProfile: async () => {
        calls.push('fetchProfile')
        return {
          nickname: 'inspector'
        }
      }
    }),
    /password is required/
  )

  assert.deepEqual(calls, [])
})

test('submitLoginAndFetchProfile keeps the persisted token session when profile loading fails', async () => {
  const savedSessions = []

  await assert.rejects(
    submitLoginAndFetchProfile({
      phone: '13700000000',
      password: 'Passw0rd!',
      now: () => 1700000000000,
      loginWithPassword: async () => ({
        token: 'token-1',
        refreshToken: 'refresh-1'
      }),
      saveSession(sessionPayload) {
        savedSessions.push(sessionPayload)
      },
      fetchProfile: async () => {
        throw new Error('profile failed')
      }
    }),
    /profile failed/
  )

  assert.deepEqual(savedSessions, [
    {
      token: 'token-1',
      refreshToken: 'refresh-1',
      loggedInAt: 1700000000000
    }
  ])
})

test('submitLoginAndFetchProfile rejects malformed profile payload before saving hydrated session', async () => {
  const savedSessions = []

  await assert.rejects(
    submitLoginAndFetchProfile({
      phone: '13700000000',
      password: 'Passw0rd!',
      now: () => 1700000000000,
      loginWithPassword: async () => ({
        token: 'token-1',
        refreshToken: 'refresh-1'
      }),
      saveSession(sessionPayload) {
        savedSessions.push(sessionPayload)
      },
      fetchProfile: async () => 'not-a-profile'
    }),
    /profile response malformed/
  )

  assert.deepEqual(savedSessions, [
    {
      token: 'token-1',
      refreshToken: 'refresh-1',
      loggedInAt: 1700000000000
    }
  ])
})

test('submitLoginAndFetchProfile rejects missing token before saving session', async () => {
  const calls = []

  await assert.rejects(
    submitLoginAndFetchProfile({
      phone: '13700000000',
      password: 'Passw0rd!',
      loginWithPassword: async (payload) => {
        calls.push(['loginWithPassword', payload])
        return {
          refreshToken: 'refresh-1'
        }
      },
      saveSession(sessionPayload) {
        calls.push(['saveSession', sessionPayload])
      },
      fetchProfile: async () => {
        calls.push(['fetchProfile'])
        return {
          nickname: 'inspector'
        }
      }
    }),
    /login response missing token/
  )

  assert.deepEqual(calls, [['loginWithPassword', { phone: '13700000000', password: 'Passw0rd!' }]])
})

test('submitLoginAndFetchProfile rejects blank token before fetching profile', async () => {
  const calls = []

  await assert.rejects(
    submitLoginAndFetchProfile({
      phone: '13700000000',
      password: 'Passw0rd!',
      loginWithPassword: async (payload) => {
        calls.push(['loginWithPassword', payload])
        return {
          token: '   ',
          refreshToken: 'refresh-1'
        }
      },
      saveSession(sessionPayload) {
        calls.push(['saveSession', sessionPayload])
      },
      fetchProfile: async () => {
        calls.push(['fetchProfile'])
        return {
          nickname: 'inspector'
        }
      }
    }),
    /login response missing token/
  )

  assert.deepEqual(calls, [['loginWithPassword', { phone: '13700000000', password: 'Passw0rd!' }]])
})
