import { spawn, spawnSync } from 'node:child_process'
import net from 'node:net'
import { createNodeInvocation, createNpmInvocation } from './run-workspace-tests.lib.mjs'

const workspaceRoot = process.cwd()
const backendDir = `${workspaceRoot}\\backend`
const adminConsoleDir = `${workspaceRoot}\\admin-console`
const mobileAdminDir = `${workspaceRoot}\\mobile-admin`
const miniprogramDir = `${workspaceRoot}\\miniprogram`
const rootNodeTests = [
  `${workspaceRoot}\\scripts\\run-workspace-tests.test.mjs`,
  `${workspaceRoot}\\scripts\\docker-backend.lib.test.mjs`,
  `${workspaceRoot}\\scripts\\payment-integration-readiness.test.mjs`,
  `${workspaceRoot}\\scripts\\third-party-channel-readiness.test.mjs`,
  `${workspaceRoot}\\scripts\\native-toolchain-readiness.test.mjs`,
  `${workspaceRoot}\\scripts\\channel-reconciliation-diff.test.mjs`,
  `${workspaceRoot}\\scripts\\test-order-data-verification.test.mjs`
]

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: workspaceRoot,
    stdio: 'inherit',
    shell: false,
    env: process.env,
    ...options
  })

  if (result.error || result.status !== 0) {
    if (result.error) {
      console.error(result.error)
    }
    process.exit(result.status ?? 1)
  }
}

function runNpm(args, options = {}) {
  const invocation = createNpmInvocation({ args })
  run(invocation.command, invocation.args, {
    shell: invocation.shell,
    ...options
  })
}

function runNodeTest(files) {
  run(process.execPath, ['--test', ...files])
}

async function waitForReady(url, timeoutMs = 20000) {
  const startedAt = Date.now()

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok) {
        return
      }
    } catch {
      // keep polling until timeout
    }

    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  throw new Error(`backend not ready after ${timeoutMs}ms`)
}

async function isReady(url) {
  try {
    const response = await fetch(url)
    return response.ok
  } catch {
    return false
  }
}

function canListen(port) {
  return new Promise((resolve) => {
    const server = net.createServer()

    server.once('error', () => {
      resolve(false)
    })

    server.once('listening', () => {
      server.close(() => resolve(true))
    })

    server.listen(port, '127.0.0.1')
  })
}

async function resolveFreePort(startPort) {
  for (let port = startPort; port < startPort + 100; port += 1) {
    if (await canListen(port)) {
      return port
    }
  }

  throw new Error(`no free localhost port found from ${startPort} to ${startPort + 99}`)
}

async function main() {
  runNodeTest(rootNodeTests)
  runNpm(['run', 'build'], { cwd: backendDir })

  const backendPort = Number(process.env.WORKSPACE_TEST_BACKEND_PORT ?? (await resolveFreePort(3105)))
  const frontendPort = Number(process.env.WORKSPACE_TEST_ADMIN_FRONTEND_PORT ?? (await resolveFreePort(5174)))
  const apiBaseUrl = `http://127.0.0.1:${backendPort}/api`
  const backendReadyUrl = `http://127.0.0.1:${backendPort}/ready`
  const testEnv = {
    ...process.env,
    PORT: String(backendPort),
    PUBLIC_BASE_URL: `http://127.0.0.1:${backendPort}`,
    VITE_API_BASE_URL: apiBaseUrl,
    ADMIN_CONSOLE_E2E_BACKEND_PORT: String(backendPort),
    ADMIN_CONSOLE_E2E_FRONTEND_PORT: String(frontendPort),
    ADMIN_CONSOLE_E2E_API_BASE_URL: apiBaseUrl,
    MINIPROGRAM_TEST_BASE_URL: apiBaseUrl
  }
  const adminUnitTestEnv = { ...process.env }
  delete adminUnitTestEnv.VITE_API_BASE_URL
  delete adminUnitTestEnv.ADMIN_CONSOLE_E2E_BACKEND_PORT
  delete adminUnitTestEnv.ADMIN_CONSOLE_E2E_FRONTEND_PORT
  delete adminUnitTestEnv.ADMIN_CONSOLE_E2E_API_BASE_URL

  if (await isReady(backendReadyUrl)) {
    throw new Error(`isolated backend port ${backendPort} is already serving /ready; choose another WORKSPACE_TEST_BACKEND_PORT`)
  }

  const backendInvocation = createNodeInvocation({ args: ['dist/src/index.js'] })
  const backendProcess = spawn(backendInvocation.command, backendInvocation.args, {
    cwd: backendDir,
    stdio: 'inherit',
    shell: backendInvocation.shell,
    env: testEnv
  })

  const cleanup = () => {
    if (backendProcess && !backendProcess.killed) {
      backendProcess.kill()
    }
  }

  process.on('exit', cleanup)
  process.on('SIGINT', () => {
    cleanup()
    process.exit(130)
  })
  process.on('SIGTERM', () => {
    cleanup()
    process.exit(143)
  })

  try {
    await waitForReady(backendReadyUrl)
    runNpm(['test'], { cwd: backendDir, env: testEnv })
    runNpm(['test'], { cwd: adminConsoleDir, env: adminUnitTestEnv })
    runNpm(['run', 'test:e2e'], { cwd: adminConsoleDir, env: testEnv })
    runNpm(['test'], {
      cwd: mobileAdminDir,
      env: {
        ...testEnv,
        MOBILE_ADMIN_REQUIRE_REAL_API: '1'
      }
    })
    runNpm(['run', 'test:ui'], { cwd: miniprogramDir, env: testEnv })
    runNpm(['run', 'test:contract'], {
      cwd: miniprogramDir,
      env: {
        ...testEnv,
        MINIPROGRAM_REQUIRE_REAL_API: '1'
      }
    })
    runNpm(['run', 'test:smoke'], {
      cwd: miniprogramDir,
      env: {
        ...testEnv,
        MINIPROGRAM_REQUIRE_REAL_API: '1'
      }
    })
  } finally {
    cleanup()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
