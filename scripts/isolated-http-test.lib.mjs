import { DEFAULT_BACKEND_PORT } from './dev-runtime-config.mjs'

const ISOLATED_DATABASE_PREFIX = 'daodao_test_run_'
const ISOLATED_DATABASE_PATTERN = /^daodao_test_run_[a-z0-9][a-z0-9-]{2,47}$/

export function createIsolatedDatabaseName(runId) {
  const normalized = String(runId ?? '').trim().toLowerCase()
  const name = `${ISOLATED_DATABASE_PREFIX}${normalized}`
  assertSafeIsolatedDatabaseName(name)
  return name
}

export function assertSafeIsolatedDatabaseName(name) {
  if (!ISOLATED_DATABASE_PATTERN.test(String(name ?? ''))) {
    throw new Error('isolated database name must be a registered run database')
  }
  return name
}

export function assertCooperationScriptTarget(databaseUrl, token) {
  let parsed
  try { parsed = new URL(databaseUrl) } catch { throw new Error('cooperation test requires a temporary database URL') }
  const name = decodeURIComponent(parsed.pathname.slice(1))
  if (parsed.protocol !== 'mysql:' || !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || !ISOLATED_DATABASE_PATTERN.test(name)) {
    throw new Error('cooperation test requires a local temporary run database')
  }
  if (!token) throw new Error('cooperation test requires an isolated run token')
  return name
}

export function cooperationTestBackendOrigin(port = '3119') {
  const value = String(port)
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535 || ['3001', '3201', DEFAULT_BACKEND_PORT, process.env.BACKEND_PORT].includes(value)) {
    throw new Error('invalid isolated cooperation backend port')
  }
  return `http://127.0.0.1:${value}`
}

export async function verifyCooperationBackendIdentity(databaseUrl, token, fetchImpl = fetch, port = '3119') {
  const databaseName = assertCooperationScriptTarget(databaseUrl, token)
  const response = await fetchImpl(cooperationTestBackendOrigin(port) + '/ready/identity', {
    redirect: 'error',
    headers: { 'x-isolated-test-token': token }
  })
  const payload = await response.json()
  if (!response.ok || payload?.data?.databaseName !== databaseName) {
    throw new Error('cooperation backend identity does not match the temporary run database')
  }
  return databaseName
}

export function createCleanupGuard(databaseName) {
  assertSafeIsolatedDatabaseName(databaseName)

  return {
    assert(candidate) {
      if (candidate !== databaseName) {
        throw new Error('cleanup target must be the registered run database')
      }
      return candidate
    }
  }
}

function quoteIdentifier(value) {
  return '`' + String(value).replaceAll('`', '``') + '`'
}

function getAdminDatabaseUrl(databaseUrl) {
  const parsed = new URL(databaseUrl)
  if (parsed.protocol !== 'mysql:' || !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) {
    throw new Error('temporary databases require a local MySQL connection')
  }
  parsed.pathname = '/information_schema'
  return parsed.toString()
}

function getDatabaseName(databaseUrl) {
  const parsed = new URL(databaseUrl)
  return decodeURIComponent(parsed.pathname.split('/').filter(Boolean).at(-1) ?? '')
}

export async function ensureTemporaryDatabase(databaseUrl, PrismaClient) {
  const databaseName = getDatabaseName(databaseUrl)
  assertSafeIsolatedDatabaseName(databaseName)
  const client = new PrismaClient({ datasources: { db: { url: getAdminDatabaseUrl(databaseUrl) } } })

  try {
    const existing = await client.$queryRawUnsafe(
      'SELECT 1 AS found FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?',
      databaseName
    )
    if (existing.length !== 0) throw new Error(`temporary run database already exists: ${databaseName}`)
    await client.$executeRawUnsafe(`CREATE DATABASE ${quoteIdentifier(databaseName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  } finally {
    await client.$disconnect()
  }
}

export async function withTemporaryDatabase(databaseUrl, registeredDatabaseName, PrismaClient, run) {
  createCleanupGuard(registeredDatabaseName).assert(getDatabaseName(databaseUrl))
  await ensureTemporaryDatabase(databaseUrl, PrismaClient)
  console.log(`[isolated-database] created and registered ${registeredDatabaseName}`)
  try {
    return await run()
  } finally {
    await dropTemporaryDatabase(databaseUrl, registeredDatabaseName, PrismaClient)
  }
}

export async function dropTemporaryDatabase(databaseUrl, registeredDatabaseName, PrismaClient) {
  const guard = createCleanupGuard(registeredDatabaseName)
  const databaseName = guard.assert(getDatabaseName(databaseUrl))
  const client = new PrismaClient({ datasources: { db: { url: getAdminDatabaseUrl(databaseUrl) } } })

  try {
    await client.$executeRawUnsafe(`DROP DATABASE ${quoteIdentifier(databaseName)}`)
    const remaining = await client.$queryRawUnsafe(
      'SELECT 1 AS found FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', databaseName
    )
    if (remaining.length !== 0) throw new Error('temporary database cleanup could not be verified')
    console.log(`[isolated-database] exact cleanup verified for ${databaseName}`)
  } finally {
    await client.$disconnect()
  }
}
