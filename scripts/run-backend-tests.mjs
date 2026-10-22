import { existsSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createIsolatedDatabaseName, withTemporaryDatabase } from './isolated-http-test.lib.mjs'

import { assertTestDataMutationAllowed } from '../backend/src/lib/test-data-mutation-guard.js'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import { run } from './docker-utils.mjs'

const LOCAL_DATABASE_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const TEST_DATABASE_DERIVATION_ERROR =
  'backend tests require an explicit TEST_DATABASE_URL or a local development DATABASE_URL'

function getDatabaseName(databaseUrl) {
  const parsed = new URL(databaseUrl)
  return decodeURIComponent(parsed.pathname.split('/').filter(Boolean).at(-1) ?? '')
}

export function buildTemporaryBackendTestEnvironment(env = process.env, runId) {
  const sourceUrl = String(env.DATABASE_URL ?? '').trim()
  let parsed
  try {
    parsed = new URL(sourceUrl)
  } catch {
    throw new Error('temporary backend tests require a valid local development database URL')
  }

  if (parsed.protocol !== 'mysql:' || !LOCAL_DATABASE_HOSTS.has(parsed.hostname) || !/_(?:dev|development)$/.test(getDatabaseName(sourceUrl))) {
    throw new Error('temporary backend tests require a local development database URL')
  }

  const databaseName = createIsolatedDatabaseName(runId)
  parsed.pathname = `/${encodeURIComponent(databaseName)}`
  return {
    databaseName,
    env: {
      ...env,
      NODE_ENV: 'test',
      DATABASE_URL: parsed.toString(),
      ALLOW_TEST_DATA_MUTATION: 'true',
      ISOLATED_TEST_TOKEN: `isolated-${randomUUID()}`
    }
  }
}

export function deriveTestDatabaseUrl(databaseUrl, runId = randomUUID().replaceAll('-', '').slice(0, 24)) {
  let parsed
  try {
    parsed = new URL(String(databaseUrl ?? ''))
  } catch {
    throw new Error('backend tests require a valid DATABASE_URL or TEST_DATABASE_URL')
  }

  const databaseName = decodeURIComponent(
    parsed.pathname.split('/').filter(Boolean).at(-1) ?? ''
  )
  if (!databaseName) {
    throw new Error('backend tests require a database name')
  }

  if (parsed.protocol !== 'mysql:' || !LOCAL_DATABASE_HOSTS.has(parsed.hostname) || !/_(?:dev|development)$/.test(databaseName)) {
    throw new Error(TEST_DATABASE_DERIVATION_ERROR)
  }

  const testDatabaseName = createIsolatedDatabaseName(runId)
  parsed.pathname = `/${encodeURIComponent(testDatabaseName)}`
  return parsed.toString()
}

export function buildBackendTestEnvironment(env = process.env) {
  const explicitTestUrl = String(env.TEST_DATABASE_URL ?? '').trim()
  const databaseUrl = explicitTestUrl || deriveTestDatabaseUrl(env.DATABASE_URL)
  const result = {
    ...env,
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    ALLOW_TEST_DATA_MUTATION: 'true'
  }

  assertTestDataMutationAllowed(result)
  return result
}

function readDatabaseName(databaseUrl) {
  const parsed = new URL(databaseUrl)
  return decodeURIComponent(parsed.pathname.split('/').filter(Boolean).at(-1) ?? '')
}

export function buildBackendTestCommandPlan({ root, env, testArgs = [] }) {
  assertTestDataMutationAllowed(env)
  const backend = path.join(root, 'backend')
  const args = testArgs[0] === '--' ? testArgs.slice(1) : testArgs

  return [
    {
      label: 'migrate test database',
      command: process.execPath,
      args: [
        path.join(backend, 'node_modules/prisma/build/index.js'),
        'migrate',
        'deploy',
        '--schema',
        'prisma/schema.prisma'
      ],
      cwd: backend,
      env
    },
    {
      label: 'seed test database',
      command: process.execPath,
      args: [
        path.join(backend, 'node_modules/tsx/dist/cli.mjs'),
        'prisma/seed.ts'
      ],
      cwd: backend,
      env
    },
    {
      label: 'run backend tests',
      command: process.execPath,
      args: [
        path.join(backend, 'node_modules/vitest/vitest.mjs'),
        'run',
        '--no-file-parallelism',
        '--exclude',
        '**/._*',
        ...args
      ],
      cwd: backend,
      env
    }
  ]
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const backendEnvPath = path.join(root, 'backend/.env')
  const fileEnv = existsSync(backendEnvPath)
    ? parseSimpleEnvSource(readFileSync(backendEnvPath, 'utf8'))
    : {}
  const sourceEnv = {
    ...fileEnv,
    ...process.env
  }
  const runId = randomUUID().replaceAll('-', '').slice(0, 24)
  const isolated = buildTemporaryBackendTestEnvironment(sourceEnv, runId)
  const env = isolated.env
  const lockPath = path.join(os.tmpdir(), `daodaorv-backend-test-${isolated.databaseName}.lock`)
  try { mkdirSync(lockPath) } catch { throw new Error(`backend test database is already in use: ${readDatabaseName(env.DATABASE_URL)}`) }

  try {
    const { PrismaClient } = await import('../backend/node_modules/@prisma/client/index.js')
    await withTemporaryDatabase(env.DATABASE_URL, isolated.databaseName, PrismaClient, async () => {
      const plan = buildBackendTestCommandPlan({ root, env, testArgs: process.argv.slice(2) })
      for (const step of plan) {
        console.log(`[backend-test] ${step.label}`)
        await run(step.command, step.args, { cwd: step.cwd, env: step.env })
      }
    })
  } finally {
    rmSync(lockPath, { recursive: true, force: true })
  }
}

const isDirectRun = process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}

