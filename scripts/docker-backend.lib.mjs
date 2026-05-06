import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_BACKEND_PORT = '3001'
export const BACKEND_CONTAINER_PORT = '3001'
export const DEFAULT_BACKEND_BASE_IMAGE = 'daodao-backend-base:24-alpine'
export const DEFAULT_BACKEND_BASE_IMAGE_SOURCE =
  'node:24-alpine@sha256:d1b3b4da11eefd5941e7f0b9cf17783fc99d9c6fc34884a665f40a06dbdfc94f'

function normalizeString(value, fallback = '') {
  if (typeof value !== 'string') {
    return fallback
  }

  const trimmed = value.trim()
  return trimmed || fallback
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function normalizeEnvValue(value) {
  const trimmed = value.trim()

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }

  return trimmed
}

export function parseSimpleEnvSource(source = '') {
  const env = {}

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    const separatorIndex = line.indexOf('=')
    if (separatorIndex === -1) {
      continue
    }

    const key = line.slice(0, separatorIndex).trim()
    if (!key) {
      continue
    }

    env[key] = normalizeEnvValue(line.slice(separatorIndex + 1))
  }

  return env
}

function readSimpleEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {}
  }

  return parseSimpleEnvSource(fs.readFileSync(filePath, 'utf8'))
}

export function loadWorkspaceDockerEnv({ workspaceRoot = process.cwd(), processEnv = process.env } = {}) {
  return {
    ...readSimpleEnvFile(path.join(workspaceRoot, '.env.example')),
    ...readSimpleEnvFile(path.join(workspaceRoot, '.env')),
    ...processEnv
  }
}

export function resolveBackendDockerSettings(env = process.env) {
  return {
    backendPort: normalizeString(env.BACKEND_PORT, DEFAULT_BACKEND_PORT),
    backendBaseImage: normalizeString(env.BACKEND_BASE_IMAGE, DEFAULT_BACKEND_BASE_IMAGE),
    backendBaseImageSource: normalizeString(
      env.BACKEND_BASE_IMAGE_SOURCE,
      DEFAULT_BACKEND_BASE_IMAGE_SOURCE
    ),
    backendBaseImageTar: normalizeString(env.BACKEND_BASE_IMAGE_TAR, '')
  }
}

export function composePublishesBackendPort(composePsOutput, backendPort) {
  if (!composePsOutput || !backendPort) {
    return false
  }

  const hostPort = escapeRegExp(backendPort)
  const containerPort = escapeRegExp(BACKEND_CONTAINER_PORT)
  const publishedPortPattern = new RegExp(`(?:0\\.0\\.0\\.0:|\\[::\\]:)${hostPort}->${containerPort}/tcp`)

  return publishedPortPattern.test(composePsOutput)
}

export function createBackendBaseImagePrepareFailureMessage({
  backendBaseImage,
  backendBaseImageSource,
  backendBaseImageTar,
  cause
}) {
  const helpLines = [
    `Unable to prepare backend base image alias: ${backendBaseImage}`,
    `Configured source image: ${backendBaseImageSource}`,
    'Common causes:',
    '- BACKEND_BASE_IMAGE_SOURCE still points to a public registry that this machine cannot reach.',
    '- BACKEND_BASE_IMAGE_TAR points to a missing or mismatched docker save archive.',
    '- BACKEND_BASE_IMAGE expects a local alias image, but docker:prepare has not tagged it yet.',
    'Recommended fixes:',
    '1. Set BACKEND_BASE_IMAGE_SOURCE in E:\\daodaorv\\.env to a reachable private registry tag or digest.',
    '2. Or set BACKEND_BASE_IMAGE_TAR in E:\\daodaorv\\.env to a docker save archive that contains the source image.',
    '3. Then rerun npm run docker:prepare or npm run docker:up from E:\\daodaorv.'
  ]

  if (backendBaseImageTar) {
    helpLines.push(`Current BACKEND_BASE_IMAGE_TAR=${backendBaseImageTar}`)
  }

  if (cause) {
    helpLines.push(`Underlying error: ${cause.message || cause}`)
  }

  return helpLines.join('\n')
}

export function createBackendPortConflictMessage({ backendPort, composePsOutput }) {
  const composeSummary = composePsOutput?.trim() || '(docker compose ps unavailable)'

  return [
    `BACKEND_PORT=${backendPort} is already occupied by a non-compose process, so Docker verification would be unreliable.`,
    'Stop the manually started backend process first, or change BACKEND_PORT in E:\\daodaorv\\.env to a free host port.',
    'If you believe compose already owns the port, run docker compose ps and verify the backend PORTS column shows a real host mapping.',
    `Current docker compose ps output:\n${composeSummary}`
  ].join('\n')
}
