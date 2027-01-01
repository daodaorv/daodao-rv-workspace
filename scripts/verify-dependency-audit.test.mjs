import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verify } from './verify-dependency-audit.mjs'

function fixture(level = 'high', project = 'mobile-admin') {
  const id = 'GHSA-aaaa-bbbb-cccc'
  const nodes = ['node_modules/a']
  const via = [{ source: 1, name: 'a', severity: level, url: `https://github.com/advisories/${id}` }]
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 1, [level]: 1 }
  const report = { auditReportVersion: 2, metadata: { vulnerabilities: counts }, vulnerabilities: { a: { name: 'a', severity: level, nodes, via } } }
  const entry = { project, name: 'a', id, version: '1', severity: level, reviewBy: '2027-01-15', impact: '编译', reason: '固定版本' }
  const rules = { entries: [entry], chains: { [project]: { a: { severity: level, nodes: [...nodes], via: [] } } } }
  const run = (result = {}) => verify(project, { status: 1, stdout: JSON.stringify(report), ...result }, { [nodes[0]]: { version: '1' } }, rules, '2027-01-15')
  return { entry, run, via, nodes, report, rules }
}
for (const level of ['high', 'critical']) {
  for (const p of ['backend', 'admin-console', 'root']) test(`${p} 禁止豁免 ${level}`, () => assert.throws(() => fixture(level, p).run()))
  for (const p of ['mobile-admin', 'miniprogram']) test(`${p} 逐项匹配 ${level}`, () => assert.equal(fixture(level, p).run()[level], 1))
}
for (const [key, value] of Object.entries({ project: 'miniprogram', name: 'b', id: 'GHSA-zzzz-zzzz-zzzz', severity: 'critical', version: '2', impact: '', reason: '', reviewBy: '2027-01-14' })) {
  test(`拒绝不匹配或过期 ${key}`, () => {
    const { entry, run } = fixture()
    entry[key] = value
    assert.throws(() => run())
  })
}
for (const result of [{ status: 2 }, { status: 0 }, { status: null }, { signal: 'SIGTERM' }, { error: new Error('网络失败') }, { stdout: '无效' }, { stdout: '{}' }, { stdout: '{"error":{}}' }]) {
  test(`阻断异常 ${JSON.stringify(result)}`, () => assert.throws(() => fixture().run(result)))
}
test('新增通告、路径、空链、坏统计、循环链均阻断', () => {
  for (const mutate of [
    f => f.via.push({ ...f.via[0], url: 'https://github.com/advisories/GHSA-abcd-abcd-abcd' }),
    f => f.nodes.push('node_modules/b/node_modules/a'),
    f => f.via.pop(),
    f => f.report.metadata.vulnerabilities.high++,
    f => { f.via[0] = 'a'; f.rules.chains['mobile-admin'].a.via.push('a') }
  ]) {
    const f = fixture()
    mutate(f)
    assert.throws(() => f.run())
  }
})
test('无高危时只接受成功退出', () => {
  const { run } = fixture('moderate')
  assert.equal(run({ status: 0 }).moderate, 1)
  assert.throws(() => run())
})
