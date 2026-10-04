import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('..', import.meta.url)
const rootPath = fileURLToPath(root)

function start(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: rootPath,
    stdio: 'inherit',
    shell: false,
    ...options
  })
  child.on('exit', (code) => {
    console.log(`${name} exited with ${code}`)
  })
  return child
}

const node = process.execPath
const compose = start('postgres', node, ['scripts/docker-compose.mjs', 'up', '-d', 'postgres'])
await new Promise((resolve, reject) => {
  compose.once('error', reject)
  compose.once('exit', code => code === 0 ? resolve() : reject(new Error(`postgres 启动失败，退出码 ${code}`)))
})

const migrate = start('database-migrate', node, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: path.join(rootPath, 'backend') })
await new Promise((resolve, reject) => {
  migrate.once('error', reject)
  migrate.once('exit', code => code === 0 ? resolve() : reject(new Error(`数据库迁移失败，退出码 ${code}`)))
})

start('backend', node, ['node_modules/tsx/dist/cli.mjs', 'watch', 'src/index.ts'], { cwd: path.join(rootPath, 'backend') })
start('admin-console', node, ['node_modules/vite/bin/vite.js', '--host', '0.0.0.0', '--port', '5175', '--strictPort'], { cwd: path.join(rootPath, 'admin-console') })

console.log('本地 PC/后端开发服务已请求启动：backend http://127.0.0.1:3001，admin-console http://127.0.0.1:5175')
console.log('小程序和移动管理端请使用 HBuilderX 根据当前源码生成 H5、微信或支付宝产物。')
