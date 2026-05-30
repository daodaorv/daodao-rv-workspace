import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import {
  buildNativeToolchainReadinessReport,
  summarizeNativeToolchainReadiness
} from './native-toolchain-readiness.lib.mjs'

function parseArgs(argv) {
  const args = {
    format: 'text',
    probeWechatCli: true,
    probeBackend: true
  }

  for (const arg of argv) {
    if (arg === '--json') {
      args.format = 'json'
    } else if (arg === '--no-wechat-cli-probe') {
      args.probeWechatCli = false
    } else if (arg === '--no-backend-probe') {
      args.probeBackend = false
    }
  }

  return args
}

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {}
  }

  return parseSimpleEnvSource(fs.readFileSync(filePath, 'utf8'))
}

function loadProjectEnv(directory, processEnv = process.env) {
  return {
    ...readEnvFile(path.join(directory, '.env.example')),
    ...readEnvFile(path.join(directory, '.env')),
    ...processEnv
  }
}

function escapePowerShellLiteral(value) {
  return String(value).replaceAll("'", "''")
}

function readWechatCliHelp(wechatCliPath) {
  return execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `& '${escapePowerShellLiteral(wechatCliPath)}' -h | Out-String -Width 4096`
    ],
    {
      encoding: 'utf8'
    }
  )
}

async function fetchReady(readyUrl) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 2500)

  try {
    const response = await fetch(readyUrl, { signal: controller.signal })
    return {
      ok: response.ok,
      detail: `HTTP ${response.status}`
    }
  } catch (error) {
    return {
      ok: false,
      detail: error.message || String(error)
    }
  } finally {
    clearTimeout(timeout)
  }
}

function formatTextReport(report) {
  const lines = [summarizeNativeToolchainReadiness(report), '']

  for (const item of report.items) {
    lines.push(`[${item.status}] ${item.title}`)
    if (item.missing.length > 0) {
      lines.push(`  missing: ${item.missing.join(', ')}`)
    }
    if (item.evidence.length > 0) {
      lines.push(`  evidence: ${item.evidence.join('；')}`)
    }
    if (item.next) {
      lines.push(`  next: ${item.next}`)
    }
  }

  return lines.join('\n')
}

const args = parseArgs(process.argv.slice(2))
const workspaceRoot = process.cwd()
const rootEnv = loadProjectEnv(workspaceRoot)
const miniprogramEnv = loadProjectEnv(path.join(workspaceRoot, 'miniprogram'))
const mobileAdminEnv = loadProjectEnv(path.join(workspaceRoot, 'mobile-admin'))

const report = await buildNativeToolchainReadinessReport({
  workspaceRoot,
  rootEnv,
  miniprogramEnv,
  mobileAdminEnv,
  processEnv: process.env,
  existsSync: fs.existsSync,
  readFileSync: fs.readFileSync,
  readWechatCliHelp: args.probeWechatCli ? readWechatCliHelp : undefined,
  fetchReady: args.probeBackend ? fetchReady : undefined
})

if (args.format === 'json') {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(formatTextReport(report))
}

if (report.summary.blocked > 0) {
  process.exitCode = 1
}
