import test from 'node:test'
import assert from 'node:assert/strict'

import { logger, LogLevel } from '../../utils/logger.ts'

const originalUni: unknown = Reflect.get(globalThis, 'uni')
const originalConsoleError = console.error

type RequestOptions = {
  url: string
  method?: string
  data?: unknown
  header?: Record<string, string>
  success?: (response: { statusCode: number; data: unknown; header: Record<string, string> }) => void
  fail?: (error: { errMsg?: string }) => void
}

function installUniRequestMock(handler: (options: RequestOptions) => void) {
  const storage = new Map<string, unknown>()
  storage.set('token', 'logger-token')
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
    }
  })
}

test.afterEach(() => {
  Reflect.set(globalThis, 'uni', originalUni)
  console.error = originalConsoleError
  logger.configure({
    enabled: true,
    minLevel: LogLevel.DEBUG,
    enableInProduction: false,
    reportErrors: true
  })
})

test('logger.error reports sanitized error payload through shared request boundary', async () => {
  let reportPayload: Record<string, unknown> | undefined

  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/logs/error')
    assert.equal(options.method, 'POST')
    assert.equal(options.header?.Authorization, 'Bearer logger-token')
    assert.equal(options.header?.['Content-Type'], 'application/json')
    reportPayload = options.data as Record<string, unknown>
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
  })

  logger.error('页面渲染失败', new Error('boom'))
  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.equal(reportPayload?.level, 'ERROR')
  assert.equal(reportPayload?.message, '页面渲染失败')
  assert.equal(typeof reportPayload?.timestamp, 'string')
  assert.equal((reportPayload?.data as Record<string, unknown>).message, 'boom')
  assert.equal(typeof reportPayload?.stack, 'string')
})

test('logger.error suppresses report failures without recursive logger calls', async () => {
  let attempts = 0
  const consoleErrors: unknown[][] = []
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args)
  }

  installUniRequestMock((options) => {
    attempts += 1
    options.fail?.({ errMsg: 'request:fail abort' })
  })

  logger.error('接口异常', { code: 500, nested: undefined })
  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.equal(attempts, 1)
  assert.equal(consoleErrors.some((args) => String(args[0]).includes('Failed to report error')), true)
})
