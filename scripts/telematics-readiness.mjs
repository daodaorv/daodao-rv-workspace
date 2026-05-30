import fs from 'node:fs'
import path from 'node:path'
import {
  buildTelematicsReadinessReport,
  summarizeTelematicsReadiness
} from './telematics-readiness.lib.mjs'

function parseArgs(argv) {
  const args = {
    format: 'text',
    settingsPath: '',
    vehiclesPath: ''
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--json') {
      args.format = 'json'
    } else if (arg === '--settings') {
      args.settingsPath = argv[index + 1] || ''
      index += 1
    } else if (arg === '--vehicles') {
      args.vehiclesPath = argv[index + 1] || ''
      index += 1
    }
  }

  return args
}

function loadJson(jsonPath, fallback) {
  if (!jsonPath) {
    return fallback
  }

  const absolutePath = path.resolve(process.cwd(), jsonPath)
  return JSON.parse(fs.readFileSync(absolutePath, 'utf8'))
}

function formatTextReport(report) {
  const lines = [summarizeTelematicsReadiness(report), '']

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
const report = buildTelematicsReadinessReport({
  env: process.env,
  settings: loadJson(args.settingsPath, {}),
  vehicles: loadJson(args.vehiclesPath, [])
})

if (args.format === 'json') {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(formatTextReport(report))
}

if (report.summary.blocked > 0) {
  process.exitCode = 1
}
