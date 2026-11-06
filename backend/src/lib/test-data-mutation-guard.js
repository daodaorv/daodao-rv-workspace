export function assertTestDataMutationAllowed(env = process.env) {
  const nodeEnv = String(env.NODE_ENV ?? '').trim().toLowerCase()
  if (!['development', 'test'].includes(nodeEnv)) {
    throw new Error('test data mutation requires NODE_ENV=development or test')
  }

  if (env.ALLOW_TEST_DATA_MUTATION !== 'true') {
    throw new Error('test data mutation requires ALLOW_TEST_DATA_MUTATION=true')
  }

  let databaseName = ''
  try {
    const databaseUrl = new URL(String(env.DATABASE_URL ?? ''))
    databaseName = decodeURIComponent(
      databaseUrl.pathname.split('/').filter(Boolean).at(-1) ?? ''
    )
  } catch {
    throw new Error('test data mutation requires a valid DATABASE_URL')
  }

  const isDevelopmentDatabase = nodeEnv === 'development' && databaseName === 'daodao_dev'
  const isIsolatedTestDatabase = /_test_run_[a-z0-9][a-z0-9-]{2,63}$/.test(databaseName)
  if (!isDevelopmentDatabase && !isIsolatedTestDatabase) {
    throw new Error('test data mutation requires a uniquely named *_test_run_* database')
  }

  return {
    nodeEnv,
    databaseName
  }
}
