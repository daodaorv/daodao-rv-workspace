import test from 'node:test'
import assert from 'node:assert/strict'

import { assertIsolatedContractEnvironment, verifyIsolatedBackendIdentity } from './run-contract-tests-guard.mjs'

test('real HTTP contracts require an explicit isolated test database and target URL', () => {
  assert.throws(
    () => assertIsolatedContractEnvironment({
      baseUrl: 'http://127.0.0.1:39217/api',
      testDatabaseUrl: '',
      requireRealApi: true
    }),
    /TEST_DATABASE_URL/
  )
})

test('real HTTP contracts reject the preserved existing test database', () => {
  assert.throws(() => assertIsolatedContractEnvironment({
    baseUrl: 'http://127.0.0.1:3119/api',
    testDatabaseUrl: 'postgresql://tester:secret@127.0.0.1:5432/daodao_test?schema=public',
    requireRealApi: true
  }), /uniquely named \*_test_run_\* database/)
})

test('real HTTP contracts accept a uniquely named temporary test database', () => {
  assert.doesNotThrow(() => assertIsolatedContractEnvironment({
    baseUrl: 'http://127.0.0.1:3119/api',
    testDatabaseUrl: 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123',
    requireRealApi: true
  }))
})

test('non-real contract runs keep the existing skip-friendly behavior', () => {
  assert.doesNotThrow(() => assertIsolatedContractEnvironment({
    baseUrl: 'http://127.0.0.1:39217/api',
    testDatabaseUrl: '',
    requireRealApi: false
  }))
})

test('real HTTP contracts refuse a backend connected to a different database before seeding', async () => {
  await assert.rejects(
    () => verifyIsolatedBackendIdentity({
      baseUrl: 'http://127.0.0.1:3119/api',
      testDatabaseUrl: 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123',
      token: 'run-token',
      fetchImpl: async () => ({ ok: true, json: async () => ({ data: { databaseName: 'daodao_dev' } }) })
    }),
    /backend database identity/
  )
})

test('real HTTP contracts accept only matching authenticated backend identity', async () => {
  const requests = []
  await verifyIsolatedBackendIdentity({
    baseUrl: 'http://127.0.0.1:3119/api',
    testDatabaseUrl: 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123',
    token: 'run-token',
    fetchImpl: async (url, options) => {
      requests.push([url, options.headers['x-isolated-test-token']])
      return { ok: true, json: async () => ({ data: { databaseName: 'daodao_test_run_run-abc123' } }) }
    }
  })
  assert.deepEqual(requests, [['http://127.0.0.1:3119/ready/identity', 'run-token']])
})
