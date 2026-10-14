import test from 'node:test'
import assert from 'node:assert/strict'

import {
  assertSafeIsolatedDatabaseName,
  createIsolatedDatabaseName,
  createCleanupGuard,
  ensureTemporaryDatabase,
  dropTemporaryDatabase,
  assertCooperationScriptTarget,
  verifyCooperationBackendIdentity
} from './isolated-http-test.lib.mjs'

test('cooperation scripts reject preserved databases and missing run token', () => {
  const url = 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123'
  assert.throws(() => assertCooperationScriptTarget(url.replace('daodao_test_run_run-abc123', 'daodao_test'), 'token'), /temporary/)
  assert.throws(() => assertCooperationScriptTarget(url, ''), /token/)
  assert.equal(assertCooperationScriptTarget(url, 'token'), 'daodao_test_run_run-abc123')
})

test('cooperation scripts reject a backend connected to another database', async () => {
  const url = 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123'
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

  const databaseUrl = 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123'
  await ensureTemporaryDatabase(databaseUrl, FakePrismaClient)
  await dropTemporaryDatabase(databaseUrl, 'daodao_test_run_run-abc123', FakePrismaClient)

  assert.deepEqual(calls, [
    ['constructor', 'postgresql://tester:secret@127.0.0.1:5432/postgres'],
    ['query', 'SELECT 1 AS exists FROM pg_database WHERE datname = $1', 'daodao_test_run_run-abc123'],
    ['execute', 'CREATE DATABASE "daodao_test_run_run-abc123"'],
    ['disconnect'],
    ['constructor', 'postgresql://tester:secret@127.0.0.1:5432/postgres'],
    ['execute', 'DROP DATABASE "daodao_test_run_run-abc123"'],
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
    ensureTemporaryDatabase('postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123', FakePrismaClient),
    /already exists/
  )
  assert.deepEqual(calls, [])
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
  const databaseUrl = `postgresql://tester:secret@127.0.0.1:5432/${databaseName}`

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
  const databaseUrl = `postgresql://tester:secret@127.0.0.1:5432/${databaseName}`

  await assert.rejects(
    withTemporaryDatabase(databaseUrl, databaseName, FakePrismaClient, async () => { throw new Error('test body failed') }),
    /test body failed/
  )
  assert.deepEqual(calls, [
    `CREATE DATABASE "${databaseName}"`,
    `DROP DATABASE "${databaseName}"`
  ])
})
