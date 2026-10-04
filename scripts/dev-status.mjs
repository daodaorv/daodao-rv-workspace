import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

function run(command, args, cwd = root) {
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    const output = error && typeof error === 'object'
      ? [String(error.stdout ?? '').trim(), String(error.stderr ?? '').trim()].filter(Boolean).join('\n')
      : ''
    return output || `不可用：${error instanceof Error ? error.message : String(error)}`
  }
}

async function httpStatus(name, url) {
  try {
    const response = await fetch(url)
    return `${name}: ${response.status} ${url}`
  } catch (error) {
    return `${name}: DOWN ${url} (${error instanceof Error ? error.message : String(error)})`
  }
}

function latestMtime(relativePath) {
  try {
    return statSync(path.join(root, relativePath)).mtime.toISOString()
  } catch {
    return '不可用'
  }
}

const sha = run('git', ['rev-parse', '--short', 'HEAD'])
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version
const docker = run(process.execPath, ['scripts/docker-compose.mjs', 'ps'])
const migration = run(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'status', '--schema', 'prisma/schema.prisma'], path.join(root, 'backend'))

console.log(`workspace: ${root}`)
console.log(`git: ${sha}`)
console.log(`version: ${version}`)
console.log(`backend source: ${latestMtime('backend/src')}`)
console.log(`admin source: ${latestMtime('admin-console/src')}`)
console.log('services:')
console.log(await httpStatus('backend', 'http://127.0.0.1:3001/ready'))
console.log(await httpStatus('admin-console', 'http://127.0.0.1:5175/'))
console.log('database containers:')
console.log(docker || '无返回')
console.log('database migration:')
console.log(migration || '无返回')
console.log('HBuilderX: 小程序和移动管理端的 H5、微信、支付宝产物由 HBuilderX 直接生成，不在本状态检查范围内。')
