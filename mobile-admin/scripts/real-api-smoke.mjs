const required = process.env.MOBILE_ADMIN_REQUIRE_REAL_API === '1'
if (!required) {
  console.log(JSON.stringify({ skipped: true, reason: 'real-api-smoke-requires-isolated-runner' }))
} else {
  const { assertSafeIsolatedDatabaseName } = await import('../../scripts/isolated-http-test.lib.mjs')
  const baseUrl = String(process.env.MOBILE_ADMIN_TEST_BASE_URL ?? '').replace(/\/+$/, '')
  let target
  try {
    target = new URL(baseUrl)
  } catch {
    throw new Error('MOBILE_ADMIN_TEST_BASE_URL must be a valid isolated API URL')
  }
  if (target.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(target.hostname) ||
      target.port === '3001' || target.pathname !== '/api') {
    throw new Error('mobile real API smoke requires an isolated loopback backend, not the development backend')
  }
  if (String(process.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '') !== baseUrl) {
    throw new Error('mobile API target must match the isolated backend URL')
  }

  let databaseUrl
  try {
    databaseUrl = new URL(process.env.TEST_DATABASE_URL)
  } catch {
    throw new Error('mobile real API smoke requires TEST_DATABASE_URL')
  }
  if (!['127.0.0.1', 'localhost'].includes(databaseUrl.hostname)) {
    throw new Error('mobile real API smoke requires a local temporary database')
  }
  const databaseName = decodeURIComponent(databaseUrl.pathname.split('/').filter(Boolean).at(-1) ?? '')
  assertSafeIsolatedDatabaseName(databaseName)
  const token = process.env.ISOLATED_TEST_TOKEN
  if (!token) throw new Error('mobile real API smoke requires an isolated test token')

  const readyUrl = `${target.origin}/ready`
  const ready = await fetch(readyUrl, { signal: AbortSignal.timeout(5_000) })
  if (!ready.ok) throw new Error(`backend not ready at ${readyUrl}`)

  const identity = await fetch(`${target.origin}/ready/identity`, {
    headers: { 'x-isolated-test-token': token },
    signal: AbortSignal.timeout(5_000)
  })
  const payload = await identity.json()
  if (!identity.ok || payload?.data?.databaseName !== databaseName) {
    throw new Error('mobile backend database identity does not match the temporary database')
  }

  console.log(JSON.stringify({ ready: true, readyUrl, databaseName, scope: 'backend-readiness-and-identity' }))
}
