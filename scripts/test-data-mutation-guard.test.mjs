import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { assertTestDataMutationAllowed } from '../backend/src/lib/test-data-mutation-guard.js'

const TEST_DATABASE_URL = 'postgresql://tester:secret@127.0.0.1:5432/daodao_test?schema=public'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const node = process.execPath
const tsxCli = path.join(root, 'backend/node_modules/tsx/dist/cli.cjs')

function runUnsafeMutationScript(entry, { env = {}, nodeArgs = [] } = {}) {
  return spawnSync(node, [...nodeArgs, path.join(root, entry)], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:1/daodao_dev?schema=public',
      npm_execpath: node,
      TEST_DATABASE_URL: '',
      ALLOW_TEST_DATA_MUTATION: 'true',
      ...env
    },
    timeout: 10_000
  })
}

function assertRejectedByDatabaseNameGuard(result) {
  const output = `${result.stdout}\n${result.stderr}`

  assert.notEqual(result.status, 0)
  assert.match(output, /test data mutation requires a uniquely named \*_test_run_\* database/)
  assert.doesNotMatch(
    output,
    /ECONNREFUSED|Docker CLI not found|PrismaClientInitializationError|Can't reach database server|P1001/i
  )
}

test('rejects test data mutation in production', () => {
  assert.throws(
    () => assertTestDataMutationAllowed({
      NODE_ENV: 'production',
      DATABASE_URL: TEST_DATABASE_URL,
      ALLOW_TEST_DATA_MUTATION: 'true'
    }),
    /NODE_ENV=development or test/
  )
})

test('rejects test data mutation when NODE_ENV is missing', () => {
  assert.throws(
    () => assertTestDataMutationAllowed({
      DATABASE_URL: TEST_DATABASE_URL,
      ALLOW_TEST_DATA_MUTATION: 'true'
    }),
    /NODE_ENV=development or test/
  )
})

test('rejects test data mutation for a non-test database', () => {
  assert.throws(
    () => assertTestDataMutationAllowed({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:5432/daodao_dev?schema=public',
      ALLOW_TEST_DATA_MUTATION: 'true'
    }),
    /\*_test_run_\* database/
  )
})

test('rejects test data mutation without the explicit opt-in', () => {
  assert.throws(
    () => assertTestDataMutationAllowed({
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL
    }),
    /ALLOW_TEST_DATA_MUTATION=true/
  )
})

test('rejects a case-insensitive imitation of the explicit opt-in', () => {
  assert.throws(
    () => assertTestDataMutationAllowed({
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      ALLOW_TEST_DATA_MUTATION: 'TRUE'
    }),
    /ALLOW_TEST_DATA_MUTATION=true/
  )
})

test('rejects mutation against the preserved existing test database', () => {
  assert.throws(
    () => assertTestDataMutationAllowed({
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      ALLOW_TEST_DATA_MUTATION: 'true'
    }),
    /\*_test_run_\* database/
  )
})

test('allows mutation in a uniquely named temporary test database', () => {
  assert.equal(
    assertTestDataMutationAllowed({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_run-abc123',
      ALLOW_TEST_DATA_MUTATION: 'true'
    }).databaseName,
    'daodao_test_run_run-abc123'
  )
})

for (const entry of ['backend/prisma/seed.ts', 'backend/prisma/manual-verification-seed.ts']) {
  test(`${entry} rejects an unsafe database before Prisma connects`, () => {
    const result = spawnSync(node, [tsxCli, path.join(root, entry)], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:1/daodao_dev?schema=public',
        ALLOW_TEST_DATA_MUTATION: 'true'
      },
      timeout: 10_000
    })

    assert.notEqual(result.status, 0)
    assert.match(`${result.stdout}\n${result.stderr}`, /test data mutation requires a uniquely named \*_test_run_\* database/)
  })
}

test('retired reset command rejects before any external connection', () => {
  const result = runUnsafeMutationScript('scripts/reset-test-database.mjs')
  assert.notEqual(result.status, 0)
  assert.match(`${result.stdout}\n${result.stderr}`, /legacy reset command is retired/)
})

for (const entry of [
  'scripts/hosting-owner-car-test-cleanup.mjs'
]) {
  test(`${entry} rejects a non-test database before an external connection`, () => {
    assertRejectedByDatabaseNameGuard(runUnsafeMutationScript(entry))
  })
}

test('hosting cleanup recognizes a canonical-equivalent direct-run path', () => {
  const actual = path.join(root, 'scripts/hosting-owner-car-test-cleanup.mjs')
  const scriptsDir = path.dirname(actual)
  const equivalent = [scriptsDir, '..', path.basename(scriptsDir), path.basename(actual)].join(path.sep)
  const result = spawnSync(node, [
    '--input-type=module',
    '--eval',
    `process.argv[1] = ${JSON.stringify(equivalent)}; await import(${JSON.stringify(pathToFileURL(actual).href)})`
  ], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:1/daodao_dev?schema=public',
      TEST_DATABASE_URL: '',
      ALLOW_TEST_DATA_MUTATION: 'true'
    },
    timeout: 10_000
  })

  assertRejectedByDatabaseNameGuard(result)
})

