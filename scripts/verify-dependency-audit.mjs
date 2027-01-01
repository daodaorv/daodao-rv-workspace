import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const policy = read(join(root, 'scripts/dependency-audit-exceptions.json'))
const severe = level => ['high', 'critical'].includes(level)
const record = value => value && typeof value === 'object' && !Array.isArray(value)
const levels = ['info', 'low', 'moderate', 'high', 'critical']

export function verify(project, result, packages, rules = policy, today = new Date().toISOString().slice(0, 10)) {
  function check(condition, message) {
    if (!condition) throw new Error(`${project} ${message}`)
  }
  check(!result.error && !result.signal && [0, 1].includes(result.status), result.error?.message ?? '审计进程异常')
  const report = JSON.parse(result.stdout)
  const items = report?.vulnerabilities
  const counts = report?.metadata?.vulnerabilities
  check(report?.auditReportVersion === 2 && !report.error && record(items) && record(counts), '审计格式异常')
  const values = Object.values(items)
  check(counts.total === values.length && levels.every(level => counts[level] === values.filter(x => x?.severity === level).length), '审计统计不一致')
  check(result.status === Number(counts.high + counts.critical > 0), '退出码与审计结果不符')
  const mobile = ['mobile-admin', 'miniprogram'].includes(project)
  const roots = new Set()
  const edges = new Map()
  for (const [name, item] of Object.entries(items)) {
    check(item?.name === name && levels.includes(item.severity) && Array.isArray(item.via) && item.via.length && Array.isArray(item.nodes) && item.nodes.length, `${name} 条目无效`)
    const high = severe(item.severity)
    const chain = mobile && rules.chains[project]?.[name]
    if (high) {
      check(chain && chain.severity === item.severity && item.nodes.every(node => chain.nodes.includes(node) && packages[node]), `${name} ${item.severity} 未批准的依赖或路径`)
      edges.set(name, [])
    }
    for (const via of item.via) {
      if (typeof via === 'string') {
        check(Object.hasOwn(items, via), `${name} 依赖链缺失`)
        if (high && severe(items[via].severity)) {
          check(high && chain.via.includes(via), `${name} 新增高危依赖 ${via}`)
          edges.get(name).push(via)
        }
        continue
      }
      check(record(via) && levels.includes(via.severity) && via.name === name && Number.isInteger(via.source), `${name} 通告格式异常`)
      if (!severe(via.severity)) continue
      const id = /^https:\/\/github\.com\/advisories\/(GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4})$/.exec(via.url)?.[1]
      const matches = rules.entries.filter(e => e.project === project && e.name === name && e.id === id && e.severity === via.severity)
      const entry = matches[0]
      check(high && mobile && id && matches.length === 1 && entry.impact?.trim() && entry.reason?.trim() && item.nodes.every(n => packages[n].version === entry.version), `${name} ${via.severity} ${id ?? via.source} 无匹配豁免`)
      check(/^\d{4}-\d{2}-\d{2}$/.test(entry.reviewBy) && new Date(entry.reviewBy).toISOString().slice(0, 10) === entry.reviewBy && today <= entry.reviewBy, `${name} ${id} 豁免过期或日期无效`)
      roots.add(name)
    }
  }
  // Vue 与渲染器可能互相引用，任何高危链都必须能追溯到实际获准的通告。
  for (let i = 0; i < edges.size; i++) {
    for (const [name, deps] of edges) if (deps.some(dep => roots.has(dep))) roots.add(name)
  }
  check(roots.size === edges.size, '高危依赖链缺少获准通告')
  return counts
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const project of ['root', 'backend', 'admin-console', 'mobile-admin', 'miniprogram']) {
    try {
      const cwd = project === 'root' ? root : join(root, project)
      const args = ['audit', '--registry=https://registry.npmjs.org', '--omit=dev', '--audit-level=high', '--json']
      const windows = process.platform === 'win32'
      const result = spawnSync(windows ? 'cmd.exe' : 'npm', windows ? ['/d', '/s', '/c', 'npm.cmd', ...args] : args, {
        cwd, encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 16 * 1024 * 1024
      })
      if (process.env.RUNNER_TEMP && result.stdout) writeFileSync(join(process.env.RUNNER_TEMP, `${project}-npm-audit.json`), result.stdout)
      const counts = verify(project, result, read(join(cwd, 'package-lock.json')).packages)
      console.log(`${project} High=${counts.high} Critical=${counts.critical} 豁免包数=${counts.high + counts.critical}`)
    } catch (error) {
      console.error(project, error.message)
      process.exitCode = 1
    }
  }
}
