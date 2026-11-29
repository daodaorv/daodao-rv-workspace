import { existsSync } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from './docker-utils.mjs'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import { resolveWechatCli } from './toolchain-smoke.lib.mjs'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const env = loadWorkspaceEnv()
const target = process.argv[2] || 'all'
const cli = resolveWechatCli(env)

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

if (!cli) {
  throw new Error('未找到微信开发者工具 CLI，请通过 WECHAT_DEVTOOLS_PATH 指定本机可执行文件。')
}

const selected = target === 'all' ? Object.entries(projects) : [[target, projects[target]]]
if (!selected[0]?.[1]) {
  throw new Error(`unknown target: ${target}. Use miniprogram, mobile-admin, or all.`)
}

for (const [name, projectPath] of selected) {
  if (!existsSync(projectPath)) {
    throw new Error(`${name} mp-weixin output not found: ${projectPath}`)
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
