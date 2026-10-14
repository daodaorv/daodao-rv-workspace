import { assertSafeIsolatedDatabaseName } from './isolated-http-test.lib.mjs'

export function assertTestDataVerificationTarget(env = process.env) {
  if (env.TEST_API_BASE_URL !== 'http://127.0.0.1:3119/api') {
    throw new Error('test data verification requires the isolated API at 127.0.0.1:3119')
  }
  if (!env.ISOLATED_TEST_TOKEN) {
    throw new Error('test data verification requires an isolated run token')
  }

  let databaseUrl
  try { databaseUrl = new URL(String(env.TEST_DATABASE_URL ?? '')) } catch {
    throw new Error('test data verification requires a temporary run database URL')
  }
  const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1))
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    !['localhost', '127.0.0.1'].includes(databaseUrl.hostname)) {
    throw new Error('test data verification requires a local temporary run database')
  }
  try { assertSafeIsolatedDatabaseName(databaseName) } catch {
    throw new Error('test data verification requires a temporary run database')
  }
  return { databaseName, token: env.ISOLATED_TEST_TOKEN }
}

export async function verifyTestDataBackendIdentity(env = process.env, fetchImpl = fetch) {
  const { databaseName, token } = assertTestDataVerificationTarget(env)
  const response = await fetchImpl('http://127.0.0.1:3119/ready/identity', {
    headers: { 'x-isolated-test-token': token }
  })
  const payload = await response.json()
  if (!response.ok || payload?.data?.databaseName !== databaseName) {
    throw new Error('test data backend identity does not match the temporary run database')
  }
  return databaseName
}
