import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import {
  DEFAULT_HBUILDERX_CANDIDATES,
  resolveWindowsToolPath
} from '../mobile-admin/scripts/toolchain-smoke.lib.mjs'

const root = new URL('..', import.meta.url)
const rootPath = fileURLToPath(root)
const env = loadWorkspaceEnv()
const miniprogramPath = fileURLToPath(new URL('../miniprogram', import.meta.url))
const mobileAdminPath = fileURLToPath(new URL('../mobile-admin', import.meta.url))

function readEnvFile(filePath) {
  return fs.existsSync(filePath) ? parseSimpleEnvSource(fs.readFileSync(filePath, 'utf8')) : {}
}

function loadWorkspaceEnv() {
  return {
    ...readEnvFile(path.join(rootPath, '.env.example')),
    ...readEnvFile(path.join(rootPath, '.env')),
    ...process.env
  }
}

function start(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: false,
    ...options
  })
  child.on('exit', (code) => {
    console.log(`${name} exited with ${code}`)
  })
  return child
}

start('backend', 'npm', ['--prefix', 'backend', 'run', 'dev'])
start('admin-console', 'npm', ['--prefix', 'admin-console', 'run', 'dev', '--', '--host', '0.0.0.0'])

if (process.platform === 'win32') {
  const hbuilderx = resolveWindowsToolPath({
    configuredPath: env.HBUILDERX_PATH,
    candidates: DEFAULT_HBUILDERX_CANDIDATES,
    existsSync
  }).path

  if (hbuilderx) {
    start('hbuilderx-miniprogram', hbuilderx, [miniprogramPath])
    start('hbuilderx-mobile-admin', hbuilderx, [mobileAdminPath])
  }
} else if (existsSync('/Applications/HBuilderX.app')) {
  start('hbuilderx-miniprogram', 'open', ['-a', '/Applications/HBuilderX.app', miniprogramPath])
  start('hbuilderx-mobile-admin', 'open', ['-a', '/Applications/HBuilderX.app', mobileAdminPath])
}

console.log('dev services requested: backend http://127.0.0.1:3001, admin-console http://127.0.0.1:5175')
