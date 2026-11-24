import test, { mock } from 'node:test'
import assert from 'node:assert/strict'

import { AUTH_EXPIRED_EVENT } from '../../utils/auth-session.ts'
import { request } from '../../utils/request.ts'

const originalUni: unknown = Reflect.get(globalThis, 'uni')

type RequestOptions = {
  url: string
  method?: string
  data?: unknown
  header?: Record<string, string>
  success?: (response: { statusCode: number; data: unknown; header: Record<string, string> }) => void
  fail?: (error: { errMsg?: string; errorMessage?: string; error?: number; status?: number; statusCode?: number; data?: unknown }) => void
}

function installUniRequestMock(handler: (options: RequestOptions) => void) {
  const storage = new Map<string, unknown>([
    ['token', 'stale-token'],
    ['refreshToken', 'stale-refresh-token'],
    ['userInfo', { id: 'old-account' }],
    ['userRoles', ['user']]
  ])
  const listeners = new Map<string, Array<(payload: unknown) => void>>()

  Reflect.set(globalThis, 'uni', {
    getStorageSync(key: string) {
      return storage.get(key)
    },
    setStorageSync(key: string, value: unknown) {
      storage.set(key, value)
    },
    removeStorageSync(key: string) {
      storage.delete(key)
    },
    request(options: RequestOptions) {
      handler(options)
    },
    $emit(event: string, payload: unknown) {
      for (const listener of listeners.get(event) ?? []) {
        listener(payload)
      }
    },
    $on(event: string, listener: (payload: unknown) => void) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener])
    }
  })

  return storage
}

// Give each case a separate local API cooldown window, including on assertion failure.
let requestTime = 100000

test.beforeEach(() => {
  requestTime += 10000
  mock.method(Date, 'now', () => requestTime)
})

test.afterEach(() => {
  mock.restoreAll()
  Reflect.set(globalThis, 'uni', originalUni)
})

test('request clears stale auth session when backend says current account is missing', async () => {
  const storage = installUniRequestMock((options) => {
    assert.equal(options.header?.Authorization, 'Bearer stale-token')
    if (options.url.endsWith('/v1/logs/error')) {
      options.success?.({
        statusCode: 200,
        header: {},
        data: {
          code: 0,
          message: 'success',
          data: {
            received: true
          }
        }
      })
      return
    }

    options.success?.({
      statusCode: 404,
      header: {},
      data: {
        code: 404,
        message: '账号不存在',
        data: null
      }
    })
  })

  let expiredReason = ''
  uni.$on(AUTH_EXPIRED_EVENT, (payload: unknown) => {
    expiredReason = (payload as { reason?: string }).reason ?? ''
  })

  await assert.rejects(
    () => request({ url: '/v1/orders', method: 'POST', data: { vehicleId: 'vehicle_001' } }),
    /账号不存在/
  )

  assert.equal(expiredReason, 'account-missing')
  assert.equal(storage.has('token'), false)
  assert.equal(storage.has('refreshToken'), false)
  assert.equal(storage.has('userInfo'), false)
})

const favoriteUrl = '/v1/vehicles/vehicle_001/favorite'
const unauthorized = { code: 401, message: '登录状态已失效，请重新登录', data: null }

function observeExpired() {
  const events: unknown[] = []
  uni.$on(AUTH_EXPIRED_EVENT, (payload: unknown) => events.push(payload))
  return events
}

for (const statusField of ['status', 'statusCode'] as const) {
  test(`支付宝 fail 的 ${statusField} 保留服务端 401 并允许下一次请求`, async () => {
    let calls = 0
    const storage = installUniRequestMock((options) => {
      if (!options.url.endsWith(favoriteUrl)) return
      calls++
      if (calls === 1) {
        options.fail?.({ [statusField]: 401, data: unauthorized, error: 19, errorMessage: 'http status error', errMsg: 'request:fail http status error' })
      } else {
        options.success?.({ statusCode: 200, header: {}, data: { code: 0, data: true } })
      }
    })
    const expired = observeExpired()
    await assert.rejects(request({ url: favoriteUrl }), { message: unauthorized.message, statusCode: 401, code: 401 })
    assert.deepEqual(expired, [{ reason: 'unauthorized' }])
    assert.equal(storage.size, 0)
    assert.equal((await request({ url: favoriteUrl })).data, true)
    assert.equal(calls, 2)
  })
}

for (const initialSession of ['authenticated', 'anonymous']) {
  test(`发自 ${initialSession} 的旧请求不能清除后续登录会话`, async () => {
    let pending: RequestOptions | undefined
    const storage = installUniRequestMock((options) => {
      if (options.url.endsWith(favoriteUrl)) pending = options
    })
    if (initialSession === 'anonymous') storage.clear()
    const expired = observeExpired()
    const response = request({ url: favoriteUrl })
    assert.equal(pending?.header?.Authorization, initialSession === 'anonymous' ? undefined : 'Bearer stale-token')
    storage.set('token', 'new-token')
    storage.set('refreshToken', 'new-refresh-token')
    storage.set('userInfo', { id: 'new-account' })
    storage.set('userRoles', ['new-role'])
    const signedIn = new Map(storage)
    pending?.success?.({ statusCode: 401, data: unauthorized, header: {} })
    await assert.rejects(response, { statusCode: 401, message: unauthorized.message })
    assert.deepEqual(storage, signedIn)
    assert.deepEqual(expired, [])
  })
}

test('支付宝 fail 的业务错误保留错误码和消息', async () => {
  const storage = installUniRequestMock((options) => {
    if (options.url.endsWith(favoriteUrl)) {
      options.fail?.({ status: 409, data: { code: 40901, message: '车辆已下架', data: null }, errMsg: 'request:fail http status error' })
    }
  })
  const expired = observeExpired()
  await assert.rejects(request({ url: favoriteUrl }), { statusCode: 409, code: 40901, message: '车辆已下架' })
  assert.equal(storage.get('token'), 'stale-token')
  assert.deepEqual(expired, [])
})

test('真实超时保留本地离线冷却与登录会话', async () => {
  let calls = 0
  const storage = installUniRequestMock((options) => {
    if (!options.url.endsWith(favoriteUrl)) return
    calls++
    if (calls === 1) options.fail?.({ errMsg: 'request:fail timeout' })
    else options.success?.({ statusCode: 200, data: { code: 0, data: true }, header: {} })
  })
  const expired = observeExpired()
  await assert.rejects(request({ url: favoriteUrl }), { isNetworkUnavailable: true, message: 'request:fail timeout' })
  await assert.rejects(request({ url: favoriteUrl }), { isNetworkUnavailable: true })
  assert.equal(calls, 1)
  requestTime += 5001
  assert.equal((await request({ url: favoriteUrl })).data, true)
  assert.equal(storage.get('token'), 'stale-token')
  assert.deepEqual(expired, [])
})
