import path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  loadWorkspaceDockerEnv,
  resolveBackendDockerSettings
} from './docker-backend.lib.mjs'
import { verifyManualTestOrderData } from './test-order-data-verification.mjs'

const workspaceRoot = process.cwd()
const backendRoot = path.join(workspaceRoot, 'backend')
const composeFile = path.join(workspaceRoot, 'docker-compose.yml')
const dockerEnv = loadWorkspaceDockerEnv({ workspaceRoot, processEnv: process.env })
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const npxCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx'

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: workspaceRoot,
    encoding: 'utf8',
    stdio: 'inherit',
    env: dockerEnv,
    shell: process.platform === 'win32' && command.endsWith('.cmd'),
    windowsHide: true,
    ...options
  })
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function normalizeEnvValue(value, fallback = '') {
  if (typeof value !== 'string') {
    return fallback
  }

  const trimmed = value.trim()
  return trimmed || fallback
}

function resolveLocalDatabaseUrl(env) {
  const explicitUrl = normalizeEnvValue(env.DATABASE_URL)
  if (explicitUrl) {
    return explicitUrl
  }

  const user = normalizeEnvValue(env.POSTGRES_USER, 'daodao')
  const password = normalizeEnvValue(env.POSTGRES_PASSWORD, 'daodao_dev_password')
  const port = normalizeEnvValue(env.POSTGRES_PORT, '5432')
  const database = normalizeEnvValue(env.POSTGRES_DB, 'daodao_dev')

  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:${port}/${encodeURIComponent(database)}?schema=public`
}

async function waitForReady(backendPort, timeoutMs = 30000) {
  const readyUrl = `http://127.0.0.1:${backendPort}/ready`
  const startedAt = Date.now()

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(readyUrl)
      if (response.ok) {
        return readyUrl
      }
    } catch {
      // keep polling until timeout
    }

    await wait(500)
  }

  throw new Error(`backend not ready after ${timeoutMs}ms: ${readyUrl}`)
}

async function main() {
  const { backendPort } = resolveBackendDockerSettings(dockerEnv)

  run(npmCommand, ['run', 'docker:up'])
  run(npmCommand, ['run', 'prisma:generate'], { cwd: backendRoot })
  run(npxCommand, ['prisma', 'migrate', 'reset', '--force', '--skip-generate', '--skip-seed'], {
    cwd: backendRoot
  })
  run(npmCommand, ['run', 'prisma:seed'], { cwd: backendRoot })
  run(npmCommand, ['run', 'prisma:seed:manual'], { cwd: backendRoot })
  run('docker', ['compose', '-f', composeFile, 'restart', 'backend'])

  const readyUrl = await waitForReady(backendPort, 45000)
  const verification = await verifyManualTestOrderData({
    apiBaseUrl: `http://127.0.0.1:${backendPort}/api`,
    databaseUrl: resolveLocalDatabaseUrl(dockerEnv)
  })
  console.log(
    JSON.stringify(
      {
        status: 'ready',
        readyUrl,
        backendPort,
        seeds: ['prisma:seed', 'prisma:seed:manual'],
        verification
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(error.message || error)
  process.exit(1)
})
