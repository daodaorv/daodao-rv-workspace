import { run } from './docker-utils.mjs'
import { assertTestDataMutationAllowed } from '../backend/src/lib/test-data-mutation-guard.js'

const root = new URL('..', import.meta.url)
const backend = new URL('../backend', import.meta.url)
const npmCli = process.env.npm_execpath
if (!npmCli) {
  throw new Error('npm_execpath is required to reset test data')
}

if (process.env.TEST_DATABASE_URL?.trim()) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL.trim()
}

assertTestDataMutationAllowed()

await run('node', ['scripts/docker-compose.mjs', 'up', '-d', 'postgres'], { cwd: root })
await run(process.execPath, [npmCli, '--prefix', 'backend', 'run', 'prisma:generate'], { cwd: root })
await run(process.execPath, [npmCli, 'exec', '--', 'prisma', 'migrate', 'reset', '--force', '--skip-seed'], { cwd: backend })
await run(process.execPath, [npmCli, '--prefix', 'backend', 'run', 'prisma:seed'], { cwd: root })
await run(process.execPath, [npmCli, '--prefix', 'backend', 'run', 'prisma:seed:manual'], { cwd: root })

console.log('local PostgreSQL schema, base seed, and manual verification data are ready.')
