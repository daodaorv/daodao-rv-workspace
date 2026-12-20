import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '../backend/node_modules/@prisma/client/index.js'
import { withTemporaryDatabase } from './isolated-http-test.lib.mjs'
import { verifyMysqlMigrationDrift } from './mysql-migration-drift.mjs'
import { buildBackendTestCommandPlan, buildTemporaryBackendTestEnvironment, readBackendTestSourceEnvironment, runBackendTestStep } from './run-backend-tests.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const { sourceEnv, dotenvKeys } = readBackendTestSourceEnvironment(root)
const { databaseName, env } = buildTemporaryBackendTestEnvironment(sourceEnv, randomUUID().replaceAll('-', '').slice(0, 24), dotenvKeys)
const url = new URL(env.DATABASE_URL)
assert.equal(url.hostname, '127.0.0.1')
assert.equal(url.pathname, '/' + databaseName)
const [deploy] = buildBackendTestCommandPlan({ root, env })
const migration = '20261220000100_drop_account_address'
const mysql = (tool, args, input) => {
  const result = spawnSync(tool, ['--no-defaults', '--protocol=tcp', '--host=127.0.0.1', `--port=${url.port || 3306}`,
    `--user=${decodeURIComponent(url.username)}`, ...args], { env: { ...env, MYSQL_PWD: decodeURIComponent(url.password) }, input, windowsHide: true })
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stderr.toString())
  return result.stdout
}
await withTemporaryDatabase(env.DATABASE_URL, databaseName, PrismaClient, async () => {
  const client = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } })
  const dir = mkdtempSync(path.join(tmpdir(), 'address-rehearsal-'))
  try {
    const [identity] = await client.$queryRaw`SELECT DATABASE() AS db, VERSION() AS version`
    assert.equal(identity.db, databaseName)
    assert.match(identity.version, /^8\.4\./)
    const schema = path.join(dir, 'schema.prisma')
    cpSync(path.join(deploy.cwd, 'prisma/schema.prisma'), schema)
    cpSync(path.join(deploy.cwd, 'prisma/migrations'), path.join(dir, 'migrations'), {
      recursive: true, filter: source => path.basename(source) !== migration
    })
    await runBackendTestStep({ ...deploy, args: [...deploy.args.slice(0, -1), schema] })
    await client.account.create({ data: { id: 'fixture', phone: 'fixture', passwordHash: 'unused', nickname: 'fixture', userType: 'customer', roles: [] } })
    await client.$executeRaw`INSERT INTO AccountAddress (id,accountId,name,phone,province,city,district,detail,isDefault,updatedAt) VALUES ('sample','fixture','fixture','000','A','B','C','sample',true,NOW())`
    const snapshot = async () => ({
      columns: await client.$queryRaw`SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA, CHARACTER_SET_NAME, COLLATION_NAME
        FROM information_schema.columns WHERE table_schema=DATABASE() AND LOWER(table_name)='accountaddress' ORDER BY ORDINAL_POSITION`,
      indexes: await client.$queryRaw`SELECT INDEX_NAME, NON_UNIQUE, INDEX_TYPE, COLUMN_NAME, EXPRESSION, SUB_PART
        FROM information_schema.statistics WHERE table_schema=DATABASE() AND LOWER(table_name)='accountaddress' ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
      foreignKeys: await client.$queryRaw`SELECT k.CONSTRAINT_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME, r.DELETE_RULE, r.UPDATE_RULE
        FROM information_schema.key_column_usage k JOIN information_schema.referential_constraints r
        ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME
        WHERE k.table_schema=DATABASE() AND LOWER(k.table_name)='accountaddress' ORDER BY k.CONSTRAINT_NAME, k.ORDINAL_POSITION`,
      rows: await client.$queryRaw`SELECT * FROM AccountAddress ORDER BY id`,
      ledger: await client.$queryRaw`SELECT * FROM _prisma_migrations ORDER BY id`
    })
    const before = await snapshot()
    assert.equal(before.columns.length, 12)
    assert.ok(before.indexes.length >= 4)
    assert.equal(before.foreignKeys.length, 1)
    assert.equal(before.rows.length, 1)
    assert.ok(!before.ledger.some(row => row.migration_name === migration))
    const dump = mysql('mysqldump', ['--single-transaction', '--set-gtid-purged=OFF', databaseName, 'AccountAddress', '_prisma_migrations'])
    assert.ok(dump.length > 0)
    const checkDrop = async () => {
      assert.deepEqual(await client.$queryRaw`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema=DATABASE() AND LOWER(table_name)='accountaddress'`, [])
      const ledger = await client.$queryRaw`SELECT * FROM _prisma_migrations WHERE migration_name=${migration} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`
      assert.equal(ledger.length, 1)
    }
    await runBackendTestStep(deploy)
    await checkDrop()
    mysql('mysql', [databaseName], dump)
    assert.deepEqual(await snapshot(), before)
    console.log(`[address] restored DDL, sample and ${before.ledger.length} migration rows in ${databaseName}`)
    await runBackendTestStep(deploy)
    await checkDrop()
    await verifyMysqlMigrationDrift(deploy, client)
  } finally {
    await client.$disconnect()
    rmSync(dir, { recursive: true, force: true })
  }
})
