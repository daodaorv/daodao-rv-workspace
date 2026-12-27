import { access, constants } from 'node:fs/promises'
import { spawn } from 'node:child_process'

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', shell: false })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} exited with ${code}`)))
  })
}

try {
  for (const dir of ['uploads', 'private-contracts', 'private-vehicle-acceptance', 'private-cooperation-finance']) {
    await access('/app/storage/' + dir, constants.R_OK | constants.W_OK | constants.X_OK)
  }
  console.log('[backend] applying database migrations before startup')
  await run('./node_modules/.bin/prisma', ['migrate', 'deploy'])
  console.log('[backend] migrations applied; starting current image build')
  await run('node', ['dist/src/index.js'])
} catch (error) {
  console.error('[backend] startup blocked before serving traffic')
  console.error(error instanceof Error ? error.message : error)
  console.error('[backend] inspect `npx prisma migrate status` and reconcile failed/drifted migrations before retrying')
  process.exitCode = 1
}
