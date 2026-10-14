import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { assertTestDataVerificationTarget, verifyTestDataBackendIdentity } from './test-data-verification-guard.mjs'

const temporaryUrl = 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_guard123'
const valid = {
  TEST_API_BASE_URL: 'http://127.0.0.1:3119/api',
  TEST_DATABASE_URL: temporaryUrl,
  ISOLATED_TEST_TOKEN: 'run-token'
}

test('verification rejects missing or preserved database before any HTTP request', async () => {
  let calls = 0
  const request = async () => { calls += 1; throw new Error('unexpected HTTP request') }

  await assert.rejects(verifyTestDataBackendIdentity({}, request), /isolated/i)
  await assert.rejects(verifyTestDataBackendIdentity({ ...valid, TEST_DATABASE_URL: temporaryUrl.replace('daodao_test_run_guard123', 'daodao_test') }, request), /temporary/i)
  assert.equal(calls, 0)
})

test('verification rejects development backend and mismatched database identity', async () => {
  assert.throws(() => assertTestDataVerificationTarget({ ...valid, TEST_API_BASE_URL: 'http://127.0.0.1:3001/api' }), /isolated API/i)
  await assert.rejects(
    verifyTestDataBackendIdentity(valid, async () => ({ ok: true, json: async () => ({ data: { databaseName: 'daodao_dev' } }) })),
    /identity/i
  )
})

test('verification accepts only a matching temporary backend identity', async () => {
  const requested = []
  const databaseName = await verifyTestDataBackendIdentity(valid, async (url, options) => {
    requested.push([url, options.headers['x-isolated-test-token']])
    return { ok: true, json: async () => ({ data: { databaseName: 'daodao_test_run_guard123' } }) }
  })
  assert.equal(databaseName, 'daodao_test_run_guard123')
  assert.deepEqual(requested, [['http://127.0.0.1:3119/ready/identity', 'run-token']])
})

test('legacy verifier rejects a preserved target before login', () => {
  const result = spawnSync(process.execPath, ['scripts/test-data-verification.mjs'], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_API_BASE_URL: 'http://127.0.0.1:1/api',
      TEST_DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:5432/daodao_test',
      ISOLATED_TEST_TOKEN: 'run-token'
    },
    timeout: 5_000
  })
  assert.notEqual(result.status, 0)
  assert.match(`${result.stdout}\n${result.stderr}`, /isolated API|temporary run database/i)
  assert.doesNotMatch(`${result.stdout}\n${result.stderr}`, /ECONNREFUSED|fetch failed/i)
})
