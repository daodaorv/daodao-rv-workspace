import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { findDocker } from './docker-utils.mjs'
import { readRuntimeConfig, probe } from './dev-runtime-config.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const backendRoot = path.join(root, 'backend')
const docker = findDocker()

function runDocker(args, options = {}) {
  return spawnSync(docker, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: options.stdio ?? 'inherit',
    timeout: options.timeout ?? 120000,
    windowsHide: true,
    env: { ...process.env, ...options.env },
  })
}

function runNode(args, options = {}) {
  return spawnSync(process.execPath, args, {
    cwd: options.cwd ?? root,
    encoding: 'utf8',
    stdio: options.stdio ?? 'inherit',
    timeout: options.timeout ?? 120000,
    windowsHide: true,
    env: { ...process.env, ...options.env },
  })
}

function fail(message) {
  console.error(`[docker:up] ${message}`)
  process.exit(1)
}

function compose(args) {
  const result = runNode(['scripts/docker-compose.mjs', ...args])
  if (result.status !== 0) fail('Compose 命令失败，请检查 Docker Desktop Linux 引擎、上下文和端口。')
}

function inspect(format) {
  const result = runDocker(['inspect', 'daodao-postgres', '--format', format], { stdio: 'pipe' })
  return result.status === 0 ? result.stdout.trim() : ''
}

async function waitForPostgres() {
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    const state = inspect('{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}')
    if (state === 'running healthy') return
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  fail('PostgreSQL 容器未在 60 秒内达到 healthy。未删除数据卷，请检查 docker logs daodao-postgres。')
}

function verifyDocker() {
  const version = runDocker(['version', '--format', '{{.Server.Version}}'], { stdio: 'pipe' })
  if (version.status !== 0 || !version.stdout.trim()) {
    fail('Docker Desktop 或 Linux 引擎不可用。请先启动 Docker Desktop，并确认当前上下文为 desktop-linux。')
  }
  const context = runDocker(['context', 'show'], { stdio: 'pipe' })
  if (context.status !== 0 || context.stdout.trim() !== 'desktop-linux') {
    fail(`当前 Docker 上下文为“${context.stdout.trim() || '不可用'}”，项目要求 desktop-linux。请执行：docker context use desktop-linux`)
  }
}

function verifyPostgresOwnership() {
  const workdir = inspect('{{index .Config.Labels "com.docker.compose.project.working_dir"}}')
  const expected = root.replaceAll('/', '\\').replace(/\\+$/, '')
  if (workdir && workdir.toLowerCase() !== expected.toLowerCase()) {
    fail(`daodao-postgres 属于其他工作区：${workdir}。请先核对容器和数据卷归属；脚本不会自动删除或覆盖它。`)
  }
}

function verifyMigrations() {
  const result = runNode([
    'node_modules/prisma/build/index.js', 'migrate', 'status', '--schema', 'prisma/schema.prisma',
  ], { cwd: backendRoot, stdio: 'pipe', timeout: 60000 })
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  if (result.status !== 0 || !/Database schema is up to date/i.test(output)) {
    fail('数据库迁移未通过只读检查。不会自动部署 pending migration；请先审查迁移影响后再执行受控迁移。')
  }
}

async function main() {
  verifyDocker()
  const config = readRuntimeConfig(root)

  // 先只启动数据库，确认容器归属、健康状态和迁移，再重建后端镜像。
  verifyPostgresOwnership()
  compose(['up', '-d', 'postgres'])
  await waitForPostgres()
  verifyPostgresOwnership()
  verifyMigrations()

  // 每次调用都显式 --build，确保后端 src、Prisma schema/migrations 和 entrypoint 进入最新镜像。
  compose(['up', '-d', '--build', 'backend'])
  const deadline = Date.now() + config.readyTimeoutMs
  while (Date.now() < deadline) {
    const result = await probe(config.readyUrl, Math.min(5000, deadline - Date.now()))
    if (result.ok) {
      const image = runDocker(['inspect', 'daodao-backend', '--format', '{{.Image}}'], { stdio: 'pipe' })
      console.log(`[docker:up] 后端镜像已重建：${image.stdout.trim()}`)
      console.log(`[docker:up] 后端已就绪：${config.readyUrl}`)
      return
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  fail(`后端未在限定时间内就绪：${config.readyUrl}。请检查 docker logs daodao-backend。`)
}

await main()
