import { existsSync } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from './docker-utils.mjs'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import {
  DEFAULT_HBUILDERX_CANDIDATES,
  resolveWindowsToolPath
} from '../mobile-admin/scripts/toolchain-smoke.lib.mjs'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const env = loadWorkspaceEnv()
const target = process.argv[2] || 'all'
const hbuilderx =
  process.platform === 'win32'
    ? resolveWindowsToolPath({
        configuredPath: env.HBUILDERX_PATH,
        candidates: DEFAULT_HBUILDERX_CANDIDATES,
        existsSync
      }).path
    : env.HBUILDERX_PATH || '/Applications/HBuilderX.app'

const projects = {
  miniprogram: path.join(root, 'miniprogram'),
  'mobile-admin': path.join(root, 'mobile-admin')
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

if (!existsSync(hbuilderx)) {
  throw new Error(`HBuilderX app not found: ${hbuilderx}`)
}

const selected = target === 'all' ? Object.entries(projects) : [[target, projects[target]]]
if (!selected[0]?.[1]) {
  throw new Error(`unknown target: ${target}. Use miniprogram, mobile-admin, or all.`)
}

for (const [name, projectPath] of selected) {
  console.log(`opening ${name} in HBuilderX: ${projectPath}`)
  if (process.platform === 'win32') {
    await run(hbuilderx, [projectPath])
  } else {
    await run('open', ['-a', hbuilderx, projectPath])
  }
}
