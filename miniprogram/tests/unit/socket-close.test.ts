import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeSocketCloseCode,
  normalizeSocketCloseOptions,
  patchSocketCloseForMiniProgram
} from '../../utils/socket-close.ts'

test('normalizeSocketCloseCode keeps websocket-compliant close codes', () => {
  assert.equal(normalizeSocketCloseCode(1000), 1000)
  assert.equal(normalizeSocketCloseCode(3001), 3001)
  assert.equal(normalizeSocketCloseCode(4999), 4999)
})

test('normalizeSocketCloseCode rewrites invalid close codes to normal closure', () => {
  assert.equal(normalizeSocketCloseCode(1006), 1000)
  assert.equal(normalizeSocketCloseCode(1001), 1000)
  assert.equal(normalizeSocketCloseCode(2999), 1000)
  assert.equal(normalizeSocketCloseCode(5000), 1000)
})

test('normalizeSocketCloseOptions only changes invalid code values', () => {
  assert.deepEqual(
    normalizeSocketCloseOptions({
      code: 1006,
      reason: 'connect timeout'
    }),
    {
      code: 1000,
      reason: 'connect timeout'
    }
  )

  const original = {
    code: 3008,
    reason: 'business close'
  }
  assert.equal(normalizeSocketCloseOptions(original), original)
})

test('patchSocketCloseForMiniProgram sanitizes connectSocket task.close and uni.closeSocket', () => {
  const connectCalls: Array<any> = []
  const closeCalls: Array<any> = []
  const taskCloseCalls: Array<any> = []

  const runtimeUni = {
    connectSocket(...args: any[]) {
      connectCalls.push(args)
      return {
        close(options?: Record<string, any>) {
          taskCloseCalls.push(options)
        }
      }
    },
    closeSocket(options?: Record<string, any>) {
      closeCalls.push(options)
    }
  }

  patchSocketCloseForMiniProgram(runtimeUni)

  const socketTask = runtimeUni.connectSocket({ url: 'ws://127.0.0.1:8080/test' })
  socketTask.close({
    code: 1006,
    reason: 'connect timeout'
  })
  runtimeUni.closeSocket({
    code: 1006,
    reason: 'connect timeout'
  })

  assert.equal(connectCalls.length, 1)
  assert.deepEqual(taskCloseCalls[0], {
    code: 1000,
    reason: 'connect timeout'
  })
  assert.deepEqual(closeCalls[0], {
    code: 1000,
    reason: 'connect timeout'
  })
})
