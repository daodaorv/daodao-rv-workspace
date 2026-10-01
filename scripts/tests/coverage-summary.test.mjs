import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aggregateCoverage, coverageScopes, checkCoverage } from '../lib/coverage-summary.mjs'

const metrics = (total, covered) => Object.fromEntries(['lines', 'statements', 'functions', 'branches'].map(name => [name, { total, covered }]))

test('覆盖率按真实行数加权，不平均百分比', () => {
  assert.equal(aggregateCoverage([metrics(90, 0), metrics(10, 10)]).lines.pct, 10)
})

test('未导入的逻辑文件仍进入模块分母；Vue独立保留全源码报告', () => {
  const summary = { total: metrics(200, 10), '/repo/src/modules/finance/a.ts': metrics(10, 10), '/repo/src/modules/finance/uncovered.ts': metrics(90, 0), '/repo/src/modules/finance/Page.vue': metrics(100, 0) }
  const scopes = coverageScopes(summary)
  assert.equal(scopes.finance.metrics.lines.total, 100)
  assert.equal(scopes.finance.metrics.lines.pct, 10)
  assert.ok(checkCoverage(scopes).some(item => item.startsWith('finance: 行覆盖率')))
})

test('缺失模块报告不能视为100%通过', () => {
  assert.ok(checkCoverage(coverageScopes({ total: metrics(0, 0) })).length >= 6)
})
