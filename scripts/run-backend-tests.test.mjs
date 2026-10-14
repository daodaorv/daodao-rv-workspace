import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  buildBackendTestCommandPlan,
  buildBackendTestEnvironment,
  buildTemporaryBackendTestEnvironment,
  deriveTestDatabaseUrl
} from './run-backend-tests.mjs'

test('builds a fresh isolated database URL without reusing the preserved test database', () => {
  const result = buildTemporaryBackendTestEnvironment({
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public'
  }, 'run-abc123')

  assert.equal(result.databaseName, 'daodao_test_run_run-abc123')
  assert.match(result.env.DATABASE_URL, /\/daodao_test_run_run-abc123\?schema=public$/)
  assert.equal(result.env.NODE_ENV, 'test')
  assert.equal(result.env.ALLOW_TEST_DATA_MUTATION, 'true')
  assert.match(result.env.ISOLATED_TEST_TOKEN, /^isolated-/)
})

test('rejects a non-local source URL for temporary test databases', () => {
  assert.throws(
    () => buildTemporaryBackendTestEnvironment({
      DATABASE_URL: 'postgresql://user:secret@db.example.internal:5432/daodao_dev'
    }, 'run-abc123'),
    /local development database/
  )
})

test('derives a uniquely named temporary test database from the development database URL', () => {
  assert.equal(
    deriveTestDatabaseUrl('postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public', 'run-abc123'),
    'postgresql://daodao:secret@127.0.0.1:5432/daodao_test_run_run-abc123?schema=public'
  )
})

test('derives only from localhost and IPv6 loopback development databases', () => {
  assert.equal(
    deriveTestDatabaseUrl('postgresql://daodao:secret@localhost:5432/custom_development?schema=public', 'run-abc123'),
    'postgresql://daodao:secret@localhost:5432/custom_test_run_run-abc123?schema=public'
  )
  assert.equal(
    deriveTestDatabaseUrl('postgresql://daodao:secret@[::1]:5432/custom_dev?schema=public', 'run-abc123'),
    'postgresql://daodao:secret@[::1]:5432/custom_test_run_run-abc123?schema=public'
  )
})

test('rejects deriving from a remote development database without leaking its URL', () => {
  assert.throws(
    () => buildBackendTestEnvironment({
      DATABASE_URL: 'postgresql://prod_user:remote_secret@db.example.internal:5432/daodao_dev?schema=public'
    }),
    (error) => {
      assert.match(error.message, /TEST_DATABASE_URL/)
      assert.doesNotMatch(error.message, /remote_secret|db\.example\.internal/)
      return true
    }
  )
})

for (const databaseName of ['production', 'analytics']) {
  test(`rejects deriving from a local non-development database named ${databaseName}`, () => {
    assert.throws(
      () => buildBackendTestEnvironment({
        DATABASE_URL: `postgresql://daodao:secret@127.0.0.1:5432/${databaseName}?schema=public`
      }),
      /TEST_DATABASE_URL/
    )
  })
}

test('rejects a test-named DATABASE_URL unless it is supplied as TEST_DATABASE_URL', () => {
  assert.throws(
    () => buildBackendTestEnvironment({
      DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/custom_test?schema=public'
    }),
    /TEST_DATABASE_URL/
  )
})

test('builds the guarded backend test environment without mutating its input', () => {
  const input = {
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public',
    JWT_SECRET: 'test-secret'
  }

  const result = buildBackendTestEnvironment(input)

  assert.deepEqual(input, {
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public',
    JWT_SECRET: 'test-secret'
  })
  assert.equal(result.NODE_ENV, 'test')
  assert.equal(result.ALLOW_TEST_DATA_MUTATION, 'true')
  assert.match(result.DATABASE_URL, /\/daodao_test_run_[a-z0-9-]+\?schema=public$/)
})

test('prefers an explicitly supplied isolated TEST_DATABASE_URL', () => {
  const result = buildBackendTestEnvironment({
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public',
    TEST_DATABASE_URL: 'postgresql://ci:secret@database.ci.internal:5432/ci_test_run_run-abc123?schema=public'
  })

  assert.equal(
    result.DATABASE_URL,
    'postgresql://ci:secret@database.ci.internal:5432/ci_test_run_run-abc123?schema=public'
  )
})

