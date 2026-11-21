import test from 'node:test'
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
  fail?: (error: { errMsg?: string }) => void
}

function installUniRequestMock(handler: (options: RequestOptions) => void) {
  const storage = new Map<string, unknown>([
    ['token', 'stale-token'],
    ['refreshToken', 'stale-refresh-token'],
    ['userInfo', { id: 'old-account' }]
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

test.afterEach(() => {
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
