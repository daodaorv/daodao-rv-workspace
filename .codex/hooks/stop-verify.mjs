import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const cwd = process.cwd()
const run = (file, args) => execFileSync(file, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const runNpm = args => process.platform === 'win32'
  ? execFileSync(process.env.ComSpec, ['/d', '/s', '/c', `npm.cmd ${args.join(' ')}`], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  : run('npm', args)
const changed = run('git', ['diff', '--name-only', 'HEAD']).split(/\r?\n/).filter(Boolean)
const code = changed.some(file => /\.(c|m)?tsx?|vue$/.test(file) || /(^|\/)(backend|admin-console|mobile-admin|miniprogram)\//.test(file))
const security = changed.some(file => /(^|\/)(package(-lock)?\.json|.*\.env|.*auth.*|.*security.*|.*payment.*|.*upload.*)/i.test(file))
const checks = ['git diff --check']
run('git', ['diff', '--check'])
if (code) {
  runNpm(['run', 'lint'])
  runNpm(['run', 'typecheck'])
  checks.push('npm run lint', 'npm run typecheck')
}
if (security && changed.some(file => /package-lock\.json$/.test(file))) {
  runNpm(['audit', '--omit=dev', '--audit-level=high'])
  checks.push('npm audit --omit=dev --audit-level=high')
}
const message = `验证完成：${checks.join('、')}`
appendFileSync(process.env.TEMP + '\\codex-daodaorv-hook.log', `${new Date().toISOString()} Stop ${message}\n`)
process.stdout.write(JSON.stringify({ systemMessage: message }))
