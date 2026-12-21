import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { assertIsolatedContractEnvironment, verifyIsolatedBackendIdentity } from './run-contract-tests-guard.mjs'

function parseEnvFile(filePath) {
  const env = {}

  if (!fs.existsSync(filePath)) {
    return env
  }

  const source = fs.readFileSync(filePath, 'utf8')
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    const separatorIndex = line.indexOf('=')
    if (separatorIndex === -1) {
      continue
    }

    const key = line.slice(0, separatorIndex).trim()
    const value = line.slice(separatorIndex + 1).trim()
    env[key] = value
  }

  return env
}

async function isBackendReady(origin) {
  try {
    const response = await fetch(`${origin}/ready`)
    return response.ok
  } catch {
    return false
  }
}

function reseedBackendIfAvailable(rootDir, workspaceEnv) {
  if (process.env.MINIPROGRAM_SKIP_BACKEND_SEED === '1') {
    return
  }

  const backendDir = path.resolve(rootDir, '../backend')
  const backendPackageJson = path.join(backendDir, 'package.json')

  if (!fs.existsSync(backendPackageJson)) {
    return
  }

  const seedCommand = process.platform === 'win32' ? 'cmd.exe' : 'npm'
  const seedArgs = process.platform === 'win32'
    ? ['/d', '/s', '/c', 'npm run prisma:seed']
    : ['run', 'prisma:seed']
  const seedResult = spawnSync(seedCommand, seedArgs, {
    cwd: backendDir,
    stdio: 'inherit',
    env: {
      ...workspaceEnv,
      ...process.env,
      NODE_ENV: process.env.NODE_ENV || workspaceEnv.NODE_ENV || 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL || workspaceEnv.TEST_DATABASE_URL,
      ALLOW_TEST_DATA_MUTATION: 'true'
    }
  })

  if (seedResult.error) {
    throw seedResult.error
  }

  if (typeof seedResult.status === 'number' && seedResult.status !== 0) {
    process.exit(seedResult.status)
  }
}

const root = process.cwd()
const env = parseEnvFile(path.join(root, '.env'))
const workspaceEnv = parseEnvFile(path.resolve(root, '../.env'))
const requireRealApi = process.env.MINIPROGRAM_REQUIRE_REAL_API === '1'
const baseUrl = (
  process.env.MINIPROGRAM_TEST_BASE_URL ||
  process.env.VITE_API_BASE_URL ||
  env.VITE_API_BASE_URL ||
  'http://127.0.0.1:39217/api'
).replace(/\/+$/, '')

let url
try {
  url = new URL(baseUrl)
} catch (error) {
  throw new Error(`VITE_API_BASE_URL invalid: ${error.message}`)
}

if (!['http:', 'https:'].includes(url.protocol)) {
  throw new Error('VITE_API_BASE_URL must use http or https')
}

if (!baseUrl.endsWith('/api')) {
  throw new Error('VITE_API_BASE_URL must end with /api')
}

assertIsolatedContractEnvironment({
  baseUrl: process.env.MINIPROGRAM_TEST_BASE_URL,
  testDatabaseUrl: process.env.TEST_DATABASE_URL || workspaceEnv.TEST_DATABASE_URL,
  requireRealApi
})
if (!requireRealApi) {
  console.log(JSON.stringify({ skipped: true, reason: 'real-api-contracts-require-isolated-runner' }, null, 2))
  process.exit(0)
}
const ready = await isBackendReady(url.origin)
const contractFiles = [
  'tests/contract/enterprise-ui-http.test.mjs',
  'tests/contract/p0-api-contract.test.mjs',
  'tests/contract/p1-community-contract.test.mjs',
  'tests/contract/p1-support-contract.test.mjs',
  'tests/contract/p2-hosting-contract.test.mjs',
  'tests/contract/p2-crowdfunding-contract.test.mjs',
  'tests/contract/p2-campsite-contract.test.mjs',
  'tests/contract/p2-tourism-contract.test.mjs'
]

if (!ready) {
  if (requireRealApi) {
    throw new Error(`backend not ready at ${url.origin}/ready`)
  }

  console.log(
    JSON.stringify(
      {
        skipped: true,
        reason: 'backend-not-ready',
        readyUrl: `${url.origin}/ready`
      },
      null,
      2
    )
  )
  process.exit(0)
}

await verifyIsolatedBackendIdentity({
  baseUrl,
  testDatabaseUrl: process.env.TEST_DATABASE_URL || workspaceEnv.TEST_DATABASE_URL,
  token: process.env.ISOLATED_TEST_TOKEN
})

for (const contractFile of contractFiles) {
  reseedBackendIfAvailable(root, workspaceEnv)

  const result = spawnSync(process.execPath, ['--test', contractFile], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      MINIPROGRAM_TEST_BASE_URL: baseUrl,
      MINIPROGRAM_CONTRACT_NAMESPACE: contractFile
    }
  })

  if (result.error) {
    throw result.error
  }

  if (typeof result.status === 'number' && result.status !== 0) {
    process.exit(result.status)
  }
}