test('reset script rejects before its controlled run seam is called', () => {
  const trapDir = mkdtempSync(path.join(tmpdir(), 'daodao-reset-guard-'))
  const marker = path.join(trapDir, 'external-command-ran')
  const fakeDockerUtils = path.join(trapDir, 'fake-docker-utils.mjs')
  const loader = path.join(trapDir, 'docker-utils-import-trap.mjs')
  const loaderArgs = ['--experimental-loader', pathToFileURL(loader).href]

  try {
    writeFileSync(fakeDockerUtils, `
import { writeFileSync } from 'node:fs'

export async function run() {
  writeFileSync(process.env.EXTERNAL_COMMAND_MARKER, 'called')
  throw new Error('EXTERNAL_COMMAND_ATTEMPTED')
}
`)
    writeFileSync(loader, `
const fakeDockerUtilsUrl = ${JSON.stringify(pathToFileURL(fakeDockerUtils).href)}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === './docker-utils.mjs') {
    return { url: fakeDockerUtilsUrl, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}
`)

    const control = runUnsafeMutationScript('scripts/reset-test-database.mjs', {
      env: {
        EXTERNAL_COMMAND_MARKER: marker,
        TEST_DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:5432/daodao_test_run_guard123?schema=public'
      },
      nodeArgs: loaderArgs
    })

    assert.notEqual(control.status, 0)
    assert.match(`${control.stdout}\n${control.stderr}`, /legacy reset command is retired/)
    assert.equal(existsSync(marker), false, 'retired reset must not call external commands for a temporary database')

    const preserved = runUnsafeMutationScript('scripts/reset-test-database.mjs', {
      env: { EXTERNAL_COMMAND_MARKER: marker, TEST_DATABASE_URL },
      nodeArgs: loaderArgs
    })
    assert.notEqual(preserved.status, 0)
    assert.match(`${preserved.stdout}\n${preserved.stderr}`, /legacy reset command is retired/)
    assert.equal(existsSync(marker), false, 'preserved test database must be rejected before external commands')

    const result = runUnsafeMutationScript('scripts/reset-test-database.mjs', {
      env: { EXTERNAL_COMMAND_MARKER: marker },
      nodeArgs: loaderArgs
    })

    assert.match(`${result.stdout}\n${result.stderr}`, /legacy reset command is retired/)
    assert.doesNotMatch(`${result.stdout}\n${result.stderr}`, /EXTERNAL_COMMAND_ATTEMPTED/)
    assert.equal(existsSync(marker), false, 'reset script must not call run before the guard passes')
  } finally {
    rmSync(trapDir, { recursive: true, force: true })
  }
})

test('hosting cleanup rejects before its controlled Prisma-import seam runs', () => {
  const trapDir = mkdtempSync(path.join(tmpdir(), 'daodao-cleanup-guard-'))
  const marker = path.join(trapDir, 'prisma-imported')
  const loader = path.join(trapDir, 'prisma-import-trap.mjs')
  const loaderArgs = ['--experimental-loader', pathToFileURL(loader).href]
  const loaderEnv = {
    ...process.env,
    PRISMA_IMPORT_MARKER: marker
  }

  try {
    writeFileSync(loader, `
import { writeFileSync } from 'node:fs'

export async function resolve(specifier, context, nextResolve) {
  if (specifier.includes('@prisma/client/index.js')) {
    writeFileSync(process.env.PRISMA_IMPORT_MARKER, specifier)
    throw new Error('PRISMA_IMPORT_ATTEMPTED')
  }
  return nextResolve(specifier, context)
}
`)

    const control = spawnSync(node, [
      ...loaderArgs,
      '--input-type=module',
      '--eval',
      "await import('./backend/node_modules/@prisma/client/index.js')"
    ], {
      cwd: root,
      encoding: 'utf8',
      env: loaderEnv,
      timeout: 10_000
    })

    assert.notEqual(control.status, 0)
    assert.match(`${control.stdout}\n${control.stderr}`, /PRISMA_IMPORT_ATTEMPTED/)
    assert.equal(existsSync(marker), true, 'control import must prove the loader trap is active')
    rmSync(marker)

    const result = runUnsafeMutationScript('scripts/hosting-owner-car-test-cleanup.mjs', {
      env: { PRISMA_IMPORT_MARKER: marker },
      nodeArgs: loaderArgs
    })

    assertRejectedByDatabaseNameGuard(result)
    assert.doesNotMatch(`${result.stdout}\n${result.stderr}`, /PRISMA_IMPORT_ATTEMPTED/)
    assert.equal(existsSync(marker), false, 'cleanup must not import Prisma before the guard passes')
  } finally {
    rmSync(trapDir, { recursive: true, force: true })
  }
})

test('hosting cleanup checks the guard before importing or constructing Prisma', () => {
  const source = readFileSync(path.join(root, 'scripts/hosting-owner-car-test-cleanup.mjs'), 'utf8')
  const testUrlIndex = source.indexOf('TEST_DATABASE_URL')
  const guardIndex = source.indexOf('assertTestDataMutationAllowed()')
  const prismaImportIndex = source.indexOf("await import('../backend/node_modules/@prisma/client/index.js')")

  assert.ok(testUrlIndex >= 0, 'cleanup must honor TEST_DATABASE_URL')
  assert.ok(guardIndex >= 0, 'cleanup must call assertTestDataMutationAllowed')
  assert.ok(prismaImportIndex >= 0, 'cleanup must import Prisma')
  assert.ok(testUrlIndex < guardIndex, 'test database URL must be selected before the guard runs')
  assert.ok(guardIndex < prismaImportIndex, 'guard must run before Prisma is imported')
})
