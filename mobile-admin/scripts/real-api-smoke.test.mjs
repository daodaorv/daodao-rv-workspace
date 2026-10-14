import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const scriptPath = fileURLToPath(new URL('./real-api-smoke.mjs', import.meta.url))
const projectRoot = path.dirname(path.dirname(scriptPath))

function runSmoke(overrides = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: projectRoot,
      env: {
        ...process.env,
        MOBILE_ADMIN_REQUIRE_REAL_API: '0',
        MOBILE_ADMIN_TEST_BASE_URL: '',
        TEST_DATABASE_URL: '',
        ISOLATED_TEST_TOKEN: '',
        ...overrides
      },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('error', reject)
    child.once('exit', code => resolve({ code, stdout, stderr }))
  })
}

async function withBackend(handler, run) {
  const server = createServer(handler)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    return await run(`http://127.0.0.1:${server.address().port}/api`)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

test('normal mobile tests do not contact the development backend', async () => {
  const result = await runSmoke({ VITE_API_BASE_URL: 'http://127.0.0.1:3001/api' })
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /real-api-smoke-requires-isolated-runner/)
})

test('required mobile smoke rejects an identity mismatch from a ready backend', async () => {
  await withBackend((request, response) => {
    response.setHeader('content-type', 'application/json')
    if (request.url === '/ready') return response.end(JSON.stringify({ ready: true }))
    if (request.url === '/ready/identity') return response.end(JSON.stringify({ data: { databaseName: 'daodao_dev' } }))
    response.statusCode = 404
    response.end('{}')
  }, async baseUrl => {
    const result = await runSmoke({
      MOBILE_ADMIN_REQUIRE_REAL_API: '1',
      MOBILE_ADMIN_TEST_BASE_URL: baseUrl,
      VITE_API_BASE_URL: baseUrl,
      TEST_DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_test_run_smoke123',
      ISOLATED_TEST_TOKEN: 'isolated-test'
    })
    assert.notEqual(result.code, 0)
    assert.match(result.stderr, /database identity.*temporary database/i)
  })
})

test('required mobile smoke accepts the matching isolated backend identity', async () => {
  await withBackend((request, response) => {
    response.setHeader('content-type', 'application/json')
    if (request.url === '/ready') return response.end(JSON.stringify({ ready: true }))
    if (request.url === '/ready/identity' && request.headers['x-isolated-test-token'] === 'isolated-test') {
      return response.end(JSON.stringify({ data: { databaseName: 'daodao_test_run_smoke123' } }))
    }
    response.statusCode = 403
    response.end('{}')
  }, async baseUrl => {
    const result = await runSmoke({
      MOBILE_ADMIN_REQUIRE_REAL_API: '1',
      MOBILE_ADMIN_TEST_BASE_URL: baseUrl,
      VITE_API_BASE_URL: baseUrl,
      TEST_DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_test_run_smoke123',
      ISOLATED_TEST_TOKEN: 'isolated-test'
    })
    assert.equal(result.code, 0, result.stderr)
    assert.match(result.stdout, /daodao_test_run_smoke123/)
  })
})
