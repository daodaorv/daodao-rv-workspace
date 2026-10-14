import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

import { parseSimpleEnvSource } from '../../scripts/docker-backend.lib.mjs'
import {
  getDefaultHBuilderXCandidates,
  getDefaultWechatCliCandidates,
  createToolchainFailureMessage,
  parseWechatCliHelpOutput,
  resolveWindowsToolPath
} from './toolchain-smoke.lib.mjs'

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {}
  }

  return parseSimpleEnvSource(fs.readFileSync(filePath, 'utf8'))
}

function loadToolchainEnv({ projectRoot, workspaceRoot, processEnv = process.env }) {
  return {
    ...readEnvFile(path.join(workspaceRoot, '.env.example')),
    ...readEnvFile(path.join(workspaceRoot, '.env')),
    ...readEnvFile(path.join(projectRoot, '.env.example')),
    ...readEnvFile(path.join(projectRoot, '.env')),
    ...processEnv
  }
}

function runPowerShell(command) {
  return execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
    {
      encoding: 'utf8'
    }
  )
}

function escapePowerShellLiteral(value) {
  return String(value).replaceAll("'", "''")
}

function readWindowsFileVersion(executablePath) {
  const output = runPowerShell(`
$versionInfo = (Get-Item -LiteralPath '${escapePowerShellLiteral(executablePath)}').VersionInfo
[pscustomobject]@{
  FileVersion = $versionInfo.FileVersion
  ProductVersion = $versionInfo.ProductVersion
  OriginalFilename = $versionInfo.OriginalFilename
} | ConvertTo-Json -Compress
`)

  return JSON.parse(output)
}

function readWechatCliHelpOutput(wechatCliPath) {
  const cliBaseName = path.win32.basename(wechatCliPath).toLowerCase()
  if (cliBaseName !== 'cli.bat') {
    throw new Error('WECHAT_DEVTOOLS_PATH 必须指向 cli.bat，而不是微信开发者工具 GUI exe')
  }

  return runPowerShell(`& '${escapePowerShellLiteral(wechatCliPath)}' -h | Out-String -Width 4096`)
}

const projectRoot = process.cwd()
const workspaceRoot = path.resolve(projectRoot, '..')

if (process.platform !== 'win32') {
  console.log(
    JSON.stringify(
      {
        skipped: true,
        reason: 'non-windows-platform',
        platform: process.platform
      },
      null,
      2
    )
  )
  process.exit(0)
}

const env = loadToolchainEnv({ projectRoot, workspaceRoot })
const hbuilderxResolution = resolveWindowsToolPath({
  configuredPath: env.HBUILDERX_PATH,
  candidates: getDefaultHBuilderXCandidates(env),
  existsSync: fs.existsSync
})
const wechatCliResolution = resolveWindowsToolPath({
  configuredPath: env.WECHAT_DEVTOOLS_PATH,
  candidates: getDefaultWechatCliCandidates(env),
  existsSync: fs.existsSync
})

try {
  if (!hbuilderxResolution.path) {
    throw new Error('未找到可用的 HBuilderX.exe')
  }

  if (!wechatCliResolution.path) {
    throw new Error('未找到可用的微信开发者工具 cli.bat')
  }

  const hbuilderxVersion = readWindowsFileVersion(hbuilderxResolution.path)
  const wechatCliHelpOutput = readWechatCliHelpOutput(wechatCliResolution.path)
  const parsedWechatCliHelp = parseWechatCliHelpOutput(wechatCliHelpOutput)

  if (
    !parsedWechatCliHelp.hasCommandsSection ||
    !parsedWechatCliHelp.hasOpenCommand ||
    !parsedWechatCliHelp.hasPreviewCommand ||
    !parsedWechatCliHelp.hasUploadCommand
  ) {
    throw new Error('微信开发者工具 cli.bat -h 输出缺少 open / preview / upload 等关键命令')
  }

  console.log(
    JSON.stringify(
      {
        skipped: false,
        hbuilderx: {
          ...hbuilderxResolution,
          fileVersion: hbuilderxVersion.FileVersion ?? '',
          productVersion: hbuilderxVersion.ProductVersion ?? '',
          originalFilename: hbuilderxVersion.OriginalFilename ?? ''
        },
        wechatCli: {
          ...wechatCliResolution,
          ...parsedWechatCliHelp
        }
      },
      null,
      2
    )
  )
} catch (error) {
  console.error(
    createToolchainFailureMessage({
      hbuilderxPath: hbuilderxResolution.path || hbuilderxResolution.configuredPath,
      wechatCliPath: wechatCliResolution.path || wechatCliResolution.configuredPath,
      cause: error
    })
  )
  process.exit(1)
}
