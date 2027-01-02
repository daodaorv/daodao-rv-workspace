import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { plan, execute, validateScripts } from './verify.mjs'

const basic = ['npm run lint', 'npm run typecheck', 'npm run build --prefix admin-console']

test('文档、样式保留基础门禁，可显式增加隔离验证', () => {
  assert.deepEqual(plan(['docs/说明.md', 'admin-console/src/a.css']).commands, basic)
  assert.equal(plan(['docs/说明.md'], true).commands.at(-1), 'npm test')
})

test('变更范围不明、后端、跨端及数据库变更不能降级', () => {
  for (const paths of [[], ['backend/a.md'], ['shared/schema.ts'], ['docs/contract-sync.md'], ['db/create.sql'], ['miniprogram/api/order.js'], ['unknown']]) {
    assert.deepEqual(plan(paths).commands, [...basic, 'npm test'])
  }
})

test('移动端明确保留人工验收项目', () => {
  for (const name of ['miniprogram', 'mobile-admin']) {
    assert.ok(plan([`${name}/a.css`]).pending.some(item => item.includes('需在 HBuilderX 中人工编译验证')))
  }
})

test('失败停止并保留未执行步骤、退出码和失败位置', () => {
  const invoked = []
  const result = execute(basic, command => {
    invoked.push(command)
    return { status: invoked.length === 2 ? 7 : 0 }
  })
  assert.deepEqual(invoked, basic.slice(0, 2))
  assert.equal(result[1].exitCode, 7)
  assert.equal(result[2].status, '未执行')
  assert.equal(execute(basic, () => ({ status: null, signal: 'SIGINT' }))[0].status, '失败')
  assert.deepEqual(execute(basic, () => ({ status: 0 })).map(x => x.status), ['通过','通过','通过'])
})

test('隔离入口缺失或变更时拒绝测试', () => {
  const test = 'npm --prefix backend test && npm run test:isolated-http'
  const scripts = { test, 'test:isolated-http': 'node scripts/run-isolated-http-tests.mjs' }
  const backend = { test: 'node ../scripts/run-backend-tests.mjs' }
  assert.doesNotThrow(() => validateScripts(scripts, backend))
  assert.throws(() => validateScripts(scripts, { test: 'node other.js' }))
  assert.throws(() => validateScripts({ ...scripts, test: 'npm --prefix backend test' }, backend))
  assert.throws(() => validateScripts({ ...scripts, 'test:isolated-http': 'node other.js' }, backend))
})

test('预览不会执行门禁，非法参数和不存在的基线失败', () => {
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('./verify.mjs', import.meta.url)), ...args], {encoding:'utf8'})
  const preview = run('--base', 'HEAD', '--full')
  assert.equal(preview.status, 0, preview.stderr)
  const report = JSON.parse(preview.stdout)
  assert.equal(report.mode, '预览')
  assert.equal(report.commands.at(-1), 'npm test')
  assert.equal(report.results.length, 0)
  for (const args of [['--skip'], ['--base'], ['--base', '--run'], ['--base', 'missing-base-INVALID~99999']]) {
    assert.notEqual(run(...args).status, 0)
  }
})
