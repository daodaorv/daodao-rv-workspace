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
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev'
  }, 'run-abc123')

  assert.equal(result.databaseName, 'daodao_test_run_run-abc123')
  assert.match(result.env.DATABASE_URL, /\/daodao_test_run_run-abc123$/)
  assert.equal(result.env.NODE_ENV, 'test')
  assert.equal(result.env.ALLOW_TEST_DATA_MUTATION, 'true')
  assert.match(result.env.ISOLATED_TEST_TOKEN, /^isolated-/)
})

test('rejects a non-local source URL for temporary test databases', () => {
  assert.throws(
    () => buildTemporaryBackendTestEnvironment({
      DATABASE_URL: 'mysql://user:secret@db.example.internal:3306/daodao_dev'
    }, 'run-abc123'),
    /local development database/
  )
})

test('derives a uniquely named temporary test database from the development database URL', () => {
  assert.equal(
    deriveTestDatabaseUrl('mysql://daodao:secret@127.0.0.1:3306/daodao_dev', 'run-abc123'),
    'mysql://daodao:secret@127.0.0.1:3306/daodao_test_run_run-abc123'
  )
})

test('derives only from localhost and IPv6 loopback development databases', () => {
  assert.equal(
    deriveTestDatabaseUrl('mysql://daodao:secret@localhost:3306/custom_development', 'run-abc123'),
    'mysql://daodao:secret@localhost:3306/daodao_test_run_run-abc123'
  )
  assert.equal(
    deriveTestDatabaseUrl('mysql://daodao:secret@[::1]:3306/custom_dev', 'run-abc123'),
    'mysql://daodao:secret@[::1]:3306/daodao_test_run_run-abc123'
  )
})

test('rejects deriving from a remote development database without leaking its URL', () => {
  assert.throws(
    () => buildBackendTestEnvironment({
      DATABASE_URL: 'mysql://prod_user:remote_secret@db.example.internal:3306/daodao_dev'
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
        DATABASE_URL: `mysql://daodao:secret@127.0.0.1:3306/${databaseName}`
      }),
      /TEST_DATABASE_URL/
    )
  })
}

test('rejects a test-named DATABASE_URL unless it is supplied as TEST_DATABASE_URL', () => {
  assert.throws(
    () => buildBackendTestEnvironment({
      DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/custom_test'
    }),
    /TEST_DATABASE_URL/
  )
})

test('builds the guarded backend test environment without mutating its input', () => {
  const input = {
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev',
    JWT_SECRET: 'test-secret'
  }

  const result = buildBackendTestEnvironment(input)

  assert.deepEqual(input, {
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev',
    JWT_SECRET: 'test-secret'
  })
  assert.equal(result.NODE_ENV, 'test')
  assert.equal(result.ALLOW_TEST_DATA_MUTATION, 'true')
  assert.match(result.DATABASE_URL, /\/daodao_test_run_[a-z0-9-]+$/)
})

test('prefers an explicitly supplied isolated TEST_DATABASE_URL', () => {
  const result = buildBackendTestEnvironment({
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev',
    TEST_DATABASE_URL: 'mysql://ci:secret@database.ci.internal:3306/ci_test_run_run-abc123'
  })

  assert.equal(
    result.DATABASE_URL,
    'mysql://ci:secret@database.ci.internal:3306/ci_test_run_run-abc123'
  )
})

test('rejects an explicitly supplied non-test TEST_DATABASE_URL', () => {
  assert.throws(
    () => buildBackendTestEnvironment({
      DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev',
      TEST_DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/production'
    }),
    /\*_test_run_\* database/
  )
})

test('plans migrate, guarded seed, and vitest in that order', () => {
  const env = buildBackendTestEnvironment({
    DATABASE_URL: 'mysql://daodao:secret@127.0.0.1:3306/daodao_dev'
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
    assert.match(step.env.DATABASE_URL, /\/daodao_test_run_[a-z0-9-]+$/)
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
  const mismatchCheckIndex = source.indexOf('testDatabaseUrl !== process.env.DATABASE_URL?.trim()')
  const guardIndex = source.indexOf('assertTestDataMutationAllowed()')

  assert.ok(mismatchCheckIndex >= 0, 'direct Vitest must reject a conflicting test database environment')
  assert.ok(guardIndex > mismatchCheckIndex, 'direct Vitest must check the guard after checking the database URL')
  assert.doesNotMatch(source, /DATABASE_URL\s*=\s*['"][^'"]*\/daodao_test(?:\?|['"])/, 'direct Vitest must not carry a deleted database default')
})

test('temporary test environment binds both database variables and strips provider configuration', () => {
  const { env } = buildTemporaryBackendTestEnvironment({
    DATABASE_URL: 'mysql://test@127.0.0.1:3306/example_dev',
    TEST_DATABASE_URL: 'mysql://test@database.invalid:3306/daodao_test_run_another',
    WECHAT_MINIPROGRAM_APP_SECRET: 'fixture',
    JUMEI_HOLIDAY_APPCODE: 'fixture',
    NODE_OPTIONS: '--require fixture.cjs'
  }, 'run-env123')

  assert.equal(env.TEST_DATABASE_URL, env.DATABASE_URL)
  assert.match(env.DATABASE_URL, /\/daodao_test_run_run-env123$/)
  for (const key of ['WECHAT_MINIPROGRAM_APP_SECRET', 'JUMEI_HOLIDAY_APPCODE', 'NODE_OPTIONS']) {
    assert.equal(env[key], undefined)
  }
})

test('pins safe values for keys Prisma could reload from repository dotenv files', () => {
  const { env } = buildTemporaryBackendTestEnvironment({
    DATABASE_URL: 'mysql://test@127.0.0.1:3306/example_dev',
    PORT: '3301',
    OSS_MEDIA_BASE_URL: 'https://provider.invalid',
    JUMEI_HOLIDAY_APPCODE: 'fixture'
  }, 'run-env456', ['PORT', 'OSS_MEDIA_BASE_URL', 'JUMEI_HOLIDAY_APPCODE'])

  assert.equal(env.PORT, '39217')
  assert.equal(new URL(env.OSS_MEDIA_BASE_URL).hostname, '127.0.0.1')
  assert.equal(env.JUMEI_HOLIDAY_APPCODE, '')
})

test('direct Vitest from the repository root rejects a development database before test hooks', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const vitestCli = fileURLToPath(new URL('../backend/node_modules/vitest/vitest.mjs', import.meta.url))
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: 'mysql://daodao:daodao_dev_password@127.0.0.1:3306/daodao_dev',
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
