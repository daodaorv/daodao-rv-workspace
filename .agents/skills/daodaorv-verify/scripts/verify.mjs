import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const git = (...args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024
})
const scripts = dir => JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8')).scripts

export function plan(files, full = false) {
  const commands = ['npm run lint', 'npm run typecheck', 'npm run build --prefix admin-console']
  const pending = []
  const touches = pattern => files.some(path => pattern.test(path))
  // Only unambiguous presentation and documentation changes may omit the isolated gate.
  const isolated = full || !files.length || touches(/^(backend|shared|db|prisma)\/|contract|契约|跨端|数据库|迁移|(?:^|[/.\-_])api(?:[/.\-_]|$)/i)
    || files.some(path => !/\.(md|css|scss|less)$/i.test(path))
  if (isolated) {
    commands.push('npm test')
    pending.push('核对临时库创建、HTTP 身份和精确清理日志，确认测试实际覆盖变更场景')
  }
  if (!files.length || touches(/^(miniprogram|mobile-admin|shared)\//)) {
    pending.push('涉及小程序或移动管理端时需在 HBuilderX 中人工编译验证，模拟器及真机分别取证')
  }
  if (touches(/^admin-console\//)) pending.push('实测 PC 入口、请求、业务结果及重新加载后的状态')
  if (touches(/payment|refund|wallet|支付|退款/i)) pending.push('核对金额单位、重复提交、回调幂等和失败状态')
  if (touches(/prisma|migration|\.sql$/i)) pending.push('单独核对迁移基线、数据转换与回滚边界，禁止自动迁移开发库')
  return { commands, pending }
}

export function validateScripts(workspace, backend) {
  const chain = workspace.test?.split('&&').map(step => step.trim()) ?? []
  if (!chain.includes('npm --prefix backend test') || !chain.includes('npm run test:isolated-http')
    || backend.test !== 'node ../scripts/run-backend-tests.mjs'
    || workspace['test:isolated-http'] !== 'node scripts/run-isolated-http-tests.mjs') {
    throw new Error('隔离测试入口变化，先复核仓库编排器')
  }
}

function run(command) {
  // Run only fixed commands selected by plan(). No CLI arguments or paths enter the shell.
  const env = { ...process.env }
  delete env.ISOLATED_HTTP_SUITES
  delete env.ADMIN_CONSOLE_E2E_GREP
  const options = { cwd: root, windowsHide: true, stdio: 'inherit', env }
  return process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/c', command.replace(/^npm /, 'npm.cmd ')], options)
    : spawnSync('npm', command.split(' ').slice(1), options)
}

export function execute(commands, invoke) {
  const results = commands.map(command => ({ command, status: '未执行' }))
  for (const item of results) {
    const start = Date.now()
    const result = invoke(item.command)
    item.elapsedMs = Date.now() - start
    item.exitCode = result.status
    item.error = result.error?.code || result.signal || undefined
    item.status = result.status === 0 && !item.error ? '通过' : '失败'
    if (item.status === '失败') break
  }
  return results
}

async function main() {
  const { values } = parseArgs({ options: {
    base: { type: 'string', default: 'HEAD' }, full: { type: 'boolean' }, run: { type: 'boolean' }
  } })
  if (realpathSync(git('rev-parse', '--show-toplevel').trim()) !== realpathSync(root)) throw new Error('仓库根目录不匹配')
  const commit = ref => git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim()
  const head = commit('HEAD')
  const base = commit(values.base)
  const diff = (...range) => git('diff', '--no-renames', '--name-only', '-z', ...range, '--')
  const files = [...new Set([
    base === head ? '' : diff(base, head), diff('--cached', head), diff(),
    git('ls-files', '--others', '--exclude-standard', '-z')
  ].join('\0').split('\0').filter(Boolean))]
  const report = { mode: values.run ? '执行' : '预览', head, base, files, ...plan(files, values.full), results: [] }
  if (values.run) {
    if (report.commands.includes('npm test')) {
      validateScripts(scripts(''), scripts('backend'))
      const { readBackendTestSourceEnvironment, buildTemporaryBackendTestEnvironment } = await import('../../../../scripts/run-backend-tests.mjs')
      const { sourceEnv, dotenvKeys } = readBackendTestSourceEnvironment(root)
      // Reuse the project's local-only URL validation without connecting or persisting credentials.
      buildTemporaryBackendTestEnvironment(sourceEnv, 'preflight', dotenvKeys)
    }
    report.results = execute(report.commands, run)
    const failed = report.results.find(item => item.status === '失败')
    if (failed) process.exitCode = failed.exitCode || 1
  }
  console.log(JSON.stringify(report, null, 2))
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch(error => {
    console.error('验证未完成：', error.message)
    process.exitCode = 1
  })
}
