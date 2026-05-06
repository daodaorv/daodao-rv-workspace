import test from 'node:test'
import assert from 'node:assert/strict'

import { createNpmInvocation } from './run-workspace-tests.lib.mjs'

test('uses current node executable plus npm cli on Windows', () => {
  const invocation = createNpmInvocation({
    platform: 'win32',
    nodeExecPath: 'C:\\Program Files\\nodejs\\node.exe',
    npmExecPath: 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
    args: ['run', 'build']
  })

  assert.deepEqual(invocation, {
    command: 'C:\\Program Files\\nodejs\\node.exe',
    args: ['C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js', 'run', 'build'],
    shell: false
  })
})

test('falls back to npm command when npm cli path is unavailable', () => {
  const invocation = createNpmInvocation({
    platform: 'linux',
    nodeExecPath: '/usr/bin/node',
    npmExecPath: '',
    args: ['test']
  })

  assert.deepEqual(invocation, {
    command: 'npm',
    args: ['test'],
    shell: false
  })
})
