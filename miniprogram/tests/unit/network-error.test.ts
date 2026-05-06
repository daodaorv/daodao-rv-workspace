import test from 'node:test'
import assert from 'node:assert/strict'

import { isNetworkUnavailableError, isRequestNetworkFailure } from '../../utils/network-error.ts'

test('isRequestNetworkFailure recognizes mini program offline failures', () => {
  assert.equal(isRequestNetworkFailure('request:fail'), true)
  assert.equal(isRequestNetworkFailure('net::ERR_CONNECTION_REFUSED'), true)
  assert.equal(isRequestNetworkFailure('timeout'), true)
  assert.equal(isRequestNetworkFailure('invalid enum value'), false)
})

test('isNetworkUnavailableError checks the explicit request-layer marker', () => {
  const error = Object.assign(new Error('request:fail'), { isNetworkUnavailable: true as const })
  assert.equal(isNetworkUnavailableError(error), true)
  assert.equal(isNetworkUnavailableError(new Error('request:fail')), false)
})
