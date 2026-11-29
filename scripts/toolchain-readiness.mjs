import { existsSync } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { migrationStatus } from './dev-runtime-config.mjs'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import {
  getDefaultHBuilderXCandidates,
  resolveWechatCli,
  resolveWindowsToolPath
} from './toolchain-smoke.lib.mjs'

const checks = []
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const env = loadWorkspaceEnv()

function add(name, status, detail = '') {
  checks.push({ name, status, detail })
}

function readEnvFile(filePath) {
  return fs.existsSync(filePath) ? parseSimpleEnvSource(fs.readFileSync(filePath, 'utf8')) : {}
}

function loadWorkspaceEnv() {
  return {
    ...readEnvFile(path.join(root, '.env.example')),
    ...readEnvFile(path.join(root, '.env')),
    ...process.env
  }
}

add('node', 'ready', process.version)
const database = migrationStatus(root)
add('local_mysql', database.ok ? 'ready' : 'blocked', database.output)

if (process.platform === 'win32') {
  const hbuilderx = resolveWindowsToolPath({
    configuredPath: env.HBUILDERX_PATH,
    candidates: getDefaultHBuilderXCandidates(env),
    existsSync
  })

  add('hbuilderx', hbuilderx.path ? 'ready' : 'manual', hbuilderx.path || 'set HBUILDERX_PATH to HBuilderX.exe')
} else {
  add('hbuilderx', existsSync(env.HBUILDERX_PATH || '') ? 'ready' : 'manual', '请配置本机 HBuilderX 可执行文件')
}
const wechatCli = resolveWechatCli(env)
add('wechat_devtools', wechatCli ? 'ready' : 'manual', wechatCli || '请通过 WECHAT_DEVTOOLS_PATH 配置本机微信开发者工具 CLI')

for (const check of checks) {
  console.log(`${check.status} ${check.name}${check.detail ? ` - ${check.detail}` : ''}`)
}

if (checks.some((check) => check.status === 'blocked')) process.exit(2)
