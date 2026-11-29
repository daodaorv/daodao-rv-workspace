import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'

import {
  assertIsolatedHttpTarget,
  buildAdminE2EEnvironment,
  buildIsolatedHttpEnvironment,
  chooseIsolatedBackendPort,
  selectIsolatedHttpSuites,
  stopChild
} from './run-isolated-http-tests.mjs'

test('builds one API target and forwards the temporary database identity token', () => {
  const result = buildIsolatedHttpEnvironment({
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev'
  }, 'run-abc123', 3119)

  assert.equal(result.databaseName, 'daodao_test_run_run-abc123')
  assert.equal(result.apiBaseUrl, 'http://127.0.0.1:3119/api')
  assert.match(result.env.DATABASE_URL, /daodao_test_run_run-abc123$/)
  assert.match(result.env.ISOLATED_TEST_TOKEN, /^isolated-/)
  assert.equal(result.env.MINIPROGRAM_REQUIRE_REAL_API, '1')
  assert.equal(result.env.MOBILE_ADMIN_REQUIRE_REAL_API, '1')
  assert.equal(result.env.COOPERATION_MANAGEMENT_ENABLED, 'true')
  assert.equal(result.env.COMMISSION_MANAGEMENT_ENABLED, 'true')
})

test('isolated OSS settings replace inherited credentials and target only the local test server', () => {
  const result = buildIsolatedHttpEnvironment({
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev',
    OSS_ENDPOINT: 'https://real-oss.example',
    OSS_ACCESS_KEY_ID: 'real-id',
    OSS_ACCESS_KEY_SECRET: 'real-secret',
    OSS_MEDIA_BASE_URL: 'https://media.example'
  }, 'run-oss123', 3119, 9123)

  assert.equal(result.env.OSS_ENDPOINT, 'http://127.0.0.1:9123')
  assert.equal(result.env.OSS_REGION, 'us-east-1')
  assert.equal(result.env.OSS_BUCKET, 'daodao-ci-media-run-oss123')
  assert.equal(result.env.OSS_ACCESS_KEY_ID, 'ci')
  assert.equal(result.env.OSS_ACCESS_KEY_SECRET, 'ci_ephemeral_only')
  assert.equal(result.env.OSS_MEDIA_BASE_URL, 'http://127.0.0.1:9123/daodao-ci-media-run-oss123')
})

test('starts the OSS substitute on loopback and stops it after serving an object', async () => {
  const runner = await import('./run-isolated-http-tests.mjs')
  assert.equal(typeof runner.findAvailableLoopbackPort, 'function')
  assert.equal(typeof runner.startIsolatedOssServer, 'function')
  const port = await runner.findAvailableLoopbackPort()
  const child = await runner.startIsolatedOssServer(process.cwd(), port, 'daodao-ci-media-run-lifecycle')
  const origin = `http://127.0.0.1:${port}`
  try {
    const put = await fetch(`${origin}/daodao-ci-media-run-lifecycle/probe.txt`, { method: 'PUT', body: 'probe' })
    assert.equal(put.status, 200)
    const get = await fetch(`${origin}/daodao-ci-media-run-lifecycle/probe.txt`)
    assert.equal(await get.text(), 'probe')
    const require = createRequire(import.meta.url)
    const OSS = require('../backend/node_modules/ali-oss')
    const client = new OSS({ endpoint: origin, region: 'us-east-1', bucket: 'daodao-ci-media-run-lifecycle', accessKeyId: 'ci', accessKeySecret: 'ci_ephemeral_only', secure: false })
    const listed = await client.list({ prefix: '', 'max-keys': 100 }, {})
    assert.deepEqual(listed.objects.map(object => object.name), ['probe.txt'])
  } finally {
    await stopChild(child)
  }
  await assert.rejects(fetch(`${origin}/health`))
})

