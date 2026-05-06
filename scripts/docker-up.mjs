import net from 'node:net'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  composePublishesBackendPort,
  createBackendPortConflictMessage,
  loadWorkspaceDockerEnv,
  resolveBackendDockerSettings
} from './docker-backend.lib.mjs'

const workspaceRoot = process.cwd()
const composeFile = path.join(workspaceRoot, 'docker-compose.yml')
const prepareScript = path.join(workspaceRoot, 'scripts', 'prepare-backend-base-image.mjs')
const dockerEnv = loadWorkspaceDockerEnv({ workspaceRoot, processEnv: process.env })

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: workspaceRoot,
    encoding: 'utf8',
    stdio: 'inherit',
    env: dockerEnv,
    ...options
  })
}

function readComposePsOutput() {
  try {
    return execFileSync('docker', ['compose', '-f', composeFile, 'ps'], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      env: dockerEnv,
      stdio: ['ignore', 'pipe', 'pipe']
    })
  } catch (error) {
    return error.stdout?.toString?.() || ''
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function canBindPort(backendPort) {
  return new Promise((resolve) => {
    const server = net.createServer()

    server.once('error', (error) => {
      if (error?.code === 'EADDRINUSE' || error?.code === 'EACCES') {
        resolve(false)
        return
      }

      resolve(false)
    })

    server.listen(Number(backendPort), '127.0.0.1', () => {
      server.close(() => resolve(true))
    })
  })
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
  const { backendPort, backendBaseImage, backendBaseImageSource } = resolveBackendDockerSettings(dockerEnv)
  const composePsOutputBefore = readComposePsOutput()
  const portAvailable = await canBindPort(backendPort)

  if (!portAvailable && !composePublishesBackendPort(composePsOutputBefore, backendPort)) {
    throw new Error(
      createBackendPortConflictMessage({
        backendPort,
        composePsOutput: composePsOutputBefore
      })
    )
  }

  run(process.execPath, [prepareScript])
  run('docker', ['compose', '-f', composeFile, 'up', '-d', '--build', 'postgres', 'backend'])

  const composePsOutputAfter = readComposePsOutput()
  if (!composePublishesBackendPort(composePsOutputAfter, backendPort)) {
    throw new Error(
      [
        `backend container started, but docker compose did not publish host port ${backendPort}.`,
        'Run docker compose ps or docker inspect daodao-backend and verify the PORTS column shows a real host mapping.',
        `Current docker compose ps output:\n${composePsOutputAfter.trim() || '(empty)'}`
      ].join('\n')
    )
  }

  const readyUrl = await waitForReady(backendPort)
  console.log(
    JSON.stringify(
      {
        status: 'ready',
        backendBaseImage,
        backendBaseImageSource,
        backendPort,
        readyUrl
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
