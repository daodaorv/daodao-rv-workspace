import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const baseline = JSON.parse(readFileSync(new URL('../config/eslint-warning-baseline.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''))
const result = spawnSync(process.execPath, [fileURLToPath(new URL('../node_modules/eslint/bin/eslint.js', import.meta.url)), 'backend/src', 'admin-console/src', 'miniprogram', 'mobile-admin', 'scripts', '--format', 'json'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true })
if (result.error || !result.stdout.trim()) {
  console.error(result.error?.message || result.stderr || 'ESLint 未生成报告')
  process.exit(1)
}
const reports = JSON.parse(result.stdout)
const key = item => JSON.stringify([item.file, item.rule, item.message])
const allowed = new Map(baseline.entries.map(item => [key(item), item.count]))
const warnings = new Map()
let errors = 0
for (const report of reports) {
  const file = report.filePath.slice(root.length).replaceAll('\\', '/')
  for (const message of report.messages) {
    if (message.severity === 2) {
      console.error(`${file}:${message.line}: ${message.ruleId ?? 'parse'} ${message.message}`)
      errors++
    } else {
      const warningKey = key({ file, rule: message.ruleId, message: message.message })
      warnings.set(warningKey, (warnings.get(warningKey) ?? 0) + 1)
    }
  }
}
for (const [warningKey, count] of warnings) {
  if (count > (allowed.get(warningKey) ?? 0)) {
    const [file, rule, message] = JSON.parse(warningKey)
    console.error(`${file}: 新增警告 ${rule ?? 'directive'} ${message} (${count} > ${allowed.get(warningKey) ?? 0})`)
    errors++
  }
}
if (new Date().toISOString().slice(0, 10) >= baseline.expires && warnings.size) {
  console.error(`存量警告基线已到期：${baseline.expires}；请逐项清理并复核`)
  errors++
}
console.log(`ESLint：${reports.length} 文件；阻断项 ${errors}；存量警告 ${[...warnings.values()].reduce((sum, count) => sum + count, 0)}，到期 ${baseline.expires}`)
process.exitCode = errors ? 1 : 0
