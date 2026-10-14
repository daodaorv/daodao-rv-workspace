import { existsSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'

function configuredCandidates() {
  const windowsDockerRoot = process.platform === 'win32'
    ? process.env.ProgramFiles || process.env.ProgramW6432
    : ''
  return {
    docker: [
      process.env.DOCKER,
      windowsDockerRoot && `${windowsDockerRoot}\\Docker\\Docker\\resources\\bin\\docker.exe`
    ].filter(Boolean),
    compose: [
      process.env.DOCKER_COMPOSE,
      windowsDockerRoot && `${windowsDockerRoot}\\Docker\\Docker\\resources\\cli-plugins\\docker-compose.exe`
    ].filter(Boolean)
  }
}

function commandExists(command) {
  const result =
    process.platform === 'win32'
      ? spawnSync('where.exe', [command], { encoding: 'utf8' })
      : spawnSync('sh', ['-lc', `command -v ${command}`], { encoding: 'utf8' })

  return result.status === 0 ? result.stdout.trim().split(/\r?\n/)[0] : ''
}

export function findDocker() {
  const fromPath = commandExists('docker')
  if (fromPath) return fromPath

  for (const candidate of configuredCandidates().docker) {
    if (candidate && existsSync(candidate)) return candidate
  }

  throw new Error('Docker CLI not found. Install Docker Desktop or set DOCKER=/path/to/docker.')
}

export function findCompose() {
  const fromPath = commandExists('docker-compose')
  if (fromPath) return { command: fromPath, prefixArgs: [] }

  for (const candidate of configuredCandidates().compose) {
    if (candidate && existsSync(candidate)) return { command: candidate, prefixArgs: [] }
  }

  const docker = findDocker()
  return { command: docker, prefixArgs: ['compose'] }
}

export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      shell: false,
      ...options,
      env: {
        ...process.env,
        PATH: process.env.PATH || '',
        ...options.env
      }
    })

    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} ${args.join(' ')} exited with ${code}`))
    })
  })
}

export function runSync(command, args, options = {}) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    ...options,
    env: {
      ...process.env,
      PATH: process.env.PATH || '',
      ...options.env
    }
  })
}
