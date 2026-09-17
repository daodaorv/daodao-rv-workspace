import { findDocker, run, runSync } from './docker-utils.mjs'

const root = new URL('..', import.meta.url)
const docker = findDocker()
const image = process.env.BACKEND_BASE_IMAGE || 'daodao-backend-base:24-alpine'
const source = process.env.BACKEND_BASE_IMAGE_SOURCE || 'node:24-alpine'

const existing = runSync(docker, ['image', 'inspect', image], { cwd: root })
if (existing.status === 0) {
  console.log(`backend base image ready: ${image}`)
  process.exit(0)
}

console.log(`building backend base image ${image} from ${source}`)
await run(docker, [
  'build',
  '-f',
  'backend/Dockerfile.base',
  '--build-arg',
  `NODE_IMAGE=${source}`,
  '-t',
  image,
  '.'
], { cwd: root })

