import { findCompose, run } from './docker-utils.mjs'

const root = new URL('..', import.meta.url)
const compose = findCompose()
const args = [...compose.prefixArgs, '-f', 'docker-compose.yml', ...process.argv.slice(2)]

await run(compose.command, args, { cwd: root })

