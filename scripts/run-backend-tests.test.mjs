import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  buildBackendTestCommandPlan,
  buildBackendTestEnvironment,
  deriveTestDatabaseUrl,
  ensureTestDatabaseExists
} from './run-backend-tests.mjs'

test('derives an isolated test database from the development database URL', () => {
  assert.equal(
    deriveTestDatabaseUrl('postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public'),
    'postgresql://daodao:secret@127.0.0.1:5432/daodao_test?schema=public'
  )
})

test('derives only from localhost and IPv6 loopback development databases', () => {
  assert.equal(
    deriveTestDatabaseUrl('postgresql://daodao:secret@localhost:5432/custom_development?schema=public'),
    'postgresql://daodao:secret@localhost:5432/custom_test?schema=public'
  )
  assert.equal(
    deriveTestDatabaseUrl('postgresql://daodao:secret@[::1]:5432/custom_dev?schema=public'),
    'postgresql://daodao:secret@[::1]:5432/custom_test?schema=public'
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
  assert.match(result.DATABASE_URL, /\/daodao_test\?schema=public$/)
})

test('prefers an explicitly supplied isolated TEST_DATABASE_URL', () => {
  const result = buildBackendTestEnvironment({
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public',
    TEST_DATABASE_URL: 'postgresql://ci:secret@database.ci.internal:5432/ci_test?schema=public'
  })

  assert.equal(
    result.DATABASE_URL,
    'postgresql://ci:secret@database.ci.internal:5432/ci_test?schema=public'
  )
})

test('rejects an explicitly supplied non-test TEST_DATABASE_URL', () => {
  assert.throws(
    () => buildBackendTestEnvironment({
      DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_dev?schema=public',
      TEST_DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/production?schema=public'
    }),
    /\*_test database/
  )
})

test('creates only the missing isolated database through the postgres catalog', async () => {
  const constructorOptions = []
  const queryRawUnsafe = async () => []
  const executeRawUnsafeCalls = []
  let disconnected = false

  class FakePrismaClient {
    constructor(options) {
      constructorOptions.push(options)
    }

    $queryRawUnsafe(...args) {
      return queryRawUnsafe(...args)
    }

    async $executeRawUnsafe(...args) {
      executeRawUnsafeCalls.push(args)
      return 1
    }

    async $disconnect() {
      disconnected = true
    }
  }

  await ensureTestDatabaseExists({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_test?schema=public',
    ALLOW_TEST_DATA_MUTATION: 'true'
  }, FakePrismaClient)

  assert.match(constructorOptions[0].datasources.db.url, /\/postgres\?schema=public$/)
  assert.deepEqual(executeRawUnsafeCalls, [['CREATE DATABASE "daodao_test"']])
  assert.equal(disconnected, true)
})

test('does not recreate an isolated database that already exists', async () => {
  let executeCount = 0

  class FakePrismaClient {
    async $queryRawUnsafe() {
      return [{ exists: 1 }]
    }

    async $executeRawUnsafe() {
      executeCount += 1
    }

    async $disconnect() {}
  }

  await ensureTestDatabaseExists({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://daodao:secret@127.0.0.1:5432/daodao_test?schema=public',
    ALLOW_TEST_DATA_MUTATION: 'true'
  }, FakePrismaClient)

  assert.equal(executeCount, 0)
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
    assert.match(step.env.DATABASE_URL, /\/daodao_test\?schema=public$/)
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
  const testDatabaseForwardIndex = source.indexOf('process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL')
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
  assert.match(output, /test data mutation requires a \*_test database/)
  assert.notEqual(result.status, 0, 'direct Vitest must fail before loading test hooks')
})

for (const envExample of ['../.env.example', '../backend/.env.example']) {
  test(`${envExample} documents a test database without enabling mutation by default`, () => {
    const source = readFileSync(new URL(envExample, import.meta.url), 'utf8')

    assert.match(source, /^TEST_DATABASE_URL=.*\/_?[^\s/]*_test\?schema=public$/m)
    assert.match(source, /^ALLOW_TEST_DATA_MUTATION=false$/m)
    assert.doesNotMatch(source, /^ALLOW_TEST_DATA_MUTATION=true$/m)
  })
}
