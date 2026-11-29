import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'

export const DEFAULT_BACKEND_PORT = '39217'

export function readRuntimeConfig(root, env = process.env) {
  let local = {}
  try { local = parseEnv(readFileSync(path.join(root, '.env'), 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  const value = env.BACKEND_PORT ?? local.BACKEND_PORT ?? DEFAULT_BACKEND_PORT
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error('BACKEND_PORT 必须是 1–65535 的有效宿主端口')
  }
  const port = String(Number(value))
  const backendUrl = `http://127.0.0.1:${port}`
  const readyTimeoutMs = Number(env.DEV_READY_TIMEOUT_MS ?? 60000)
  if (!Number.isFinite(readyTimeoutMs) || readyTimeoutMs <= 0) throw new Error('DEV_READY_TIMEOUT_MS 必须为正数')
  return { port, backendUrl, readyUrl: `${backendUrl}/ready`, apiBaseUrl: `${backendUrl}/api`, adminUrl: 'http://127.0.0.1:5183/', readyTimeoutMs }
}

export function readCommand(command, args, cwd) {
  try {
    return { ok: true, output: execFileSync(command, args, {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, windowsHide: true
    }).trim() }
  } catch {
    // Prisma stderr can contain connection credentials; do not echo it here.
    return { ok: false, output: '检查失败，请核对本地服务及连接配置（敏感连接信息不在此打印）。' }
  }
}

export function migrationStatus(root) {
  let configured
  try {
    const file = parseEnv(readFileSync(path.join(root, 'backend/.env'), 'utf8'))
    configured = new URL(process.env.DATABASE_URL ?? file.DATABASE_URL)
    if (configured.protocol !== 'mysql:' || !['localhost', '127.0.0.1', '[::1]'].includes(configured.hostname) || decodeURIComponent(configured.pathname) !== '/daodao_dev') throw new Error('invalid local target')
  } catch {
    return { ok: false, output: '请在 backend/.env 配置本地 MySQL daodao_dev 数据库连接。连接信息不会打印。' }
  }
  const result = readCommand(process.execPath, [
    'node_modules/prisma/build/index.js', 'migrate', 'status', '--schema', 'prisma/schema.prisma'
  ], path.join(root, 'backend'))
  const ok = result.ok && /Database schema is up to date/i.test(result.output)
  return { ok, output: ok ? '数据库迁移已同步（只读检查）。' : '迁移状态未通过：可能存在待迁移、失败迁移或数据库连接异常；请审查迁移影响并按需备份后使用经审查的显式迁移命令。启动器不会自动迁移。' }
}

export async function probe(url, timeoutMs = 5000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    return { ok: response.ok, output: `${response.status} ${url}` }
  } catch {
    return { ok: false, output: `DOWN ${url}` }
  }
}
