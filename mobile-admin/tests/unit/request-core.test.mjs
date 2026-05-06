import test from 'node:test'
import assert from 'node:assert/strict'

import { createRequest, normalizeApiBaseUrl } from '../../utils/request-core.mjs'

test('normalizeApiBaseUrl trims trailing slashes and keeps the default origin', () => {
  assert.equal(normalizeApiBaseUrl('http://127.0.0.1:3001/api///'), 'http://127.0.0.1:3001/api')
  assert.equal(normalizeApiBaseUrl(''), 'http://127.0.0.1:3001/api')
})

test('createRequest attaches auth header, json content type, and resolves payload data', async () => {
  let capturedOptions = null

  const request = createRequest({
    apiBaseUrl: 'http://127.0.0.1:3001/api/',
    getAccessToken: () => 'token-1',
    requestImpl(options) {
      capturedOptions = options
      options.success({
        statusCode: 200,
        data: {
          code: 0,
          message: 'success',
          data: {
            id: 'task-1'
          }
        }
      })
    }
  })

  const payload = await request('/ops/v1/tasks/task-1/status', {
    method: 'PUT',
    data: {
      status: 'accepted'
    }
  })

  assert.deepEqual(payload, { id: 'task-1' })
  assert.equal(capturedOptions.url, 'http://127.0.0.1:3001/api/ops/v1/tasks/task-1/status')
  assert.equal(capturedOptions.method, 'PUT')
  assert.deepEqual(capturedOptions.data, { status: 'accepted' })
  assert.equal(capturedOptions.header.Authorization, 'Bearer token-1')
  assert.equal(capturedOptions.header['Content-Type'], 'application/json')
})

test('createRequest trims auth token before attaching authorization header', async () => {
  let capturedOptions = null

  const request = createRequest({
    apiBaseUrl: 'http://127.0.0.1:3001/api',
    getAccessToken: () => '  token-1  ',
    requestImpl(options) {
      capturedOptions = options
      options.success({
        statusCode: 200,
        data: {
          code: 0,
          message: 'success',
          data: {
            ok: true
          }
        }
      })
    }
  })

  await request('/ops/v1/workbench')

  assert.equal(capturedOptions.header.Authorization, 'Bearer token-1')
})

test('createRequest omits authorization header when auth token is blank', async () => {
  let capturedOptions = null

  const request = createRequest({
    apiBaseUrl: 'http://127.0.0.1:3001/api',
    getAccessToken: () => '   ',
    requestImpl(options) {
      capturedOptions = options
      options.success({
        statusCode: 200,
        data: {
          code: 0,
          message: 'success',
          data: {
            ok: true
          }
        }
      })
    }
  })

  await request('/ops/v1/workbench')

  assert.equal(Object.hasOwn(capturedOptions.header, 'Authorization'), false)
})

test('createRequest rejects backend errors with response metadata', async () => {
  const request = createRequest({
    apiBaseUrl: 'http://127.0.0.1:3001/api',
    getAccessToken: () => '',
    requestImpl(options) {
      options.success({
        statusCode: 422,
        data: {
          code: 1001,
          message: 'invalid status'
        }
      })
    }
  })

  await assert.rejects(
    request('/ops/v1/tasks/task-1/status', {
      method: 'PUT',
      data: {
        status: 'invalid'
      }
    }),
    (error) => {
      assert.equal(error.message, 'invalid status')
      assert.equal(error.statusCode, 422)
      assert.equal(error.code, 1001)
      return true
    }
  )
})

test('createRequest propagates transport failures', async () => {
  const request = createRequest({
    apiBaseUrl: 'http://127.0.0.1:3001/api',
    getAccessToken: () => '',
    requestImpl(options) {
      options.fail(new Error('network down'))
    }
  })

  await assert.rejects(request('/ops/v1/workbench'), /network down/)
})