test('rejects an explicitly supplied non-test TEST_DATABASE_URL', () => {
  assert.throws(
    () => buildBackendTestEnvironment({
      DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public',
      TEST_DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/production?schema=public'
    }),
    /\*_test_run_\* database/
  )
})

test('plans migrate, guarded seed, and vitest in that order', () => {
  const env = buildBackendTestEnvironment({
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public'
  })
  const plan = buildBackendTestCommandPlan({
    root: '/workspace',
    env,
    testArgs: ['tests/orders.contract.test.ts', '-t', 'physical deletion']
  })

  assert.deepEqual(plan.map((step) => step.label), ['migrate test database', 'seed test database', 'run backend tests'])
  assert.deepEqual(plan[0].args.slice(-2), ['--schema', 'prisma/schema.prisma'])
  assert.match(plan[1].args[0], /tsx[\\/]dist[\\/]cli\.mjs$/)
  assert.deepEqual(plan[2].args.slice(-7), [
    'run',
    '--no-file-parallelism',
    '--exclude',
    '**/._*',
    'tests/orders.contract.test.ts',
    '-t',
    'physical deletion'
  ])
  for (const step of plan) {
    assert.match(step.env.DATABASE_URL, /\/daodao_test_run_[a-z0-9-]+\?schema=public$/)
    assert.equal(step.env.ALLOW_TEST_DATA_MUTATION, 'true')
  }
})

test('backend package scripts route tests through the guarded runner', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../backend/package.json', import.meta.url), 'utf8'))

  assert.equal(packageJson.scripts.pretest, undefined)
  assert.equal(packageJson.scripts['pretest:contract'], undefined)
  assert.equal(packageJson.scripts.test, 'node ../scripts/run-backend-tests.mjs')
  assert.match(packageJson.scripts['test:contract'], /^node \.\.\/scripts\/run-backend-tests\.mjs /)
})

test('direct Vitest setup fails closed on database mutation safety', () => {
  const source = readFileSync(new URL('../backend/tests/setup.ts', import.meta.url), 'utf8')
  const testDatabaseForwardIndex = source.indexOf('process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL')
  const guardIndex = source.indexOf('assertTestDataMutationAllowed()')

  assert.ok(testDatabaseForwardIndex >= 0, 'direct Vitest must require an explicit test database environment')
  assert.ok(guardIndex > testDatabaseForwardIndex, 'direct Vitest must check the guard after forwarding the explicit test database')
  assert.equal(source.includes('daodao_test?schema=public'), false, 'direct Vitest must not carry a deleted database default')
})

test('direct Vitest from the repository root rejects a development database before test hooks', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const vitestCli = fileURLToPath(new URL('../backend/node_modules/vitest/vitest.mjs', import.meta.url))
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://daodao:daodao_dev_password@127.0.0.1:5432/daodao_dev?schema=public',
    ALLOW_TEST_DATA_MUTATION: 'true'
  }
  delete env.TEST_DATABASE_URL

  const result = spawnSync(process.execPath, [
    vitestCli,
    'run',
    'backend/tests/order-immutability.contract.test.ts',
    '-t',
    '__DIRECT_VITEST_GUARD_PROBE_DO_NOT_MATCH__'
  ], {
    cwd: root,
    env,
    encoding: 'utf8',
    timeout: 30_000
  })
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`

  assert.equal(result.signal, null, `direct Vitest guard probe timed out:\n${output}`)
  assert.match(output, /test data mutation requires a uniquely named \*_test_run_\* database/)
  assert.notEqual(result.status, 0, 'direct Vitest must fail before loading test hooks')
})

for (const envExample of ['../.env.example', '../backend/.env.example']) {
  test(`${envExample} does not resurrect the deleted fixed test database`, () => {
    const source = readFileSync(new URL(envExample, import.meta.url), 'utf8')

    assert.doesNotMatch(source, /^TEST_DATABASE_URL=.*\/daodao_test(?:\?|\s|$)/m)
    assert.match(source, /daodao_test_run_\*+/)
    assert.match(source, /^ALLOW_TEST_DATA_MUTATION=false$/m)
    assert.doesNotMatch(source, /^ALLOW_TEST_DATA_MUTATION=true$/m)
  })
}
