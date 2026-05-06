import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DEFAULT_BACKEND_BASE_IMAGE,
  DEFAULT_BACKEND_BASE_IMAGE_SOURCE,
  DEFAULT_BACKEND_PORT,
  composePublishesBackendPort,
  createBackendBaseImagePrepareFailureMessage,
  createBackendPortConflictMessage,
  loadWorkspaceDockerEnv,
  parseSimpleEnvSource,
  resolveBackendDockerSettings
} from './docker-backend.lib.mjs'

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('parseSimpleEnvSource reads simple .env assignments without shell expansion', () => {
  assert.deepEqual(
    parseSimpleEnvSource(`
# comments are ignored
BACKEND_PORT=3101
BACKEND_BASE_IMAGE = daodao-backend-base:24-alpine
BACKEND_BASE_IMAGE_SOURCE = registry.internal.local/daodao/node:24
BACKEND_BASE_IMAGE_TAR= E:\\images\\backend-base.tar
INVALID_LINE
`),
    {
      BACKEND_PORT: '3101',
      BACKEND_BASE_IMAGE: 'daodao-backend-base:24-alpine',
      BACKEND_BASE_IMAGE_SOURCE: 'registry.internal.local/daodao/node:24',
      BACKEND_BASE_IMAGE_TAR: 'E:\\images\\backend-base.tar'
    }
  )
})

test('loadWorkspaceDockerEnv merges .env.example, .env, and process env in runtime precedence order', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'daodao-docker-env-'))

  fs.writeFileSync(
    path.join(tempDir, '.env.example'),
    [
      'BACKEND_PORT=3001',
      'BACKEND_BASE_IMAGE=daodao-backend-base:24-alpine',
      'BACKEND_BASE_IMAGE_SOURCE=node:24-alpine@sha256:example',
      'BACKEND_BASE_IMAGE_TAR='
    ].join('\n')
  )
  fs.writeFileSync(
    path.join(tempDir, '.env'),
    [
      'BACKEND_PORT=3101',
      'BACKEND_BASE_IMAGE=daodao-backend-base:24-alpine',
      'BACKEND_BASE_IMAGE_SOURCE=registry.internal.local/daodao/node:24',
      'BACKEND_BASE_IMAGE_TAR=E:\\images\\backend-base.tar'
    ].join('\n')
  )

  assert.deepEqual(
    resolveBackendDockerSettings(
      loadWorkspaceDockerEnv({
        workspaceRoot: tempDir,
        processEnv: {
          BACKEND_PORT: '3201'
        }
      })
    ),
    {
      backendPort: '3201',
      backendBaseImage: 'daodao-backend-base:24-alpine',
      backendBaseImageSource: 'registry.internal.local/daodao/node:24',
      backendBaseImageTar: 'E:\\images\\backend-base.tar'
    }
  )
})

test('resolveBackendDockerSettings falls back to pinned defaults', () => {
  assert.deepEqual(resolveBackendDockerSettings({}), {
    backendPort: DEFAULT_BACKEND_PORT,
    backendBaseImage: DEFAULT_BACKEND_BASE_IMAGE,
    backendBaseImageSource: DEFAULT_BACKEND_BASE_IMAGE_SOURCE,
    backendBaseImageTar: ''
  })
})

test('resolveBackendDockerSettings trims configured values', () => {
  assert.deepEqual(
    resolveBackendDockerSettings({
      BACKEND_PORT: ' 3101 ',
      BACKEND_BASE_IMAGE: ' daodao-backend-base:24-alpine ',
      BACKEND_BASE_IMAGE_SOURCE: ' registry.example.com/daodao/backend-base:24 ',
      BACKEND_BASE_IMAGE_TAR: ' E:\\images\\backend-base.tar '
    }),
    {
      backendPort: '3101',
      backendBaseImage: 'daodao-backend-base:24-alpine',
      backendBaseImageSource: 'registry.example.com/daodao/backend-base:24',
      backendBaseImageTar: 'E:\\images\\backend-base.tar'
    }
  )
})

test('composePublishesBackendPort only returns true for a real host mapping', () => {
  const publishedOutput = `
NAME              IMAGE                COMMAND                  SERVICE    CREATED          STATUS                    PORTS
daodao-backend    daodaorv-backend     "docker-entrypoint..."   backend    21 seconds ago   Up 14 seconds (healthy)   0.0.0.0:3001->3001/tcp, [::]:3001->3001/tcp
`
  const internalOnlyOutput = `
NAME              IMAGE                COMMAND                  SERVICE    CREATED         STATUS                   PORTS
daodao-backend    daodaorv-backend     "docker-entrypoint..."   backend    4 minutes ago   Up 4 minutes (healthy)   3001/tcp
`

  assert.equal(composePublishesBackendPort(publishedOutput, '3001'), true)
  assert.equal(composePublishesBackendPort(internalOnlyOutput, '3001'), false)
  assert.equal(composePublishesBackendPort('', '3001'), false)
})

test('createBackendPortConflictMessage points to the likely remediation', () => {
  const message = createBackendPortConflictMessage({
    backendPort: '3001',
    composePsOutput: 'daodao-backend 3001/tcp'
  })

  assert.match(message, /3001/)
  assert.match(message, /docker compose ps/i)
  assert.match(message, /E:\\daodaorv\\.env/)
})

test('createBackendBaseImagePrepareFailureMessage explains source and tar fallbacks', () => {
  const message = createBackendBaseImagePrepareFailureMessage({
    backendBaseImage: 'daodao-backend-base:24-alpine',
    backendBaseImageSource: 'registry.internal.local/daodao/node:24',
    backendBaseImageTar: 'E:\\images\\backend-base.tar',
    cause: new Error('network timeout')
  })

  assert.match(message, /BACKEND_BASE_IMAGE_SOURCE/)
  assert.match(message, /BACKEND_BASE_IMAGE_TAR/)
  assert.match(message, /registry.internal.local/)
  assert.match(message, /network timeout/)
})

test('docker compose keeps backend container port independent from host BACKEND_PORT', () => {
  const composeSource = fs.readFileSync(path.join(workspaceRoot, 'docker-compose.yml'), 'utf8')

  assert.match(composeSource, /PORT:\s+3001/)
  assert.doesNotMatch(composeSource, /PORT:\s+\$\{BACKEND_PORT/)
  assert.match(composeSource, /"\$\{BACKEND_PORT:-3001\}:3001"/)
})

test('docker compose no longer defaults backend build arg to public node image', () => {
  const composeSource = fs.readFileSync(path.join(workspaceRoot, 'docker-compose.yml'), 'utf8')

  assert.match(composeSource, /\$\{BACKEND_BASE_IMAGE:-daodao-backend-base:24-alpine\}/)
  assert.doesNotMatch(composeSource, /node:24-alpine@sha256/)
})

test('backend Dockerfile defaults to the local backend base image alias', () => {
  const dockerfileSource = fs.readFileSync(path.join(workspaceRoot, 'backend', 'Dockerfile'), 'utf8')

  assert.match(dockerfileSource, /ARG BASE_IMAGE=daodao-backend-base:24-alpine/)
  assert.doesNotMatch(dockerfileSource, /ARG BASE_IMAGE=node:24-alpine@sha256/)
})
