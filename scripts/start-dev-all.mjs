import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readRuntimeConfig, migrationStatus, probe } from './dev-runtime-config.mjs'

const rootPath = fileURLToPath(new URL('..', import.meta.url))
const children = []
let stopping = false
let childFailure

function stop() {
  stopping = true
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
}

function start(name, args, options) {
  const child = spawn(process.execPath, args, { stdio: 'inherit', shell: false, windowsHide: true, ...options })
  children.push(child)
  const fail = () => {
    if (stopping) return
    childFailure = new Error(`${name} 进程退出或启动失败，请检查端口占用和运行日志。`)
    console.error(childFailure.message)
    process.exitCode = 1
    stop()
  }
  child.once('error', fail)
  child.once('exit', fail)
}

async function waitReady(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (stopping) throw childFailure ?? new Error('启动已取消。')
    if (childFailure) throw childFailure
    const result = await probe(url, Math.max(1, Math.min(5000, deadline - Date.now())))
    if (childFailure) throw childFailure
    if (stopping) throw new Error('启动已取消。')
    if (result.ok) return
    await new Promise(resolve => setTimeout(resolve, Math.min(500, Math.max(1, deadline - Date.now()))))
  }
  throw new Error(`服务未在限定时间内就绪：${url}`)
}

try {
  const config = readRuntimeConfig(rootPath)
  const migration = migrationStatus(rootPath)
  if (!migration.ok) throw new Error(migration.output)
  const backendReady = (await probe(config.readyUrl)).ok
  const adminReady = (await probe(config.adminUrl)).ok
  process.once('SIGINT', () => { process.exitCode = 130; stop() })
  process.once('SIGTERM', () => { process.exitCode = 143; stop() })
  if (!backendReady) {
    start('后端', ['node_modules/tsx/dist/cli.mjs', 'watch', 'src/index.ts'], {
      cwd: path.join(rootPath, 'backend'), env: { ...process.env, HANDOFF_SERVICES_ENABLED: 'true', PORT: config.port }
    })
    await waitReady(config.readyUrl, config.readyTimeoutMs)
  }
  if (!adminReady) {
    start('PC 管理端', ['node_modules/vite/bin/vite.js', '--host', '0.0.0.0', '--port', '5183', '--strictPort'], {
      cwd: path.join(rootPath, 'admin-console'), env: { ...process.env, VITE_HANDOFF_SERVICES_ENABLED: 'true', VITE_API_BASE_URL: config.apiBaseUrl }
    })
    await waitReady(config.adminUrl, config.readyTimeoutMs)
  }
  if (childFailure || stopping) throw childFailure ?? new Error('启动已取消。')
  console.log(`本地 PC/后端开发服务已就绪：backend ${config.backendUrl}${backendReady ? '（已运行）' : '（本次启动）'}，admin-console ${config.adminUrl}${adminReady ? '（已运行）' : '（本次启动）'}`)
  console.log('小程序和移动管理端请使用 HBuilderX 根据当前源码生成 H5、微信或支付宝产物。')
} catch (error) {
  console.error(error.message)
  process.exitCode ||= 1
  stop()
}
