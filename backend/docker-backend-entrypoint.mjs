import { spawn } from 'node:child_process'

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', shell: false })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} exited with ${code}`)))
  })
}

try {
  console.log('[backend] applying database migrations before startup')
  await run('npx', ['prisma', 'migrate', 'deploy'])
  console.log('[backend] migrations applied; starting current image build')
  await run('node', ['dist/src/index.js'])
} catch (error) {
  console.error('[backend] startup blocked before serving traffic')
  console.error(error instanceof Error ? error.message : error)
  console.error('[backend] inspect `npx prisma migrate status` and reconcile failed/drifted migrations before retrying')
  process.exitCode = 1
}
