import { readFileSync, writeFileSync } from 'node:fs'
import { coverageScopes, checkCoverage } from './lib/coverage-summary.mjs'

const summary = JSON.parse(readFileSync(new URL('../admin-console/coverage/coverage-summary.json', import.meta.url), 'utf8'))
const scopes = coverageScopes(summary)
const failures = checkCoverage(scopes)
const result = {
  scope: '全 src 报告保留；模块门禁覆盖各高风险域全部 TS 逻辑和 API，不包含 Vue 页面，页面仍需组件与端到端验收',
  fullSource: summary.total,
  thresholds: { coreLogicLines: 60, coreLogicBranches: 40 },
  scopes,
  failures
}
writeFileSync(new URL('../admin-console/coverage/core-logic-summary.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
console.log(`全源码行覆盖 ${summary.total.lines.pct}%；高风险逻辑门禁 ${failures.length ? '失败' : '通过'}`)
for (const [name, scope] of Object.entries(scopes)) console.log(`${name}: lines=${scope.metrics.lines.pct}% branches=${scope.metrics.branches.pct}% files=${scope.files.length}`)
for (const failure of failures) console.error(failure)
process.exitCode = failures.length ? 1 : 0
