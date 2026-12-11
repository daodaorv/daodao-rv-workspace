import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

import { buildTemporaryBackendTestEnvironment, readBackendTestSourceEnvironment } from './run-backend-tests.mjs'
import { withTemporaryDatabase } from './isolated-http-test.lib.mjs'
import { DEFAULT_BACKEND_PORT, readRuntimeConfig } from './dev-runtime-config.mjs'

export function assertIsolatedHttpTarget(baseUrl, developmentPort = process.env.BACKEND_PORT) {
  let parsed
  try {
    parsed = new URL(baseUrl)
  } catch {
    throw new Error('isolated HTTP target must be a valid URL')
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) || ['3001', '3201', DEFAULT_BACKEND_PORT, developmentPort].includes(parsed.port)) {
    throw new Error('isolated HTTP target cannot use the development backend')
  }
  if (!baseUrl.endsWith('/api')) throw new Error('isolated HTTP target must end with /api')
  return parsed
}

export function buildIsolatedHttpEnvironment(sourceEnv = process.env, runId = randomUUID().replaceAll('-', '').slice(0, 24), port = 3119, ossPort = 9000, dotenvKeys = []) {
  const isolated = buildTemporaryBackendTestEnvironment(sourceEnv, runId, dotenvKeys)
  const apiBaseUrl = `http://127.0.0.1:${port}/api`
  const ossOrigin = `http://127.0.0.1:${ossPort}`
  const ossBucket = `daodao-ci-media-${runId}`
  const frontendPort = sourceEnv.ADMIN_CONSOLE_E2E_FRONTEND_PORT ?? '5180'
  assertIsolatedHttpTarget(apiBaseUrl, sourceEnv.BACKEND_PORT)

  return {
    ...isolated,
    apiBaseUrl,
    env: {
      ...isolated.env,
      PORT: String(port),
      ADMIN_CONSOLE_E2E_FRONTEND_PORT: frontendPort,
      CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${frontendPort}`,
      TEST_DATABASE_URL: isolated.env.DATABASE_URL,
      PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
      MINIPROGRAM_REQUIRE_REAL_API: '1',
      MINIPROGRAM_TEST_BASE_URL: apiBaseUrl,
      MOBILE_ADMIN_REQUIRE_REAL_API: '1',
      MOBILE_ADMIN_TEST_BASE_URL: apiBaseUrl,
      HANDOFF_SERVICES_ENABLED: sourceEnv.HANDOFF_SERVICES_ENABLED === 'true' ? 'true' : 'false',
      COOPERATION_MANAGEMENT_ENABLED: 'true',
      COMMISSION_MANAGEMENT_ENABLED: 'true',
      UNIFIED_ACCEPTANCE_ENABLED: 'true',
      VITE_API_BASE_URL: apiBaseUrl,
      OSS_ENDPOINT: ossOrigin,
      OSS_REGION: 'us-east-1',
      OSS_BUCKET: ossBucket,
      OSS_ACCESS_KEY_ID: 'ci',
      OSS_ACCESS_KEY_SECRET: 'ci_ephemeral_only',
      OSS_MEDIA_BASE_URL: `${ossOrigin}/${ossBucket}`
    }
  }
}

export function buildAdminE2EEnvironment(isolated) {
  return {
    ...isolated.env,
    ADMIN_CONSOLE_E2E_ISOLATED: '1',
    ADMIN_CONSOLE_E2E_EXTERNAL_BACKEND: '1',
    ADMIN_CONSOLE_E2E_API_BASE_URL: isolated.apiBaseUrl,
    ADMIN_CONSOLE_E2E_BACKEND_PORT: String(isolated.env.PORT),
    VITE_HANDOFF_SERVICES_ENABLED: isolated.env.HANDOFF_SERVICES_ENABLED,
    VITE_COOPERATION_MANAGEMENT_ENABLED: 'true',
    VITE_COMMISSION_MANAGEMENT_ENABLED: 'true',
    VITE_API_BASE_URL: isolated.apiBaseUrl
  }
}

export function selectIsolatedHttpSuites(value) {
  if (value === undefined) return { pc: true, mini: true, mobile: true }
  if (value === 'pc') return { pc: true, mini: false, mobile: false }
  if (value === 'mini') return { pc: false, mini: true, mobile: false }
  if (value === 'mobile') return { pc: false, mini: false, mobile: true }
  throw new Error('isolated HTTP suite selection must be pc, mini, or mobile')
}

function runChild(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) return resolve()
      reject(new Error(`${path.basename(command)} exited with ${signal ?? code}`))
    })
  })
}

export function stopChild(child, timeoutMs = 15_000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve()

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.removeListener('error', onError)
      child.removeListener('exit', onExit)
      if (error) reject(error)
      else resolve()
    }
    const onError = (error) => finish(error)
    const onExit = () => finish()
    const timer = setTimeout(() => {
      finish(new Error(`isolated backend did not exit within ${timeoutMs}ms`))
    }, timeoutMs)

    child.once('error', onError)
    child.once('exit', onExit)
    try {
      child.kill()
    } catch (error) {
      finish(error)
    }
  })
}

export function findAvailableLoopbackPort() {
  return new Promise((resolve, reject) => {
    const listener = createServer()
    listener.once('error', reject)
    listener.listen(0, '127.0.0.1', () => {
      const port = listener.address().port
      listener.close(error => error ? reject(error) : resolve(port))
    })
  })
}

export async function chooseIsolatedBackendPort(developmentPort = process.env.BACKEND_PORT) {
  let port
  do {
    port = await findAvailableLoopbackPort()
  } while (port === 3001 || port === 3119 || port === 3201 || String(port) === DEFAULT_BACKEND_PORT || String(port) === developmentPort)
  return port
}

export async function startIsolatedOssServer(root, port, bucket) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--isolated-oss-server'], {
    cwd: root,
    env: { CI_OSS_PORT: String(port), CI_OSS_BUCKET: bucket },
    stdio: 'inherit'
  })
  let startupError
  child.once('error', error => { startupError = error })
  const deadline = Date.now() + 15_000
  try {
    while (Date.now() < deadline) {
      if (startupError) throw startupError
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('isolated OSS server exited before readiness')
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1_000) })
        if (response.ok && await response.text() === 'ok') return child
      } catch { /* Wait for the child to bind the selected loopback port. */ }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error('isolated OSS server did not become ready')
  } catch (error) {
    await stopChild(child)
    throw error
  }
}

function runIsolatedOssServer() {
  const port = Number(process.env.CI_OSS_PORT)
  const bucket = process.env.CI_OSS_BUCKET
  const objects = new Map()
  const send = (response, status, body = '', headers = {}) => {
    response.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...headers })
    response.end(body)
  }
  const xmlEscape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char])
  const server = createHttpServer((request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`)
    if (url.pathname === '/health') return send(response, 200, 'ok')
    if (request.method === 'GET' && url.searchParams.has('prefix')) {
      const prefix = url.searchParams.get('prefix') ?? ''
      const contents = [...objects.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, object]) => `<Contents><Key>${xmlEscape(key)}</Key><Size>${object.content.length}</Size><ETag>${object.etag}</ETag><Owner><ID>ci</ID><DisplayName>ci</DisplayName></Owner></Contents>`)
        .join('')
      return send(response, 200, `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${xmlEscape(bucket)}</Name>${contents}</ListBucketResult>`, { 'Content-Type': 'application/xml' })
    }
    const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    if (segments[0] === bucket) segments.shift()
    const key = segments.join('/')
    if (!key) return send(response, 200)
    if (request.method === 'PUT') {
      const chunks = []
      request.on('data', chunk => chunks.push(chunk))
      request.on('end', () => {
        const content = Buffer.concat(chunks)
        const etag = `"${createHash('md5').update(content).digest('hex')}"`
        objects.set(key, { content, etag, mime: request.headers['content-type'] || 'application/octet-stream' })
        send(response, 200, '', { ETag: etag })
      })
      return
    }
    const object = objects.get(key)
    if (!object) return send(response, 404, 'NoSuchKey')
    if (request.method === 'HEAD') return send(response, 200, '', { 'Content-Type': object.mime, 'Content-Length': object.content.length, ETag: object.etag })
    if (request.method === 'GET') return send(response, 200, object.content, { 'Content-Type': object.mime, ETag: object.etag })
    if (request.method === 'DELETE') {
      objects.delete(key)
      return send(response, 204)
    }
    return send(response, 405, 'Method Not Allowed')
  })
  server.listen(port, '127.0.0.1')
  server.on('error', error => { console.error(error); process.exitCode = 1 })
  process.on('SIGTERM', () => server.close(() => process.exit(0)))
  process.on('SIGINT', () => server.close(() => process.exit(0)))
}

