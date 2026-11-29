import test from 'node:test'
import assert from 'node:assert/strict'

import {
  getDefaultHBuilderXCandidates,
  getDefaultWechatCliCandidates,
  resolveWechatCli,
  createToolchainFailureMessage,
  parseWechatCliHelpOutput,
  resolveWindowsToolPath
} from './toolchain-smoke.lib.mjs'

test('resolveWindowsToolPath prefers an existing configured path', () => {
  const result = resolveWindowsToolPath({
    configuredPath: 'D:\\custom\\HBuilderX.exe',
    candidates: getDefaultHBuilderXCandidates({ ProgramFiles: 'D:\\Program Files', 'ProgramFiles(x86)': 'D:\\Program Files (x86)' }),
    existsSync: (target) => target === 'D:\\custom\\HBuilderX.exe'
  })

  assert.deepEqual(result, {
    path: 'D:\\custom\\HBuilderX.exe',
    source: 'configured',
    configuredPath: 'D:\\custom\\HBuilderX.exe'
  })
})

test('resolveWindowsToolPath falls back to known candidates when configured path is missing', () => {
  const candidates = getDefaultWechatCliCandidates({ ProgramFiles: 'D:\\Program Files', 'ProgramFiles(x86)': 'D:\\Program Files (x86)' })
  const fallback = candidates[1]
  const result = resolveWindowsToolPath({
    configuredPath: 'D:\\missing\\cli.bat',
    candidates,
    existsSync: (target) => target === fallback
  })

  assert.deepEqual(result, {
    path: fallback,
    source: 'candidate',
    configuredPath: 'D:\\missing\\cli.bat'
  })
})

test('parseWechatCliHelpOutput recognizes a valid CLI help screen', () => {
  const parsed = parseWechatCliHelpOutput(`
Commands:
  index.js open
  index.js preview
  index.js upload
`)

  assert.deepEqual(parsed, {
    hasCommandsSection: true,
    hasOpenCommand: true,
    hasPreviewCommand: true,
    hasUploadCommand: true
  })
})

test('createToolchainFailureMessage points to env remediation', () => {
  const message = createToolchainFailureMessage({
    hbuilderxPath: 'D:\\missing\\HBuilderX.exe',
    wechatCliPath: 'D:\\missing\\cli.bat',
    cause: new Error('cli help failed')
  })

  assert.match(message, /HBUILDERX_PATH/)
  assert.match(message, /WECHAT_DEVTOOLS_PATH/)
  assert.match(message, /cli help failed/)
  assert.match(message, /\.env/)
})


test('Linux WeChat CLI uses an executable local or PATH candidate and ignores Windows paths', () => {
  const isExecutable = target => ['/opt/wechat/cli', '/tools/wechat-devtools-cli'].includes(target)
  assert.equal(resolveWechatCli({ WECHAT_DEVTOOLS_PATH: '/opt/wechat/cli', PATH: '/tools' }, 'linux', isExecutable), '/opt/wechat/cli')
  assert.equal(resolveWechatCli({ WECHAT_DEVTOOLS_PATH: 'D:/wechat/cli.bat', PATH: '/tools' }, 'linux', isExecutable), '/tools/wechat-devtools-cli')
  assert.equal(resolveWechatCli({ WECHAT_DEVTOOLS_PATH: 'D:/wechat/cli.bat', PATH: '/missing' }, 'linux', isExecutable), '')
})
