import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'

const databaseName = 'daodao_test_run_pcsmoke123'
const testDatabaseUrl = `mysql://tester:secret@127.0.0.1:3307/${databaseName}`
const isolatedToken = 'isolated-pcsmoke123'

async function withBackend(identity, run) {
  const requests = []
  const server = createServer((request, response) => {
    requests.push({ path: request.url, method: request.method, token: request.headers['x-isolated-test-token'] })
    response.setHeader('content-type', 'application/json')
    if (request.url === '/ready') return response.end(JSON.stringify({ code: 0, data: { status: 'ready' } }))
    if (request.url === '/ready/identity') {
      response.statusCode = identity.status ?? 200
      return response.end(JSON.stringify({ code: 0, data: identity.data }))
    }
    response.statusCode = 500
    response.end(JSON.stringify({ code: 500, message: 'stop after preflight', data: null }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    await run(`http://127.0.0.1:${server.address().port}/api`, requests)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

function smoke(baseUrl, overrides = {}) {
  const env = {
    ...process.env,
    VITE_API_BASE_URL: baseUrl,
    TEST_DATABASE_URL: testDatabaseUrl,
    DATABASE_URL: testDatabaseUrl,
    ISOLATED_TEST_TOKEN: isolatedToken,
    ADMIN_CONSOLE_REQUIRE_REAL_API: '1',
    ...overrides
  }
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/real-api-smoke.mjs'], {
      cwd: new URL('..', import.meta.url), env, stdio: ['ignore', 'pipe', 'pipe']
    })
    let output = ''
    child.stdout.on('data', chunk => { output += chunk })
    child.stderr.on('data', chunk => { output += chunk })
    child.once('error', reject)
    child.once('close', code => resolve({ code, output }))
  })
}

test('rejects missing run database and token before login or writing', async () => {
  await withBackend({ data: { databaseName } }, async (baseUrl, requests) => {
    for (const overrides of [{ TEST_DATABASE_URL: '' }, { ISOLATED_TEST_TOKEN: '' }]) {
      requests.length = 0
      const result = await smoke(baseUrl, overrides)
      assert.notEqual(result.code, 0, result.output)
      assert.deepEqual(requests, [])
    }
  })
})

test('rejects preserved database, mismatched local database and development backend before login', async () => {
  await withBackend({ data: { databaseName } }, async (baseUrl, requests) => {
    const cases = [
      { TEST_DATABASE_URL: testDatabaseUrl.replace(databaseName, 'daodao_dev') },
      { DATABASE_URL: testDatabaseUrl.replace(databaseName, 'daodao_dev') },
      { VITE_API_BASE_URL: 'http://127.0.0.1:3001/api' },
      { VITE_API_BASE_URL: 'http://127.0.0.1:3201/api' }
    ]
    for (const overrides of cases) {
      requests.length = 0
      const result = await smoke(baseUrl, overrides)
      assert.notEqual(result.code, 0, result.output)
      assert.deepEqual(requests, [])
    }
  })
})

test('rejects missing or mismatched backend identity before login or writing', async () => {
  for (const identity of [{ status: 404, data: null }, { data: { databaseName: 'daodao_dev' } }]) {
    await withBackend(identity, async (baseUrl, requests) => {
      const result = await smoke(baseUrl)
      assert.notEqual(result.code, 0, result.output)
      assert.deepEqual(requests.map(request => request.path), ['/ready', '/ready/identity'])
      assert.equal(requests[1].token, isolatedToken)
    })
  }
})

test('matching identity on a dynamic backend port permits login', async () => {
  await withBackend({ data: { databaseName } }, async (baseUrl, requests) => {
    const result = await smoke(baseUrl)
    assert.notEqual(result.code, 0, result.output)
    assert.deepEqual(requests.map(request => request.path), ['/ready', '/ready/identity', '/api/v1/auth/login'])
    assert.equal(requests[1].token, isolatedToken)
  })
})
