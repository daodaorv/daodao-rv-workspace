import assert from 'node:assert/strict'
import { PrismaClient } from '../../../backend/node_modules/@prisma/client/index.js'
import { assertSafeIsolatedDatabaseName } from '../../../scripts/isolated-http-test.lib.mjs'

export async function withIsolatedFixture(baseUrl, run) {
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL)
  assert.equal(databaseUrl.protocol, 'mysql:')
  assert.ok(['127.0.0.1', 'localhost'].includes(databaseUrl.hostname))
  const name = decodeURIComponent(databaseUrl.pathname.slice(1))
  assertSafeIsolatedDatabaseName(name)
  assert.ok(process.env.ISOLATED_TEST_TOKEN, '隔离测试令牌缺失')
  const identity = await fetch(new URL('/ready/identity', baseUrl), {
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN },
    signal: AbortSignal.timeout(5000)
  })
  assert.ok(identity.ok)
  assert.equal((await identity.json()).data.databaseName, name)
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl.href })
  try {
    const [database] = await prisma.$queryRaw`SELECT DATABASE() AS name`
    assert.equal(database.name, name)
    return await prisma.$transaction(run)
  } finally {
    await prisma.$disconnect()
  }
}
