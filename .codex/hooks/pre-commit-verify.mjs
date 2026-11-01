import { execFileSync } from 'node:child_process'

const input = await new Promise(resolve => {
  let value = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', chunk => { value += chunk })
  process.stdin.on('end', () => resolve(value))
})
let payload
try { payload = JSON.parse(input) } catch { process.exit(0) }
const command = String(payload?.tool_input?.command ?? '')
if (!/\bgit\s+(commit|merge|rebase)\b/.test(command)) process.exit(0)
const cwd = process.cwd()
const run = (file, args) => execFileSync(file, args, { cwd, encoding: 'utf8', stdio: 'inherit' })
const runNpm = args => process.platform === 'win32'
  ? execFileSync(process.env.ComSpec, ['/d', '/s', '/c', `npm.cmd ${args.join(' ')}`], { cwd, encoding: 'utf8', stdio: 'inherit' })
  : run('npm', args)
run('git', ['diff', '--check'])
runNpm(['run', 'lint'])
runNpm(['run', 'typecheck'])
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: '提交前最终 lint、typecheck 与 diff 校验已通过。' } }))
