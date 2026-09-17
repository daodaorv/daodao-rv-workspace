import { existsSync } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findDocker, findCompose, runSync } from './docker-utils.mjs'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import {
  DEFAULT_HBUILDERX_CANDIDATES,
  DEFAULT_WECHAT_CLI_CANDIDATES,
  resolveWindowsToolPath
} from '../mobile-admin/scripts/toolchain-smoke.lib.mjs'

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

try {
  const docker = findDocker()
  const version = runSync(docker, ['--version'])
  add('docker_cli', version.status === 0 ? 'ready' : 'blocked', version.stdout.trim() || version.stderr.trim())
} catch (error) {
  add('docker_cli', 'blocked', error.message)
}

try {
  const compose = findCompose()
  const version = runSync(compose.command, [...compose.prefixArgs, 'version'])
  add('docker_compose', version.status === 0 ? 'ready' : 'blocked', version.stdout.trim() || version.stderr.trim())
} catch (error) {
  add('docker_compose', 'blocked', error.message)
}

if (process.platform === 'win32') {
  const hbuilderx = resolveWindowsToolPath({
    configuredPath: env.HBUILDERX_PATH,
    candidates: DEFAULT_HBUILDERX_CANDIDATES,
    existsSync
  })
  const wechatDevtools = resolveWindowsToolPath({
    configuredPath: env.WECHAT_DEVTOOLS_PATH,
    candidates: DEFAULT_WECHAT_CLI_CANDIDATES,
    existsSync
  })

  add('hbuilderx', hbuilderx.path ? 'ready' : 'manual', hbuilderx.path || 'set HBUILDERX_PATH to HBuilderX.exe')
  add(
    'wechat_devtools',
    wechatDevtools.path ? 'ready' : 'manual',
    wechatDevtools.path || 'set WECHAT_DEVTOOLS_PATH to cli.bat'
  )
} else {
  add('hbuilderx', existsSync(env.HBUILDERX_PATH || '/Applications/HBuilderX.app') ? 'ready' : 'manual')
  add(
    'wechat_devtools',
    existsSync(env.WECHAT_DEVTOOLS_PATH || '/Applications/wechatwebdevtools.app/Contents/MacOS/cli')
      ? 'ready'
      : 'manual'
  )
}

for (const check of checks) {
  console.log(`${check.status} ${check.name}${check.detail ? ` - ${check.detail}` : ''}`)
}

if (checks.some((check) => check.status === 'blocked')) process.exit(2)
