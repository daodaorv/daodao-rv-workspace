import fs from 'node:fs'
import path from 'node:path'
import {
  buildThirdPartyChannelReadinessReport,
  summarizeThirdPartyChannelReadiness
} from './third-party-channel-readiness.lib.mjs'

function parseArgs(argv) {
  const args = {
    format: 'text',
    settingsPath: ''
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--json') {
      args.format = 'json'
    } else if (arg === '--settings') {
      args.settingsPath = argv[index + 1] || ''
      index += 1
    }
  }

  return args
}

function loadSettings(settingsPath) {
  if (!settingsPath) {
    return {}
  }

  const absolutePath = path.resolve(process.cwd(), settingsPath)
  return JSON.parse(fs.readFileSync(absolutePath, 'utf8'))
}

function formatTextReport(report) {
  const lines = [summarizeThirdPartyChannelReadiness(report), '']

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
const report = buildThirdPartyChannelReadinessReport({
  env: process.env,
  settings: loadSettings(args.settingsPath)
})

if (args.format === 'json') {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(formatTextReport(report))
}

if (report.summary.blocked > 0) {
  process.exitCode = 1
}