test('rejects the development HTTP target and malformed API targets', () => {
  assert.throws(() => assertIsolatedHttpTarget('http://127.0.0.1:3001/api'), /isolated HTTP target/)
  assert.throws(() => assertIsolatedHttpTarget('http://127.0.0.1:3201/api'), /isolated HTTP target/)
  assert.throws(() => assertIsolatedHttpTarget('http://127.0.0.1:39217/api'), /isolated HTTP target/)
  assert.throws(() => assertIsolatedHttpTarget('http://127.0.0.1:4217/api', '4217'), /isolated HTTP target/)
  assert.throws(() => assertIsolatedHttpTarget('https://remote.example:3119/api'), /isolated HTTP target/)
  assert.throws(() => assertIsolatedHttpTarget('http://127.0.0.1:3119'), /must end with \/api/)
  assert.doesNotThrow(() => assertIsolatedHttpTarget('http://127.0.0.1:3119/api'))
})

test('passes one isolated backend identity to the PC E2E runner', () => {
  const isolated = buildIsolatedHttpEnvironment({
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev',
    ADMIN_CONSOLE_E2E_FRONTEND_PORT: '5187'
  }, 'run-pc123', 3119)

  const env = buildAdminE2EEnvironment(isolated)

  assert.equal(env.ADMIN_CONSOLE_E2E_ISOLATED, '1')
  assert.equal(env.ADMIN_CONSOLE_E2E_EXTERNAL_BACKEND, '1')
  assert.equal(env.ADMIN_CONSOLE_E2E_API_BASE_URL, 'http://127.0.0.1:3119/api')
  assert.equal(env.ADMIN_CONSOLE_E2E_BACKEND_PORT, '3119')
  assert.equal(env.ADMIN_CONSOLE_E2E_FRONTEND_PORT, '5187')
  assert.equal(isolated.env.CORS_ALLOWED_ORIGINS, `http://127.0.0.1:${env.ADMIN_CONSOLE_E2E_FRONTEND_PORT}`)
  assert.equal(env.VITE_COOPERATION_MANAGEMENT_ENABLED, 'true')
  assert.equal(env.VITE_COMMISSION_MANAGEMENT_ENABLED, 'true')
  assert.match(env.TEST_DATABASE_URL, /daodao_test_run_run-pc123$/)
})

test('isolated HTTP runner forwards a nonreserved loopback backend port across clients', () => {
  const isolated = buildIsolatedHttpEnvironment({
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev'
  }, 'run-dynamic123', 43127)
  const pc = buildAdminE2EEnvironment(isolated)
  assert.equal(isolated.env.PORT, '43127')
  assert.equal(isolated.env.MINIPROGRAM_TEST_BASE_URL, 'http://127.0.0.1:43127/api')
  assert.equal(pc.ADMIN_CONSOLE_E2E_API_BASE_URL, 'http://127.0.0.1:43127/api')
  assert.equal(pc.ADMIN_CONSOLE_E2E_BACKEND_PORT, '43127')
})

test('runner chooses a bindable nondevelopment port instead of the reserved 3119 default', async () => {
  const port = await chooseIsolatedBackendPort()
  assert.ok(Number.isInteger(port) && port > 0)
  assert.notEqual(port, 3001)
  assert.notEqual(port, 3119)
})

test('selects only explicitly named suites while keeping both as default', () => {
  assert.deepEqual(selectIsolatedHttpSuites(undefined), { pc: true, mini: true, mobile: true })
  assert.deepEqual(selectIsolatedHttpSuites('mini'), { pc: false, mini: true, mobile: false })
  assert.deepEqual(selectIsolatedHttpSuites('pc'), { pc: true, mini: false, mobile: false })
  assert.deepEqual(selectIsolatedHttpSuites('mobile'), { pc: false, mini: false, mobile: true })
  assert.throws(() => selectIsolatedHttpSuites(''), /suite selection/)
  assert.throws(() => selectIsolatedHttpSuites('other'), /suite selection/)
})

test('waits for the backend child process to emit exit before resolving cleanup', async () => {
  const child = new EventEmitter()
  child.exitCode = null
  child.signalCode = null
  child.kill = () => queueMicrotask(() => child.emit('exit', null, 'SIGTERM'))

  await assert.doesNotReject(() => stopChild(child, 100))
})