async function waitForBackend(origin, token, databaseName) {
  const deadline = Date.now() + 120_000
  let lastError = 'backend did not become ready'
  while (Date.now() < deadline) {
    try {
      const ready = await fetch(`${origin}/ready`, { signal: AbortSignal.timeout(5_000) })
      if (ready.ok) {
        const identity = await fetch(`${origin}/ready/identity`, { headers: { 'x-isolated-test-token': token }, signal: AbortSignal.timeout(5_000) })
        const payload = await identity.json()
        if (!identity.ok || payload?.data?.databaseName !== databaseName) {
          throw new Error('backend database identity did not match the temporary database')
        }
        return
      }
      lastError = `backend readiness returned ${ready.status}`
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(lastError)
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const { sourceEnv, dotenvKeys } = readBackendTestSourceEnvironment(root)
  sourceEnv.BACKEND_PORT = readRuntimeConfig(root).port
  const ossPort = await findAvailableLoopbackPort()
  const backendPort = await chooseIsolatedBackendPort(sourceEnv.BACKEND_PORT)
  const isolated = buildIsolatedHttpEnvironment(sourceEnv, undefined, backendPort, ossPort, dotenvKeys)
  const suites = selectIsolatedHttpSuites(process.env.ISOLATED_HTTP_SUITES)
  const backend = path.join(root, 'backend')
  const node = process.execPath
  const tsx = path.join(backend, 'node_modules/tsx/dist/cli.mjs')
  const prisma = path.join(backend, 'node_modules/prisma/build/index.js')
  let server
  let ossServer

  const { PrismaClient } = await import('../backend/node_modules/@prisma/client/index.js')
  await withTemporaryDatabase(isolated.env.DATABASE_URL, isolated.databaseName, PrismaClient, async () => {
    try {
      // Bind the mock before migrations so its selected port is not left unclaimed during database setup.
      ossServer = await startIsolatedOssServer(root, ossPort, isolated.env.OSS_BUCKET)
      await runChild(node, [prisma, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: backend, env: isolated.env })
      await runChild(node, [tsx, 'prisma/seed.ts'], { cwd: backend, env: isolated.env })
      server = spawn(node, [tsx, 'src/index.ts'], { cwd: backend, env: isolated.env, stdio: 'inherit' })
      await waitForBackend(`http://127.0.0.1:${isolated.env.PORT}`, isolated.env.ISOLATED_TEST_TOKEN, isolated.databaseName)
      console.log(`[isolated-http] /ready/identity verified ${isolated.databaseName} on 127.0.0.1:${isolated.env.PORT}`)
      const pcArgs = [path.join(root, 'admin-console/node_modules/playwright/cli.js'), 'test', '--project=chromium']
      if (process.env.ADMIN_CONSOLE_E2E_GREP?.trim()) pcArgs.push('--grep', process.env.ADMIN_CONSOLE_E2E_GREP.trim())
      if (suites.pc) await runChild(node, pcArgs, {
        cwd: path.join(root, 'admin-console'),
        env: buildAdminE2EEnvironment(isolated)
      })
      if (suites.mini) await runChild(node, ['scripts/run-contract-tests.mjs'], {
        cwd: path.join(root, 'miniprogram'),
        env: isolated.env
      })
      if (suites.mobile) await runChild(node, ['scripts/real-api-smoke.mjs'], {
        cwd: path.join(root, 'mobile-admin'),
        env: isolated.env
      })
    } finally {
      try {
        await stopChild(server)
      } finally {
        await stopChild(ossServer)
      }
    }
  })
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun) {
  if (process.argv[2] === '--isolated-oss-server') runIsolatedOssServer()
  else main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1 })
}
