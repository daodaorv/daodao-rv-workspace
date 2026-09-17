import { existsSync } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from './docker-utils.mjs'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import {
  DEFAULT_WECHAT_CLI_CANDIDATES,
  resolveWindowsToolPath
} from '../mobile-admin/scripts/toolchain-smoke.lib.mjs'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const env = loadWorkspaceEnv()
const target = process.argv[2] || 'all'
const cli =
  process.platform === 'win32'
    ? resolveWindowsToolPath({
        configuredPath: env.WECHAT_DEVTOOLS_PATH || env.WECHAT_DEVTOOLS_CLI,
        candidates: DEFAULT_WECHAT_CLI_CANDIDATES,
        existsSync
      }).path
    : env.WECHAT_DEVTOOLS_PATH ||
      env.WECHAT_DEVTOOLS_CLI ||
      '/Applications/wechatwebdevtools.app/Contents/MacOS/cli'

const projects = {
  miniprogram: path.join(root, 'miniprogram', 'unpackage', 'dist', 'dev', 'mp-weixin'),
  'mobile-admin': path.join(root, 'mobile-admin', 'unpackage', 'dist', 'dev', 'mp-weixin')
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

if (!existsSync(cli)) {
  throw new Error(`WeChat DevTools CLI not found: ${cli}`)
}

const selected = target === 'all' ? Object.entries(projects) : [[target, projects[target]]]
if (!selected[0]?.[1]) {
  throw new Error(`unknown target: ${target}. Use miniprogram, mobile-admin, or all.`)
}

for (const [name, projectPath] of selected) {
  if (!existsSync(projectPath)) {
    throw new Error(`${name} mp-weixin output not found: ${projectPath}`)
  }

  if (name === 'mobile-admin') {
    await run(process.execPath, ['scripts/patch-runtime-socket.mjs'], {
      cwd: path.join(root, 'mobile-admin')
    })
  }

  console.log(`opening ${name} in WeChat DevTools: ${projectPath}`)
  if (process.platform === 'win32') {
    await run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `& '${cli.replaceAll("'", "''")}' open --project '${projectPath.replaceAll("'", "''")}'`
    ])
  } else {
    await run(cli, ['open', '--project', projectPath])
  }
}
