export function assertIsolatedContractEnvironment({ baseUrl, testDatabaseUrl, requireRealApi }) {
  if (!requireRealApi) return

  if (!String(testDatabaseUrl ?? '').trim()) {
    throw new Error('MINIPROGRAM_REQUIRE_REAL_API=1 requires TEST_DATABASE_URL for an isolated database')
  }

  let databaseUrl
  try {
    databaseUrl = new URL(testDatabaseUrl)
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid database URL')
  }

  const databaseName = decodeURIComponent(databaseUrl.pathname.split('/').filter(Boolean).at(-1) ?? '')
  if (!/_test_run_[a-z0-9][a-z0-9-]{2,63}$/.test(databaseName)) {
    throw new Error('TEST_DATABASE_URL must point to a uniquely named *_test_run_* database')
  }

  if (!String(baseUrl ?? '').trim()) {
    throw new Error('MINIPROGRAM_REQUIRE_REAL_API=1 requires MINIPROGRAM_TEST_BASE_URL')
  }
}

export async function verifyIsolatedBackendIdentity({ baseUrl, testDatabaseUrl, token, fetchImpl = fetch }) {
  assertIsolatedContractEnvironment({ baseUrl, testDatabaseUrl, requireRealApi: true })
  if (!String(token ?? '').trim()) {
    throw new Error('real HTTP contracts require ISOLATED_TEST_TOKEN')
  }

  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.split('/').filter(Boolean).at(-1))
  const origin = new URL(baseUrl).origin
  const response = await fetchImpl(`${origin}/ready/identity`, {
    headers: { 'x-isolated-test-token': token }
  })
  const payload = await response.json()
  if (!response.ok || payload?.data?.databaseName !== databaseName) {
    throw new Error('backend database identity does not match the temporary test database')
  }
  return databaseName
}
