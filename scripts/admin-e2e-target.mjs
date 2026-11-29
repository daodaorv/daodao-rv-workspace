import { DEFAULT_BACKEND_PORT } from './dev-runtime-config.mjs'
import { assertSafeIsolatedDatabaseName } from './isolated-http-test.lib.mjs'

function readDatabaseName(databaseUrl) {
  let parsed
  try {
    parsed = new URL(databaseUrl)
  } catch {
    throw new Error('PC E2E TEST_DATABASE_URL must be a valid URL')
  }
  if (parsed.protocol !== 'mysql:' || !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) {
    throw new Error('PC E2E requires a local MySQL temporary database')
  }
  return decodeURIComponent(parsed.pathname.split('/').filter(Boolean).at(-1) ?? '')
}

export function resolveAdminE2ETarget(sourceEnv = process.env) {
  if (sourceEnv.ADMIN_CONSOLE_E2E_ISOLATED !== '1') {
    throw new Error('PC E2E must run through the isolated runner')
  }
  if (sourceEnv.ADMIN_CONSOLE_E2E_EXTERNAL_BACKEND !== '1') {
    throw new Error('PC E2E requires the isolated runner identity-checked backend')
  }

  const apiBaseUrl = String(sourceEnv.ADMIN_CONSOLE_E2E_API_BASE_URL ?? '').replace(/\/+$/, '')
  if (!apiBaseUrl) throw new Error('PC E2E isolated runner must provide ADMIN_CONSOLE_E2E_API_BASE_URL')

  let parsed
  try {
    parsed = new URL(apiBaseUrl)
  } catch {
    throw new Error('PC E2E API target must be a valid URL')
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || ['3001', '3201', DEFAULT_BACKEND_PORT, sourceEnv.BACKEND_PORT].includes(parsed.port)) {
    throw new Error('PC E2E cannot target the development backend')
  }
  if (!apiBaseUrl.endsWith('/api')) throw new Error('PC E2E API target must end with /api')

  const backendPort = Number(sourceEnv.ADMIN_CONSOLE_E2E_BACKEND_PORT ?? parsed.port)
  if (!Number.isInteger(backendPort) || backendPort <= 0 || backendPort > 65535 || String(backendPort) !== parsed.port || ['3001', '3201', DEFAULT_BACKEND_PORT, sourceEnv.BACKEND_PORT].includes(String(backendPort))) {
    throw new Error('PC E2E backend port must be an isolated non-development port')
  }

  const databaseUrl = String(sourceEnv.TEST_DATABASE_URL ?? '')
  const databaseName = readDatabaseName(databaseUrl)
  try { assertSafeIsolatedDatabaseName(databaseName) } catch {
    throw new Error('PC E2E must target a registered temporary database')
  }
  if (!sourceEnv.ISOLATED_TEST_TOKEN) {
    throw new Error('PC E2E isolated runner must provide ISOLATED_TEST_TOKEN')
  }

  return { apiBaseUrl, backendPort, databaseName }
}
