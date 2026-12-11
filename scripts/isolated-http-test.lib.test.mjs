import test from 'node:test'
import assert from 'node:assert/strict'

import {
  assertSafeIsolatedDatabaseName,
  createIsolatedDatabaseName,
  createCleanupGuard,
  ensureTemporaryDatabase,
  dropTemporaryDatabase,
  assertCooperationScriptTarget,
  cooperationTestBackendOrigin,
  verifyCooperationBackendIdentity
} from './isolated-http-test.lib.mjs'

test('checks the selected loopback port before trusting the backend', async () => {
  for (const port of ['3001','3201','39217','0','65536','5180/path']) assert.throws(() => cooperationTestBackendOrigin(port))
  const name = 'daodao_test_run_run-abc123'
  await verifyCooperationBackendIdentity(`mysql://localhost/${name}`, 'token', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:41567/ready/identity')
    assert.equal(options.redirect, 'error')
    return { ok: true, json: async () => ({data:{databaseName:name}}) }
  }, '41567')
})

test('cooperation scripts reject preserved databases and missing run token', () => {
  const url = 'mysql://tester:secret@127.0.0.1:3306/daodao_test_run_run-abc123'
  assert.throws(() => assertCooperationScriptTarget(url.replace('daodao_test_run_run-abc123', 'daodao_test'), 'token'), /temporary/)
  assert.throws(() => assertCooperationScriptTarget(url, ''), /token/)
  assert.equal(assertCooperationScriptTarget(url, 'token'), 'daodao_test_run_run-abc123')
})

test('cooperation scripts reject a backend connected to another database', async () => {
  const url = 'mysql://tester:secret@127.0.0.1:3306/daodao_test_run_run-abc123'
  await assert.rejects(
    verifyCooperationBackendIdentity(url, 'token', async () => ({ ok: true, json: async () => ({ data: { databaseName: 'daodao_dev' } }) })),
    /identity/
  )
})

test('creates a temporary database name in the isolated namespace', () => {
  const name = createIsolatedDatabaseName('run-abc123')

  assert.equal(name, 'daodao_test_run_run-abc123')
  assert.doesNotThrow(() => assertSafeIsolatedDatabaseName(name))
})

test('rejects development and preserved test databases as cleanup targets', () => {
  assert.throws(() => assertSafeIsolatedDatabaseName('daodao_dev'), /isolated database name/)
  assert.throws(() => assertSafeIsolatedDatabaseName('daodao_test'), /isolated database name/)
  assert.doesNotThrow(() => assertSafeIsolatedDatabaseName('daodao_test_run_other'))
})

test('cleanup guard only permits the exact name registered for this run', () => {
  const guard = createCleanupGuard('daodao_test_run_run-abc123')

  assert.doesNotThrow(() => guard.assert('daodao_test_run_run-abc123'))
  assert.throws(() => guard.assert('daodao_test_run_other'), /registered run/)
  assert.throws(() => guard.assert('daodao_test'), /registered run/)
})

test('creates and drops only the registered temporary database through the admin client', async () => {
  const calls = []
  class FakePrismaClient {
    constructor(options) { calls.push(['constructor', options.datasources.db.url]) }
    async $queryRawUnsafe(...args) { calls.push(['query', ...args]); return [] }
    async $executeRawUnsafe(...args) { calls.push(['execute', ...args]) }
    async $disconnect() { calls.push(['disconnect']) }
  }

  const databaseUrl = 'mysql://tester:secret@127.0.0.1:3306/daodao_test_run_run-abc123'
  await ensureTemporaryDatabase(databaseUrl, FakePrismaClient)
  await dropTemporaryDatabase(databaseUrl, 'daodao_test_run_run-abc123', FakePrismaClient)

  assert.deepEqual(calls, [
    ['constructor', 'mysql://tester:secret@127.0.0.1:3306/information_schema'],
    ['query', 'SELECT 1 AS found FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', 'daodao_test_run_run-abc123'],
    ['execute', 'CREATE DATABASE `daodao_test_run_run-abc123` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'],
    ['disconnect'],
    ['constructor', 'mysql://tester:secret@127.0.0.1:3306/information_schema'],
    ['execute', 'DROP DATABASE `daodao_test_run_run-abc123`'],
    ['query', 'SELECT 1 AS found FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', 'daodao_test_run_run-abc123'],
    ['disconnect']
  ])
})

test('rejects an existing run database instead of reusing it', async () => {
  const calls = []
  class FakePrismaClient {
    async $queryRawUnsafe() { return [{ exists: 1 }] }
    async $executeRawUnsafe(statement) { calls.push(statement) }
    async $disconnect() {}
  }

  await assert.rejects(
    ensureTemporaryDatabase('mysql://tester:secret@127.0.0.1:3306/daodao_test_run_run-abc123', FakePrismaClient),
    /already exists/
  )
  assert.deepEqual(calls, [])
})

test('rejects non-MySQL and remote administration before constructing a client', async () => {
  class ForbiddenClient { constructor() { throw new Error('must not connect') } }
  for (const url of [
    'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123',
    'mysql://tester:secret@remote.example:3306/daodao_test_run_run-abc123'
  ]) {
    await assert.rejects(ensureTemporaryDatabase(url, ForbiddenClient), /local MySQL/)
  }
})

test('fails closed when cleanup cannot verify that the exact run database is gone', async () => {
  class FakePrismaClient {
    async $executeRawUnsafe() {}
    async $queryRawUnsafe() { return [{ found: 1 }] }
    async $disconnect() {}
  }
  await assert.rejects(dropTemporaryDatabase(
    'mysql://tester:secret@127.0.0.1:3306/daodao_test_run_run-abc123',
    'daodao_test_run_run-abc123', FakePrismaClient
  ), /cleanup could not be verified/)
})

test('rejects database names exceeding the MySQL 64 character limit', () => {
  assert.throws(() => createIsolatedDatabaseName('a'.repeat(49)), /isolated database name/)
  assert.equal(createIsolatedDatabaseName('a'.repeat(48)).length, 64)
})

test('does not drop a run database when this invocation did not create it', async () => {
  const { withTemporaryDatabase } = await import('./isolated-http-test.lib.mjs')
  const calls = []
  class FakePrismaClient {
    async $queryRawUnsafe() { return [{ exists: 1 }] }
    async $executeRawUnsafe(statement) { calls.push(statement) }
    async $disconnect() {}
  }
  const databaseName = 'daodao_test_run_run-abc123'
  const databaseUrl = `mysql://tester:secret@127.0.0.1:3306/${databaseName}`

  await assert.rejects(
    withTemporaryDatabase(databaseUrl, databaseName, FakePrismaClient, async () => { throw new Error('must not run') }),
    /already exists/
  )
  assert.deepEqual(calls, [])
})

test('drops the owned run database when the test body fails', async () => {
  const { withTemporaryDatabase } = await import('./isolated-http-test.lib.mjs')
  const calls = []
  class FakePrismaClient {
    async $queryRawUnsafe() { return [] }
    async $executeRawUnsafe(statement) { calls.push(statement) }
    async $disconnect() {}
  }
  const databaseName = 'daodao_test_run_run-abc123'
  const databaseUrl = `mysql://tester:secret@127.0.0.1:3306/${databaseName}`

  await assert.rejects(
    withTemporaryDatabase(databaseUrl, databaseName, FakePrismaClient, async () => { throw new Error('test body failed') }),
    /test body failed/
  )
  assert.deepEqual(calls, [
    'CREATE DATABASE `' + databaseName + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    'DROP DATABASE `' + databaseName + '`'
  ])
})
