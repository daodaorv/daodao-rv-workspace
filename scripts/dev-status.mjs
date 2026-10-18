import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readRuntimeConfig, readCommand, migrationStatus, probe } from './dev-runtime-config.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

function run(command, args, cwd = root) {
  const result = readCommand(command, args, cwd)
  if (!result.ok) process.exitCode = 1
  return result.output
}

async function httpStatus(name, url) {
  const result = await probe(url)
  if (!result.ok) process.exitCode = 1
  return `${name}: ${result.output}`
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
const engine = readCommand('docker', ['info', '--format', '{{.ServerVersion}}'], root)
if (!engine.ok) process.exitCode = 1
const migration = migrationStatus(root)
if (!migration.ok) process.exitCode = 1
const config = readRuntimeConfig(root)

console.log(`workspace: ${root}`)
console.log(`git: ${sha}`)
console.log(`version: ${version}`)
console.log(engine.ok ? `Docker 引擎: ${engine.output}` : 'Docker 不可用，请检查 Docker Desktop 和 Linux 引擎。')
console.log(`backend source: ${latestMtime('backend/src')}`)
console.log(`admin source: ${latestMtime('admin-console/src')}`)
console.log('services:')
console.log(await httpStatus('backend', config.readyUrl))
console.log(await httpStatus('admin-console', config.adminUrl))
console.log('database containers:')
console.log(docker || '无返回')
console.log('database migration:')
console.log(migration.output)
console.log('HBuilderX: 小程序和移动管理端的 H5、微信、支付宝产物由 HBuilderX 直接生成，不在本状态检查范围内。')
