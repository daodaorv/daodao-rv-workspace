import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveAdminE2ETarget } from './admin-e2e-target.mjs'

const isolatedEnv = {
  ADMIN_CONSOLE_E2E_ISOLATED: '1',
  ADMIN_CONSOLE_E2E_EXTERNAL_BACKEND: '1',
  ADMIN_CONSOLE_E2E_API_BASE_URL: 'http://127.0.0.1:3119/api',
  ADMIN_CONSOLE_E2E_BACKEND_PORT: '3119',
  TEST_DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_test_run_abc123',
  ISOLATED_TEST_TOKEN: 'isolated-token'
}

test('accepts only a runner-provided temporary database target', () => {
  const target = resolveAdminE2ETarget(isolatedEnv)

  assert.equal(target.apiBaseUrl, 'http://127.0.0.1:3119/api')
  assert.equal(target.backendPort, 3119)
})

test('rejects direct E2E execution without the isolated runner marker', () => {
  assert.throws(() => resolveAdminE2ETarget({}), /isolated runner/)
})

test('rejects an E2E target that was not started and identity-checked by the runner', () => {
  assert.throws(() => resolveAdminE2ETarget({
    ...isolatedEnv,
    ADMIN_CONSOLE_E2E_EXTERNAL_BACKEND: undefined
  }), /identity-checked backend/)
})

test('rejects the development backend even when the runner marker is present', () => {
  for (const port of ['3001', '3201', '39217']) {
    assert.throws(() => resolveAdminE2ETarget({
      ...isolatedEnv,
      ADMIN_CONSOLE_E2E_API_BASE_URL: `http://127.0.0.1:${port}/api`,
      ADMIN_CONSOLE_E2E_BACKEND_PORT: port
    }), /development backend/)
  }
})

test('rejects a preserved or non-run test database', () => {
  assert.throws(() => resolveAdminE2ETarget({
    ...isolatedEnv,
    TEST_DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_test'
  }), /temporary database/)
})
